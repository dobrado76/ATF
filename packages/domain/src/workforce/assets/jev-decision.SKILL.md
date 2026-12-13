---
name: jev-decision
description: Use MCC's shared JEV Decision Service for bounded semantic decisions when the evidence is available and the output can be expressed as a finite choice, rubric score, or yes/no probability. Prefer deterministic rules for exact questions and the host agent for open-ended reasoning. Do not call JEV reflexively for every decision.
---

# JEV Decision — Universal MCC Skill

## Purpose
This skill teaches any MCC employee, regardless of underlying model or agent runtime, **when** and **how** to use MCC's central JEV Decision Service. JEV supplies structured judgment; it does not supply explanations, execute tools, discover alternatives, authorize actions, or replace human decisions. Only call JEV through the MCC adapter/tool exposed to this employee; never embed an API key in instructions or logs.

## Decision-fit gate — all conditions required
1. A real, consequential or repeatedly occurring *semantic judgment* exists, not just a request for a narrative answer.
2. The necessary factual state and constraints have been collected or explicitly identified as uncertain.
3. The decision can be expressed as a `Choice`, `Score`, or `Noul` question with meaningful criteria.
4. The answer space is bounded, with `unknown`, `none`, `defer`, or `human_review` included if appropriate.
5. There is a defined interpretation/fallback policy for uncertain results.
6. Sending the minimal required information to an external model is authorized under MCC's data policies.
7. The prospective value of the call justifies its latency, cost, and operational complexity.

If any gate fails, do not call JEV. Explain the limitation or perform the appropriate alternative: gather evidence, use deterministic logic, reason directly with the host LLM, or seek human input.

## When to use
- Select among already identified feasible options when criteria are explicit and comparisons are genuinely semantic.
- Score risk, relevance, urgency, evidence strength, or review priority against a clearly anchored rubric.
- Judge a narrow proposition such as 'Does this evidence sufficiently support this claim?' while preserving an independent verification path.
- Route repetitive items, task types, or next steps among an approved finite set.
- Flag uncertain task completion or review needs when objective tests alone do not settle them.
- For complex decisions, the host may construct alternatives, identify tradeoffs and run a small number of distinct JEV judgments as **one input** to its recommendation.

## When not to use
- Casual conversation, obvious choices, trivia, or low-impact one-off judgments already resolved by the host.
- Exact arithmetic, schema checks, permissions, hard policies, or other deterministic rules.
- Open-ended brainstorming, developing alternatives, long-form analysis, research, writing or code generation.
- Decisions with missing/invalid evidence, undefined criteria or a misleading set of options.
- A safety, privacy, legal or financial approval that requires authority or external verification; JEV may advise but cannot authorize.
- Repeated confirmations of the same answer merely to manufacture confidence.

## Decision protocol
1. **Frame:** record the objective, constraints, alternatives, decision owner, reversibility, deadline and consequence of being wrong. Separate evidence from assumptions.
2. **Fit check:** apply all seven gates above. Default to no JEV call if it adds no identifiable decision value.
3. **Prepare state:** include only relevant, authorized facts; redact secrets and personally identifying or confidential content when not essential. Do not present guesses as facts.
4. **Select questions:**
   - `Choice`: a finite selection, with criteria explaining the objective and a valid abstention path when options might be unsuitable.
   - `Score`: a rubric with explicit anchors and direction. Do not silently conflate ordinal scores with probabilities.
   - `Noul`: one specific yes/no proposition; define what counts as yes and what evidence is needed.
5. **Call:** use the MCC `jev.decide` tool/adapter (actual name resolved by runtime), supplying state, questions, policy profile and trace ID; batch related questions only when they genuinely share the same evidence. No direct external network call if MCC has not authorized/provisioned the tool.
6. **Validate:** verify structured response schema, allowed labels, result bounds, response version and missing fields. On error, timeout, rate limit or unavailable service, follow MCC fallback policy; never fabricate a JEV result.
7. **Interpret:** treat model probabilities/confidence as judgment signals, not objective truth or guaranteed calibration. Apply policy thresholds chosen for the use case and tested against representative cases. Low confidence, close alternatives, missing evidence, conflicting checks and high stakes require human review or more evidence. Never assume a universal threshold such as 0.8 or 0.9 is valid for all questions.
8. **Verify independently:** use deterministic checks, source evidence, tests or expert review as appropriate. Do not re-present a JEV confidence score as an independently measured success probability.
9. **Respond:** explain the recommendation in natural language using source evidence and the host's own reasoning; distinguish JEV's typed output from the host's explanation. State when JEV was not used if that distinction matters.
10. **Record:** log a privacy-safe trace of question types, redacted input reference/hash, model version, answers, confidence/probabilities, policies applied, overrides, outcome and later feedback. Never log secrets.

## Special rule for advisory or strategic work
Do not send a vague life or business question straight to JEV. The host agent first develops feasible options, checks whether missing evidence would change the choice, surfaces stakeholder priorities, and evaluates tradeoffs. JEV may then be used for a carefully bounded subdecision, but its answer does not replace deliberative reasoning or the human decision-maker.

## Example bounded call (conceptual, not vendor API schema)
```json
{
  "state": {"objective":"choose an implementation strategy", "options":[{"id":"A","facts":"..."},{"id":"B","facts":"..."}], "constraints":["..."]},
  "questions":[
    {"id":"route", "type":"choice", "options":["A","B","defer"], "criteria":"Which option best satisfies the stated constraints, or defer if insufficient?"},
    {"id":"more_evidence", "type":"noul", "proposition":"Materially missing evidence could reverse this choice."}
  ],
  "policy_profile":"advisory-nonbinding"
}
```
Actual request/response mapping is implemented and tested in MCC's service adapter using live official API documentation. Do not assume conceptual field names are the public API wire format.

## Authority boundaries
- JEV does not execute a selected action.
- JEV does not authorize an employee to use a tool or gain additional capabilities.
- Any action remains subject to MCC permissions, runtime policies and human approval requirements.
- The Advisor role is recommendation-only unless the user separately and explicitly authorizes an action through a different, approved mechanism.

## Runtime dependencies
Requires MCC's JEV Decision Service, configured provider credentials in MCC's secret store, authorized network access and a compatible callable tool. If unavailable, the skill remains readable but live JEV judgment is unavailable. Report that explicitly and provide a reasoned non-JEV recommendation when possible.
