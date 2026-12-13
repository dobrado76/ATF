import { getPasdUiTarget, suggestTargetsFromText, type PasdUiTarget } from './uiTargets.js';

export type PasdGuidanceStep = {
  index: number;
  instruction: string;
  targetId?: string;
  target?: PasdUiTarget;
  resolved: boolean;
  uncertainty?: string;
};

/** Extract HIGHLIGHT:target.id or NAVIGATE:/route hints from assistant text. */
export function parseGuidanceHints(answer: string): { targetIds: string[]; routes: string[] } {
  const targetIds: string[] = [];
  const routes: string[] = [];
  for (const m of answer.matchAll(/HIGHLIGHT:\s*([a-z0-9._-]+)/gi)) {
    if (m[1]) targetIds.push(m[1]);
  }
  for (const m of answer.matchAll(/NAVIGATE:\s*(\/[a-z0-9/_-]*)/gi)) {
    if (m[1]) routes.push(m[1]);
  }
  return { targetIds: [...new Set(targetIds)], routes: [...new Set(routes)] };
}

export function resolveGuidanceFromAnswer(answer: string): {
  steps: PasdGuidanceStep[];
  targetIds: string[];
  honesty: string;
} {
  const hints = parseGuidanceHints(answer);
  const suggested = suggestTargetsFromText(answer, 4);
  const ids = [...hints.targetIds];
  for (const t of suggested) {
    if (!ids.includes(t.id)) ids.push(t.id);
  }
  const steps: PasdGuidanceStep[] = ids.slice(0, 6).map((id, index) => {
    const target = getPasdUiTarget(id);
    return {
      index: index + 1,
      instruction: target ? `Look at: ${target.label}` : `Mentioned control: ${id}`,
      targetId: id,
      target,
      resolved: Boolean(target),
      uncertainty: target ? undefined : 'No stable UI target catalogue entry — do not invent coordinates.',
    };
  });
  return {
    steps,
    targetIds: ids.filter((id) => getPasdUiTarget(id)),
    honesty:
      'Guidance highlights MCC-native targets only. The assistant must not click or type. Missing targets are uncertainty, not unsupported product features.',
  };
}

export function buildGuidanceInstructionAppendix(): string {
  return [
    'When directing the user to an MCC control that has a stable id, append a line:',
    'HIGHLIGHT:<target.id>',
    'Known examples: pasd.support.open, settings.ai.providers, settings.root, workforce.root, mission-control.root, capability-discovery.root, screenshots.root',
    'Optionally NAVIGATE:/settings',
    'Never claim you clicked a control. Highlighting is guidance only.',
  ].join('\n');
}
