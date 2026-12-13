# Self-test and improvement loop

ATF checks a candidate of itself from outside the runner, then keeps two loops going on the Test Desk.

The **repair loop** turns each distinct saved failure into one investigation. A reproducible ATF defect also becomes a repair for the Software Engineer. The repair waits for the existing approval, is done on an isolated branch, and closes only after a later rerun of that case passes.

The **coverage loop** gives the Test Lead a task for each specified workflow the current suite does not prove. A new case that fails then enters the repair loop.

Saving a run writes the tasks. The scripts do not edit product code and do not merge. Per-push CI stays model-free. Computer Use stays stopped until Approve.

## External self-check

`npm run self-check` builds a disposable library, launches `scripts/atf-run.ts`, and judges the candidate from the process exit code, `run.json`, the JUnit file, and the retained evidence files. ATF’s own summary is not the verdict. A bug that turns a failed run green fails this command.

A probe whose id starts with `TC-SELF-` is planted. The self-check passes when ATF reports that failure with the expected exit code, category, report text, rerun command, and evidence. A planted failure that ATF reports correctly does not open a task. A green report of a planted failure fails the self-check and writes a repair task.

| Probe | What a correct report shows |
|-------|-----------------------------|
| `TC-SELF-PASS` | Exit 0 and a clean JUnit file |
| `TC-SELF-DETECT` | Exit 1, `product_failure`, text “Exit code 1” |
| `TC-SELF-FIXTURE` | Exit 2, `fixture_error`, text “before launch”. The NX process is not started |
| `TC-SELF-JOIST` | Exit 1, `product_failure`, the report names joist J-03B, and an evidence file and a rerun command are kept. Mock NX is in the buggy mode and returns one joist |
| `TC-SELF-DRIFT` | Exit 1, `product_failure`, the report names J-03B and `cutLengthMm`. Mock NX is in the fixed mode and returns 3600.4 against a golden of 3600 |
| `TC-SELF-STALE` | Exit 2, `infra_failure`, text “mismatched”. The mock completion nonce does not match the attempt |
| `TC-SELF-TIMEOUT` | Exit 2, `timeout`, text “Timed out” |

The joist, drift, and stale probes use the in-process Mock NX server. They do not stand in for a pass on IntelliCAD. IntelliCAD behaviour stays **not trialled**.

On a full pass the disposable library is deleted. On a failure the path is printed and kept, and the repair task is under `tasks/` in that library, status **founder review**.

The command does not call a model. There is no in-app scheduler. Put it on the same CI schedule as the deterministic suite.

## Where the tasks come from

The desktop Tests runner and `scripts/atf-run.ts` both save a run through the same store. After `run.json` is written, the store opens or updates the failure tasks and the coverage tasks. A problem writing a task does not hide the run. A library with no `organization.json` is left unchanged.

An existing library gains the Software Engineer on the first capture, and also when you run a review or copy a harness disagreement. The role is virtual, homes on Cursor, and reports to the Test Lead.

| Command | What it writes |
|---------|----------------|
| `npm run self-check` | Runs the seven probes. A disagreement becomes a repair in the disposable library |
| `node --import tsx scripts/atf-self-check.ts --proposal-library <path>` | Copies a self-check disagreement into that library as a repair task |
| `node --import tsx scripts/atf-self-check.ts --review-library <path>` | Reads recent runs in that library and refreshes investigations, repairs, and coverage tasks. Planted `TC-SELF-` cases are skipped |

Tasks are canonical JSON under `<library>/tasks/`. Runs stay under `<library>/testing/runs/<runId>/run.json`. App preferences stay in `%APPDATA%\automated-testing-framework`.

## Repair loop

### 1. Capture and reproduce

One open investigation exists per distinct failure. The signature is the case id, the failure category, and the message with paths, durations, and numbers removed. The same failure again updates that task: occurrence count, run ids, build, fixture, rerun command, and evidence. Saving the same run id again does not raise the count.

The investigation is status **backlog**, assignment lifecycle **accepted**, work kind **general**. The description carries the suggested cause, the build, the fixture when one was recorded, the exact rerun command, and the error text.

### 2. Route by cause

The first suggestion is automatic. The Test Lead confirms or overrides it by setting `fields.causeConfirmed` on the investigation file to one of `atf_defect`, `nx_defect`, `broken_test`, `worker_problem`, `flaky`, or `inconclusive`. The next capture follows that value. The assignee chosen at creation stays until an escalation sends the investigation back to the Test Lead.

