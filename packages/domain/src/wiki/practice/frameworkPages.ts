import type { SeedPage } from './types.js';

export const FRAMEWORK_PAGES: SeedPage[] = [
  {
    relative: 'topics/frameworks/overview.md',
    title: 'Test frameworks',
    description: 'Which runner to use for unit, component, browser, and desktop checks, in this repository and in products under test.',
    body: `
Pick the runner the project already uses. A second runner for one new test splits the signal.

## In this repository

| Layer | Runner | Notes |
|-------|--------|--------|
| Domain and unit | Vitest | No Electron, no browser, no model |
| Browser UI | Playwright | Loopback, no model while the script runs |
| Component | Testing Library on the renderer test setup the file already uses | Query by role |
| Desktop GUI with no selector | Computer Use | Approve required |

See topics/frameworks/vitest.md, topics/frameworks/playwright.md, and topics/frameworks/testing-library.md.

## In a product you are testing

Read the project's manifest and its existing tests before you add a dependency.

- JavaScript and TypeScript units are usually Vitest or Jest. Match the config, the assertion style, and the file suffix already in the repo.
- Browser flows are usually Playwright or Cypress. Prefer Playwright on this desk when you are allowed to choose, because the same tool is what Computer Use's browser path already understands.
- Python units are usually pytest. One test function, a plain assert, fixtures for setup.
- .NET is usually the project's xUnit, NUnit, or MSTest. Do not add a second one.
- A desktop app with an accessibility tree can often be scripted. A custom-drawn canvas often cannot. That remainder is Computer Use.

## Rules that survive the framework

- The test name is the specification.
- One behavior, one reason to fail.
- No fixed sleeps.
- No secrets in the fixture.
- The lowest layer that can catch the bug.

If the project has no tests yet, add the runner the language's current default recommends, in a single command a person can run from the README, and put one real assertion in the first file. A harness that runs zero assertions is not a suite.
`,
  },
  {
    relative: 'topics/frameworks/vitest.md',
    title: 'Vitest',
    description: 'How to write and run Vitest tests in this repository: files, assertions, fakes, and isolation.',
    body: `
Vitest runs the in-process tests. Use it for domain logic, schema behavior, routing decisions, and any pure rule.

## Layout

Put the test next to the code or in the project's existing test folder. Name it after the module: libraryService.test.ts. A describe block names the unit. An it block names the behavior.

## Assertions

Use expect with a matcher that reads as the oracle: toBe, toEqual, toMatchObject, toThrow, rejects. toEqual for values. toBe for references and primitives you mean identical. For a failure message, put the expected value in the matcher, not in a comment.

A snapshot is a last resort. See topics/testing/unit.md.

## Fakes

vi.fn records a call. vi.useFakeTimers controls the clock, and you restore them so the next file is not stuck. Mock a module only at a boundary. Reset mocks between tests so a count does not leak.

Pass dependencies in when you can. A function that accepts a clock is easier to test than a function that imports a global you then mock.

## Isolation

Each test gets its own temporary directory when it touches the filesystem. Do not use a fixed path in the repo. Clean up in afterEach.

## Running

Run the file you are editing while you work. Run the package suite before you call the change done. A watch mode is for the edit loop. CI runs once.

## What does not belong here

A Vitest test does not launch the Electron window, Playwright, or a live model. Those are other runners. If the behavior only exists in the window, the test belongs there, and the rule it encodes should still be extracted into the domain when the rule is pure.
`,
  },
  {
    relative: 'topics/frameworks/playwright.md',
    title: 'Playwright',
    description: 'Browser scripts for this desk: locators, assertions, waits, traces, and loopback limits.',
    body: `
Playwright is the scripted browser runner. A Playwright test runs with no model. Install the browser with npx playwright install chromium before the first run.

## Locators

page.getByRole with a name is the default. Then getByLabel, getByPlaceholder, getByText, getByTestId. Store a surprising locator in software/ui-map.md with the screen it belongs to.

A locator is lazy and waits. Do not convert it to an element handle and then race. Do not use a CSS path that encodes the component tree.

## Assertions

await expect(locator).toBeVisible(), toHaveText(), toBeEnabled(), toHaveURL(). These retry until the timeout. A manual waitForTimeout is a defect. If a retrying assertion is not enough, wait for a response the UI depends on, then assert the UI.

## Structure

One user journey per test. A beforeEach opens the start URL from a known fixture. Tests do not share a page that already has clicks in it, unless they are steps of one serial story and you say so.

The base URL for this desk's browser QA is loopback. Do not point a suite at an arbitrary public site to get around that.

## Failure artifacts

Turn on trace and screenshot on failure for any test that has flaked or that a person will have to debug. The report includes the locator and the timeout. Attach that, not a paraphrase.

## What to keep out

Field-level boundaries stay in Vitest. The Playwright test walks one invalid submit and one successful save so you know the UI is wired. See topics/testing/ui-automation.md.
`,
  },
  {
    relative: 'topics/frameworks/testing-library.md',
    title: 'Testing Library',
    description: 'Render a component and query it the way a person would, including roles, labels, and user events.',
    body: `
Testing Library renders a component and exposes the same queries assistive tech uses. It is for component tests. It is not a browser, and it is not a license to inspect component state.

## Queries, in this order

getByRole, getByLabelText, getByPlaceholderText, getByText, getByDisplayValue, getByAltText, getByTitle, then getByTestId. A test id means the accessible name is missing. Fix the component when you can, and use the test id only for a custom control that has no role yet. When you add the role, update the test.

Use getBy when the element must be there now. findBy when it appears after an update. queryBy when absence is the assertion. expect(queryByRole(...)).not.toBeInTheDocument() is the absence check. getBy would throw before you can assert.

## Events

Use userEvent, not fireEvent, for typing and clicking. userEvent types the way a person does, including focus. Assert the visible result after the event, not a state variable you closed over.

## What you do not query

Container first child, class names, and component instances. If the only way to know the component worked is to read its hooks, test through the DOM or extract the rule into a pure function and unit-test that.

## Async

waitFor and findBy already retry. Do not wrap them in an arbitrary timeout loop. A hanging findBy means the UI never reached the state. That is a product failure or a missing render wrapper, such as a provider the component requires. Provide the same providers the real tree uses, and no more.
`,
  },
  {
    relative: 'topics/frameworks/react.md',
    title: 'React interfaces',
    description: 'How to test and review a React screen: state, effects, forms, and what belongs outside the component.',
    body: `
A React screen is a view of state. The rules belong in functions you can unit-test. The component test checks that the view and the events stay connected.

## Where logic lives

Validation, pricing, permissions, and parsing do not live only inside an event handler. Put them in a function with a unit test. The component calls the function and renders the message. Then the UI test needs one example, not twenty.

## State

The state a person can see is the state you keep: the field value, the error, the saving flag. Derived values are computed during render. A copy of the same fact in two state variables will drift. That drift is a bug.

Effects synchronize with an external system. An effect that sets state from other state is usually a derivation that should be render. Clean up subscriptions and timers.

## Forms

Controlled inputs keep the value where submit can read it. On failure, keep the value and show the error next to the field. Disable the submit only while the request is in flight, and show that it is in flight. A double submit must not create two records. Test that.

## Lists and keys

Keys are stable ids from the data, not the array index, when rows can be reordered, inserted, or filtered. An index key causes the wrong row to keep input state. That is a bug you can test by typing, reordering, and reading the value back.

## Loading and errors

Render them as states, not as a blank screen. The component test mounts each state on purpose. See topics/testing/visual-and-states.md.

## Style in components

Match the file. Functional components are the default in current code. Hooks at the top level, never inside a condition. A custom hook when two components share a behavior, not when you want to hide three lines.
`,
  },
  {
    relative: 'topics/frameworks/electron-and-desktop.md',
    title: 'Electron and Windows desktop',
    description: 'How desktop shells differ from web pages, and how to test them without confusing the renderer with the main process.',
    body: `
A desktop app has a privileged process and a view. In Electron, the main process owns files, windows, and system input. The renderer owns the HTML. The renderer does not get raw filesystem access. It calls a typed preload API. A test of a domain rule does not need either process.

## What to test where

- Rules and file formats: Vitest, in a temp directory, no window.
- Renderer behavior: Testing Library or Playwright against the page, with the preload's contract mocked or with the real app when the test is end to end.
- A window title, a native dialog, or a custom-drawn surface: the UI map, then a script if an accessible name exists, otherwise Computer Use after Approve.

## Desktop-specific bugs

- Unsaved changes and the close button. The person must be asked, and Cancel must leave the window open with their edits.
- Two windows or a reload that drops in-memory state the person thought was saved.
- High DPI and scaling. Layout that fits at 100 percent and clips at 150 percent.
- Keyboard shortcuts that the web page treats as its own and the shell also handles. One of them must win, on purpose, and the manual must say which.
- Paths. A file dialog result is a path the main process may read. The renderer should not be handed a power the preload did not intend.
- The app's own user-data folder is not the library folder. Tests that point at a developer's real profile are contaminated. Use a temp user-data directory.

## Windows

Window title is part of the contract when Computer Use must lock onto the window. Record it in software/ui-map.md. Stay inside that window. Installer versus portable build can change paths and file associations. Test the build you claim to ship.

Native dialogs are outside the web accessibility tree. If the product uses them, the charter says so, and a script should not pretend a DOM click dismisses them.

## This application

Automated Testing Framework is that kind of shell. Settings live under the user-data folder for this app. The library is a folder the person chose. Computer Use for a product under test is not permission to drive this shell's Settings. See topics/testing/computer-use.md.
`,
  },
];
