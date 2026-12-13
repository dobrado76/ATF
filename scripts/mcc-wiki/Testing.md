# What has been checked

Domain tests cover library seeding for the Test Desk, assignment routing (a GUI pass goes to the Computer Use Operator, a Playwright request goes to the Scripted Tester), the chart label for JEV, and the testing suite (`packages/domain/src/testing/*.test.ts`: fixtures, domain/golden diffs, NX mock adapter, trace compiler). A mock model in those tests is a mock. It is not LM Studio and it is not a frontier provider.

Desktop smoke covers Computer Use rules and navigation. Headless CI is `scripts/atf-run.ts`. A passing test is not a claim that every button was clicked in the latest build, and it is not a claim that IntelliCAD/NX was trialled on this machine. Pages in this map stay a description of the product. They are not a certificate.

A Computer Use session a person approved is a live run against a product under test. It is not the unit-test suite.

## For an agent

Read [[projects/ATF/Can-an-agent-do-this|For agents]] before you treat a button name as something you can call.
