import type { SeedPage } from './types.js';

export const PRODUCT_PAGES: SeedPage[] = [
  {
    relative: 'software/overview.md',
    title: 'Software under test',
    description: 'Facts about the product in this library: name, how to launch it, and what a release must prove. Practice lives under topics/.',
    body: `
This page is only about the product this library tests. How to test in general is under topics/testing/overview.md. How a screen should behave is under topics/quality/ui.md and topics/quality/ux.md. Do not paste those pages here. Record the deltas.

## Facts to fill for this library

- Product name:
- Version or build you are testing:
- Kind: web, Windows desktop, or both. If one of the category packs applies, link it.
- How a tester launches it, including the working directory and the URL if it is loopback:
- Where the data lives, and how to get a clean fixture:
- Accounts or roles, and which role may do what:
- What "done" means for a release of this product:

Until those lines are filled, Computer Use should not start. A script can still be written against a unit you can run without the GUI.

## What agents must read before a pass

1. This page, for launch and scope.
2. software/user-manual.md, for the jobs a person does.
3. software/ui-map.md, for names and selectors.
4. The matching categories/ page, for genre failure modes.
5. topics/testing/choosing-a-test.md, to decide script versus Computer Use.

## Known deltas

List only what is different from the practice pages. Example shape:

- This product calls the primary action "Commit" and it cannot be undone.
- The main window title is stable and must be used to lock Computer Use.
- Save writes a folder of JSON. A failed save must leave the previous folder intact.
`,
  },
  {
    relative: 'software/user-manual.md',
    title: 'User manual',
    description: 'The jobs a person does in this product, written as steps a test can follow.',
    body: `
Write the jobs, not a tour of menus. Each job is a test charter you could automate later. Genre conventions stay in categories/. Widget names and selectors stay in software/ui-map.md.

## Template for a job

Name: the words a person would use.

Start: what is already true. Empty library, a fixture file, a signed-in role.

Steps: numbered, using the control names from the UI map.

Done: what they can see or what file exists.

Undo or failure: what happens if they cancel, if the name is empty, or if the disk write fails.

## Jobs to document first

Document these before you document preferences and theme:

1. First launch and creating the first piece of work.
2. The primary job the product exists to do.
3. Save, close, and reopen, including unsaved changes.
4. The mistake a person is most likely to make, and how they recover.
5. The action that cannot be undone.

## Quality bar for the prose

A step names a control. "Go to the settings area" is too vague if the control is a button named Settings in the top bar. Match topics/quality/interface-copy.md: the manual and the button use the same verb.

If a step is different from a normal web or desktop convention, say so. If it matches topics/quality/ux.md, you do not need to repeat the principle. Link the job and move on.

## Keeping it true

When a test finds that a step is wrong, fix this page in the same change as the test or the bug note. A manual that describes a wish is a product bug or a documentation bug. Mark which.
`,
  },
  {
    relative: 'software/ui-map.md',
    title: 'UI map',
    description: 'Screen names, control names, selectors, and step limits for scripts and Computer Use.',
    body: `
Scripts and Computer Use cite this page. If a name is not here, look at the product and add it before you invent a selector.

## For each screen

- Window title or document title, exact.
- How you get here from the primary screen.
- Primary action: visible name, role, and selector if the role and name are not unique.
- Other actions a test will press.
- Where errors appear, and an example of the text.
- Where success appears.
- Keyboard shortcuts a person actually has, and what they do.
- Step budget for a Computer Use pass that starts here. A small budget forces a charter. See topics/testing/computer-use.md.

## Selector rules

Follow topics/testing/ui-automation.md. Record role and name first. Record a test id only when the product exposes one. Record a CSS path only with a reason and a note that it is brittle.

Example shape you should replace with this product's real controls:

- Screen: main window. Title: (fill).
- Primary action: button named (fill).
- Navigation: (fill the real items).
- Error surface: (fill: banner, field, dialog).

## Maintenance

When a label changes, this page and the test that asserts the label change together. A Computer Use session that discovered a control adds it here before the session note is considered done.
`,
  },
  {
    relative: 'categories/overview.md',
    title: 'Software categories',
    description: 'Genre packs for web, desktop, CAD, and video. Shared testing rules live under topics/.',
    body: `
Categories add the failure modes of a kind of software. They do not replace topics/testing/ or topics/quality/.

| Pack | Use it when |
|------|-------------|
| categories/web-app/overview.md | The product runs in a browser |
| categories/desktop-app/overview.md | The product is a Windows desktop app, including Electron |
| categories/cad/overview.md | The product edits geometry, drawings, or constraints |
| categories/video-editor/overview.md | The product edits a timeline of media |

A product can need two packs. A desktop shell that edits video uses both desktop and video. Vendor names, window titles, and selectors still go in software/ui-map.md.

Add a pack by writing another page under categories/ and linking it here. Keep it about the genre. If a sentence is true of all software, it belongs under topics/.
`,
  },
  {
    relative: 'categories/web-app/overview.md',
    title: 'Web application testing',
    description: 'Routes, sessions, forms, reload, and browser checks for a web product under test.',
    body: `
Use this pack with topics/frameworks/playwright.md and topics/testing/ui-automation.md. Put this vendor's routes and labels in software/.

## Session and routing

- A deep link opens the screen it names, or a clear not-found, not a blank shell.
- Reload keeps a saved document and drops only what was explicitly unsaved. Say which, in the manual.
- The back button does not submit a second payment, create a second record, or lose a draft without warning.
- Signing out makes the previous URL require sign-in again. The back button does not show the previous person's data.
- Two tabs: a save in one is visible in the other after a refresh, or the product warns about a conflict. Silent overwrite is a bug.

## Forms

- Submit once, submit twice, submit with Enter, submit with the button.
- Empty required fields, fields at the length limit, pasted text with spaces.
- The error stays next to the field after a failed response. The typed value stays.
- A slow response shows a pending state and ignores a second submit.

## Browser surface

- The document title changes with the screen so a person and a test can see where they are.
- Focus moves to the main heading or the first field when the screen changes, on purpose, not at random.
- Console errors during the primary job are bugs unless the manual documents a known noisy dependency.
- Loopback is the URL class this desk automates. Record the exact origin in software/overview.md.

## Responsive layout

Test the width the product claims. A desktop-only web app still has a minimum width. Below that, either it still works or it says so. Overflow that hides the primary button is a bug. See topics/testing/visual-and-states.md.

## Accessibility

The browser pack does not get a free pass. Keyboard and names follow topics/testing/accessibility.md. Automated browser checks are additional, not a replacement for a keyboard pass of the primary job.
`,
  },
  {
    relative: 'categories/desktop-app/overview.md',
    title: 'Windows desktop testing',
    description: 'Windows and Electron failure modes: close, scale, files, dialogs, and window identity.',
    body: `
Use this pack with topics/frameworks/electron-and-desktop.md. The window title and the main controls go in software/ui-map.md.

## Window

- The title is stable enough to identify the product, and it changes when the document name should be shown.
- Minimize, restore, and a second launch follow the product's rule: one instance or many. Test the rule it claims.
- Close with unsaved work asks, and Cancel keeps the work on screen.
- A modal dialog is in front, blocks the window behind it, and can be dismissed from the keyboard.

## Files

- Open, save, save as, and reopen round-trip the document.
- Save into a folder you cannot write. The error is visible and the last good file is unchanged.
- A path with spaces, a long path, and a missing file each have a defined result.
- External change: edit the file on disk while it is open. The product reloads, warns, or keeps a clear copy. Silent mixed content is a bug.

## Scale and input

- At 100 percent and at a higher Windows scale, labels are not clipped and the primary action is on screen.
- Keyboard shortcuts in the manual work, and they do not fire when a text field has focus unless that is the claim.
- Drag and drop of a file does what Open does, or it does nothing visible and safe. A drop that half-imports is a bug.

## Install and upgrade

If you ship an installer, a clean install and an upgrade over the previous version are both in scope. User data and the person's documents survive upgrade. Uninstall does not delete their documents.

## Automation

Prefer accessible names. When the surface is custom-drawn, say so in the UI map and use Computer Use with a step budget and Approve. Do not send input to a window you have not identified.
`,
  },
  {
    relative: 'categories/cad/overview.md',
    title: 'CAD testing',
    description: 'Documents, selection, history, units, and export checks for geometry and drawing tools.',
    body: `
CAD bugs lose work or change geometry the person did not mean to change. Bias tests toward that.

## Document

- Units are visible. A file created in one unit opens with those units, not a silent conversion.
- Save and reopen preserves geometry, layers or the equivalent grouping, and the view the manual says is persisted.
- Undo and redo one operation at a time, including a delete. Undo across a save follows the manual. If undo history is cleared on save, the manual says so and the test asserts it.

## Selection and commands

- Selection and the active command are different modes. The screen shows which mode you are in.
- A click in empty space clears selection or keeps it, consistently, and the manual matches.
- Escape cancels the command in progress and does not delete the last solid object.
- A modifier key the manual names changes the operation in the way the manual says. Test one modifier with one command, not a matrix of every key, unless that command is the product.

## History and features

If the product has a feature tree or a history, editing an earlier step updates dependents or marks them as failed. A silent stale solid is a bug. Deleting a feature that others depend on warns or produces an explicit broken state.

## Export

Export to the format you claim (for example STEP or DXF). Reimport or open the result in the checker you trust. Compare counts you can explain: bodies, layers, or a known dimension. A file that opens and is empty is a failed export.

## Precision

A point snapped to a grid or a constraint stays snapped after save and reopen. A dimension the person typed reads back as the same value, within the tolerance the manual states. Write the tolerance in software/overview.md. Do not invent a tighter one in the test.

## Performance

A model at the size you claim stays responsive for orbit or zoom and for one rebuild. Use a budget from topics/testing/performance.md.
`,
  },
  {
    relative: 'categories/video-editor/overview.md',
    title: 'Video editor testing',
    description: 'Timeline, media, playback, undo, and export checks for an editor.',
    body: `
Editors fail by losing a cut, desynchronizing audio, or exporting a black file. Test those before you test themes.

## Bins and media

- Import a clip. It appears once. Import it again and the product either reuses it or shows a second, on purpose.
- A missing media file is marked, and the timeline does not crash when you press play.
- Rename and move the source on disk. Relink restores the picture, or the error tells the person how.

## Timeline

- Insert, overwrite, and ripple do different things. The manual names them. A test uses those names.
- Split, trim, and delete one clip. Neighbors move only if the edit mode says they move.
- Audio and video stay in sync after a trim and after a ripple, within a frame.
- Undo restores the previous cut, not an earlier unrelated edit.
- Markers, in and out points, and track locks behave as the manual says. A locked track ignores an edit and shows why.

## Playback

- Play, pause, and step one frame. The displayed time matches the playhead.
- Scrub does not leave audio running.
- A long timeline: the playhead stays visible, or follow-playhead is a setting you can see.

## Export

- Export a short known timeline. The output duration matches, within a frame, and picture and sound are both present.
- Cancel mid-export leaves the previous output untouched or removes the partial file. A corrupt "successful" file is a bug.
- The export preset in the test is written in software/ so the next run uses the same codec and resolution.

## Recovery

Crash or kill the process after an edit you have not saved, if the product claims autosave. Reopen and see that claim. If it does not claim autosave, the manual says work since the last save is gone, and the test does not call that a surprise.

## Performance

Scrubbing and playback of the claimed resolution are budgeted. A stall on a tiny fixture is a bug. A stall on a huge unproxied source is a bug only if the product claims that source plays in real time.
`,
  },
];
