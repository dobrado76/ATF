# Contributing

Thank you for considering a contribution to **Automated Testing Framework**.

This repository is licensed under **[CC BY-NC-SA 4.0](./LICENSE)**. By contributing, you agree that your contributions are licensed under the same terms (non-commercial, share-alike, with attribution).

## Ways to help

- **Bug reports** — clear repro steps, OS, app version, and whether a library was open
- **Documentation** — fixes in `README.md`, `docs/`, and `scripts/mcc-wiki/`. Rebuild `AI-SUPPORT.md` with `npm run docs:support` when a support source changes
- **Code** — focused changes against a clear problem in this desktop cut

## Before you start

1. Read [`README.md`](./README.md) and [`docs/product.md`](./docs/product.md).
2. For behaviour, prefer the live desktop shell and [`docs/user-guide.md`](./docs/user-guide.md).
3. See [`docs/getting-started.md`](./docs/getting-started.md) and [`docs/development.md`](./docs/development.md).

## Development setup

```powershell
npm install
npx playwright install chromium
npm run supervisor
npm run typecheck
npm run test
```

## Coding principles

| Rule | Why |
|------|-----|
| Canonical data is human-readable JSON/Markdown in the library root | No hidden DB as source of truth |
| Generated indexes are disposable | They can be rebuilt |
| `packages/domain` must not import Electron/React | Testable pure logic |
| Renderer privileged I/O only via typed preload API | Security boundary |
| Validate against JSON Schema before canonical writes | Data integrity |
| AI output that changes records stays a proposal until a person applies it | No silent identity creation |
| Computer Use stays `pending_approval` until Approve | No unattended input |

Do **not** introduce Express, Next.js, Docker, or SQLite-as-canonical for this cut. Do not document phone, marketing, journal, or an IP explorer as ATF screens.

## Pull requests

1. Keep changes small and reviewable.
2. Include a short summary and test plan.
3. Run `npm run typecheck` and `npm run test` before requesting review.
4. Do not commit secrets (API keys, tokens, `.env` with credentials).
5. Update `docs/` when behaviour changes, then run `npm run docs:support`.

## Code of conduct

Be respectful. See [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md).

## Security

Do not open public issues for vulnerabilities that could compromise libraries, Computer Use, or credentials. See [`SECURITY.md`](./SECURITY.md).
