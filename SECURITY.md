# Security Policy

## Supported versions

| Version | Supported |
|---------|-----------|
| 0.1.x   | Yes |

## Reporting a vulnerability

Automated Testing Framework operates on **local libraries** that may contain notes about software under test, provider API keys, and Computer Use session state.

**Please do not** file a public issue for security-sensitive findings.

Contact the maintainer privately. Include:

- Affected version / commit
- Impact (data exposure, privilege escalation, library corruption, key leakage, unattended Computer Use)
- Reproduction steps or a minimal proof of concept
- Whether a fix is already known

You should receive an acknowledgement when the report is seen. Disclosure timing follows a fix.

## Security model

- Canonical library files live on the user’s machine under a folder they chose.
- The Electron **renderer** must not access the filesystem directly; privileged operations go through the **typed preload API**.
- AI provider keys are stored via desktop settings. Never commit them to git or to the library tree.
- Computer Use stays in `pending_approval` until the person clicks **Approve**. Emergency Stop ends a live session. Browser QA is loopback-allowlisted, and forbidden OS hotkeys stay blocked.
- AI output that would change canonical records stays a **proposal** until a person applies it.
- Uninstalling the app does **not** delete the library folder.
- App settings live in `%APPDATA%\automated-testing-framework`.
