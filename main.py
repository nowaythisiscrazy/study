import os

from dotenv import load_dotenv
from mintotp import totp
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.remote.webdriver import WebDriver
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

TIMEOUT = 30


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


def main():
    load_dotenv()

    driver = webdriver.Chrome()
    try:
        login(driver, os.environ["LOGIN_URL"])
        print(f"logged in, now at {driver.current_url}")
    finally:
        driver.quit()


if __name__ == "__main__":
    main()
