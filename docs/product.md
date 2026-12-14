# Automated Testing Framework

Automated Testing Framework (ATF) is a Windows desktop app for automating tests against web apps and Windows desktop software. You open one library at a time. That library is a folder of JSON and Markdown on disk. The files are the records.

ATF is a desktop-only testing suite with Tests, Flows, Workforce, Wiki, AI, Skills, and Settings. Jarvis is not a screen. Legacy code for unrelated modules may still exist in the repository; it is not part of the product.

## What a person can do

- Create or open a library, and rename it or point at a folder that moved. Library Manager lists only libraries on this computer (and paired home-server libraries). It does not ship fictional demo organisations.
- Define **Test Targets**, **Test Cases** (HTTP API, Playwright, Vitest, CLI, Visual Flows, NX `.scr` / RPC with data rows, Computer Use, Manual), and **Test Suites** in **Tests (`/tests`)**, inspect runs, export JUnit/Markdown, quarantine flaky cases, and inspect Windows controls with the **UIA Element Spy** (**Assert** for checkpoints).
- Build and run visual test graphs in **Flows (`/flows`)** with Record UIA, UIA checkpoints, subflows, NX framing checks, a drawing matrix, viewport pick, Visual Diff, Accessibility Audit, Perf Budget, and Playwright TypeScript export. **Load NX examples** and **NX framing showcase** draft the NX workflows. IntelliCAD behaviour is **not trialled**.
- Run deterministic regression suites headlessly in CI via `scripts/atf-run.ts` with zero LLM calls. `npm run self-check` launches that runner and checks the exit code, JUnit file, and evidence from outside ATF. The repair loop and the coverage loop are described in [Self-test and improvement loop](self-test-loop.md).
- Staff and talk to the workforce: Test Lead in Management, Software Engineer and QA Engineer in Engineering, and Scripted Tester, Computer Use Operator, and Product Librarian on the Test Desk. The Test Lead supervises everyone.
- Let JEV choose the model for a pass. The home provider is LM Studio. A harder pass can use a stronger model. That choice does not start Computer Use.
- Fill the software wiki (overview, user manual, UI map) and optional category packs.
- Approve or stop a Computer Use session. Nothing clicks, types, or launches Playwright until you approve.

## How coverage is meant to split

Per-push CI suites target **100% deterministic execution** (zero model calls, no silent LLM retries on failed assertions). The **80/15/5** split is the planning estimate for overall QA effort:

| Share | Tier | Engine | Cost |
|------|------|--------|------|
| ~80% | Algorithmic | Playwright, HTTP API, CLI, UIA, or NX `.scr` scripts, no model while the suite runs | ~0 tokens |
| ~15% | Basic computer use | Supervised Computer Use with LM Studio | local GPU; still human-approved |
| ~5% | Advanced computer use | Supervised Computer Use with a frontier model | paid tokens; still human-approved, with a cost warning |

## What this cut does not include

- Jarvis, an owner dialog, or a voice button in the top bar. Talk to people on Workforce. An old `/jarvis` address opens Workforce.
- An Android phone shell, Tailscale home server, or `/#/phone` UI as a supported ATF feature.
- A marketing, news, channel, journal, or IP-catalogue product. The AI tab does not list posting destinations such as Buffer, Bluesky, LinkedIn, X, YouTube, or Spotify.
- A Quality Assurance department or a QA Lead. The QA Engineer sits in Engineering and does not merge unless Approve engineering QA has been granted.
- Computer Use that starts by itself.
