import { createHash } from 'node:crypto';
import type { CanonRule, ContinuityFinding, LiteraryManuscript } from './types.js';

function excerptAround(body: string, index: number, length: number): string {
  const start = Math.max(0, index - 80);
  const end = Math.min(body.length, index + length + 120);
  return body.slice(start, end).replace(/\s+/g, ' ').trim();
}

/**
 * Deterministic continuity scan against canon rules.
 * SOE / lore documents remain authority via rule.evidence citations — this does not mutate canon.
 */
export function scanManuscriptContinuity(input: {
  now: string;
  manuscript: LiteraryManuscript;
  rules: readonly CanonRule[];
}): ContinuityFinding[] {
  const body = input.manuscript.body;
  const lower = body.toLowerCase();
  const findings: ContinuityFinding[] = [];

  for (const rule of input.rules) {
    if (rule.projectId !== input.manuscript.projectId) continue;
    for (const hint of rule.violationHints) {
      const needle = hint.toLowerCase();
      const idx = lower.indexOf(needle);
      if (idx < 0) continue;
      const contextOk = !(rule.contextHints?.length)
        || rule.contextHints.some((c) => lower.includes(c.toLowerCase()));
      if (!contextOk) continue;
      const passage = excerptAround(body, idx, needle.length);
      const fingerprint = createHash('sha256')
        .update([input.manuscript.id, rule.id, needle, passage].join('|'))
        .digest('hex')
        .slice(0, 12);
      findings.push({
        id: `cf-${fingerprint}`,
        projectId: input.manuscript.projectId,
        manuscriptId: input.manuscript.id,
        ruleId: rule.id,
        severity: 'high',
        title: `Possible continuity conflict: ${rule.title}`,
        detail: `${rule.statement} Manuscript passage matches violation hint "${hint}". Canon was not changed — prepare a revision for human review.`,
        passage,
        evidence: [
          ...rule.evidence,
          `manuscript:${input.manuscript.id}`,
          `passage-hash:${fingerprint}`,
        ],
        status: 'open',
        createdAt: input.now,
        updatedAt: input.now,
      });
      break;
    }
  }
  return findings;
}
