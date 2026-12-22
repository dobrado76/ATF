# Self-test and improvement loop

ATF checks a candidate of itself from outside the runner, then keeps two loops going on the Test Desk.

The **repair loop** turns each distinct saved failure into one investigation. A failure that reproduces on the same build and configuration becomes a repair for the Software Engineer. Approving that repair enqueues one GitHub Copilot job on an isolated branch. Merge stays on the existing approval. The task closes only after the same case passes on the merge commit, or on a descendant of it, with the same case revision, fixture, and data row.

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

An existing library gains the Software Engineer and the QA Engineer on the first capture, and also when you open the library or run a review. Both sit in Engineering, are virtual, use Model Router, and report to the Test Lead in Management. The Test Lead uses GitHub Copilot with the account default.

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
| `atf_defect` | Software Engineer | Yes, after the same build and configuration fails twice and a rerun command was recorded. A harness disagreement opens it immediately |
| `nx_defect` | Test Lead, as a reproduction for the NX team | No. The task says to hand over the reproduction and leave ATF’s assertion alone |
| `broken_test` | Scripted Tester | No |
| `worker_problem` | Test Lead | No |
| `flaky` | Test Lead | No |
| `inconclusive` | Test Lead | No |

The suggestion is the first match:

- A confirmed cause on the task.
- The same build and configuration has both a pass and a fail: flaky. A pass on an older build and a fail on today’s build stay a regression.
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

The repair is a child of the investigation. Status is **founder review**. Assignment lifecycle is **awaiting_approval**. Work kind is **software**. The Software Engineer is the assignee and the Test Lead is the supervisor. The rerun command is stored on the reproduction. It is not the evidence that closes the task.

A repair opens after two failures of the same case on the same build and configuration, with a rerun command, when the cause is an ATF defect. A harness disagreement is already a reproduction, so it opens the repair immediately. A pass and a fail on different builds stay a regression investigation until the new build fails twice.

The acceptance criteria on the task are:

1. Use the failing case, or add a smaller regression that fails on the current build for this reason.
2. Repair it on an isolated branch.
3. The independent harness must show the original build failing and the candidate passing for the expected reason, then the relevant suite must pass.
4. Merge stays on the existing approval.
5. Changing an expected result, skipping a case, or quarantining it has to be written on this task before it happens.
6. After merge, rerun the case on that commit. Close this task only when that run passes for the same case revision, fixture, and data row.
7. After three unsuccessful repair jobs, the investigation returns to the Test Lead. Repeated runs of one job count once.

**Dispatch.** Workforce **Dispatch** on that repair claims one job. The job id and attempt id are stored in `<library>/testing/repair-dispatch.json`. The repair moves to **accepted**, and one GitHub Copilot job is queued with the reproduction: case, rerun command, fixture, case revision, data row, and the build that failed. The prompt tells the engineer to run the same harness expectations on the original build and on the branch.

A second Dispatch while that job is **queued**, **running**, or **awaiting merge** returns the same job id and does not start another branch. A failed job can be dispatched again, and that creates a new job id. Three distinct failed job ids set the repair to **revision required** and assign the investigation back to the Test Lead.

`npm run self-check` still only writes the task. It does not dispatch.

### 4. Review, merge, and rerun

The engineer brings the diff and the check results back through the existing review. Merge uses the existing approval. For a repair, that approval records the merge commit and leaves the task open. Marking the review complete without merging does not close it.

Workforce **Complete** stays refused until a saved run of the case has passed and its commit is the merge commit, or `buildMetadata.ancestorCommits` contains that commit. When the reproduction recorded a case revision, fixture, or data row, the passing result has to carry the same values. The passing run id is stored as evidence on the assignment. A pass of an older build, or of a different fixture, does not close the task. Completing the repair also closes the investigation. A software assignment still needs test and diff evidence before Complete succeeds.

If the repair changes the case file or a golden file named by that case, merge stays refused until `fields.expectationChangeAccepted` is set to true on the repair task. The harness still requires a planted failure to be reported as that failure. A green report of a planted failure remains a self-check failure.

## Coverage loop

The Test Lead receives one task per gap, status **backlog**, work kind **general**. The title starts with “Add coverage:”. Each gap is tracked as **missing**, **linked**, **executed**, or **verified**. A case file that mentions the catalogue id is **linked** and the task stays open. A saved run of that case is **executed**. A passing run is **verified**, and the task is then completed. Running the review again does not duplicate an open task.

`nx-intellicad` stays short of verified until the passing run’s host version or runner config names IntelliCAD. A mock pass does not verify it.

These items are already proved by the self-check, so they do not open tasks:

- A passing command exits 0.
- A failing command is `product_failure`.
- A missing fixture fails before launch.
- A timed-out command is a timeout.
- A missing joist is named.
- Cut-length drift is named.
- A stale completion nonce is an infrastructure failure.

These items open a Test Lead task until a passing run verifies them:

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

## End-to-end check

The check that shows the workforce can carry a detected defect through to a verified fix:

1. Introduce a harmless reporting defect that turns one planted failure green.
2. `npm run self-check` fails and writes one repair.
3. Dispatch that repair once. A second Dispatch does not start a second job.
4. The GitHub Copilot job runs on an isolated branch. The independent harness shows the original build failing and the candidate passing for the expected reason.
5. Merge stays on the existing approval. The task stays open.
6. The task closes only after the same case passes on the merge commit.

## Limits

The repair loop assigns the Software Engineer and, after approval, queues one GitHub Copilot job. It does not merge, and it does not mark ATF green by itself. A baseline, a skip, a quarantine, or an expected result changes only after that change is written on the repair task.

An NX assertion failure is a reproduction for the NX team. There is no virtual NX employee, and the loop does not change ATF so the assertion passes.

A case that is supposed to fail, and that ATF reports correctly, is a pass of the self-check.
