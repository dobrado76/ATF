# Configuration — Automated Testing Framework

## App settings

Desktop settings are stored under `%APPDATA%\automated-testing-framework`. That folder is separate from your library folder. Uninstalling the app does not delete a library folder.

## Library

The library root is chosen in Settings → Library Manager. The folder must be the one that contains `mmg.json` after it has been created. **Update location** records a path you already moved. It does not rewrite the files inside. Library Manager does not install fictional demo organisations.

Organisation for a new library is written to `workforce/organization.json`. The running app applies that file onto the chart. Employees are virtual. `modelSelection` of `router` means JEV. `preferredProviderId` of `lm_studio` is the home provider.

## LM Studio

1. Install LM Studio and start its local server at `http://127.0.0.1:1234/v1`.
2. Load a chat-capable model.
3. In ATF open **AI → Providers & API Keys** and confirm **LM Studio** (`lm_studio`). No API key is required for that connection.
4. Discover models, then enable **local-first** routing under **Models & Routing**.

If the local server is stopped, chat and basic Computer Use have nothing local to call. That does not silently switch every role onto a paid provider.

## Frontier models

OpenAI, Gemini, and OpenRouter are optional. Add a key only when you want JEV to be able to pick a stronger model for a hard pass. A key in settings is not permission to start Computer Use, and it is not permission to commit the key into the repository or the library tree.

## Computer Use

Browser automation uses Playwright Chromium, installed with `npx playwright install chromium`. Native desktop automation is a separate driver and stays behind the same Approve banner. URL allowlists for browser QA are loopback. Do not widen them in order to test an arbitrary public site from this cut.

## Headless CI

From the repo: `node --import tsx scripts/atf-run.ts --library <path>`. Optional `--suite`, `--case`, `--tag`, `--flow <id> --row <index>`, `--junit`, and `--markdown`. `--flow` replays NX command nodes for that flow’s data rows. It does not click the NX window. Library fixtures live under `<library>/testing/fixtures/`.

## What is not configured here

There is no phone home address, Tailscale port, Buffer connection, or mailing-list setting in the ATF desktop cut. Do not document those as ATF settings.
