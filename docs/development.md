# Development — Automated Testing Framework

Requires Node 20+.

```powershell
cd F:\Sites\ATF
npm install
npx playwright install chromium
npm run supervisor
```

`npm run dev` starts electron-vite without the supervisor. `npm run typecheck` checks schemas, the domain project, and the desktop app. `npm run test` checks that every test file is collected and that every skip is listed in `tests/quarantine.json`, then runs the whole Vitest suite. The gate parses chained Vitest and Playwright modifiers; each quarantine entry names the environment variable or platform that enables it, for example `JOURNAL_R2_LIVE=1`. `npm run verify` runs the support-doc check, typecheck, lint, tests and build, which is the same gate CI runs on every push and pull request to `main`.

The renderer hot-reloads. Domain and main-process changes often need a restart before the Electron main bundle matches the source. User data for development is `%APPDATA%\automated-testing-framework`.

## Documentation

Support pages live in `docs/`. `AI-SUPPORT.md` is generated. The self-test and the two improvement loops are [Self-test and improvement loop](self-test-loop.md).

```powershell
npm run docs:support
npm run docs:support:check
```

Edit the source file, including `docs/FAQ.md` when the behaviour is something a person would ask, then rebuild. Do not hand-edit `AI-SUPPORT.md`. The always-on Cursor rule `.cursor/rules/support-docs.mdc` requires those source edits in the same change as the product change. `npm run check` includes `docs:support:check`.

The library product map is `scripts/mcc-wiki/*.md`. Those pages describe ATF and are copied into a library vault as `projects/ATF/` by the architecture fill scripts.

## Layout

| Path | What it is |
|------|------------|
| `apps/desktop` | Electron main, preload, renderer |
| `packages/domain` | Library, workforce, wiki, testing suite, Computer Use rules |
| `packages/schemas` | JSON Schema for records |
| `docs/` | Support sources |
| `scripts/mcc-wiki/` | In-library product map |

Do not add Express, Next.js, Docker, or SQLite-as-canonical for this cut. AI output that would change canonical records stays a proposal until a person applies it. Computer Use stays human-approved even when a proposal is accepted.