| Cause | Who holds it | Repair task |
|-------|----------------|-------------|
| `atf_defect` | Software Engineer | Yes, when a rerun command was recorded and the case has not both passed and failed |
| `nx_defect` | Test Lead, as a reproduction for the NX team | No. The task says to hand over the reproduction and leave ATF’s assertion alone |
| `broken_test` | Scripted Tester | No |
| `worker_problem` | Test Lead | No |
| `flaky` | Test Lead | No |
| `inconclusive` | Test Lead | No |

The suggestion is the first match:

- A confirmed cause on the task.
- The case has both a pass and a fail in saved runs: flaky.
- `timeout`: inconclusive.
- `fixture_error`: broken test.
- `licence_unavailable` or `aborted`: worker problem.
- The message names both a launcher and a modal: ATF defect.
- `infra_failure`: worker problem.
- An `nx_adapter` case with `product_failure` or `modal_blocked`: NX defect.
- `product_failure` on a case whose folder name includes “atf”, or whose tags include `atf-defect`, and whose id is not a planted `TC-SELF-` id: ATF defect.
- Anything else, including a product failure in the software under test: inconclusive.

A harness disagreement is forced to `atf_defect` even when the case id is planted.

### 3. Repair on an isolated branch

The repair is a child of the investigation. Status is **founder review**. Assignment lifecycle is **awaiting_approval**. Work kind is **software**. The Software Engineer is the assignee and the Test Lead is the supervisor.

The acceptance criteria on the task are:

1. Use the failing case, or add a smaller regression that fails on the current build for this reason.
2. Repair it on an isolated branch.
3. The independent harness must show the original build failing and the candidate passing for the expected reason, then the relevant suite must pass.
4. Merge stays on the existing approval.
5. Changing an expected result, skipping a case, or quarantining it has to be written on this task before it happens.
6. After merge, rerun the case on the main branch. Close this task only when that rerun passes.
7. After three unsuccessful repair attempts, the investigation returns to the Test Lead.

The loop records the task. It does not create the branch, call Cursor, or apply the change. Approving the repair is what allows that work to start.

### 4. Review, merge, and rerun

Workforce **Complete** on a repair or its investigation stays refused until the latest saved run of that case is a pass. Completing the repair also closes the investigation. A software assignment still needs test and diff evidence before Complete succeeds. The rerun command is already stored as test evidence. The diff is recorded when the branch work records it.

A new failing run counts as an unsuccessful attempt when the repair is **executing**, **awaiting review**, or **revision required**, and the run’s commit differs from the commit that opened the repair. The same commit does not count. A repair that is still **awaiting approval** does not count. At three, the repair becomes **revision required**, the investigation is assigned back to the Test Lead, and its priority is **critical**.

## Coverage loop

The Test Lead receives one task per gap, status **backlog**, work kind **general**. The title starts with “Add coverage:”. The acceptance criteria ask for a case that fails until the behaviour is true and stays in the suite after it passes. A case file under `testing/cases/` whose text contains the catalogue id counts as covered, and that task is not opened. Running the review again does not duplicate an open task.

These items are already proved by the self-check, so they do not open tasks:

- A passing command exits 0.
- A failing command is `product_failure`.
- A missing fixture fails before launch.
- A timed-out command is a timeout.
- A missing joist is named.
- Cut-length drift is named.
- A stale completion nonce is an infrastructure failure.

These items open a Test Lead task until a case covers them:

| Catalogue id | Workflow |
|--------------|----------|
| `nx-unexpected-selection` | A click whose selection is not the expected member fails the step, names the actual member, and keeps the rerun |
| `tester-author-run-rerun` | A second ATF window authors a case, records a flow, inserts a checkpoint, runs it, inspects the failure, and reruns that row |
| `operator-cancel` | Cancellation leaves a usable desk, the right run status, and an intact seed fixture |
| `operator-crash` | A worker crash is visible, the run is not left looking green, and the next job can start |
| `operator-locator` | A drifted locator stays a review item until a person accepts the repair |
| `operator-hitl` | A Computer Use session stays stopped until Approve, and Stop ends it |
| `nx-intellicad` | A small set on real IntelliCAD, kept labeled **not trialled** until that pass has been run |

Those coverage tasks are the request to add the cases. The second ATF window, the operator checks, and the IntelliCAD pass are not executed by `npm run self-check`.

## Limits

The repair loop assigns the Software Engineer. It does not mark ATF green by itself, and it does not change a baseline, a skip, or a quarantine unless that decision is written on the repair task first.

An NX assertion failure is a reproduction for the NX team. There is no virtual NX employee, and the loop does not change ATF so the assertion passes.

A case that is supposed to fail, and that ATF reports correctly, is a pass of the self-check.
