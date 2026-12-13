# Reference — Automated Testing Framework

## Names

| Name | Meaning |
|------|---------|
| ATF | Automated Testing Framework, this desktop app |
| Library | The folder that holds `mmg.json` and the records |
| JEV | Model Intelligence routing. Chooses a model per pass. Does not approve Computer Use |
| Test Desk | The seeded department |
| `lm_studio` | Home provider id for the seeded chat roles. The Software Engineer uses `cursor` |
| `router` | Stored model selection that the chart shows as JEV |

The window title and product name are Automated Testing Framework (ATF).

## Sidebar and routes

| Screen | Route |
|--------|--------|
| Tests | `/tests` |
| Flows | `/flows` |
| Workforce | `/workforce` |
| Jarvis | `/jarvis` |
| Wiki | `/wiki` |
| AI | `/ai` |
| Skills | `/skills` |
| Settings | `/settings` (top bar) |

## Seeded roles

| Role | Template | Drives the product under test |
|------|----------|-------------------------------|
| Test Lead | `test_lead` | No. Plans, splits scripted vs GUI, reviews |
| Scripted Tester | `scripted_tester` | No, while a suite runs. Authors and repairs scripts |
| Computer Use Operator | `computer_use_operator` | Yes, after you Approve |
| Software Engineer | `software_engineer` | No. Fixes ATF on a branch after a proposal is approved |
| Product Librarian | `knowledge_curator` | No. Maintains the software wiki |

Chart line for a chat role: **Lm Studio · JEV**. The Software Engineer homes on Cursor and still uses JEV.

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
