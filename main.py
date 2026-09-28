import json
import os
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote

from dotenv import load_dotenv
from mintotp import totp
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.remote.webdriver import WebDriver
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

TIMEOUT = 30
INDENT = "  "
DOWNLOAD_DIR = Path("downloads")
# runs in the page so the request rides on the d2l session cookie; resolves to [status, body]
FETCH_JSON = """
const done = arguments[arguments.length - 1];
fetch(arguments[0], {credentials: "same-origin"})
    .then(async r => done([r.status, await r.text()]))
    .catch(e => done([0, String(e)]));
"""


@dataclass
class Topic:
    id: int
    title: str
    # "File" topics live on the d2l host; anything else points somewhere else
    kind: str
    url: str
    description: str = ""
    added: datetime | None = None
    # where the topic goes, once placed: the file itself, or a .link holding the url
    path: Path | None = None


@dataclass
class Module:
    title: str
    modules: list["Module"] = field(default_factory=list)
    topics: list[Topic] = field(default_factory=list)
    description: str = ""
    added: datetime | None = None
    # the folder its topics go in, once placed
    path: Path | None = None


def login(driver: WebDriver, url: str) -> None:
    """Sign in at `url` with the credentials in the environment, answering the TOTP prompt."""
    wait = WebDriverWait(driver, TIMEOUT)
    driver.get(url)

    wait.until(EC.element_to_be_clickable((By.ID, "username"))).send_keys(
        os.environ["USERNAME"]
    )
    wait.until(EC.element_to_be_clickable((By.ID, "password"))).send_keys(
        os.environ["PASSWORD"], Keys.ENTER
    )

    # the token field only shows up once the credentials go through
    token = wait.until(EC.element_to_be_clickable((By.ID, "token")))
    token.send_keys(totp(os.environ["TOTP_KEY"]), Keys.ENTER)
    # tearing the browser down mid-submit would abort the login, so wait for the page to turn over
    wait.until(EC.staleness_of(token))


def get_json(driver: WebDriver, path: str):
    """GET `path` on the current d2l host as the signed-in user."""
    status, body = driver.execute_async_script(FETCH_JSON, path)
    if status != 200:
        raise RuntimeError(f"GET {path} -> {status}: {body[:200]}")
    return json.loads(body)


def le_version(driver: WebDriver) -> str:
    """The newest learning environment api version the server speaks."""
    for product in get_json(driver, "/d2l/api/versions/"):
        if product["ProductCode"] == "le":
            return product["LatestVersion"]
    raise RuntimeError("server lists no le api version")


def _description(raw: dict) -> str:
    return ((raw.get("Description") or {}).get("Text") or "").strip()


def _added(raw: dict) -> datetime | None:
    # the api keeps no creation date, so a release date stands in when one is set,
    # otherwise the last edit
    stamp = raw.get("StartDateTime") or raw.get("LastModifiedDate")
    return datetime.fromisoformat(stamp) if stamp else None


def _parse_module(raw: dict) -> Module:
    by_order = lambda items: sorted(items, key=lambda i: i["SortOrder"])
    return Module(
        raw["Title"],
        [_parse_module(m) for m in by_order(raw["Modules"])],
        [
            # link urls come back with stray leading whitespace
            Topic(
                t["TopicId"],
                t["Title"],
                t["TypeIdentifier"],
                (t["Url"] or "").strip(),
                _description(t),
                _added(t),
            )
            for t in by_order(raw["Topics"])
        ],
        _description(raw),
        _added(raw),
    )


def table_of_contents(driver: WebDriver, course_id: str) -> list[Module]:
    """The course's content tree, in the order the Content page shows it."""
    toc = get_json(driver, f"/d2l/api/le/{le_version(driver)}/{course_id}/content/toc")
    return [
        _parse_module(m) for m in sorted(toc["Modules"], key=lambda m: m["SortOrder"])
    ]


def _safe(name: str) -> str:
    return name.replace("/", "_").strip() or "_"


