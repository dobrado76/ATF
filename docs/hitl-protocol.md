# Human approval — Computer Use

Computer Use is human-in-the-loop. Creating a session is not permission to inject input.

## States

1. A person or a routed assignment asks the Computer Use Operator to drive a browser or a Windows app.
2. The session is stored as `pending_approval`.
3. Playwright is not launched. Native keyboard and mouse input are not sent.
4. The desktop shows a live banner with **Approve** and **Emergency Stop**.
5. Approve allows that session to run, still inside the URL allowlist and the forbidden-hotkey rules.
6. Emergency Stop ends the live session.

JEV may already have chosen LM Studio or a frontier model before the banner appears. That choice is about cost and quality. It is not approval.

## What approval is not

- Accepting a wiki edit does not approve Computer Use.
- Dispatching the Scripted Tester does not approve Computer Use. A scripted suite runs without a model and without the banner.
- Saving an API key does not approve Computer Use.
- There is no phone button in this cut that approves a session remotely.

If a document from the fork describes publication approvals, Buffer, or a mailing list, that protocol is not this one. ATF’s approval gate is the Computer Use banner.
