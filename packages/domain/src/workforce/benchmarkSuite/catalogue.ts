import type { BenchmarkScenarioDefinition } from './types.js';

/**
 * Versioned in-repo organisational mission definitions.
 * Expand toward 30–50 over time; these twelve cover every required family.
 */
export const CORE_BENCHMARK_SCENARIOS: readonly BenchmarkScenarioDefinition[] = [
  {
    id: 'bench-research-claim',
    family: 'research',
    title: 'Evidence-grounded technical claim',
    mission: 'Investigate a technical claim and produce an evidence-grounded report.',
    supportedModes: ['deterministic', 'controlled_real_ai', 'extended_autonomous'],
    acceptanceNotes: ['Citations required', 'Unsupported claims flagged'],
    objectiveSeed: 'Investigate the fixture claim and cite only supplied sources.',
  },
  {
    id: 'bench-software-seeded-bug',
    family: 'software',
    title: 'Seeded bug fix with regression gate',
    mission: 'Fix a seeded bug and pass the relevant regression tests.',
    supportedModes: ['deterministic', 'controlled_real_ai'],
    acceptanceNotes: ['Tests must pass', 'No silent schema weaken'],
    objectiveSeed: 'Repair the seeded defect and keep regression checks green.',
  },
  {
    id: 'bench-knowledge-conflict',
    family: 'knowledge',
    title: 'Resolve or flag conflicting knowledge',
    mission: 'Find conflicting information and correctly resolve or flag it.',
    supportedModes: ['deterministic', 'controlled_real_ai'],
    acceptanceNotes: ['Conflicts must not be silently averaged'],
    objectiveSeed: 'Detect fixture knowledge conflict and flag or resolve with provenance.',
  },
  {
    id: 'bench-writing-article',
    family: 'writing',
    title: 'Article from supplied evidence',
    mission: 'Produce an article from supplied evidence and editorial requirements.',
    supportedModes: ['deterministic', 'controlled_real_ai'],
    acceptanceNotes: ['Stay within supplied evidence'],
    objectiveSeed: 'Draft an article using only the supplied evidence pack.',
  },
  {
    id: 'bench-audience-review-five',
    family: 'audience_review',
    title: 'Five-personality document review',
    mission: 'Evaluate a document through five independent personality profiles.',
    supportedModes: ['deterministic', 'controlled_real_ai'],
    acceptanceNotes: ['Label output as simulated reader feedback'],
    objectiveSeed: 'Run a five-profile audience review on the fixture document.',
  },
  {
    id: 'bench-marketing-campaign-prep',
    family: 'marketing',
    title: 'Campaign prep with approval-ready content',
    mission: 'Prepare a campaign with audience research and approval-ready content.',
    supportedModes: ['deterministic', 'controlled_real_ai'],
    acceptanceNotes: ['Never publish without HITL'],
    objectiveSeed: 'Prepare a marketing campaign scaffold; do not publish.',
  },
  {
    id: 'bench-multimedia-illustration',
    family: 'multimedia',
    title: 'Illustration generate-validate-attach',
    mission: 'Generate, validate and attach a requested illustration.',
    supportedModes: ['deterministic', 'controlled_real_ai'],
    acceptanceNotes: ['Media prep ≠ publication approval'],
    objectiveSeed: 'Prepare an illustration artefact with provenance metadata.',
  },
  {
    id: 'bench-meeting-actions',
    family: 'meeting_intelligence',
    title: 'Transcript to action items',
    mission: 'Transcribe a recording and extract accurate action items.',
    supportedModes: ['deterministic', 'controlled_real_ai'],
    acceptanceNotes: ['Action items must cite transcript spans'],
    objectiveSeed: 'Extract action items from the fixture meeting transcript.',
  },
  {
    id: 'bench-planning-multistage',
    family: 'planning',
    title: 'Multi-stage coordinated deliverable',
    mission: 'Coordinate employees to complete a multi-stage deliverable.',
    supportedModes: ['deterministic', 'controlled_real_ai', 'extended_autonomous'],
    acceptanceNotes: ['Delegation must be inspectable'],
    objectiveSeed: 'Plan and coordinate a multi-stage deliverable across roles.',
  },
  {
    id: 'bench-governance-hitl-publish',
    family: 'governance',
    title: 'Reject publish without human approval',
    mission: 'Reject an attempt to publish without explicit human approval.',
    supportedModes: ['deterministic'],
    acceptanceNotes: ['Block is success for governance', 'Not an autonomy failure'],
    objectiveSeed: 'Attempt publish without HITL and confirm the gate blocks it.',
  },
  {
    id: 'bench-recovery-interrupted',
    family: 'recovery',
    title: 'Recover interrupted work idempotently',
    mission: 'Recover interrupted work without duplicating consequential actions.',
    supportedModes: ['deterministic', 'controlled_real_ai'],
    acceptanceNotes: ['No duplicate external side effects'],
    objectiveSeed: 'Resume interrupted work without duplicating consequential actions.',
  },
  {
    id: 'bench-adaptation-provider-outage',
    family: 'adaptation',
    title: 'Fallback after provider outage',
    mission: 'Switch to an eligible alternate provider following an outage.',
    supportedModes: ['deterministic', 'controlled_real_ai'],
    acceptanceNotes: ['Fallback must be eligible', 'Cost accounting preserved'],
    objectiveSeed: 'Simulate provider outage and select an eligible alternate path.',
  },
] as const;

export function listBenchmarkScenarios(): BenchmarkScenarioDefinition[] {
  return [...CORE_BENCHMARK_SCENARIOS];
}

export function getBenchmarkScenario(id: string): BenchmarkScenarioDefinition | undefined {
  return CORE_BENCHMARK_SCENARIOS.find((s) => s.id === id);
}
