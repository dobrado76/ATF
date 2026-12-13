# Workforce

**Workforce** is the Test Desk inside Automated Testing Framework. You pick a person and write to them. Nothing on that thread calls a model until you dispatch.

## Who is already here

A new library seeds four virtual employees. Each homes on LM Studio and uses JEV for model choice. The chart line is **Lm Studio · JEV**.

- **Test Lead** plans the pass, splits scripted work from GUI work, and reviews. The lead does not drive the product under test.
- **Scripted Tester** authors and repairs Playwright or other algorithmic tests. No model runs while the suite executes.
- **Computer Use Operator** drives a browser or a Windows desktop for cases a script cannot cover. The session waits for Approve. JEV may pick a local model or a stronger one for that pass.
- **Product Librarian** keeps `software/overview.md`, `software/user-manual.md`, and `software/ui-map.md` true. Category notes stay separate from facts about ATF. The librarian does not drive the product.

The other three report to the Test Lead. This is not a Quality Assurance department with a QA Lead and a QA Engineer. Older templates may still exist in the repository. They are not the default desk.

## Dispatch

A request to drive the UI, click through a screen, or run a GUI test goes to the Computer Use Operator when that role is active. A request to add or repair a Playwright test goes to the Scripted Tester. Planning and review stay with the Test Lead.

JEV choosing a model does not start input. See [[projects/ATF/Work-and-approvals|Computer Use approval]].

## What this screen is not

Institution panels, a marketing staff, and an autonomy lab are not the ATF desk. Do not staff them to explain this product.

## For an agent

A person uses the screen described above. You do not receive that screen. Read [[projects/ATF/Can-an-agent-do-this|For agents]] before you treat a button name as something you can call.
