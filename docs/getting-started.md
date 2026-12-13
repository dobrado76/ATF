# Getting started — Automated Testing Framework

1. `cd F:\Sites\ATF` then `npm install`.
2. `npx playwright install chromium` (browser Computer Use).
3. Start LM Studio’s local server at `http://127.0.0.1:1234/v1` if you want zero-token chat / basic Computer Use.
4. `npm run supervisor` (or `npm run dev`).
5. Create or open a library from Settings → Library Manager. There are no shipped demo organisations. A Test Desk (Test Lead, Scripted Tester, Computer Use Operator, Product Librarian) and a software wiki are seeded. JEV chooses the model per pass.
6. Open **Wiki** and fill `software/overview.md`, `software/user-manual.md`, and `software/ui-map.md`. Copy a pack under `categories/` when the product is CAD, a video editor, a web app, or a desktop app.
7. Open **Tests** to define targets, cases, and suites (NX cases can use a CSV of drawings), or **Flows** to draw a workflow, **Record UIA**, or load **NX framing showcase**. Run a model-free suite with `node --import tsx scripts/atf-run.ts --library <path>`. Add `--flow <id> --row <n>` to rerun one drawing row’s NX checks.
8. Open **AI** to confirm the LM Studio connection, then **Workforce** to assign work that still needs a person or a model. Agents may create, update, move, and remove wiki pages.
9. When a Computer Use session is requested, **Approve** on the live banner. Sessions never auto-start. Per-push CI stays 100% deterministic (zero LLM calls).
