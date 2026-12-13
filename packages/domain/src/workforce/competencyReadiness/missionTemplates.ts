import type { CapRequirement } from '../capabilityGraph/types.js';

/** Lightweight objective → CapRequirement heuristics (deterministic; not LLM). */
export function inferRequirementsFromObjective(objective: string): CapRequirement[] {
  const text = objective.toLowerCase();
  const reqs: CapRequirement[] = [];
  const add = (capabilityId: CapRequirement['capabilityId'], role: CapRequirement['role'] = 'mandatory', note?: string) => {
    if (!reqs.some((r) => r.capabilityId === capabilityId && r.role === role)) {
      reqs.push({ capabilityId, role, note });
    }
  };

  if (/research|investigate|citation|evidence|report/.test(text)) {
    add('web_research');
    add('scientific_citation', 'optional', 'When scientific sources are required');
    add('document_generation');
  }
  if (/code|software|bug|react|typescript|implement|regression/.test(text)) {
    add('code_editing');
    add('testing');
    add('git_operations', 'optional');
  }
  if (/market|campaign|audience/.test(text)) {
    add('writing');
    add('web_research');
    add('review', 'optional');
  }
  if (/video|documentary|trailer|multimedia|illustration|narrat|subtitle|ffmpeg|comfy/.test(text)) {
    add('image_generation', 'mandatory', 'Visual assets');
    add('writing', 'mandatory', 'Script / narration text');
    // Alternatives: cloud vs local image paths can be expressed as OR group later.
    add('document_generation', 'optional', 'Subtitles / captions');
    add('operations', 'optional', 'Assembly / media pipeline coordination');
  }
  if (/deploy|production|publish/.test(text)) {
    add('operations');
    add('review');
  }
  if (/plan|delegat|coordinat|multi-stage/.test(text)) {
    add('planning');
    add('delegation');
  }
  if (/quot|procurement|engineering analysis|meridian/.test(text)) {
    add('document_generation');
    add('planning');
    add('review');
  }
  if (/grant|watershed|impact report|monitoring/.test(text)) {
    add('scientific_citation');
    add('web_research');
    add('document_generation');
    add('writing');
  }

  if (!reqs.length) {
    add('planning', 'mandatory', 'Default: clarify objective into a Work Spec');
    add('document_generation', 'optional');
  }
  return reqs;
}

export const DEMO_MISSIONS = [
  {
    id: 'ember-trailer-90s',
    libraryHint: 'emberforge',
    objective: 'Produce a polished 90-second game trailer using current workforce and tools.',
  },
  {
    id: 'meridian-accelerated-order',
    libraryHint: 'meridian',
    objective:
      'Fulfil a new customer order requiring a design modification and an accelerated delivery schedule.',
  },
  {
    id: 'watershed-impact-report',
    libraryHint: 'watershed',
    objective: 'Produce a scientifically supported annual impact report before the next grant deadline.',
  },
] as const;
