# Where a record lives

Canonical records are JSON files validated against `packages/schemas`, plus Markdown in the knowledge vault. The wiki does not copy those records into a second database.

`workforce/organization.json` is the chart the app syncs. Seeded employees are `virtual`. Every default employee has `preferredProviderId` `copilot`. The Test Lead has no pinned model; other default employees have `modelSelection` `router`. Explicit non-Copilot pins are retained.

The vault is Markdown plus its config and page-state files. Generated indexes can be rebuilt. Secrets are not written into pages. API keys stay in desktop settings under `%APPDATA%\automated-testing-framework`.

See [[projects/ATF/Records-and-library|Library]].

## For an agent

Read [[projects/ATF/Can-an-agent-do-this|For agents]] before you treat a button name as something you can call.
