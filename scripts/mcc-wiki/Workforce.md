# Workforce

**Workforce** is the staff inside Automated Testing Framework. You pick a person and write to them. Nothing on that thread calls a model until you dispatch.

## Who is already here

A new library seeds three departments. Everyone is virtual and defaults to GitHub Copilot. The Test Lead uses the account default; other roles use Copilot-constrained Model Router. Explicit non-Copilot provider pins remain opt-in.

- **Management** — **Test Lead** supervises the whole workforce. Plans the pass, splits scripted work from GUI work, and reviews. The lead does not drive the product under test. The chart line is **GitHub Copilot · auto**.
- **Engineering** — **Software Engineer** implements an approved repair on an isolated branch/worktree and does not merge. **QA Engineer** verifies that branch, reads the diff and the checks, and does not edit it. The QA Engineer does not merge unless Approve engineering QA has been granted. Both use Copilot-constrained Model Router. The chart line is **GitHub Copilot · JEV**. An approved repair still queues one GitHub Copilot job.
- **Test Desk** — **Scripted Tester** authors and repairs Playwright or other algorithmic tests. No model runs while the suite executes. **Computer Use Operator** drives a browser or a Windows desktop for cases a script cannot cover. The session waits for Approve. **Product Librarian** keeps `software/overview.md`, `software/user-manual.md`, and `software/ui-map.md` true. These three use Copilot by default; local Computer Use testing still supports an explicit LM Studio pin. The chart line for defaults is **GitHub Copilot · JEV**.

Everyone else reports to the Test Lead. There is no QA Lead and no Quality Assurance department. Opening an older library applies this chart.

## Dispatch

A request to drive the UI, click through a screen, or run a GUI test goes to the Computer Use Operator when that role is active. A request to add or repair a Playwright test goes to the Scripted Tester. Planning and review stay with the Test Lead.

JEV choosing a model does not start input. See [[projects/ATF/Work-and-approvals|Computer Use approval]].

## What this screen is not

Institution panels, a marketing staff, and an autonomy lab are not the ATF desk. Do not staff them to explain this product.

## For an agent

A person uses the screen described above. You do not receive that screen. Read [[projects/ATF/Can-an-agent-do-this|For agents]] before you treat a button name as something you can call.
