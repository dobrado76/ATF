# How a test moves

1. The library exists and the software wiki says what the product under test is, how a person uses it, and which selectors matter.
2. The Test Lead splits the pass. Most cases become scripts.
3. The Scripted Tester writes or repairs those scripts. JEV may be used for that writing. The suite then runs with no model.
4. Cases a script cannot cover go to the Computer Use Operator. JEV chooses LM Studio or, rarely, a stronger model.
5. The person clicks **Approve**. Until then nothing is clicked or typed.
6. Emergency Stop ends a live session. The Test Lead reviews the result.

Deterministic cases run from **Tests**, **Flows**, or `scripts/atf-run.ts`. Computer Use stays a separate, approved step and is skipped in per-push CI.

A wiki proposal follows the same human accept or reject path as any other vault edit. It is a different approval from step 5.

## For an agent

Read [[projects/ATF/Can-an-agent-do-this|For agents]] before you treat a button name as something you can call.
