# Getting started — Automated Testing Framework

1. `cd F:\Sites\ATF` then `npm install`.
2. `npx playwright install chromium` (browser Computer Use).
3. Start LM Studio’s local server at `http://127.0.0.1:1234/v1` if you want zero-token chat / basic Computer Use.
4. `npm run supervisor` (or `npm run dev`).
5. Create or open a library from Settings → Library Manager. There are no shipped demo organisations. A new library seeds Management (Test Lead), Engineering (Software Engineer and QA Engineer), Test Desk (Scripted Tester, Computer Use Operator, Product Librarian), and a software wiki. All roles default to the installed GitHub Copilot CLI; the Test Lead supervises the workforce and uses the account default, while other roles use Copilot-constrained Model Router. Install the `copilot` CLI and run `copilot login` before dispatch. Explicit non-Copilot provider pins are preserved when an older library opens.
6. Open **Wiki** and fill `software/overview.md`, `software/user-manual.md`, and `software/ui-map.md`. Copy a pack under `categories/` when the product is CAD, a video editor, a web app, or a desktop app.
7. Open **Tests** to define targets, cases, and suites (NX cases can use a CSV of drawings; a new library already contains NX examples), or **Flows** to draw a workflow, **Record UIA**, **Load NX examples**, or load **NX framing showcase**. Run a model-free suite with `node --import tsx scripts/atf-run.ts --library <path>`. `--flow <id> --row <n>` is an **NX command sweep**, not a full desktop replay. `npm run self-check` checks a candidate of ATF from outside the runner. IntelliCAD behaviour is **not trialled**. The day-one NX tester audit is `docs/specs/nx-launch-checklist.md`.
8. In **Tests → Cases**, choose **New Test Case**, fill in the dialog and select **Create Case**. Use **Edit** on a row to change it.
   Alternatively, send the Test Lead `Add a test for C:\Apps\Viewer.exe` in Agent mode. Test Desk writes the draft in **Tests → Cases**. This does not run the test. Engineering is used only if Test Desk cannot perform it.
9. Open **AI** to confirm the LM Studio connection, then **Workforce** to assign work that still needs a person or a model. Agents may create, update, move, and remove wiki pages.
10. When a Computer Use session is requested, **Approve** on the live banner. Sessions never auto-start. Per-push CI stays 100% deterministic (zero LLM calls).
