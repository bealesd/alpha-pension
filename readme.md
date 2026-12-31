# Alpha Civil Service Pension Calculator

## Overview

This project is a **pension calculator for the Alpha Civil Service pension scheme**. It allows users to estimate their pension based on salary progression, contributions, and additional pension purchases over time.

The tool is designed to provide a simple and flexible way to model pension outcomes, including early retirement scenarios and varying retirement ages.

---

## Features

* Calculate pension based on **annual salary**
* Support for **added pension contributions** (monthly or yearly)
* Configurable **retirement age**
* Ability to model **early retirement impacts**
* Clear breakdown of projected pension values over time

---

## How It Works

The calculator uses:

* Your **salary inputs**
* Your **contribution assumptions**
* Any **added pension contributions**
* Your **target retirement age**

It then projects your pension value based on Alpha scheme principles and provides an estimate of your expected pension at retirement.

---

## Disclaimer

This tool is intended for **informational and illustrative purposes only**.

It is **not financial advice** and should not be relied upon for making financial decisions. Always consult official Civil Service pension documentation or a qualified advisor for accurate guidance.

---

## License & Usage

### Personal Use

This project is:

* **Not for profit**
* Free to use, modify, and share for personal or non-commercial purposes

### Commercial Use

You are allowed to:

* Modify this code
* Use it in commercial products or services

**However:**

* If you generate revenue from a modified version of this project, you must provide **50% royalty** to the original author.

By using or modifying this code for commercial purposes, you agree to this condition.

---

## Running Locally

This needs Node.js 24 and npm. Install the project dependencies once:

```bash
npm ci
```

Start the local website server:

```bash
npm run serve
```

Then open `http://127.0.0.1:5501/`. Stop the server with `Ctrl+C`.

## Running the Tests

`npm run test:browser` also runs `npm run check:data-provenance`, which verifies that every JavaScript data module has source metadata. CI runs both checks on pull requests and pushes to `main`.

The tests run in the browser using [js-test](https://github.com/bealesd/js-test). There are two suites:

* **Unit tests** (`tests/test-runner.html`): calculation logic in `scripts/`.
* **UI tests** (`tests/test-runner-ui.html`): the historic salary tool, driven through its page.

### In the browser

Serve the repository over HTTP, not `file://`, with caching disabled so stale scripts and styles aren't used:

```bash
npm ci
npm run serve
```

Then open `http://127.0.0.1:5501/tests/test-runner.html` or `http://127.0.0.1:5501/tests/test-runner-ui.html`. Run one test page at a time in a single tab, because the UI tests share `localStorage` with the app under test.

### From the command line

This needs Node.js 24 and npm. Install the dependencies once, then run both suites:

```bash
npm ci
npx playwright install --with-deps chromium
npm run test:browser
```

`npm run test:browser` starts its own server on a free port, runs both suites headlessly with `js-test-browser`, and exits with:

* `0`: all tests passed
* `1`: one or more tests failed, or no tests ran
* `2`: setup, navigation, timeout or browser error

CI runs the same command on every pull request and on pushes to `main` (see `.github/workflows/tests.yml`).

## Contributing

Contributions are welcome. Feel free to:

* Raise issues
* Suggest improvements
* Submit pull requests

---

## Future Improvements

Potential enhancements include:

* Exporting results

---

## Author

Created as a practical tool to better understand Civil Service Alpha pensions and how different factors impact retirement outcomes.
