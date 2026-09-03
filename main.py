import os
import re
from dataclasses import dataclass
from datetime import datetime

from dotenv import load_dotenv
from mintotp import totp
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.remote.webdriver import WebDriver
from selenium.webdriver.remote.webelement import WebElement
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

TIMEOUT = 30
QUIZ_TABLE_ID = "z_b"
DATE_RE = re.compile(r"[A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}\s+\d{1,2}:\d{2}\s+[AP]M")
DATE_FORMAT = "%b %d, %Y %I:%M %p"


@dataclass
class Quiz:
    name: str
    # the last timestamp the row carries: its due date, or the close of its availability window
    date: datetime
    link: WebElement


def login(driver: WebDriver, url: str) -> None:
    """Sign in at `url` with the credentials in the environment, answering the TOTP prompt."""
    wait = WebDriverWait(driver, TIMEOUT)
    driver.get(url)

    wait.until(EC.element_to_be_clickable((By.ID, "username"))).send_keys(os.environ["USERNAME"])
    wait.until(EC.element_to_be_clickable((By.ID, "password"))).send_keys(
        os.environ["PASSWORD"], Keys.ENTER
    )

    # the token field only shows up once the credentials go through
    token = wait.until(EC.element_to_be_clickable((By.ID, "token")))
    token.send_keys(totp(os.environ["TOTP_KEY"]), Keys.ENTER)
    # tearing the browser down mid-submit would abort the login, so wait for the page to turn over
    wait.until(EC.staleness_of(token))


def latest_quiz(driver: WebDriver, marker: str) -> Quiz | None:
    """The newest dated quiz on the quiz list whose title contains `marker`."""
    table = WebDriverWait(driver, TIMEOUT).until(
        EC.presence_of_element_located((By.ID, QUIZ_TABLE_ID))
    )

    latest = None
    for row in table.find_elements(By.CSS_SELECTOR, "tbody > tr"):
        # the header row carries no link
        links = row.find_elements(By.CSS_SELECTOR, "a.d2l-link")
        if not links or marker not in links[0].text:
            continue

        # a quiz listed without dates gives us nothing to rank it by
        dates = [
            datetime.strptime(" ".join(d.split()), DATE_FORMAT) for d in DATE_RE.findall(row.text)
        ]
        if not dates:
            continue

        quiz = Quiz(links[0].text, max(dates), links[0])
        if latest is None or quiz.date > latest.date:
            latest = quiz

    return latest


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

    driver.get(os.environ["QUIZZES_URL"].format(COURSE_ID=os.environ["COURSE_ID"]))
    marker = os.environ["TITLE_MARKER"]
    quiz = latest_quiz(driver, marker)
    print(f"{quiz.name} @ {quiz.date}" if quiz else f"no dated quiz matching {marker!r}")


if __name__ == "__main__":
    main()
