# Troubleshooting — Automated Testing Framework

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

## The org chart still shows Quality Assurance

That was the previous seed. New libraries get a Test Desk. An existing library keeps `workforce/organization.json` until that file is updated. The chart label for JEV is **Lm Studio · JEV**, not a hard-coded model id.

## Sidebar groups are still visible

Restart the Electron app after pulling the flat sidebar. The list is Tests, Flows, Workforce, Jarvis, Wiki, AI, Skills. Settings stays in the top bar.

## CLI skipped my visual flow or Windows UIA case

`scripts/atf-run.ts` is model-free. A `flow` or `computer_use` **case** is skipped. To rerun the engineering half of a flow, use `--flow <id> --row <n>`. That path runs NX command nodes only. UIA, viewport clicks, and Computer Use still run from **Flows** in the desktop app.

## Record UIA captured nothing

Keep the NX / desktop window focused for the whole countdown. ATF samples the focused UIA element; clicking back into ATF records ATF instead. Review the draft flow locators before promoting.

## There is no Record button for Windows

Use **Flows → Record UIA** (focus polling) or **Tests → Objects / UIA → Assert**. Promote Trace still compiles pasted Computer Use JSON.

## Library Manager still shows Demo libraries

That catalogue was removed. Restart the desktop app so the renderer matches this source. Emberforge, Meridian, and Watershed are not ATF samples.

## A doc still describes phone, marketing, or an IP library

ATF docs live in `README.md`, `docs/`, `AI-SUPPORT.md`, `CHANGELOG.md`, and `scripts/mcc-wiki/`. Rebuild the knowledge base with `npm run docs:support` after editing a support source. Do not paste stale generated text back.
