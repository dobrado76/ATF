import type { SeedPage } from './types.js';

export const QUALITY_PAGES: SeedPage[] = [
  {
    relative: 'topics/quality/code.md',
    title: 'Code quality',
    description: 'What good code looks like when you review or write a change: names, structure, errors, and boundaries.',
    body: `
Code quality is behavior a later reader can trust. Style tools catch the surface. Review catches the rest.

## Names

A name says what the value means in the product, not how it is stored. prefer libraryRoot over path2, and pendingApproval over flag. A boolean reads as a predicate. A function reads as a verb. If you need a comment to explain the name, rename it.

Abbreviations are fine when the team already says them out loud. Invented ones are not.

## Size and shape

A function does one job the name can cover. When a function validates, writes, notifies, and formats a message, a test cannot fail for one reason. Split it at the jobs.

A module owns one reason to change. UI rendering does not own file persistence. Domain rules do not import the windowing toolkit. In this repository, packages/domain stays free of Electron and React.

Deep nesting is a missing name. Extract the condition or return early. Early returns for the invalid cases leave the main path readable.

## Errors

Fail where the failure can be told to the caller in their terms. Do not catch an error and continue as if the action succeeded. Do not log a secret. A partial write is worse than a clean refusal: write to a temporary file and replace, or leave the previous canonical file untouched.

Error types or result values are part of the contract. A thrown string, or a boolean false that means three different failures, forces every caller to guess.

## Duplication

Duplicate a line twice before you invent a helper. Duplicate a rule, and you will fix only one copy. When you extract a helper, the helper's name is the rule. Do not build a second copy of a subsystem this product already has. Search first.

## Comments

Comment why: a constraint, a bug number, a reason the obvious code is wrong. Do not comment what the next line already says. Delete comments that drifted from the code. The test is often the better explanation of what.

## Data

Canonical product data is human-readable JSON or Markdown in the library, validated before the write. Generated indexes are disposable. Do not introduce a hidden database as the source of truth. Do not store secrets in the library or the wiki.

## Review checklist

- The change matches the test names. If the tests only assert mocks, the change is unproved.
- Unauthorized and failure paths are explicit.
- Names match the words in software/ and the UI.
- No drive-by reformatting of unrelated lines.
- No key, token, or customer data in the diff.
`,
  },
  {
    relative: 'topics/quality/coding-style.md',
    title: 'Coding style',
    description: 'TypeScript and JavaScript style for this repository and for products you test: types, async, modules, and formatting.',
    body: `
Formatting is automated. Meaning is not. Match the file you are editing. A second style inside one file is a defect even when both styles are valid.

## TypeScript

- Type the boundary: function arguments, return values, and the JSON you accept from disk or the network. Infer the locals.
- Prefer a specific type over any. unknown is acceptable at a boundary you immediately narrow. any disables the check you needed.
- A union of string literals beats a bare string for a closed set of states: pending, approved, stopped.
- Optional means absent is allowed. Do not use null and undefined for the same absence in one API.
- Do not silence the compiler with a cast unless the next line proves the cast. A cast is a claim. Test that claim.
- Readonly where a caller must not mutate the value you handed them.
- Discriminated unions for results: ok true with a value, ok false with a message. Callers then have to handle both.

## Async

- await a promise you care about. A floating promise hides the failure.
- Catch at the boundary that can tell the person or the caller. Attach enough context to act, and no secrets.
- Timeouts are part of the contract with the network. A hang is a bug.
- Do not mix callbacks and promises in new code.

## Modules

- Import from the public surface of a package, not from a deep file that is an accident of layout, when a surface exists.
- A file that only re-exports can stay. A file that runs work at import time surprises tests. Keep import side effects out.
- Circular imports are a design error. Split the type or the helper that both sides need.

## Control flow

- === unless you have a documented reason to coerce.
- Default in a switch that claims to be exhaustive should be unreachable, and typed so a new union member fails the build.
- Guard clauses first. The happy path last, at the left margin.

## Comments and formatting

- The formatter owns line breaks. Do not hand-align unless the file already does and the project has no formatter.
- Public functions that encode a non-obvious constraint get a short comment or, better, a test name.
- TODOs name the condition that removes them. An unnamed TODO is permanent noise.

## This repository

- Node 20 or newer.
- Canonical writes go through schema validation.
- Domain logic is tested with Vitest without a window.
- AI output that would change canonical records stays a proposal until a person applies it.
- Computer Use stays pending until Approve.
- Internal packages are imported as @mmg/*. The product name is Automated Testing Framework. Do not rename imports as a drive-by.

## When you are testing someone else's code

Match their formatter and their existing module style. A test file that invents a new assertion dialect is harder to trust. Put new tests next to the code they protect, in the project's existing test folder and runner. See topics/frameworks/overview.md.
`,
  },
  {
    relative: 'topics/quality/ui.md',
    title: 'UI quality',
    description: 'Visual hierarchy, spacing, alignment, states, and the checks that make a screen look intentional.',
    body: `
UI quality means a person can see what matters, what they can do, and what just happened, without decoding the layout.

## Hierarchy

One primary action per view. It looks primary: placement, contrast, and the verb. Secondary actions look secondary. Destructive actions look distinct and sit away from the primary, so a slip does not delete.

The title of the screen matches the job. A section heading introduces the block under it. If you removed the heading and the block still made sense, the heading was noise. If the block does not relate to the heading, the structure is wrong.

## Alignment and spacing

Controls that belong together sit together, with less space inside the group than between groups. Align labels and fields to a column. Align numbers to the right when people compare them. Ragged alignment with no purpose reads as broken.

Use a small set of spaces and reuse them. Mixing many paddings in one dialog is a defect. The screen should still look aligned when a label is long and when a value is empty.

## Type

One family, a short scale of sizes, and a weight for emphasis. Body text is large enough to read at a desk. Do not convey structure by color alone. Muted text is for secondary facts, not for the only copy that explains an error.

## States, drawn on purpose

Default, hover, focus, active, disabled, loading, empty, error, and success are different pictures. Disabled is not "the same button, but you hope they do not click". Focus is visible on a keyboard path. Loading does not shift the layout when it ends. Empty is a designed screen, not a blank hole.

Selected is visible without relying on color alone.

## Density

This desk prefers a compact desktop density with enough padding that targets are easy to hit and rows are easy to scan. Cramped text that touches a border is a bug. A page with a few controls stranded in a vast empty region is also a bug: group them.

## Icons

An icon that is the only label needs an accessible name and a tooltip. Standard metaphors only: a trash can for delete, a pencil for edit. A novel icon needs a word. Do not ship a row of unexplained glyphs as the whole toolbar.

## Motion

Motion explains a change of place or state. It does not delay the task. Respect a person's reduced-motion setting when the platform provides one.

## Consistency

The same action has the same name and the same place across screens. Save does not become Apply on the next dialog unless the meaning is actually different, and then the words must say how. See topics/quality/interface-copy.md.

## Review

Open the screen at the size a person will use, and at a narrower size. Tab through it. Trigger empty and error. If you cannot tell which action is primary, the hierarchy failed. See topics/testing/visual-and-states.md.
`,
  },
  {
    relative: 'topics/quality/ux.md',
    title: 'UX quality',
    description: 'Make the next step obvious: recognition, feedback, recovery, defaults, and wayfinding.',
    body: `
UX quality means a person who knows their job can finish it without learning your internal model.

## The next step is visible

The primary action is on the screen they are already looking at. Do not hide the only path in a menu they have no reason to open. Advanced options can be disclosed. The main path cannot.

## Recognition over recall

Show choices. Remember the last library, the last filter, and the last mode when that is the person's intent. Do not ask them to retype an identifier you already have. Labels on controls beat a legend printed somewhere else.

## Their language

Use the words the person uses for their work. A database name, a schema field, or an internal code is a leak. If the manual and the button disagree, fix one of them in the same change.

## Feedback

Anything that takes time shows that it started and when it finished. A click with no change looks broken. A success message names the thing that succeeded. An error says what failed and the next step, and it leaves their input in place.

Optimistic UI is allowed when you can undo or when failure is rare and visibly repaired. It is not allowed when failure would look like data loss.

## Recovery

Undo beats a confirm dialog for reversible actions. Confirm when the action destroys something they cannot get back, and name the thing: Delete "Quarterly plan", not Are you sure?

A failed save does not clear the form. A navigation mistake has a way back. Closing a dialog returns focus to the control that opened it.

## Defaults

The default is the safe, common choice. A dangerous option is not pre-selected. An empty required field is better than a silent wrong default the person will not notice.

## Wayfinding

The person can answer: where am I, what can I do here, and how do I get back. The window title, the screen heading, and the selected navigation item agree. A deep screen links to its parent in a way that is visible.

## Fewer concepts

Do not introduce a second name for the same object. Do not ask them to build a configuration object before they can do the job once. The first-run path creates the minimum and lets them refine it.

## Speed of understanding

A new screen should be graspable by reading labels, not by reading a paragraph of help. Help is for the exception. If every person needs the paragraph, the screen is wrong. Move the meaning into the labels and the default.

## Test it

Watch a path with the manual closed. Count hesitations. Each hesitation is a candidate bug against this page, even when the click eventually works. See topics/testing/exploratory.md.
`,
  },
  {
    relative: 'topics/quality/accessibility.md',
    title: 'Accessible interface design',
    description: 'Build controls so keyboard, names, contrast, and text size work before the accessibility test starts.',
    body: `
Design the accessible behavior. Do not paint a control and hope a later pass adds a name.

## Every control

- A native control when one exists. A div with a click handler is a last resort, and then it needs a role, a name, keyboard activation, and a visible focus.
- An accessible name from a label, not from a placeholder and not from a neighboring paragraph the platform will not associate.
- A focus style that meets contrast against the control. Do not remove the outline unless you replace it with something at least as visible.
- A hit target large enough to hit without precision. Spacing between targets matters as much as the target size.

## Structure

- One heading hierarchy that matches the visual sections.
- Landmarks so a person can skip to the main work.
- A dialog is a dialog: labelled, focused on open, dismissed with Escape, focus returned on close.
- Tables are tables when the data is a table. A grid of divs is invisible to the tools that would test it.

## Text

- Contrast of text against its background is sufficient for body text and for the muted secondary text. If muted text fails contrast, it is too muted.
- Line length and line height keep paragraphs readable. All-caps for long labels is harder to read. Use it for short eyebrow labels only, if at all.
- The page still works when text is enlarged. Allow wrapping. Do not fix heights so tightly that enlarged text is clipped.

## Meaning

- Color is paired with text or a shape.
- Audio is paired with a visible signal.
- A time limit is avoidable or adjustable.
- Motion is not required to understand the state.

## Errors

The error is announced and associated with the field. Moving focus to the first error is appropriate. Moving focus on every keystroke is not.

Test with topics/testing/accessibility.md. A design that needs a special test workaround is not done.
`,
  },
  {
    relative: 'topics/quality/interface-copy.md',
    title: 'Interface copy',
    description: 'Labels, buttons, empty states, and errors that tell a person what to do.',
    body: `
Interface copy is part of the behavior. A test can assert the exact string. Write the string so that assertion is worth keeping.

## Buttons and links

A verb, specific about the object when the object is not obvious. Save changes. Delete library. Approve session. Avoid Click here, OK when OK discards work, and Submit.

The button and the heading agree. If the heading is Delete library, the button is Delete library, not Yes.

## Labels

A field label stays visible. A placeholder is an example, not the label, and it disappears when the person types, so it cannot be the only instruction. Required is marked in a way that is not color alone.

## Errors

Say what happened and what to do. "Name is empty. Enter a name." beats "Invalid input" and beats a raw exception. Do not blame the person. Do not say "oops". Do not show a stack trace as the message.

One error, next to the field, plus a summary if many fields failed. The words match the label of the field.

## Empty

Say what this area is for and the action that fills it. "No libraries yet. Create a library." beats a blank panel.

## Confirmations

Name the irreversible thing. Offer a clear cancel that does not look like the destructive action.

## Tone

Calm, brief, and concrete. The same term across the product. Pick one of sign in or log in and keep it. Pick one of delete or remove and keep the distinction if both exist: delete destroys, remove detaches.

## In tests

Assert the string the person needs. If you change the string, change the test in the same commit and treat it as a behavior change, because it is one.
`,
  },
];
