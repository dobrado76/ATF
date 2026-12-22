# Troubleshooting — Automated Testing Framework

## The Test Lead accepted a case but nothing started

For an accepted assignment, choose **Dispatch** in the lead’s thread or the Test Desk assignment row. The case belongs to Test Desk, not Engineering. If the target is missing, add it in **Tests → Targets** and retry. If Test Desk cannot author the case, an **Enable Test Desk** assignment appears for the Software Engineer — Dispatch that only when you want a capability change. For a new request, use Agent mode and give a full executable path or the unique name of an existing web or desktop target. Check **Tests → Cases** with filters cleared. A draft is not a passed run.

## The self-check failed

The account of the probes, the repair loop, and the coverage loop is [Self-test and improvement loop](self-test-loop.md). `npm run self-check` disagreed with what ATF reported. Read the FAIL lines. The disposable library path is printed and kept. A repair task for the Software Engineer is under `tasks/` in that library, status **founder review**. It has not changed product code. A planted failure that ATF reported correctly is a pass of the self-check and does not open a task. In a library you use for ordinary runs, each distinct failure is an investigation task. A repeat updates that task instead of opening another one.

## Complete refuses a repair

Workforce **Complete** on a repair says the repair stays open until the case passes on the merge commit, with the same case revision, fixture, and data row recorded on the reproduction. A pass of an older build does not close it. Run the case on that commit and save the run. A passing run can still be blocked by the usual software check until test and diff evidence are on the assignment. Completing the repair closes the linked investigation.

## No library open

The shell asked for entities, coverage, findings, or tasks before a library was open. Closed-library reads return an empty list. Mutations still require an open library. Open or create one in Settings → Library Manager. If the main process was started before that fix, restart the desktop app once so the main bundle matches the source.

## The window is blank in a browser at localhost:5173

That address is the Electron renderer. It expects the preload from the desktop app. Use `npm run supervisor` or `npm run dev` and the Electron window. Do not treat the bare Vite page as the product.

## LM Studio is selected and chat does nothing

Confirm the local server is running at `http://127.0.0.1:1234/v1` and that a chat model is loaded. Then discover models under **AI**. A role with no reachable model does not silently pick another provider.

## Computer Use never starts

That is the default. The session stays on `pending_approval` until you click **Approve**. If you expected a scripted Playwright run, assign that to the Scripted Tester. Scripted runs are not Computer Use and do not wait on the banner.

## Approve is clicked and the browser does not open

Install Chromium for Playwright: `npx playwright install chromium`. Browser QA is loopback-only. A public URL outside that allowlist is refused.

## The org chart is still one Test Desk, or still shows Quality Assurance

Open the library again. ATF puts the Test Lead in **Management**, adds **Engineering** (Software Engineer and QA Engineer) when those seats are missing, and makes every other employee report to the Test Lead. A leftover Quality Assurance department is not removed. New libraries seed Management, Engineering, and Test Desk. All unpinned or legacy Cursor employees migrate to GitHub Copilot; the Test Lead reads **GitHub Copilot · auto** and other defaults read **GitHub Copilot · JEV**. Explicit LM Studio and other provider pins remain unchanged.

## Sidebar groups are still visible

Restart the Electron app after pulling the flat sidebar. The list is Tests, Flows, Workforce, Wiki, AI, Skills. Settings stays in the top bar. Jarvis is not in that list. An old `/jarvis` address opens Workforce.

## CLI skipped my visual flow or Windows UIA case

`scripts/atf-run.ts` is model-free. A `flow`, `computer_use`, or manual **case** is skipped in the standard case runner, so the run is an error and exits 2 even if other selected cases passed. Review the saved results and run the required validation in an appropriate desktop workflow rather than ignoring the exit code. `--flow <id> --row <n>` is a separate **NX command sweep**: it does not execute the full graph, a skipped, blocked, or errored NX node fails the row, and requested `--junit` or `--markdown` files are written. If the CLI exits 2 with "No test was run", check the arguments: unknown options, empty values (such as `--suite ""`), and conflicting selectors are rejected. Run UIA and viewport clicks from **Flows**. A viewport click needs `nxRpcUrl` so ATF can read the selection after the click. Projection-only steps say the selection was not queried.

## Drawing fixture missing before launch

The NX step failed with `fixture_error` and the message says the drawing was missing before launch. Put the DWG under `<library>/testing/fixtures/` at the path on the node (for example `drawings/TwoStorey_OffsetGrid.dwg` or `legacy/legacy-floor.dwg`). The seeded files are placeholders. NX was not started. A licence or modal failure still happens only after the process starts. ATF does not probe a Sentinel dongle.

## NX_SET_SNAP, NX_UNDO, or NX_IMPORT failed

The step says the host has no such command, or “the snap was not applied.” That is a real failure. ATF does not pretend the snap, undo, or import happened. A hung command is retried once; the result says **retry 1 of 1**, then it stops.

## The run does not show the failed drawing

Open the case on the run. The rerun command is on that case. Artifact links open files copied under `testing/runs/<runId>/artifacts/`. A blocked modal also stores a PNG beside the flow step. Approve as golden copies a CSV over the golden file and records who approved it on the run.

## Copy Playwright or Promote Trace shows `prompt() is not supported`

That was the browser prompt, which this desktop window does not provide. Copy Playwright writes the spec through the desktop clipboard. Promote Trace and Record UIA open a box in the window. Restart the app if the console still shows that error.

## Record UIA captured nothing

Keep the NX / desktop window focused for the whole countdown. ATF samples the focused UIA element; clicking back into ATF records ATF instead. Review the draft flow locators before promoting.

## There is no Record button for Windows

Use **Flows → Record UIA** (focus polling) or **Tests → Objects / UIA → Assert**. Promote Trace still compiles pasted Computer Use JSON.

## Library Manager still shows Demo libraries

That catalogue was removed. Restart the desktop app so the renderer matches this source. Emberforge, Meridian, and Watershed are not ATF samples.

## A doc still describes phone, marketing, or an IP library

ATF docs live in `README.md`, `docs/`, `AI-SUPPORT.md`, `CHANGELOG.md`, and `scripts/mcc-wiki/`. Rebuild the knowledge base with `npm run docs:support` after editing a support source. Do not paste stale generated text back.
