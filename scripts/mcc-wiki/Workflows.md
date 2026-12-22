# How a test moves

In Agent mode, ask the Test Lead `Create a test for Viewer.exe in C:\Apps\Viewer`. Test Desk writes the draft in **Tests → Cases**. Engineering is used only if Test Desk cannot perform that test. For an accepted request that did not start, choose **Dispatch** in the lead’s thread. Computer Use still requires **Approve**.

In **Tests → Cases**, choose **New Test Case** or **Edit**. Select **Create Case** or **Save Changes** to return to the filtered list. **Cancel** or **Escape** discards the draft.

1. The library exists and the software wiki says what the product under test is, how a person uses it, and which selectors matter.
2. The Test Lead splits the pass. Most cases become scripts.
3. The Scripted Tester writes or repairs those scripts. JEV may be used for that writing. The suite then runs with no model.
4. Cases a script cannot cover go to the Computer Use Operator. JEV chooses LM Studio or, rarely, a stronger model.
5. The person clicks **Approve**. Until then nothing is clicked or typed.
6. Emergency Stop ends a live session. The Test Lead reviews the result.
7. A failed run opens one investigation. The support page Self-test and improvement loop is the full account. The Test Lead’s route sends an ATF defect to the Software Engineer as a repair that waits for approval, an NX defect out as a reproduction, and a broken fixture to the Scripted Tester. A flaky or worker result stays open. The Test Lead also adds cases for workflows the suite never runs. A case that is supposed to fail, and that ATF reports correctly, does not open a fix. Dispatch queues one GitHub Copilot job. Complete stays refused until the case passes on the merge commit with the same case revision, fixture, and data row.

Deterministic cases run from **Tests**, **Flows**, or `scripts/atf-run.ts`. A new library includes eight NX examples. **Flows → Load NX examples** adds them to a library that already exists. `--flow --row` is an NX command sweep, not the full graph. Suite purpose sweep is what you schedule outside ATF. Computer Use stays a separate, approved step and is skipped in per-push CI. IntelliCAD behaviour is not trialled. The day-one NX tester audit is `docs/specs/nx-launch-checklist.md`.

A wiki proposal follows the same human accept or reject path as any other vault edit. It is a different approval from step 5.

## For an agent

Read [[projects/ATF/Can-an-agent-do-this|For agents]] before you treat a button name as something you can call.
