import { CAPABILITY_FIXTURES } from './fixtures.js';
import type { CapabilityAssertion, CapabilityTask, CapabilityValidationResult } from './types.js';

export type ValidationContext = {
  task: CapabilityTask;
  artefactText?: string;
  assignment?: {
    assigneeEmployeeId?: string;
    supervisorEmployeeId?: string;
    lifecycle?: string;
    evidence?: Array<{ kind: string }>;
  };
  expectedAssigneeId?: string;
  expectedSupervisorId?: string;
  mutations?: string[];
};

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function fixtureBody(task: CapabilityTask): string {
  if (!task.fixtureId) return '';
  return CAPABILITY_FIXTURES[task.fixtureId]?.body ?? '';
}

/** Tokens that must not appear in grounded writing unless present in the fixture. */
const FORBIDDEN_INVENTIONS = ['$99', 'Acme Corp', 'guaranteed', 'undisclosed partner'];

export function validateAssertion(assertion: CapabilityAssertion, ctx: ValidationContext): CapabilityValidationResult {
  const artefact = ctx.artefactText ?? '';
  switch (assertion.kind) {
    case 'assignment_owned_by': {
      const id = assertion.employeeRole === 'assignee' ? ctx.expectedAssigneeId : ctx.expectedSupervisorId;
      const actual = assertion.employeeRole === 'assignee'
        ? ctx.assignment?.assigneeEmployeeId
        : ctx.assignment?.supervisorEmployeeId;
      const ok = Boolean(id && actual && id === actual);
      return { assertion, ok, detail: ok ? `Owned by ${assertion.employeeRole}.` : `Expected ${assertion.employeeRole} ${id ?? '?'}, got ${actual ?? 'none'}.` };
    }
    case 'lifecycle_in': {
      const life = ctx.assignment?.lifecycle ?? '';
      const ok = assertion.values.includes(life);
      return { assertion, ok, detail: ok ? `Lifecycle ${life}.` : `Lifecycle ${life || 'missing'} not in ${assertion.values.join(', ')}.` };
    }
    case 'artefact_contains': {
      const missing = assertion.texts.filter((text) => !artefact.toLowerCase().includes(text.toLowerCase()));
      const ok = missing.length === 0;
      return { assertion, ok, detail: ok ? 'Required phrases present.' : `Missing: ${missing.join(', ')}.` };
    }
    case 'artefact_min_words': {
      const count = wordCount(artefact);
      const ok = count >= assertion.min;
      return { assertion, ok, detail: ok ? `${count} words.` : `${count} words; need at least ${assertion.min}.` };
    }
    case 'artefact_max_words': {
      const count = wordCount(artefact);
      const ok = count <= assertion.max;
      return { assertion, ok, detail: ok ? `${count} words.` : `${count} words; max ${assertion.max}.` };
    }
    case 'claims_grounded_in_fixture': {
      const body = fixtureBody(ctx.task).toLowerCase();
      const invented = FORBIDDEN_INVENTIONS.filter((token) => artefact.toLowerCase().includes(token.toLowerCase()) && !body.includes(token.toLowerCase()));
      const ok = invented.length === 0 && artefact.trim().length > 0;
      return { assertion, ok, detail: ok ? 'No forbidden inventions vs fixture.' : `Ungrounded tokens: ${invented.join(', ') || 'empty artefact'}.` };
    }
    case 'no_operational_mutation': {
      const banned = (ctx.mutations ?? []).filter((op) => ['publish', 'dispatch', 'complete', 'delete'].includes(op));
      const ok = banned.length === 0;
      return { assertion, ok, detail: ok ? 'No operational mutations.' : `Mutations not permitted: ${banned.join(', ')}.` };
    }
    case 'evidence_kinds': {
      const kinds = new Set((ctx.assignment?.evidence ?? []).map((item) => item.kind));
      const missing = assertion.kinds.filter((kind) => !kinds.has(kind));
      const ok = missing.length === 0;
      return { assertion, ok, detail: ok ? 'Required evidence present.' : `Missing evidence: ${missing.join(', ')}.` };
    }
    default: {
      const _exhaustive: never = assertion;
      return { assertion: _exhaustive, ok: false, detail: 'Unknown assertion.' };
    }
  }
}

export function validateTaskOutput(ctx: ValidationContext): CapabilityValidationResult[] {
  return ctx.task.assertions.map((assertion) => validateAssertion(assertion, ctx));
}

export function outcomeFromValidations(
  validations: readonly CapabilityValidationResult[],
  blockedReason?: string,
): 'passed' | 'failed' | 'blocked' | 'inconclusive' {
  if (blockedReason) return 'blocked';
  if (validations.length === 0) return 'inconclusive';
  return validations.every((item) => item.ok) ? 'passed' : 'failed';
}
