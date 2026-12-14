# Automated Testing Framework (ATF)

Independent Windows desktop app for hooking **web apps**, **APIs**, and **Windows desktop software** and automating tests with deterministic scripts, visual test flows, Windows UI Automation (UIA), and HITL-gated Computer Use.

Open `F:\Sites\ATF` to develop and run the app.

## What ships in this cut

- **Tests (`/tests`)** — first-class Test Targets (with health probes), Test Cases (HTTP API, Playwright, Vitest, CLI, Visual Flow, ENDUROCADD NX `.scr` / RPC, Computer Use HITL, Manual), Test Suites, live Runs & Reports (JUnit XML, Markdown PR summaries), Flake Quarantine, Visual Baselines, and Windows UIA Element Spy + Object Repository with reviewed self-healing
- **Flows (`/flows`)** — native visual test flow studio (`@xyflow/react`) with HTTP, Browser, CLI, Windows UIA, NX Command, Visual Diff, Accessibility Audit, Perf Budget, Branch, Assertion, Computer Use (HITL), and optional Flowise/Webhook bridge nodes, plus Playwright TypeScript export
- **Headless CI CLI (`scripts/atf-run.ts`)** — model-free deterministic runner for per-push CI with disposable fixture isolation, failure classification, JUnit XML, and Markdown PR summaries
- **Workforce** — Management (Test Lead), Engineering (Software Engineer, QA Engineer), Test Desk (Scripted Tester, Computer Use Operator, Product Librarian), assignments, chat, dispatch; can CRUD the wiki (software manuals, UI maps, category packs)
- **Wiki** — knowledge vault for the software under test (`software/`) plus optional genre packs (`categories/cad`, `video-editor`, `web-app`, `desktop-app`)
- **Skills** — skill bank
- **AI** — providers, Model Intelligence & routing, LM Studio, Computer Use slot
- **Settings** — library, branding, web access
- **Computer Use** — Playwright browser QA + native Windows driver, **always HITL-gated** (Approve / Emergency Stop banner)

Per-push CI regression suites target **100% deterministic execution** (zero LLM calls, zero silent model fallback on failed assertions). The **80/15/5** split is the planning estimate for overall QA effort:

| Share | Tier | Engine | Cost |
|------|------|--------|------|
| ~80% | Algorithmic | Playwright / HTTP / CLI / UIA / NX `.scr`, no LLM | ~0 tokens |
| ~15% | Basic computer use | Supervised Computer Use + **LM Studio** | local GPU; HITL required |
| ~5% | Advanced computer use | Supervised Computer Use + frontier model | paid tokens; HITL + cost warning |

## Run

Requires Node 20+.

```powershell
cd F:\Sites\ATF
npm install
npx playwright install chromium
npm run supervisor
```

Or `npm run dev` for electron-vite without the supervisor.

Create or open a **library** (JSON folder on disk) in Settings → Library Manager. There is no Demo libraries catalogue. New libraries seed a Test Desk: Test Lead, Scripted Tester, Computer Use Operator, and Product Librarian. Most checks are scripts and run with no model. Computer Use stays human-approved, and JEV chooses the model for each pass so a hard case can use a stronger model without making that the default. The wiki starts with `software/` stubs (overview, user manual, UI map) plus category packs. Fill those pages so agents know the product before Computer Use.

App settings live in `%APPDATA%\automated-testing-framework`.

## LM Studio (cheap / local)

1. Install [LM Studio](https://lmstudio.ai) and start the local server on `http://127.0.0.1:1234/v1`.
2. Load a chat-capable model.
3. In ATF open **AI → Providers & API Keys**. The default connection is **LM Studio** (`lm_studio`, no API key).
4. Discover models, then enable **local-first** routing on **Models & Routing**.

Frontier providers (OpenAI, Gemini, OpenRouter) stay optional for the rare 5% tier. Computer Use **never** starts until you click **Approve** on the live banner.

## Computer Use safety

Sessions start in `pending_approval`. Playwright Chromium is not launched and Windows input is not injected until you approve. Emergency Stop is on the same banner. Forbidden OS hotkeys and URL allowlists (loopback for browser QA) still apply.

## Scripts

| Script | Purpose |
|--------|---------|
| `npm run supervisor` | Dev desktop with restart helper |
| `npm run dev` | electron-vite only |
| `npm run build` | Production desktop bundle |
| `npm run typecheck` | Domain + desktop TypeScript |
| `npm run check` | `docs:support:check` then typecheck |
| `npm run test` | Computer Use + nav smoke |
| `npm run docs:support` | Rebuild `AI-SUPPORT.md` from `docs/` |
| `npm run docs:support:check` | Fail if `AI-SUPPORT.md` drifted from `docs/` |

Internal workspace packages still use `@mmg/*` names in this cut (thousands of imports). Product identity is ATF.

## Need help? Ask an AI assistant

Download [AI-SUPPORT.md](./AI-SUPPORT.md) and give it to an assistant. It describes this desktop app, the Test Desk, JEV, and Computer Use. Rebuild it with `npm run docs:support` after a documentation change. Do not edit the generated file by hand.

The day-one NX tester audit is [docs/specs/nx-launch-checklist.md](./docs/specs/nx-launch-checklist.md). GitHub Copilot can read that file.
