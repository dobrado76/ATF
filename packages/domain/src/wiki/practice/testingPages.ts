import type { SeedPage } from './types.js';

export const TESTING_PAGES: SeedPage[] = [
  {
    relative: 'topics/testing/overview.md',
    title: 'Testing practice',
    description: 'How the Test Desk tests software: what to read, what a test must prove, and how scripted checks and Computer Use split the work.',
    body: `
Read this page first. Then open the page for the kind of test you are about to write or run. Genre extras live under categories/. Facts about the product in this library live under software/.

## What a test is for

A test pins down one behavior a caller or a person can depend on. It fails when that behavior changes, and it stays quiet when an unrelated detail changes. A test that fails for a font tweak, a timestamp, or the order of an unordered list is a liability.

Write the outcome in the name: who does what, under which condition, and what they get. "works" and "handles edge cases" are not names.

## What you owe every test

- One reason to fail. If the assertion could fail for two unrelated causes, split the test.
- An oracle you could explain to a reviewer: the expected value comes from the specification, from a previous good result, from an inverse operation, or from a property that must always hold. "It matches whatever the code returned when I wrote the test" is a snapshot of the bug, not an oracle.
- Independence. The test creates what it needs and removes it. Order in the file must not matter.
- Determinism. Freeze time, seed randomness, and stub the network only at the boundary you do not own. A sleep is a bug in the test.
- Speed at the lowest layer that can still catch the bug. A pure function does not need a browser.

## How this desk splits the work

| Share | Kind | Model while it runs |
|------|------|---------------------|
| Most | Algorithmic: unit, integration, Playwright, property checks | None |
| Some | Computer Use for a path a script cannot reach | JEV picks local first |
| Rare | Computer Use on a stronger model | Still waits for Approve |

The Test Lead plans that split. The Scripted Tester authors and repairs scripts. The Computer Use Operator drives only the remainder, after a person clicks Approve. The Software Engineer changes ATF itself, on a branch, after a person approves a reproduced failure. See topics/testing/computer-use.md.

## Read next

- topics/testing/kinds.md — the catalogue of test types
- topics/testing/choosing-a-test.md — which kind to write
- topics/testing/test-design.md — boundaries, states, and data
- topics/testing/unit.md
- topics/testing/regression.md
- topics/testing/ui-automation.md
- topics/quality/code.md
- topics/quality/ui.md
- topics/quality/ux.md
- topics/frameworks/overview.md

## Definition of done for a change

- The new behavior has a test that failed before the change and passes after it.
- A bug fix names the bug in the test and would fail on the old code.
- Existing tests that cover the same behavior still pass. Update them when the behavior itself changed, and say so in the commit.
- A UI change has an assertion a person could recognize: role, name, text, or URL. A screenshot is extra evidence, not the only oracle.
- The note in software/ says what is unique about this product. The practice pages stay generic.
`,
  },
  {
    relative: 'topics/testing/kinds.md',
    title: 'Kinds of testing',
    description: 'What each kind of test proves, when to use it, and what it leaves unproved.',
    body: `
Use the cheapest kind that can fail for the bug you care about. Stack kinds. Do not replace a unit test with a long UI script that happens to touch the same function.

## Unit

One unit of behavior, usually a function or a class, with collaborators you own replaced by fakes only when they are slow or nondeterministic. Proves logic, branching, and error returns. Does not prove wiring, CSS, or that the button is on the page. See topics/testing/unit.md.

## Component

A UI component rendered without the full app. Proves it shows the right text, exposes the right roles, and calls back when the person acts. Query by role and name. Does not prove routing, the server, or layout across the whole window.

## Integration

Two or more real units across a boundary: module to module, handler to schema, UI to a fake server that speaks the real contract. Proves they agree. Does not prove the production database, the real network, or the installed app. See topics/testing/integration.md.

## Contract

The consumer and the provider agree on a request and a response. The consumer test uses a stub that matches the contract. The provider test checks it still produces that shape. A contract test fails when a field is renamed. It does not prove the provider's business rules beyond that shape.

## End to end

A critical path through the assembled product: launch, sign in if required, complete one job, see the result. Few of these. They are slow and broad. They catch wiring and configuration. They are a poor place to explore every validation message. See topics/testing/end-to-end.md.

## Regression

A test added because a behavior once broke, or a suite kept green so that behavior cannot break quietly. Every defect that escaped gets a regression test at the lowest layer that can reproduce it. See topics/testing/regression.md.

## Smoke

A handful of checks that the build launches and the main path is not dead. Smoke is a gate, not a specification. A green smoke run does not mean the release is tested.

## Sanity

A narrow check after a small fix: the thing you just changed, plus the one neighbor most likely to break. Sanity is not a substitute for the regression suite.

## Acceptance

The behavior a person or a written story asked for, in their words. The assertion is the outcome they would notice. Implementation details stay out of the name.

## Exploratory

A time-boxed session with a charter, not a script. You design the next action from what you just saw. Notes become regression tests for anything you find. See topics/testing/exploratory.md.

## UI and visual

Automated checks of roles, names, and states, plus a look at layout: alignment, overflow, empty, loading, error, focus. See topics/testing/ui-automation.md and topics/testing/visual-and-states.md.

## Accessibility

Keyboard, names, focus order, contrast, and messages that are not color alone. See topics/testing/accessibility.md and topics/quality/accessibility.md.

## Performance

A question with a budget: this action completes within N under this data size. One number without a budget is not a test. See topics/testing/performance.md.

## Security checks

Confirm the product enforces its own rules: authentication, authorization, input handling, and secrets staying out of the UI and logs. See topics/testing/security-checks.md. Do not turn a test into an attack procedure.

## Compatibility and install

The same behavior on the browsers or Windows versions you claim to support, including upgrade from the previous version and a clean install. Data the person already had must still open.

## Localization

A long string, a right-to-left language if you claim it, and a format for dates and numbers. Truncation and overlap are the usual bugs. Missing translations are a product bug when that locale ships.

## Recovery

Kill the process, disconnect the dependency, fill the disk, or feed a truncated file. The product tells the person what happened and does not corrupt the last good save.
`,
  },
  {
    relative: 'topics/testing/choosing-a-test.md',
    title: 'Choosing a test',
    description: 'Decide script versus Computer Use, and which layer should hold the assertion.',
    body: `
Answer these in order. Stop at the first layer that can fail for the right reason.

1. Is the rule a pure function of its inputs? Write a unit test. Include the boundary just inside and just outside the limit.
2. Does the bug live in the agreement between two modules, a schema, or a handler? Write an integration test with the real modules and a fake only for the outside world.
3. Is it a component that renders, validates, or emits an event? Render it and query by role and name.
4. Is it a path through the browser that you can address with a stable selector from software/ui-map.md? Write Playwright. No model runs while that script executes.
5. Is the target a Windows desktop surface, a canvas, or a control with no accessible name and no test id? That is Computer Use. Budget the steps. A person approves the session.
6. Are you unsure what the product does? Run a short exploratory charter, then turn findings into tests of kind 1 to 4. Do not leave the only record in a chat transcript.

## Prefer a script

- The control has a role, label, or data-testid.
- The outcome is text, a URL, a file, a status code, or a DOM state.
- You will run it on every change.
- The steps are the same every time.

## Use Computer Use

- The control is custom-drawn and exposes no name.
- The oracle is something you can see and a selector cannot read, and a script cannot be taught yet.
- You are learning the UI map. Write the map down in the same session so the next pass can be a script.

Computer Use is not the place to check twenty validation messages. Each of those is a unit or component test.

## Do not add a test when

- The same behavior is already asserted at a lower layer and this new test only repeats it through a slower shell.
- The assertion is "the function was called" and the caller does not depend on that call.
- You cannot say what failure would mean for a person.

## Cost

A unit test should be milliseconds. A Playwright test should be seconds and cover one path. A Computer Use session spends a model and a person's attention. JEV may choose a stronger model for a hard pass. That choice does not add more sessions. It makes one session more capable.
`,
  },
  {
    relative: 'topics/testing/test-design.md',
    title: 'Test design',
    description: 'Equivalence classes, boundaries, states, decision tables, and properties that must always hold.',
    body: `
Design the cases before you write the code of the test. A pile of random inputs is not a design.

## Equivalence classes

Split inputs into classes where every value in the class should behave the same. Pick one representative from each class, plus the boundary. Classes for a "quantity" field often include: empty, non-numeric, negative, zero, one, a typical value, the maximum, one past the maximum, and a value with leading or trailing space.

If two values in a class can fail differently, the class is wrong. Split it.

## Boundaries

Bugs cluster at edges. For a limit of 1 to 99, test 0, 1, 99, and 100. For a string length of 255, test 254, 255, and 256. For a date range, test the first instant, the last instant, and one step outside each end. Off-by-one is the default hypothesis.

Inclusive versus exclusive must be written in the test name. "max" is ambiguous. "99 is accepted and 100 is rejected" is a specification.

## Decision tables

When two or more conditions combine, list the combinations that change the outcome. You do not need the full cartesian product when several rows share a result. You do need every row whose result differs, and one example of a row you claim is impossible.

Example shape:

| Signed in | Owns the record | Action | Result |
|-----------|-----------------|--------|--------|
| no | no | open | sign-in |
| yes | no | open | denied, record unchanged |
| yes | yes | open | the record |

## State

Draw the states the person can see: empty, draft, saving, saved, error, conflict. For each state, list the actions that are enabled and the one transition each action causes. Test:

- The happy transition.
- The action that must be disabled, by trying it from the keyboard as well as the pointer.
- A failure that returns to a state where the person's input is still there.
- A repeated action (double submit) that must not create a second record.

## Properties

Some behaviors are easier to state as properties than as examples. The reversed list, reversed again, equals the original. A sort is ordered and contains the same items. A encode/decode pair round-trips. A property test draws many inputs. Keep a seed so a failure replays.

## What to vary one at a time

Change one factor per test when you are locating a bug. Combine factors when the bug is the combination. Say which you are doing in the name.

## Oracles

| Oracle | Use it when |
|--------|-------------|
| Specification | The page, the schema, or software/user-manual.md says what should happen |
| Inverse | You can undo, decode, or recompute from the result |
| Comparison | A known-good previous version, used for regression |
| Property | A rule that holds for a whole class of inputs |
| Human observation | Computer Use or exploratory, then promote to a script |

If you have no oracle, you are exploring. Take notes. Do not assert that the current output is correct merely because it is current.

## Risk

Spend cases on the paths that lose data, charge money, grant access, or cannot be undone. A theme toggle needs one test. A save path needs the boundaries, the failure, and the retry.
`,
  },
  {
    relative: 'topics/testing/unit.md',
    title: 'Unit testing',
    description: 'How to write a unit test that fails for the right reason: structure, fakes, names, and what not to mock.',
    body: `
A unit test calls the behavior under test in-process. It does not open the real product window, the real network, or a live model.

## Shape

Arrange the inputs and the fakes. Act once. Assert the outcome the caller cares about. If you need a second act, it is often a second test, or the scenario is a workflow that belongs in an integration test.

Prefer several small tests over one test with many assertions about unrelated fields. Several assertions about the same result are fine: status and message together describe one outcome.

## Names

state the condition and the result. Examples of the shape, not of a specific product:

- rejects an empty name
- accepts the minimum length
- keeps the previous value when save fails
- returns the items in the requested order

Avoid "test1", "should work", and "edge cases".

## What to fake

Fake the boundary you do not own and cannot trust to be fast and stable: clock, random source, network, filesystem when the test is about logic rather than files, and a model endpoint.

Do not fake the unit you are testing. Do not fake a pure helper that lives next to it. A test full of mocks that only asserts a mock was called proves the test, not the product.

A fake implements the small behavior the unit needs. A stub returns a canned value. A spy records calls. Use a spy when the call itself is the contract, such as "the error was logged and the user still received a safe message". Prefer asserting the return value or the state change.

## Errors

Test the failure the caller must handle: invalid input, a dependency that throws, a dependency that returns a shaped error. Assert both the signal the caller sees and that no partial write escaped. Swallowing the error and returning success is a product bug. Catching it in the test and ignoring the assertion is a test bug.

## Time, randomness, and order

Pass a clock in, or freeze it. Seed the random source. Sort only when the product promises an order. If the product does not promise an order, compare as a set.

## Tables

When the same act applies to many inputs, a table is appropriate. Each row still needs a name. Do not hide a different behavior in a row that shares nothing with the others.

## Coverage

Coverage shows lines you never executed. It does not show missing assertions. A line can be executed by a test that never checks the result. After a suite is green, ask which boundary from topics/testing/test-design.md has no row. Add that row. Do not chase a percentage by asserting nothing on already-covered lines.

## Snapshots

A snapshot of a large rendered tree or a whole object fails when anything moves. Use it for a stable serialized contract you intend to review line by line. For a UI, assert the role and the name. For a function, assert the fields that matter.

## In this repository

Unit and integration tests use Vitest. Domain code must stay free of Electron and React so it can be tested without a window. See topics/frameworks/vitest.md. Run the focused test file while you edit, then the suite the change can affect.
`,
  },
  {
    relative: 'topics/testing/integration.md',
    title: 'Integration testing',
    description: 'Test real modules across a boundary without turning the test into a full product run.',
    body: `
An integration test answers: do these real pieces agree? Keep every piece that contains the bug. Replace only the outside world.

## Good subjects

- A parser and the schema that accepts its output.
- A handler that writes a JSON record and the reader that loads it back.
- A form component and the validation function it calls.
- A client and a local fake that speaks the real response shape.

## Poor subjects

- Two mocks asserting they called each other.
- The entire app, the real network, and a live account. That is an end-to-end test, and it should be rare.
- A single pure function. That is a unit test.

## Contracts

Write down the request and the response you both rely on: fields, types, and which fields may be absent. The provider test fails if a required field disappears. The consumer test fails if it reads a field the contract does not promise. Optional fields need a case where they are missing so the consumer does not assume them.

## State and cleanup

Use a temporary directory or an isolated fixture. Delete it even when the assertion fails. A test that depends on a file left by the previous test will pass alone and fail in the suite, or the reverse. Both are defects in the test.

## Failures of the dependency

The real modules should still be in the test when you simulate a dependency failure: timeout, malformed payload, conflict, unauthorized. Assert the user-visible or caller-visible outcome and that canonical data was not half-written. For a library of JSON files, a failed save leaves the previous file intact.

## Parallelism

Do not share a port, a fixed temp path, or a global singleton between tests that can run together. Give each test its own directory and its own port if it binds one.
`,
  },
  {
    relative: 'topics/testing/regression.md',
    title: 'Regression testing',
    description: 'Turn every escaped bug into a test, and keep the suite honest when behavior changes on purpose.',
    body: `
A regression test is a test that exists because the behavior once went wrong, or because losing it would be expensive. The suite you run on every change is the regression suite. It is not a separate phase you do only before a release.

## When a bug is fixed

1. Reproduce it with a test at the lowest layer that still fails on the old code. Prefer a unit test. Use Playwright only when the bug is in the wiring or the UI. Use Computer Use only to discover the steps, then encode them as a script if a selector exists.
2. The test name mentions the symptom a person would report, not the internal function you suspect.
3. Confirm the test fails before the fix. A test that passes before the fix does not guard the bug.
4. Apply the fix. The test passes. Neighboring tests still pass.
5. Leave the test in the suite. Deleting it after the fix removes the guard.

## Characterization

When you must change code that has no tests, first pin the current behavior with characterization tests, including behavior you suspect is accidental. Mark any assertion you believe is wrong. Change the code only after those tests exist. Then update the assertions that describe the intended new behavior, and say why.

## What the suite must keep green

- Save and reopen.
- The validation boundaries.
- Authorization: a person who must not see a record still cannot.
- Undo, when the product has it.
- The empty, error, and loading states of the main screen.
- Any bug already recorded in software/ as a known fix.

## Changing behavior on purpose

Update the test in the same change as the product. The diff of the test should read as the new specification. A drive-by rewrite of unrelated assertions hides the real change. Do not weaken an assertion to make a red test green.

## Quarantine

A flaky test is a broken signal. Fix the cause: a race, a shared fixture, an animation, a real dependency. Skipping it is allowed only with a named owner and a link to the bug, and it comes back. Retrying the suite until it passes hides the flake. See topics/testing/failures-and-flake.md.

## Before a release

Run the regression suite on the build you will ship, not on a developer tree with local patches. Smoke is additional. Smoke does not replace the suite. Record the build identity next to the result.
`,
  },
  {
    relative: 'topics/testing/end-to-end.md',
    title: 'End-to-end testing',
    description: 'A few full paths through the assembled product, and how to keep them from becoming the whole suite.',
    body: `
An end-to-end test starts the product the way a person does and finishes one job they care about. It protects wiring, configuration, and the main success path. It is the wrong tool for every boundary of every field.

## How many

A small product can live with a handful: launch, the primary job, save and reopen, and one denied or failed path. Add another only when a lower-layer test cannot see the bug.

## How to write one

- Start from a known fixture, not from whatever was left on a developer's machine.
- Use the UI map in software/ui-map.md for selectors.
- Assert the outcome the person came for: the file exists, the title is on screen, the error text is the one in the manual.
- Keep secrets and real customer data out of the fixture.
- Make the teardown return the machine to the start state.

## Playwright for the browser

Browser end-to-end tests in this desk are Playwright scripts. They run with no model. Wait on a condition the product promises, such as a heading or a status text. Do not wait a fixed number of milliseconds. See topics/frameworks/playwright.md.

## Desktop

A Windows desktop path that has no accessible selector is Computer Use, approved by a person, with a step limit. Record the selectors you discover into the UI map so the next run can be a script. See topics/testing/computer-use.md.

## Failure output

On failure, keep the URL or window title, the last action, a screenshot, and the console or main-process error if there is one. A red test with no artifact wastes the next person's time. See topics/testing/reporting.md.
`,
  },
  {
    relative: 'topics/testing/ui-automation.md',
    title: 'UI automation',
    description: 'Selector rules, waits, assertions, and how a UI script stays stable.',
    body: `
Automate the UI the way a person perceives it. The accessibility tree is the contract. CSS structure is an implementation detail.

## Selectors, in this order

1. Role and accessible name: button named Save, heading named Projects, textbox named Email.
2. Label associated with the control.
3. Placeholder only when the product has no label. Then the product has a UX defect. Record it, and still automate with the placeholder until the label exists.
4. Test id when the control is custom and has no accessible name. Put the id in software/ui-map.md.
5. Text that the person reads, when it is stable.
6. CSS or XPath only as a last resort, and only when the UI map says why.

A selector that walks three anonymous divs will break on a layout change that a person would not call a bug.

## Assertions

Assert what the person can check:

- The heading or the status text.
- The enabled or disabled state of the action they need.
- The URL or the document title when navigation is the behavior.
- The value they typed, still present after a failed submit.
- A row that appeared or disappeared.

Do not assert a CSS class, a React state variable, or the number of divs.

## Waits

Wait until the assertion's condition is true, with a timeout that means "the product failed", not "the machine was slow by 50 milliseconds". Auto-waiting queries are the default in Playwright and Testing Library. A fixed sleep hides a race and slows the suite.

If you must wait for a network call, wait for the UI that the call produces. The spinner disappearing is a user-visible condition. The internal request id is not.

## Isolation

Each test signs in or opens its own fixture. Tests must not depend on a previous test having clicked through setup. Share a setup function. Do not share a live page that already has unknown state.

## What stays out of the script

- Every permutation of a validator. Those are unit tests. The UI test covers one invalid example and one valid example so the message is actually wired to the screen.
- Pixel-perfect comparison of a whole window, unless you are explicitly guarding a visual baseline and you accept the review cost. Prefer topics/testing/visual-and-states.md.

## Artifacts

On failure: screenshot, the selector you used, and the accessible name you expected. Trace when the failure is a timing issue you cannot see in the screenshot.
`,
  },
  {
    relative: 'topics/testing/computer-use.md',
    title: 'Computer Use',
    description: 'When a person-driven GUI pass is appropriate, how to bound it, and how to turn it back into a script.',
    body: `
Computer Use drives a browser or a Windows desktop with the pointer and the keyboard. It is for a path a script cannot address yet. It always waits until a person clicks Approve. Emergency Stop ends the live session. JEV chooses the model. Approval is separate from that choice.

## Before you start

Read software/overview.md, software/user-manual.md, and software/ui-map.md. If those pages do not say how to launch the product and what the main controls are called, stop and fill them. Driving a product you cannot name is how sessions wander.

Write a charter of one paragraph: the job, the start state, the outcome that means success, and the step budget. A budget of a few dozen actions is already large. If the charter needs more, split it or write a script.

## During the session

- Prefer the control the UI map names.
- After each action, look at the result before the next action. A click that did nothing is information. Clicking again in a tighter loop is not a strategy.
- Stay inside the approved window and the allowed URLs. Browser QA on this desk is loopback.
- Do not invent menus that the manual does not mention. If the control is missing, record a product gap.
- Stop when the outcome is visible, when the step budget is spent, or when the screen is not the one you expected.

## After the session

Write what happened in the language of topics/testing/reporting.md: steps, expected, actual, build. Promote anything with a stable selector into a Playwright or unit test so the next run does not spend a model. Update the UI map with the names you confirmed.

## What Computer Use is not

It is not the regression suite. It is not a way to skip Approve. It is not a place to try a stronger model on every case. Most cases stay scripts with no model while they run.
`,
  },
  {
    relative: 'topics/testing/exploratory.md',
    title: 'Exploratory testing',
    description: 'Charters, session notes, and heuristics for finding bugs that a script will not invent.',
    body: `
Exploratory testing is designed learning. You choose the next step from what the product just did. It is not random clicking, and it is not a substitute for the regression suite.

## Charter

One sentence: Explore <area> with <resource> to discover <information>. Include a time box. Example shape: Explore save and reopen with a file that has unsaved edits, for 25 minutes, to discover whether the person's work can be lost.

## Session notes

Record time, build, what you tried, what you expected, and what happened. A bug note is specific enough that someone else can repeat it. A question note is something the manual does not answer. Questions become software/ updates or product gaps. Bugs become regression tests.

## Heuristics you can apply on purpose

Vary one of these and watch what breaks:

- Empty, huge, and exactly-at-the-limit data.
- Repeat the action. Undo it. Repeat undo.
- Leave and come back: navigation, reload, restart.
- Interrupt: cancel mid-save, close the window, switch away.
- Start from the keyboard only, then from the pointer only.
- Two ways to the same place. They should agree.
- The reverse of a successful path.
- A second person or a second role, if the product has roles.
- The state you are not supposed to reach, reached by the back button or a stale link.

Consistency: the same word for the same thing, the same place for the same action, the same result for the same input. Inconsistency is a bug even when both behaviors "work".

## Output

Every session ends with one of: a regression test, a UI-map correction, a charter for a follow-up, or an explicit "nothing new". "Nothing new" is a valid result. A transcript with no conclusion is not.
`,
  },
  {
    relative: 'topics/testing/accessibility.md',
    title: 'Accessibility testing',
    description: 'Keyboard, names, focus, contrast, and checks that do not depend on color alone.',
    body: `
Test accessibility as behavior, not as a score. A score can be green while the main task is impossible from the keyboard.

## Keyboard

Every action a person can do with a pointer has a keyboard path. Tab reaches controls in an order that follows the visual order. Enter or Space activates the control that focus is on. Escape closes a dialog and returns focus to the control that opened it. A dialog traps focus until it closes. Focus is visible. A custom control that hides the focus ring fails this check.

## Names

Every control has an accessible name a script and a screen reader can find. Icons without a name fail. Placeholder text is not a label. A group of radio buttons has a group name. Errors are tied to the field they describe.

## Contrast and color

Text and its background meet a contrast a person with low vision can read. Do not use color as the only signal of error, selection, or status. Pair it with text or an icon that has a name.

## Motion and time

An action that depends on a short time limit needs a way to extend or avoid it, unless the limit is the point of the product. Anything that moves should be pauseable when it is not essential.

## Zoom and reflow

At a larger text size the page still works: no clipped labels, no overlapping buttons, no horizontal scroll for a simple form. Test the empty state and the error state at that size too. They are where overflow shows up.

## Automation and judgment

Automated checks catch missing names, some contrast failures, and some invalid structure. They do not tell you whether the focus order makes sense or whether the error text tells the person what to do. Run the checks, then do the keyboard pass yourself or with Computer Use under a charter. Record failures as bugs with the control's name and the key you pressed.

See topics/quality/accessibility.md for how to build the interface so these tests pass.
`,
  },
  {
    relative: 'topics/testing/visual-and-states.md',
    title: 'Visual checks and UI states',
    description: 'Empty, loading, error, success, disabled, and the layout defects worth failing a build over.',
    body: `
Look at states on purpose. A screen that only looks right with happy data is unfinished.

## States to open

- Empty: first run, no records, no search hits. The screen says what is missing and the one action that fills it.
- Loading: a wait the person can see, without a layout jump when the data arrives.
- Error: the message says what failed and what to do. The input is still there.
- Success: confirmation that matches the action they took, then a sensible next place.
- Disabled: the control looks inactive and does not activate from the keyboard.
- Focus and hover: visible, and not the only way to discover the action.
- Overflow: a long name, a long error, a narrow window.
- Dense data: many rows, a wide table, a nested tree.

## Layout defects that are bugs

- Text clipped or overlapping another control.
- Two controls so close that the wrong one is easy to hit.
- Alignment that implies a relationship the content does not have, or breaks a relationship it does have.
- A primary action that does not look primary, so the person hunts.
- A scrollbar that appears and shifts the page when a message arrives.
- Inconsistent spacing inside one screen: the eye reads that as unfinished.

## What not to fail

A one-pixel difference against a screenshot from another operating system scale is not automatically a bug. Prefer assertions on structure and a short list of layout rules. Use a screenshot as evidence attached to a bug, with the window size and the scale written down.

See topics/quality/ui.md for the rules the screen should already follow.
`,
  },
  {
    relative: 'topics/testing/performance.md',
    title: 'Performance testing',
    description: 'Budgets, what to measure, and how to keep a performance check from becoming noise.',
    body: `
A performance test has a budget and a scenario. "It felt slow" is a bug report starter, not a test.

## Write the question

Name the action, the data size, the machine class if it matters, and the limit. Example shape: opening a library of N records shows the first screen within the budget on a developer machine, without a model call.

Measure what the person waits for: time to the useful screen, time to the result of the action, or a frame rate while they drag. Measure once you have warmed up, and measure more than once. A single sample is a story.

## What usually matters

- The first useful paint after launch.
- A save or a search at the largest size you claim to support.
- A list that stays responsive while it scrolls.
- A repeat of the same action that gets slower every time. That is a leak or unbounded work. It is a bug even if the first run is inside the budget.

## What to avoid

- Microbenchmarks of a function nobody waits on, unless you are comparing two implementations of a known hot path.
- Asserting a millisecond value so tight that a different CPU fails the test. Use a budget with room, or compare against a baseline from the same machine and fail only on a large regression.
- Running the check while a model, a browser install, or another heavy process is contending, and then treating the number as a product property.

## When it fails

Record the scenario, the budget, the observed times, and the build. Profile before you change code. A fix without a measurement is a guess. Add the check to the suite only when it is stable enough to trust. Otherwise keep it as a manual charter with the numbers written in the note.
`,
  },
  {
    relative: 'topics/testing/security-checks.md',
    title: 'Security checks',
    description: 'Confirm the product enforces authentication, authorization, input handling, and secret hygiene.',
    body: `
These checks confirm the product keeps its own promises. They are ordinary tests with an oracle from the specification. They are not instructions for breaking into a system.

## Authentication

A person who is signed out cannot use a feature that requires a session. A bad credential gets a generic failure, not a hint about which half was wrong, unless the product has deliberately chosen otherwise and documented it. Session end actually ends access.

## Authorization

A person who may see their own records cannot see another person's by changing an identifier, a query, or a path. The attempt leaves the other record unchanged. Hide and disable are not enough: the action must fail on the server or in the service that owns the data, not only in the button.

## Input

Values outside the equivalence classes are rejected or safely encoded. The product does not execute text the person typed as if it were a command or markup, unless that is the product. Error text does not include secrets, stack traces aimed at the person, or another person's data.

## Secrets

API keys, tokens, and passwords are not in the wiki, the repository, screenshots, or logs you attach to a bug. A test fixture uses a fake secret. A test that prints a real key is a defect in the test.

## Dependencies and files

A library of files rejects a path that escapes the library root. An upload or an import does not overwrite an unrelated file. Canonical records stay valid JSON or Markdown after a rejected write.

## Reporting

Report the promise that broke, the role you used, and the outcome you observed. Do not include a working bypass for someone else to reuse. Hand exploit detail to the maintainer in private, the way SECURITY.md describes, rather than pasting it into the wiki.
`,
  },
  {
    relative: 'topics/testing/data-fixtures-oracles.md',
    title: 'Fixtures, data, and oracles',
    description: 'How to build test data, what makes a good expected value, and how to keep fixtures small.',
    body: `
A fixture is the smallest world in which the behavior can occur. Extra records hide the cause of a failure.

## Build data on purpose

Give each record only the fields the test reads. Name them after their role: empty project, project at the name-length limit, project owned by someone else. A factory with overrides beats a shared JSON blob that every test secretly depends on.

When the product persists files, use a temporary directory per test. Copy a golden file in. Assert the file you meant to change, and assert a neighbor you meant to leave alone.

## Time and locale

Fix the time zone and the locale when the assertion includes a date, a number, or a sort order. A test that passes in one region and fails in another is nondeterministic from the suite's point of view.

## Golden files

A golden file is an oracle you have reviewed. Store it next to the test. A failure shows a diff. Update the golden file only when the new output is what you now intend, and review the diff as carefully as product code. Do not regenerate goldens in bulk to go green.

## Oracles that lie

- The output of the function under test, saved on the same day you wrote the bug.
- A screenshot you never looked at.
- A mock that returns success because the test arranged success.
- The absence of an exception. Many bugs return a wrong value quietly.

## Sensitive data

Fixtures are synthetic. Names, emails, and files in the repo are obviously fake. Do not copy a customer's library into the suite.
`,
  },
  {
    relative: 'topics/testing/failures-and-flake.md',
    title: 'Failures and flaky tests',
    description: 'How to read a red test, and how to stop retries from hiding a real defect.',
    body: `
A red test is a signal. The first job is to learn what it is signaling. The second job is to make the signal stable.

## Read it in this order

1. The test name and the assertion message. They should already say expected and actual.
2. The first failure, not the cascade after the process was left dirty.
3. Whether it fails alone. If it fails only in the suite, the tests share state.
4. Whether it fails on a second run. If it sometimes passes, treat it as a flake immediately. Do not rerun until you are lucky and move on.

## Causes of flakes

- A fixed sleep that is sometimes too short.
- A selector that matches two elements, and the wrong one wins the race.
- Animation or a transition you asserted mid-way.
- The clock, a random id, or a sort that is not specified.
- A port, a file, or a user left behind by another test.
- A real dependency you did not mean to call.

Replace the sleep with a wait for the condition. Isolate the fixture. Freeze the clock. Assert the condition the product promises, not a frame in the middle of a transition.

## Retries

A retry in CI hides the flake and still ships it. Allow a retry only as a temporary measure with a bug filed, and prefer one retry on a known quarantined test over three retries on the whole suite. The quarantine list is short and reviewed.

## Order

Shuffle test order when you can, or at least run the new test first and last. A failure that moves is shared state. Find the leftover file, singleton, or database row.

## Deleting a test

Delete a test when the behavior is gone on purpose, or when the test never asserted anything a person could care about. Do not delete a test because it is hard to fix. A deleted regression test is how the bug returns.
`,
  },
  {
    relative: 'topics/testing/reporting.md',
    title: 'Reporting results',
    description: 'What a bug report and a pass report must contain so the next person can act.',
    body: `
A result someone else can act on includes the build, the role, the steps, the expected outcome, and the actual outcome. Anything less is a rumor.

## A failure

- Product and build, or the commit you ran against.
- Environment: Windows version, browser, window size or scale if the bug is visual, and whether a library was open.
- Start state: empty library, fixture name, signed-in role.
- Steps, numbered, with the control names from the UI map.
- Expected, from the manual, the test, or the specification.
- Actual, including the exact message text.
- Evidence: screenshot, log line, or the test name that fails.
- Scope: does it happen every time, only after a restart, only with a large file.

Write the actual message. Paraphrase loses the clue.

## A pass

Say what you ran, on which build, and what you did not run. "Tested" without a list is not a pass. A green unit suite does not cover a Computer Use charter you skipped.

## Severity, in the person's terms

- Data loss or a security promise broken: stop the release line you are on.
- The main job cannot be finished: fix before you call the build good.
- A workaround exists and the main job survives: record it, with the workaround written as steps.
- Cosmetic, with no loss of meaning: record it against topics/quality/ui.md so it is not dismissed as taste.

## Where it goes

A reproducible product bug becomes a regression test in the same work as the fix. A wrong sentence in the manual becomes an edit to software/. A missing control name becomes a line in the UI map. A gap in practice becomes an edit to topics/, as a proposal a person accepts.
`,
  },
];
