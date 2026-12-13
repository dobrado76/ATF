import { ORGANISATIONAL_CAPABILITY_CATALOGUE } from './catalogue.js';
import { blockersFor, readinessFor } from './readiness.js';
import type { AttentionTier, CapabilityDiscoveryDescriptor, DiscoveredCapability } from './types.js';

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2);
}

function scoreDescriptor(objective: string, descriptor: CapabilityDiscoveryDescriptor): { score: number; why: string[] } {
  const q = objective.toLowerCase();
  const why: string[] = [];
  let score = 0;

  for (const intent of descriptor.intents) {
    if (q.includes(intent.toLowerCase()) || intent.toLowerCase().split(/\s+/).every((w) => w.length < 3 || q.includes(w))) {
      score += 12;
      why.push(`intent:${intent}`);
    }
  }
  for (const trigger of descriptor.triggers) {
    const parts = trigger.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
    if (parts.some((p) => q.includes(p))) {
      score += 10;
      why.push(`trigger:${trigger}`);
    }
  }
  for (const neg of descriptor.negativeExamples) {
    if (q.includes(neg.toLowerCase().slice(0, 24))) {
      score -= 20;
      why.push(`negative:${neg}`);
    }
  }

  const hay = `${descriptor.name} ${descriptor.summary} ${descriptor.purpose} ${descriptor.domain}`.toLowerCase();
  for (const tok of tokens(objective)) {
    if (hay.includes(tok)) {
      score += 2;
      if (why.length < 6) why.push(`term:${tok}`);
    }
  }

  // Situational boosts for classic cross-domain missions
  if (/paper|research report|manuscript|published/.test(q)) {
    if (/publishing|preservation|marketing|citation|localisation|education|literary/.test(descriptor.id + descriptor.domain)) {
      score += 8;
      why.push('situation:publication-family');
    }
  }
  if (/follower|followed|linkedin|researchgate/.test(q)) {
    if (/email|crm|marketing|relationship/.test(descriptor.id)) {
      score += 10;
      why.push('situation:social-follow');
    }
  }
  if (/release|version|ship|2\.0|changelog/.test(q)) {
    if (/release|security|website|preservation|support/.test(descriptor.id)) {
      score += 10;
      why.push('situation:software-release');
    }
  }
  if (/invoice|renewal|subscription/.test(q)) {
    if (/finance|procurement|subscription/.test(descriptor.id)) {
      score += 12;
      why.push('situation:financial-renewal');
    }
  }
  if (/experiment|hypothesis|surprising result|reproduce/.test(q)) {
    if (/experiment|research|preservation|publishing/.test(descriptor.id)) {
      score += 10;
      why.push('situation:scientific');
    }
  }
  if (/manuscript|continuity|lore|canon|book/.test(q)) {
    if (/literary|localisation|publishing|preservation|rights|soe/.test(descriptor.id)) {
      score += 10;
      why.push('situation:manuscript');
    }
  }
  if (/support|bug|customer|ticket/.test(q)) {
    if (/support|release|product/.test(descriptor.id)) {
      score += 10;
      why.push('situation:support');
    }
  }

  return { score, why: [...new Set(why)].slice(0, 8) };
}

export function attentionFor(descriptor: CapabilityDiscoveryDescriptor, executableNow: boolean): AttentionTier {
  const needsApproval = descriptor.authorityNotes.some((n) => /hitl|approval|public|payment|deploy|contract/i.test(n))
    || /publish|outreach|commerce|partnership|royalt|security/i.test(descriptor.id);
  if (!executableNow) {
    return needsApproval ? 'keep_under_consideration' : 'keep_under_consideration';
  }
  if (needsApproval) return 'prepare_for_approval';
  return 'execute';
}

export function discoverCapabilities(objective: string, limit = 12): DiscoveredCapability[] {
  const ranked = ORGANISATIONAL_CAPABILITY_CATALOGUE
    .map((descriptor) => {
      const { score, why } = scoreDescriptor(objective, descriptor);
      const readiness = readinessFor(descriptor);
      const blockers = blockersFor(descriptor);
      const executableNow = readiness.accessible && readiness.implemented && blockers.every((b) => !/not implemented|No executable/i.test(b));
      const attention = attentionFor(descriptor, executableNow);
      const nextStep = !readiness.implemented
        ? 'Keep under consideration; propose implementation via Product Evolution if material.'
        : !executableNow
          ? 'Prepare configuration or wait for dependencies; do not claim execution.'
          : attention === 'prepare_for_approval'
            ? 'Prepare exact artefacts for Human-in-the-Loop approval.'
            : 'May proceed within standing authority if objective already approved.';
      return {
        id: descriptor.id,
        name: descriptor.name,
        domain: descriptor.domain,
        score,
        why,
        readiness,
        attention,
        executableNow,
        blockers,
        nextStep,
      } satisfies DiscoveredCapability;
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit);

  return ranked;
}
