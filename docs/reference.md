# Reference — Automated Testing Framework

## Names

| Name | Meaning |
|------|---------|
| ATF | Automated Testing Framework, this desktop app |
| Library | The folder that holds `mmg.json` and the records |
| JEV | Model Intelligence routing. Chooses a model per pass. Does not approve Computer Use |
| Management | Department of the Test Lead, who supervises the whole workforce |
| Engineering | Department of the Software Engineer and the QA Engineer |
| Test Desk | Department of the Scripted Tester, Computer Use Operator, and Product Librarian |
| `lm_studio` | Optional local provider at `http://127.0.0.1:1234/v1`. Not pinned on the seeded chart |
| `router` | Stored model selection that the chart shows as JEV |

The window title and product name are Automated Testing Framework (ATF).

## Sidebar and routes

| Screen | Route |
|--------|--------|
| Tests | `/tests` |
| Flows | `/flows` |
| Workforce | `/workforce` |
| Wiki | `/wiki` |
| AI | `/ai` |
| Skills | `/skills` |
| Settings | `/settings` (top bar) |

## Seeded roles

| Role | Template | Drives the product under test |
|------|----------|-------------------------------|
| Test Lead | `test_lead` | No. Management. Supervises the workforce, plans, splits scripted vs GUI, reviews |
| Software Engineer | `software_engineer` | No. Engineering. Fixes ATF on a branch after a proposal is approved |
| QA Engineer | `qa_engineer` | No. Engineering. Verifies that branch. Does not merge unless Approve engineering QA has been granted |
| Scripted Tester | `scripted_tester` | No, while a suite runs. Test Desk. Authors and repairs scripts |
| Computer Use Operator | `computer_use_operator` | Yes, after you Approve. Test Desk |
| Product Librarian | `knowledge_curator` | No. Test Desk. Maintains the software wiki |

The Test Lead’s chart line is **GitHub Copilot · auto** (`preferredProviderId` `copilot`, no pinned model). Other default employees use `modelSelection` `router` with `preferredProviderId` `copilot`, shown as **GitHub Copilot · JEV**. Explicitly pinned non-Copilot providers remain visible and route only through that selected provider.

## Wiki paths inside a library

- `software/overview.md`
- `software/user-manual.md`
- `software/ui-map.md`
- `categories/cad/`, `categories/video-editor/`, `categories/web-app/`, `categories/desktop-app/`
- `projects/ATF/` when the product map has been written into that library

## Repository docs

| File | Role |
|------|------|
| `README.md` | How to run this cut |
| `docs/getting-started.md` | First-run steps |
| `AI-SUPPORT.md` | Generated knowledge base. Do not edit by hand |
| `scripts/mcc-wiki/` | Source pages for the in-library product map |
| `CHANGELOG.md` | ATF changes. The 0.1.0 section is inherited fork history |

## Package names

Workspace packages are still imported as `@mmg/*`. That is an internal name. The product name is Automated Testing Framework.

## Computer Use states

`pending_approval` means the session exists and is waiting. Approve is what allows Playwright or Windows input. Emergency Stop ends the live session. A scripted suite is not a Computer Use session and does not spend a model while it runs.
