import type { ScenarioDelta, StrategicScenario, StrategicTwin } from './types.js';
import { STRATEGIC_SCENARIO_SCHEMA, STRATEGIC_SCENARIO_SCHEMA_VERSION } from './types.js';

/**
 * Translate a natural-language strategic question into a draft scenario.
 * Uses only twin contents — does not fabricate source data.
 */
export function proposeScenarioFromQuestion(input: {
  id: string;
  twin: StrategicTwin;
  question: string;
  now: string;
  createdBy?: string;
}): StrategicScenario {
  const q = input.question.trim();
  const lower = q.toLowerCase();
  const deltas: ScenarioDelta[] = [];
  const requiredAssumptions: StrategicScenario['requiredAssumptions'] = [];

  const items = input.twin.items;
  const byTitle = (pattern: RegExp) => items.find((item) => pattern.test(item.title));

  if (/concentrat|focus|priorit/.test(lower) && /soe|foundation|depend/.test(lower)) {
    const foundation = byTitle(/foundation/i) ?? items.find((item) => item.dependsOn.length === 0);
    const dependent = items.find((item) => foundation && item.dependsOn.includes(foundation.id))
      ?? items.find((item) => item.dependsOn.length > 0);
    const parallel = items.find((item) => item.dependsOn.length === 0 && item.id !== foundation?.id);
    if (parallel) {
      deltas.push({
        kind: 'postpone_initiative',
        targetId: parallel.id,
        amount: 80,
        note: 'Defer parallel work while concentrating on the foundation path.',
      });
      requiredAssumptions.push({
        statement: `Deferring “${parallel.title}” for ~80h is acceptable strategically.`,
        impact: 'Opportunity cost on parallel outcomes.',
      });
    }
    if (dependent) {
      deltas.push({
        kind: 'accelerate_item',
        targetId: dependent.id,
        amount: 4,
        note: 'Modest acceleration hypothesis on dependent work — still an estimate.',
      });
    }
  }

  if (/cheaper model|reduce.*cost|cut.*budget|reduce operating/.test(lower)) {
    deltas.push({
      kind: 'cut_budget',
      amount: Math.max(100, input.twin.budgetUsd.value * 0.1),
      note: 'Budget reduction hypothesis from the question.',
    });
    requiredAssumptions.push({
      statement: 'Quality and schedule remain acceptable under the reduced budget.',
      impact: 'May create unfinished work within the horizon.',
    });
  }

  if (/add.*(engineer|employee|capacity)|hire|specialis/.test(lower)) {
    const emp = input.twin.employees[0];
    if (emp) {
      deltas.push({
        kind: 'add_capacity',
        employeeId: emp.employeeId,
        amount: 40,
        note: 'Added capacity hypothesis — does not create a live employee.',
      });
      requiredAssumptions.push({
        statement: 'Additional capacity can be onboarded without disrupting the critical path.',
        impact: 'Ramp-up delay not modelled precisely.',
      });
    }
  }

  if (/postpone|delay|defer/.test(lower)) {
    const target = byTitle(/campaign|parallel|initiative/i) ?? items[items.length - 1];
    if (target) {
      deltas.push({
        kind: 'delay_item',
        targetId: target.id,
        amount: 40,
        note: 'Delay from natural-language request.',
      });
    }
  }

  if (!deltas.length) {
    // Comparative default: highlight need for explicit parameters rather than inventing data.
    requiredAssumptions.push({
      statement: 'No automatic deltas matched — parameters must be set explicitly from authorised data.',
      impact: 'Scenario remains a question frame until deltas are reviewed.',
    });
  }

  const affected = [...new Set(deltas.map((delta) => delta.targetId || delta.employeeId).filter(Boolean))];

  return {
    schema: STRATEGIC_SCENARIO_SCHEMA,
    schemaVersion: STRATEGIC_SCENARIO_SCHEMA_VERSION,
    id: input.id,
    twinId: input.twin.id,
    title: q.slice(0, 80) || 'Strategic scenario',
    question: q,
    deltas,
    requiredAssumptions: [
      ...requiredAssumptions,
      {
        statement: `Affected twin elements: ${affected.join(', ') || 'none auto-selected'}.`,
        impact: 'Review before simulation.',
      },
      {
        statement: 'Simulation uses twin snapshot only — live projects are unchanged.',
        impact: 'Applying outcomes requires explicit approval via Work Engine / planning.',
      },
    ],
    status: 'draft',
    createdAt: input.now,
    updatedAt: input.now,
    ...(input.createdBy ? { createdBy: input.createdBy } : {}),
  };
}
