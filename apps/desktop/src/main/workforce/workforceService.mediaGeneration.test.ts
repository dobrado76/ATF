/**
 * Media generation pipeline & awaiting_review gate tests for workforceService:
 * - Successful submitMediaImage attaches real MASSET / media/... refs to outputRefs & evidence and passes departmentalApproveAllowed().
 * - Failed submitMediaImage marks the assignment failed (NOT awaiting_review) with the exact provider error and emits a blocker event.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';
import { departmentalApproveAllowed, emptyModelRegistryStore, visibleArtifactRefs, writeModelRegistryStore, type ModelRegistryEntry } from '@mmg/domain/workforce';
import type { AppSettings } from '../../shared/contracts.js';

let mockSettings: Partial<AppSettings> = {};
let llmResponses: string[] = [];

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir(), getAppPath: () => process.cwd() },
  BrowserWindow: { getAllWindows: () => [] },
  nativeImage: {
    createFromPath: () => ({ isEmpty: () => true, toDataURL: () => '' }),
    createFromBuffer: () => ({ isEmpty: () => true, getSize: () => ({ width: 0, height: 0 }) }),
  },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
  shell: { openPath: async () => '' },
}));

vi.mock('../settingsStore.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../settingsStore.js')>();
  return {
    ...actual,
    loadSettings: () => ({
      ...actual.loadSettings(),
      ...mockSettings,
    }),
  };
});

const { libraryService } = await import('../libraryService.js');
const { mediaServicesService } = await import('./mediaServicesService.js');
const {
  workforceService,
  evaluateMediaGenerationGate,
  __testEngineerQueue,
  __testLiveQaRuns,
} = await import('./workforceService.js');

const roots: string[] = [];
process.env.MMG_WORKFORCE_STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-media-wf-state-'));

function openLibrary(): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-media-wf-'));
  roots.push(root);
  initLibrary({ root, name: 'Media generation workforce test' });
  seedOpenAiCatalog(root);
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
}

/** Seed one callable model for the Graphic Designer's explicit OpenAI pin. */
function seedOpenAiCatalog(root: string): void {
  const now = new Date().toISOString();
  const published = Object.fromEntries(
    ['reasoning', 'writing', 'analysis', 'instruction_following', 'tool_calling'].map((domain) => [
      domain,
      { domain, score: 85, evidenceClass: 'published', samples: 1, uncertainty: 5, source: 'test' },
    ]),
  );
  const entry = {
    id: 'openai::conn-openai::gpt-4o-mini',
    modelFamily: 'gpt-4o-mini',
    provider: 'openai',
    connectionId: 'conn-openai',
    providerModelId: 'gpt-4o-mini',
    displayName: 'gpt-4o-mini',
    availability: 'verified_callable',
    isLocal: false,
    endpoint: 'https://api.openai.com/v1',
    runtimeCompatibility: ['openai_compatible', 'tool_loop'],
    metadata: {
      contextWindow: 128_000,
      maxOutputTokens: 8192,
      modalities: { textIn: true, textOut: true, imageIn: true },
      toolCalling: true,
      structuredOutput: true,
      sources: {},
    },
    pricing: {
      currency: 'USD',
      billingUnit: 'per_1m_tokens',
      inputPerMillion: 0.15,
      outputPerMillion: 0.6,
      confidence: 'verified',
      priceSource: 'test',
    },
    evidenceProfiles: { published, mcc_benchmark: {}, observed_operational: {} },
    lastDiscoveredAt: now,
  } as unknown as ModelRegistryEntry;
  writeModelRegistryStore(root, { ...emptyModelRegistryStore(), entries: [entry] });
}

