# What ATF will not do

- It will not start Computer Use by itself. The session stays `pending_approval` until Approve.
- It will not spend a model on every step of a scripted suite.
- It will not treat JEV’s model choice as permission to inject input.
- It will not open a Jarvis screen, a phone UI, a Tailscale home server, or a marketing desk.
- It will not catalogue IP, run Daily Checks, or publish.
- It keeps its settings isolated in `%APPDATA%\automated-testing-framework`.
- It will not delete a library folder when the app is uninstalled.
- It will not use a hidden database as the source of truth.
- It does not ship Emberforge, Meridian, Watershed, or any other Demo libraries catalogue.
- Windows recording is focus-polling, not a full TestComplete keyword hook. Draft flows must be reviewed.
- `scripts/atf-run.ts` does not yet replay Visual Flow or Windows UIA nodes on a worker; those run in the desktop Flows runner. Real NX attach still needs an IntelliCAD trial.

A sentence in an old fork manual is not a promise that this window can do that thing.

## For an agent

Read [[projects/ATF/Can-an-agent-do-this|For agents]] before you treat a button name as something you can call.