def place(modules: list[Module], into: Path) -> None:
    """Give every module a folder and every topic a file under `into`, mirroring the module tree.

    File topics keep their file's name; everything else gets a `<title>.link`.
    """
    for module in modules:
        module.path = into / _safe(module.title)
        for topic in module.topics:
            name = (
                _safe(unquote(topic.url.rsplit("/", 1)[-1]))
                if topic.kind == "File"
                else f"{_safe(topic.title)}.link"
            )
            topic.path = module.path / name
        place(module.modules, module.path)


def save_topics(driver: WebDriver, course_id: str, modules: list[Module]) -> None:
    """Download every placed file topic, and write every other topic's url into its .link."""
    # the file endpoint wants the same session the browser holds; plain http beats
    # pushing large files back through the webdriver as base64
    host = driver.execute_script("return location.origin")
    cookie = "; ".join(f"{c['name']}={c['value']}" for c in driver.get_cookies())
    base = f"{host}/d2l/api/le/{le_version(driver)}/{course_id}/content/topics"

    def walk(modules: list[Module]) -> None:
        for module in modules:
            for topic in module.topics:
                topic.path.parent.mkdir(parents=True, exist_ok=True)
                if topic.kind != "File":
                    topic.path.write_text(topic.url + "\n")
                    continue
                request = urllib.request.Request(
                    f"{base}/{topic.id}/file", headers={"Cookie": cookie}
                )
                with urllib.request.urlopen(request, timeout=TIMEOUT) as r:
                    topic.path.write_bytes(r.read())
            walk(module.modules)

    walk(modules)


def write_manifest(modules: list[Module], into: Path) -> None:
    """List every placed module and topic in `into/manifest.json`: where it went and when it was added."""
    stamp = lambda d: d.isoformat(timespec="milliseconds") if d else None
    entries = []

    def walk(modules: list[Module]) -> None:
        for module in modules:
            entries.append(
                {
                    "kind": "module",
                    "title": module.title,
                    "path": module.path.relative_to(into).as_posix(),
                    "description": module.description,
                    "added": stamp(module.added),
                }
            )
            for topic in module.topics:
                entries.append(
                    {
                        "kind": topic.kind.lower(),
                        "title": topic.title,
                        "path": topic.path.relative_to(into).as_posix(),
                        "url": topic.url,
                        "description": topic.description,
                        "added": stamp(topic.added),
                    }
                )
            walk(module.modules)

    walk(modules)
    into.mkdir(parents=True, exist_ok=True)
    (into / "manifest.json").write_text(
        json.dumps(entries, indent=1, ensure_ascii=False) + "\n"
    )


def render(modules: list[Module], depth: int = 0) -> str:
    """An indented outline: modules as bare titles, topics as `- ` items under them.

    Descriptions follow their item as `> ` lines; each topic ends with where its content is,
    the saved path for files and the url for everything else.
    """
    lines = []
    for module in modules:
        pad = INDENT * depth
        lines.append(pad + module.title)
        lines.extend(pad + INDENT + f"> {l}" for l in module.description.splitlines())
        for topic in module.topics:
            where = topic.path if topic.kind == "File" else topic.url
            lines.append(
                pad + INDENT + f"- {topic.title} [{topic.kind.lower()}: {where}]"
            )
            lines.extend(
                pad + INDENT * 2 + f"> {l}" for l in topic.description.splitlines()
            )
        if module.modules:
            lines.append(render(module.modules, depth + 1))
    return "\n".join(lines)


def main():
    load_dotenv()

    options = webdriver.ChromeOptions()
    # leave the window up once the script exits
    options.add_experimental_option("detach", True)
    driver = webdriver.Chrome(options=options)

    login(driver, os.environ["LOGIN_URL"])
    # the idp bounces through a few redirects before the d2l session cookie exists,
    # so navigating on too early lands us back at the login form
    WebDriverWait(driver, TIMEOUT).until(EC.url_contains("/d2l/"))

    course_id = os.environ["COURSE_ID"]
    driver.get(os.environ["CONTENT_URL"].format(COURSE_ID=course_id))
    toc = table_of_contents(driver, course_id)
    into = DOWNLOAD_DIR / course_id
    place(toc, into)
    save_topics(driver, course_id, toc)
    write_manifest(toc, into)
    print(render(toc))


if __name__ == "__main__":
    main()
