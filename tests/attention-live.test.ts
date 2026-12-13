import { describe, expect, it } from 'vitest';
import {
  attentionAnalysisBrief,
  canStartAttentionAnalysis,
  defaultAttentionPreferences,
  detectAttentionSignals,
  emptyAttentionStore,
  recordAttentionAnalysis,
  runAttentionCycle,
  type AttentionInputs,
  type AttentionItem,
  type AttentionResponse,
  type LibraryWorkRecord,
} from '@mmg/domain/workforce';

/**
 * Separately launched: `npm run test:attention:live` with MMG_ATTENTION_LIVE=1 and OPENAI_API_KEY set.
 * Optional: OPENAI_BASE_URL (any OpenAI-compatible endpoint), MMG_ATTENTION_LIVE_MODEL.
 * Deterministic rules raise each ambiguous item; a real model judges only those that ask for it,
 * and a second request for the same unchanged item is refused before any tokens are spent.
 */
const LIVE = process.env.MMG_ATTENTION_LIVE === '1' && Boolean(process.env.OPENAI_API_KEY);
const BASE_URL = (process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
const MODEL = process.env.MMG_ATTENTION_LIVE_MODEL ?? 'gpt-4o-mini';
const NOW = new Date().toISOString();

const RECORDS: LibraryWorkRecord[] = [
  { id: 'camp-1', entityType: 'campaign', title: 'Quartet', objective: 'Publish all four volumes of the quartet this year', projectId: 'proj-a', status: 'active' },
  { id: 'proj-a', entityType: 'project', title: 'Quartet publishing', status: 'active', priority: 'high' },
  { id: 'lib-3', entityType: 'task', title: 'Commission cover art for volumes three and four', projectId: 'proj-a', status: 'in_progress' },
];

function inputs(overrides: Partial<AttentionInputs>): AttentionInputs {
  return {
    now: NOW,
    snapshot: {
      employees: [
        { id: 'emp-cos', title: 'Chief of Staff', name: 'Cosner', status: 'active', actorKind: 'virtual', unitId: 'u', positionId: 'p1', standingAuthority: ['manage_organization'] },
        { id: 'emp-eng', title: 'Software Engineer', name: 'Sofia', status: 'active', actorKind: 'virtual', unitId: 'u', positionId: 'p2', preferredModelId: 'text-model' },
      ] as AttentionInputs['snapshot']['employees'],
      tasks: [{ id: 'own', title: 'Edit volume one', status: 'in_progress', projectId: 'proj-a', assignment: { lifecycle: 'executing', assigneeEmployeeId: 'emp-eng' } }],
      events: [],
      executions: [],
      gaps: [],
    },
    records: RECORDS,
    memory: { objectives: {}, projectStatuses: {}, baselined: false },
    ...overrides,
  };
}

async function judge(item: AttentionItem): Promise<{ matters: boolean; response: AttentionResponse; rationale: string }> {
  const response = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You are the Chief of Staff of a small publishing organisation whose employees write and edit books and maintain its software. Reply with JSON only: {"matters": boolean, "response": string, "rationale": string}.' },
        { role: 'user', content: attentionAnalysisBrief(item) },
      ],
    }),
  });
  if (!response.ok) throw new Error(`Model call failed: ${response.status} ${await response.text()}`);
  const body = await response.json() as { choices: Array<{ message: { content: string } }> };
  return JSON.parse(body.choices[0]?.message.content ?? '{}');
}

function semanticItems(input: AttentionInputs, baseline?: AttentionInputs): AttentionItem[] {
  const memory = baseline ? detectAttentionSignals(baseline).memory : input.memory;
  const detected = detectAttentionSignals({ ...input, memory });
  const result = runAttentionCycle(emptyAttentionStore(NOW), detected.observations, {
    now: NOW,
    cycleId: 'live',
    prefs: defaultAttentionPreferences(),
    ranDetectors: detected.ran,
    objectives: [{ id: 'camp-1', title: 'Quartet', projectIds: ['proj-a'] }],
    projectPriority: { 'proj-a': 'high' },
    capacity: { activeEmployees: 2, openAssignments: 1 },
    proposals: [],
    newId: (() => { let n = 0; return () => `ATT-${++n}`; })(),
  });
  return result.created.filter((item) => item.requiresSemantic);
}

describe.skipIf(!LIVE)('Attention Engine live: semantic judgement only where deterministic rules ask for it', () => {
  it('judges a narrowed objective that invalidates in-flight work as mattering', async () => {
    const changed = inputs({ records: RECORDS.map((item) => (item.id === 'camp-1' ? { ...item, objective: 'Publish only volume one this year; postpone the rest' } : item)) });
    const item = semanticItems(changed, inputs({})).find((entry) => entry.type === 'objective_changed');
    expect(item, 'deterministic rules should raise the objective change').toBeTruthy();
    const verdict = await judge(item!);
    expect(verdict.matters, verdict.rationale).toBe(true);
    expect(['task_proposal', 'decision_review', 'human_escalation', 'investigate_knowledge']).toContain(verdict.response);
  }, 120_000);

  it('sends a decision whose premise was contradicted to decision review', async () => {
    const item = semanticItems(inputs({
      integrity: { findings: [{ id: 'kf-1', kind: 'contradiction', severity: 'warning', sourceRef: 'wiki/printers.md', summary: 'The printer list says Acme is the cheapest, but the March quote is 40% above Beta Print.', remediationHint: 'Reconcile the prices.', status: 'open' }] },
      decisions: [{ id: 'dec-1', problem: 'Choose a printer for the quartet: Acme, because it is the cheapest', evidence: ['wiki/printers.md'] }],
    })).find((entry) => entry.type === 'decision_premise_changed');
    expect(item).toBeTruthy();
    const verdict = await judge(item!);
    expect(verdict.matters, verdict.rationale).toBe(true);
    expect(verdict.response).toBe('decision_review');
  }, 120_000);

  it('treats an unrelated new capability as low value and never re-analyses it unchanged', async () => {
    const item = semanticItems(inputs({
      models: { entries: [], lifecycleEvents: [{ id: 'ml-1', kind: 'new_model', modelId: 'video-gen', summary: 'A new text-to-video generation model is available.', detectedAt: NOW }], outcomes: [] },
    })).find((entry) => entry.type === 'capability_available');
    expect(item).toBeTruthy();
    const prefs = defaultAttentionPreferences();
    let store = { ...emptyAttentionStore(NOW), items: [item!] };
    const gate = canStartAttentionAnalysis(store, item!, { now: NOW, prefs, requestedBy: 'owner' });
    expect(gate.ok).toBe(true);
    const verdict = await judge(item!);
    expect(['inform', 'watch', 'product_proposal', 'investigate_knowledge']).toContain(verdict.response);
    store = recordAttentionAnalysis(store, { itemId: item!.id, fingerprint: item!.fingerprint, state: 'finished', requestedAt: NOW, requestedBy: 'owner', estimatedCostUsd: prefs.analysisMaxCostUsd, costUsd: 0.001, note: verdict.rationale });
    const again = canStartAttentionAnalysis(store, item!, { now: NOW, prefs, requestedBy: 'owner' });
    expect(again.ok).toBe(false);
  }, 120_000);
});
