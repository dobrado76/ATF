# Configuration — Automated Testing Framework

## App settings

Desktop settings are stored under `%APPDATA%\automated-testing-framework`. That folder is separate from your library folder. Uninstalling the app does not delete a library folder.

## Library

Workforce smoke-test drafts are written by Test Desk into the open library’s `testing/cases` folder. A Windows executable path reuses a matching desktop target or adds one under `testing/targets`. Check the path before running: authoring does not check whether the executable is installed. Engineering work is a separate assignment created only when Test Desk cannot perform the test.

The library root is chosen in Settings → Library Manager. The folder must be the one that contains `mmg.json` after it has been created. **Update location** records a path you already moved. It does not rewrite the files inside. Library Manager does not install fictional demo organisations.

Organisation for a new library is written to `workforce/organization.json`. The running app applies that file onto the chart and aligns an older file: Test Lead in Management, Software Engineer and QA Engineer in Engineering, and every other employee reporting to the Test Lead. Employees are virtual. Every role defaults to `preferredProviderId` `copilot`; the Test Lead has no pinned model and the other roles use `modelSelection` `router` within Copilot. An explicit LM Studio, OpenAI-compatible, or other provider pin is retained during normal alignment. If the Copilot CLI is missing or login fails, dispatch stops with a blocker instead of choosing another provider.

## LM Studio

1. Install LM Studio and start its local server at `http://127.0.0.1:1234/v1`.
2. Load a chat-capable model.
3. In ATF open **AI → Providers & API Keys** and confirm **LM Studio** (`lm_studio`). No API key is required for that connection.
4. Discover models, then enable **local-first** routing under **Models & Routing**.

If the local server is stopped, chat and basic Computer Use have nothing local to call. That does not silently switch every role onto a paid provider.

## Frontier models

OpenAI, Gemini, and OpenRouter are optional. Add a key only when you want JEV to be able to pick a stronger model for a hard pass. A key in settings is not permission to start Computer Use, and it is not permission to commit the key into the repository or the library tree.

## Computer Use

Browser automation uses Playwright Chromium, installed with `npx playwright install chromium`. Native desktop automation is a separate driver and stays behind the same Approve banner. URL allowlists for browser QA are loopback. Do not widen them in order to test an arbitrary public site from this cut.

## Headless CI

From the repo: `node --import tsx scripts/atf-run.ts --library <path>`. Optional `--suite`, `--case`, `--tag`, `--flow <id> --row <index>`, `--junit`, and `--markdown`. Standard case runs can write the requested JUnit and Markdown files. `--flow` is a separate **NX command sweep**: it runs NX command nodes only, not the flow graph, and writes requested `--junit` and `--markdown` files. A skipped, blocked, or errored NX node fails the row. A green sweep is not evidence that UIA, viewport picks, branches, or subflows ran. Options accept `--name value` or `--name=value`. An unknown option, a missing or empty value, `--row` without `--flow`, or `--suite` or `--flow` combined with other selectors exits 2 and runs nothing. Library fixtures live under `<library>/testing/fixtures/`. An actual viewport pick reads selection from the target’s NX JSON-RPC URL (`nx.getSelection`).

NX JSON-RPC accepts only HTTP or HTTPS URLs with the literal host `127.0.0.1` or `[::1]`. Hostnames (including `localhost`), credentials, alternate IP encodings and redirects are rejected; there is no remote-host allowlist.

**CI compatibility change:** standard case runs exit 0 only when at least one selected case passed and all selected cases passed. Empty selections or any skipped/blocked selected cases now exit 2; product failures exit 1 unless an error or incomplete validation also occurred. Skips remain visible in JUnit alongside a synthetic run-level error. All selected cases are required; split manual/HITL cases into an appropriate workflow rather than suppressing exit 2. The CLI rejects suite job matrices, suite flow references, and `--suite` combined with `--case`, `--tag`, or `--flow`; desktop case runs also reject suite flow references. Existing saved results are not migrated. See [execution contract](engineering/EXECUTION_CONTRACT.md) for scope and limitations, including manual-result review.

A suite whose purpose is **sweep** can be run on an external CI schedule; ATF does not schedule it. A completed **release** suite writes a JSON note and JUnit file under `testing/releases/` even when the run did not pass. These are evidence records, not release approval. A later manual-result edit does not refresh them.

The two loops are described in [Self-test and improvement loop](self-test-loop.md). `npm run self-check` builds a disposable library, runs a small set of cases through `scripts/atf-run.ts`, and decides from the process exit code, the JUnit file, and the files under `testing/runs`. Put that command on the same CI schedule. It does not call a model. Saving a run also writes the failure tasks into that library. `node --import tsx scripts/atf-self-check.ts --review-library <path>` reads recent runs and refreshes those tasks, including coverage gaps for workflows the suite does not prove. Planted self-check cases are skipped. There is no in-app scheduler. `--proposal-library <path>` copies a self-check disagreement into that library as a repair task and adds the Software Engineer role if the desk does not have one. The repair waits in **founder review**. The script does not dispatch and does not merge. Workforce Dispatch on that repair queues one GitHub Copilot job.

## What is not configured here

There is no phone home address, Tailscale port, Buffer connection, or mailing-list setting in the ATF desktop cut. Do not document those as ATF settings.
