# Repository instructions for AI agents

## Runtime and commands

- Use Node.js 24 LTS for scripts and command-line automation.
- Use npm/npx for Node tooling. Do not introduce Python dependencies.
- Run commands from the repository root.
- Reuse existing dependencies, package scripts, and lockfiles.
- Check Node.js 24 compatibility before adding or upgrading tooling.

## Serving the tests

Run the test pages over HTTP, not through `file://` URLs. From the repository root:

```sh
npx --yes http-server@14.1.1 . -a 127.0.0.1 -p 5501 -c-1
```

- `.` serves the repository root; `-a 127.0.0.1` keeps it local.
- `-c-1` disables HTTP caching so edited JS and CSS are reloaded.
- This replaces `tests/serve.py`; use Node.js, not Python.
- Wait until the server responds before starting browser tests.
- If port 5501 is occupied, identify the existing server before reusing it.
  Do not stop unrelated processes.
- Stop the server after testing if you started it.

## Required browser tests

Use Playwright to run both pages:

1. http://127.0.0.1:5501/tests/test-runner.html
2. http://127.0.0.1:5501/tests/test-runner-ui.html

Reuse existing Playwright tooling. If dependencies are missing, install a
pinned version compatible with Node.js 24 and its matching browser binaries.
Do not install an unpinned latest version.

Use a fresh browser context for each page. Inspect the harness to determine
whether tests start automatically or need interaction, and run the full suite,
not an accidentally filtered subset.

## Run lifecycle

Both pages report progress on `document.body.dataset`:

- When a run starts, `runStatus` is set to `'running'` and the previous
  `runReport` is cleared.
- After all selected tests and cleanup hooks finish, the JSON report is
  published to `runReport`, and then `runStatus` is set to `'complete'`.
- Report shape:
  `{ total: 2, passed: 1, failed: 1, failingTests: ['My Feature > should work'] }`

Never trust a `complete` status or report left over from an earlier run.

For a UI-triggered run, clear the old state before starting the tests:

```js
await page.evaluate(() => {
  delete document.body.dataset.runStatus;
  delete document.body.dataset.runReport;
});

// Trigger the full test run through the page's UI here.
```

For pages that run automatically on load, use a fresh page/context and navigate
to the page before waiting. Do not clear the state after navigation if doing so
could interfere with the automatic run.

Wait for completion, then read the report:

```js
await page.waitForFunction(
  () => document.body?.dataset.runStatus === 'complete',
  undefined,
  { timeout: 120_000 }
);

const report = await page.evaluate(() =>
  JSON.parse(document.body.dataset.runReport)
);
```

## Pass criteria and failure handling

A page passes only when its report:

- Exists and is valid JSON with `total`, `passed`, `failed`, and `failingTests`.
- Has nonnegative integer counts, `total > 0`, and `passed + failed === total`.
- Has `failed === 0`, `passed === total`, and an empty `failingTests` array.

Treat timeouts, missing or malformed reports, and zero executed tests as failures.
Capture uncaught page errors and failed resource loads, and investigate
unexpected ones. Navigation success, HTTP 200, screenshots, or fixed delays
are never evidence that tests passed.

An automated runner must exit nonzero if either page fails or cannot be
verified.

## Making changes and reporting results

- Keep changes focused and preserve unrelated work.
- Run both test pages after changes affecting application behavior.
- Do not weaken assertions or change expected results merely to pass.
- Report each page's `total`, `passed`, and `failed` counts, and list
  `failingTests`.
- Clearly state when tests could not run; never claim an unverified pass.