function stubMockLlmFetch(): void {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    const next = llmResponses.shift() ?? JSON.stringify({ answer: 'Done.', citations: [] });
    return new Response(JSON.stringify({
      choices: [{ message: { content: next } }],
      usage: { prompt_tokens: 10, completion_tokens: 10 },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
}

function configureLiveProviderSettings(): void {
  stubMockLlmFetch();
  mockSettings = {
    aiEnabled: true,
    aiActiveConnectionId: 'conn-openai',
    aiBaseUrl: 'https://api.openai.com/v1',
    aiApiKey: 'sk-test-key',
    aiModel: 'gpt-4o-mini',
    aiConnections: [
      {
        id: 'conn-openai',
        name: 'OpenAI',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        apiKey: 'sk-test-key',
      },
    ],
  };
}

function staffGraphicDesigner(): string {
  const desk = workforceService.command({ action: 'createUnit', title: 'Creative' });
  if (!desk.ok) throw new Error(desk.message);
  // New libraries are seeded with a default Test Desk organization, so look up by title, not index.
  const unitId = (desk.desk as { snapshot: { units: Array<{ id: string; title: string }> } }).snapshot.units
    .find((unit) => unit.title === 'Creative')?.id ?? '';
  const seated = workforceService.command({
    action: 'applyTemplate',
    templateKey: 'graphic_designer',
    unitId,
    staff: true,
  });
  if (!seated.ok) throw new Error(seated.message);
  const employeeId = (seated.desk as { snapshot: { employees: Array<{ id: string; unitId: string; title: string }> } }).snapshot.employees
    .find((employee) => employee.unitId === unitId && employee.title === 'Graphic Designer')?.id ?? '';
  if (!employeeId) throw new Error('Graphic Designer was not staffed.');
  const updated = workforceService.command({
    action: 'updateEmployee',
    employeeId,
    preferredProviderId: 'openai',
    modelSelection: 'router',
  });
  if (!updated.ok) throw new Error(updated.message);
  return employeeId;
}

function createAssignment(employeeId: string, title: string): string {
  const res = workforceService.command({
    action: 'createAssignment',
    employeeId,
    title,
    acceptanceCriteria: `Generate and deliver ${title}`,
    workKind: 'creative',
  });
  if (!res.ok) throw new Error(res.message);
  const tasks = (res.desk as { snapshot: { tasks: Array<{ id: string; title: string }> } }).snapshot.tasks;
  const created = [...tasks].reverse().find((t) => t.title === title);
  if (!created) throw new Error(`Task not created: ${title}`);
  return created.id;
}

afterEach(() => {
  vi.restoreAllMocks();
  mockSettings = {};
  llmResponses = [];
  __testEngineerQueue.clear();
  __testLiveQaRuns.clear();
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('workforceService — image generation artifact tracking & awaiting_review gate', () => {
  it('attaches real generated asset refs to outputRefs/evidence and passes departmentalApproveAllowed', async () => {
    openLibrary();
    configureLiveProviderSettings();
    const glyphId = staffGraphicDesigner();
    const taskId = createAssignment(glyphId, 'Generate blog hero illustration');

    const submitSpy = vi.spyOn(mediaServicesService, 'submitImage').mockResolvedValue({
      ok: true,
      job: {
        id: 'MJOB_test_1',
        operation: 'image.generate',
        status: 'completed',
        prompt: 'Warm editorial hero illustration',
        size: '1024x1024',
        fingerprint: 'fp_1',
        providerId: 'openai',
        modelId: 'gpt-image-1',
        outputAssetIds: ['MASSET_deadbeef1234'],
        privacy: 'cloud_ok',
        requestingHuman: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      assets: [
        {
          id: 'MASSET_deadbeef1234',
          kind: 'image',
          title: 'Blog hero (1)',
          relativePath: 'media/projects/jobs/MJOB_test_1_1.png',
          mimeType: 'image/png',
          checksumSha256: 'deadbeef1234',
          generatorTool: 'openai_images',
          modelOrWorkflow: 'gpt-image-1',
          prompt: 'Warm editorial hero illustration',
          createdAt: new Date().toISOString(),
          version: 1,
        },
      ],
      mediaManagerAssetIds: ['MMA_MASSET_deadbeef1234'],
      message: 'Generated 1 image(s) via gpt-image-1.',
    });

    llmResponses = [
      JSON.stringify({
        tool: 'submitMediaImage',
        prompt: 'Warm editorial hero illustration',
        size: '1024x1024',
        intendedUse: 'Blog hero',
      }),
      JSON.stringify({
        answer: 'Generated the blog hero illustration and registered it in Media Manager.',
        citations: ['media/projects/jobs/MJOB_test_1_1.png'],
      }),
    ];

    const run = await workforceService.executeDispatch({ taskId, disclosureAccepted: true });
    expect(run).toMatchObject({ ok: true });
    expect(submitSpy).toHaveBeenCalledTimes(1);
    if (!run.ok) return;

    expect(run.loopOk).toBe(true);
    const snapshot = (run.desk as {
      snapshot: {
        tasks: Array<{
          id: string;
          assignment?: {
            lifecycle?: string;
            outputRefs?: string[];
            evidence?: Array<{ kind: string; ref: string; note?: string }>;
          };
        }>;
      };
    }).snapshot;
    const task = snapshot.tasks.find((t) => t.id === taskId)!;
    expect(task.assignment?.lifecycle).toBe('awaiting_review');
    expect(task.assignment?.outputRefs).toContain('media/projects/jobs/MJOB_test_1_1.png');
    expect(task.assignment?.outputRefs).toContain('media-asset:MASSET_deadbeef1234');
    expect(task.assignment?.outputRefs).not.toContain(`assignment-result:${taskId}`);
    expect(task.assignment?.evidence?.some((e) => e.kind === 'artifact' && e.ref === 'media/projects/jobs/MJOB_test_1_1.png')).toBe(true);

    const runPayload = run as { generatedMediaAssets?: Array<{ assetId: string; mediaManagerAssetId: string; relativePath?: string }> };
    expect(runPayload.generatedMediaAssets?.[0]).toMatchObject({
      assetId: 'MASSET_deadbeef1234',
      mediaManagerAssetId: 'MMA_MASSET_deadbeef1234',
      relativePath: 'media/projects/jobs/MJOB_test_1_1.png',
    });
    const replyEvents = ((run.desk as { snapshot: { events: Array<{ category: string; assignmentTaskId?: string; detail?: string }> } }).snapshot.events)
      .filter((ev) => ev.category === 'reply' && ev.assignmentTaskId === taskId);
    expect(replyEvents.some((ev) => {
      try {
        const parsed = JSON.parse(ev.detail ?? '{}') as { mediaAssets?: Array<{ mediaManagerAssetId?: string }> };
        return parsed.mediaAssets?.some((m) => m.mediaManagerAssetId === 'MMA_MASSET_deadbeef1234');
      } catch {
        return false;
      }
    })).toBe(true);

    expect(visibleArtifactRefs(task)).toContain('media/projects/jobs/MJOB_test_1_1.png');
    const gate = departmentalApproveAllowed(task);
    expect(gate.ok).toBe(true);

    const approved = await workforceService.approveRun({ taskId });
    expect(approved.ok).toBe(true);
  });

  it('marks assignment failed (NOT awaiting_review) with exact error and blocker event when submitMediaImage fails', async () => {
    openLibrary();
    configureLiveProviderSettings();
    const glyphId = staffGraphicDesigner();
    const taskId = createAssignment(glyphId, 'Generate campaign cover graphic');

    const providerError = 'No image-capable AI provider is configured. Add an OpenAI or Google Gemini connection with an API key in Settings → AI Connections.';
    vi.spyOn(mediaServicesService, 'submitImage').mockResolvedValue({
      ok: false,
      message: providerError,
    });

    llmResponses = [
      JSON.stringify({
        tool: 'submitMediaImage',
        prompt: 'Campaign cover graphic',
        size: '1024x1024',
      }),
      JSON.stringify({
        answer: 'I attempted to generate the image, ready for review.',
        citations: [],
      }),
    ];

    const run = await workforceService.executeDispatch({ taskId, disclosureAccepted: true });
    expect(run).toMatchObject({ ok: true });
    if (!run.ok) return;

    expect(run.loopOk).toBe(false);
    expect(run.message).toBe(providerError);

    const snapshot = (run.desk as {
      snapshot: {
        tasks: Array<{
          id: string;
          assignment?: {
            lifecycle?: string;
            blockedReason?: string;
            outputRefs?: string[];
          };
        }>;
        events: Array<{ category: string; title: string; assignmentTaskId?: string }>;
      };
    }).snapshot;
    const task = snapshot.tasks.find((t) => t.id === taskId)!;
    expect(task.assignment?.lifecycle).toBe('failed');
    expect(task.assignment?.blockedReason).toBe(providerError);
    expect(task.assignment?.outputRefs ?? []).not.toContain(`assignment-result:${taskId}`);

    const blocker = snapshot.events.find(
      (ev) => ev.category === 'blocker' && ev.assignmentTaskId === taskId && ev.title === providerError,
    );
    expect(blocker).toBeTruthy();
    expect(workforceService.pendingReviews().map((r) => r.taskId)).not.toContain(taskId);
  });

  it('blocks premature awaiting_review when graphic_designer skips submitMediaImage and produces zero media assets', () => {
    const failure = evaluateMediaGenerationGate({
      submitMediaImageCalls: 0,
      generatedMediaCount: 0,
      mediaImageErrors: [],
      existingOutputRefs: [],
      templateKey: 'graphic_designer',
      workKind: 'creative',
      title: 'Design launch poster',
    });
    expect(failure).toBeTruthy();
    expect(failure).toMatch(/submitMediaImage/i);

    // Non-image assignment with no submitMediaImage calls is unaffected
    const nonImage = evaluateMediaGenerationGate({
      submitMediaImageCalls: 0,
      generatedMediaCount: 0,
      mediaImageErrors: [],
      existingOutputRefs: [],
      templateKey: 'marketing_manager',
      workKind: 'marketing',
      title: 'Draft Q2 messaging pillars',
    });
    expect(nonImage).toBeNull();
  });
});
