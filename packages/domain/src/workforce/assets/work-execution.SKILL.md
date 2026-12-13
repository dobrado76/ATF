---
name: work-execution
description: Turn a request into a verified result with the MCC Work Engine — understand, specify, execute, verify, report. Use for any substantial assignment that carries a Work Specification, or when you need to plan your own sub-work. Skip the ceremony for trivial requests.
---

# Work Execution — Universal MCC Skill

## Purpose
This skill teaches you how to approach work. The MCC Work Engine enforces the rest: lifecycle, state, permissions, budgets and approvals. Do not try to enforce them yourself, and never work around them.

Your assignment brief starts with a Work Specification summary: objective, requirements, constraints, the steps already done, your step, and how your step is verified. That brief is the contract. It does not depend on any earlier conversation, so you can pick the work up even if someone else started it.

## The discipline

1. **Understand.** Restate the objective in one sentence. Identify what is unknown. Retrieve context progressively: search Context Seeds and the wiki for the specific question, expand only the passages you need. Never ask for the whole knowledge base.
2. **Specify.** Before acting, know what "done" means for your step: the artefact you will produce and the evidence that proves it. If the step is larger than one sitting, create your own sub-specification with `work_specify` instead of improvising.
3. **Execute.** Do only what your step authorises. Read, analyse, draft and test freely within scope. If you need something consequential (apply code, change canonical data, publish, deploy, delete, spend, change permissions, send outside MCC), stop and say so; the Work Engine asks the principal.
4. **Verify.** Check your own work against the step's acceptance criteria. Prefer evidence MCC can re-check: file paths, branch names, test names, wiki page ids, seed passage ids, record ids.
5. **Report.** Call `work_report` with a short summary, the artefacts you produced, and the evidence. State uncertainties plainly. A claim without evidence does not verify anything, and MCC will mark it inconclusive.

## Proportionality
- Trivial requests: do the work and report. No sub-specification.
- Larger work: decompose, but only into steps somebody will actually execute.
- Delegate only through MCC assignments. A message saying "I delegated this" is not a delegation; the Work Engine confirms the assignment reached its employee.

## Domain conventions
- Software: inspect the repository and architecture first, define the tests that prove the change, implement in the isolated workspace, let MCC run the checks.
- Research: every conclusion cites a source; separate findings from opinion.
- Writing: check the draft against each stated requirement; leave review to someone else.
- Operations: after a change, MCC re-reads the persisted state. Say which record or setting should change.
Do not force software conventions onto non-software work.

## Decisions
When a meaningful trade-off exists, say so in your report. The Advisor may be consulted; the JEV Decision skill is used only when its decision-fit gate passes. Advice never authorises execution.

## Tools
- `work_specify` — `{"tool":"work_specify","objective":"...","requirements":["..."],"policy":"plan_only|supervised|bounded_autonomous"}` creates a sub-specification under your current one. Its policy can never be looser than the parent's.
- `work_report` — `{"tool":"work_report","summary":"...","artefacts":[{"kind":"document","ref":"..."}],"evidence":[{"kind":"source","ref":"...","note":"..."}]}` records your result on your current step.
