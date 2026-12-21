# GitHub Copilot instructions for ATF

## Project

ATF is a Windows desktop QA application built with Electron, electron-vite, React, and TypeScript. The repository is an npm workspace; internal packages use `@mmg/*` names. Use Node.js 20 or newer.

## Build and run

- Install dependencies with `npm install`.
- Run the app with `npm run supervisor` (Electron dev server with restart helper), or `npm run dev` (electron-vite only).
- Validate TypeScript with `npm run typecheck` and the generated support docs with `npm run docs:support:check`.
- Run focused tests with `npx vitest run <test-file>`; `npm run test:unit` runs the unit suite.
- Do not claim the app was launched or a check passed unless it was actually run.

## Change guidance

- Keep changes focused and follow existing TypeScript, React, and test conventions. Prefer existing libraries and workspace patterns.
- Add or update tests for behavior changes. Run the narrowest relevant tests, then `npm run typecheck` or `npm run check` when appropriate.
- For user-visible behavior changes, update the relevant source documentation in `docs/` in the same change. Rebuild `AI-SUPPORT.md` with `npm run docs:support`; never edit the generated bundle by hand. Do not copy plans or specs into user support docs as shipped features.
- App preferences are stored under `%APPDATA%\\automated-testing-framework`; library data belongs to the open library. Do not include real settings, credentials, or API keys in code, tests, or documentation.
- Computer Use must remain human-in-the-loop: do not bypass approval, emergency stop, URL allowlists, or other safety gates.

## Repository map

- `apps/desktop/` — Electron main process, renderer, and desktop UI.
- `packages/domain/` — domain logic and most domain tests.
- `packages/schemas/` — shared schemas.
- `docs/` — product and support documentation.
- `scripts/` — development, checks, and documentation tooling.
