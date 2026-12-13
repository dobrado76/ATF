import { generateEntityId, type EntityPrefix } from '@mmg/schemas';
import { OpenAiCompatibleProvider } from '@mmg/domain';
import {
  CONSOLIDATE_SERVICE_KIND,
  HAT_CATALOGUE,
  HAT_CATEGORY_LABELS,
  HAT_SERVICE_KIND,
  MOCK_REVIEWER_NOTE,
  ROLE_HATS,
  RUBRICS,
  SIMULATION_DISCLAIMER,
  buildReviewWorkSpec,
  calibrate,
  classifyReviewMode,
  compareReviews,
  duplicateHat,
  estimateReview,
  hatFromDescription,
  planReview,
  readReviewBoardStore,
  readSourceSnapshot,
  renderReviewMarkdown,
  resolveHats,
  resolvePresets,
  rubricFamilyFor,
  runReviewServiceStep,
  saveSourceSnapshot,
  selectPanel,
  upsertReview,
  validateHat,
  writeReviewBoardStore,
  REVIEW_CONTENT_TYPES,
  ANALYST_ROLE,
  buildExampleReview,
  listExampleSummaries,
  exampleIntegrity,
  type AudienceReview,
  type HatCompleter,
  type PanelPreset,
  type RealFeedback,
  type ReviewBoardSettings,
  type ReviewBoardStore,
  type ReviewRequester,
  type ReviewSubmission,
  type ReviewerHat,
} from '@mmg/domain/reviewBoard';
import {
  PERSONALITY_SCHEMA,
  PERSONALITY_SCHEMA_VERSION,
  deletePersonality as deleteLibraryPersonality,
  loadBundledCatalogue,
  normalisePersonality,
  resolvePersonalityRegistry,
  upsertPersonality,
  validatePersonality,
  type Personality,
} from '@mmg/domain/personalities';
import { selectCompletionAdapter, type WorkforceSnapshot } from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { loadSettings } from '../settingsStore.js';
import { activeDemo, demoLiveAiAllowed } from '../demoIsolation.js';
import { registerWorkServiceStep, setReviewBoardToolView } from './workEngineHooks.js';
import { workEngineService } from './workEngineService.js';
import { workforceService } from './workforceService.js';
import { modelIntelligenceService } from './modelIntelligenceService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string; code?: string };

const newId = (prefix: string) => generateEntityId(prefix as EntityPrefix);
const now = () => new Date().toISOString();

function root(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function snapshot(): WorkforceSnapshot | undefined {
  const result = workforceService.snapshot();
  if (!result.ok) return undefined;
  return (result.desk as unknown as { snapshot: WorkforceSnapshot }).snapshot;
}

function analyst(snap = snapshot()) {
  if (!snap) return undefined;
  const positions = new Set(snap.positions.filter((item) => item.templateKey === ANALYST_ROLE).map((item) => item.id));
  return snap.employees.find((item) => item.positionId && positions.has(item.positionId) && item.status === 'active');
}

function mockReason(): string | undefined {
  if (process.env.MMG_E2E_AI_MOCK === '1') return 'Test mode: the offline mock reviewer is used.';
  if (!demoLiveAiAllowed()) return 'Demo library without live AI: the offline mock reviewer is used.';
  const settings = loadSettings();
  if (!settings.aiEnabled) return 'AI is off in Settings: the offline mock reviewer is used.';
  const aiProvider: string = settings.aiProvider;
  if (aiProvider === 'mock') return 'AI provider is set to mock in Settings: the offline mock reviewer is used.';
  if (aiProvider !== 'openai_compatible') return 'AI provider in Settings does not support live reviews: the offline mock reviewer is used.';
  const employee = analyst();
  if (!employee) return 'No Audience Review Analyst is hired: hire one in Organisation → Editorial to submit new reviews (examples and browsing stay available).';
  if (!employee.preferredProviderId || employee.preferredProviderId === 'mock') return 'The Audience Review Analyst has no model provider set: the offline mock reviewer is used.';
  return undefined;
}

type TestCompleterFactory = (review: AudienceReview, hatId: string) => HatCompleter | undefined;
let testCompleterFactory: TestCompleterFactory | undefined;

/** Deterministic test hook for stubbing model completions without paid inference. Never set in production. */
export function setReviewBoardTestCompleter(factory: TestCompleterFactory | undefined): void {
  testCompleterFactory = factory;
}

/** A completer per hat, or undefined for the offline mock reviewer. Never throws at startup. */
function completerFor(review: AudienceReview, hatId: string, externalAllowed: boolean): HatCompleter | undefined {
  if (mockReason()) return undefined;
  if (testCompleterFactory) return testCompleterFactory(review, hatId);
  const employee = analyst()!;
  const settings = loadSettings();
  const hat = review.hats.find((item) => item.id === hatId);
  const apiKey = settings.aiApiKey || undefined;
  const standingOpenAiByok = Boolean(apiKey?.trim())
    && employee.preferredProviderId === 'openai'
    && settings.aiEnabled;
  const selected = selectCompletionAdapter({
    providerId: employee.preferredProviderId,
    aiEnabled: settings.aiEnabled,
    aiKind: settings.aiProvider,
    baseUrl: settings.aiBaseUrl,
    model: hat?.routing?.modelId || employee.preferredModelId || settings.aiModel,
    apiKey,
    disclosureAccepted: externalAllowed || standingOpenAiByok,
  });
  if (!selected.ok || selected.kind !== 'openai_compatible') {
    const message = selected.ok ? 'No live adapter.' : selected.message;
    return async () => {
      throw new Error(message);
    };
  }
  const route = modelIntelligenceService.routeTask({
    title: `Audience review as ${hat?.name ?? hatId}`,
    description: `${review.source.contentType} review, ${hat?.routing?.tier ?? 'standard'} tier`,
    workKind: 'writing',
    employee,
  });
  const entry = route.ok ? route.selectedModel : undefined;
  const model = hat?.routing?.modelId || entry?.providerModelId || selected.model;
  const baseUrl = entry?.endpoint || selected.baseUrl;
  const pricing = entry?.manualPricingOverride ?? entry?.pricing;
  const provider = new OpenAiCompatibleProvider({ baseUrl, model, apiKey: selected.apiKey });
  return async (prompt) => {
    const reply = await provider.complete({
      messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }],
      responseFormat: 'json',
      temperature: 0.7,
      maxTokens: 2500,
    });
    if (!reply.ok) throw new Error(reply.message);
    const promptTokens = reply.usage?.promptTokens ?? 0;
    const completionTokens = reply.usage?.completionTokens ?? 0;
    const priced = pricing?.billingUnit === 'per_1m_tokens'
      ? ((pricing.inputPerMillion ?? 0) * promptTokens + (pricing.outputPerMillion ?? 0) * completionTokens) / 1_000_000
      : 0;
    return { text: reply.text, promptTokens, completionTokens, costUsd: reply.usage?.reportedCostUsd ?? priced, model: reply.model, providerId: employee.preferredProviderId };
  };
}

const externalAllowedByReview = new Map<string, boolean>();

function stepDeps(libraryRoot: string) {
  return {
    libraryRoot,
    now,
    concurrency: 3,
    completerFor: (review: AudienceReview, hatId: string) => completerFor(review, hatId, externalAllowedByReview.get(review.id) === true),
  };
}

registerWorkServiceStep(HAT_SERVICE_KIND, async (spec, step) => {
  const libraryRoot = root();
  if (!libraryRoot) return { state: 'blocked', error: 'Open a library first.' };
  if (spec.externalProvidersAllowed) {
    const reviewId = step.service?.ref.split(':')[0];
    if (reviewId) externalAllowedByReview.set(reviewId, true);
  }
  return runReviewServiceStep(stepDeps(libraryRoot), spec, step);
});
registerWorkServiceStep(CONSOLIDATE_SERVICE_KIND, async (spec, step) => {
  const libraryRoot = root();
  if (!libraryRoot) return { state: 'blocked', error: 'Open a library first.' };
  return runReviewServiceStep(stepDeps(libraryRoot), spec, step);
});

function write(libraryRoot: string, store: ReviewBoardStore): void {
  writeReviewBoardStore(libraryRoot, { ...store, updatedAt: now() });
}

function slugifyHatId(name: string, taken: Set<string>): string {
  const raw = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  const base = raw.length >= 2 ? raw : `hat-${raw || 'custom'}`;
  if (!taken.has(base)) return base;
  let seq = 2;
  while (taken.has(`${base}-${seq}`)) seq += 1;
  return `${base}-${seq}`;
}

function slugifyPersonalityId(name: string, taken: Set<string>): string {
  const raw = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  const base = `custom.${raw && /^[a-z0-9]/.test(raw) ? raw : 'personality'}`;
  if (!taken.has(base)) return base;
  let seq = 2;
  while (taken.has(`${base}-${seq}`)) seq += 1;
  return `${base}-${seq}`;
}

function reviewSummary(review: AudienceReview) {
  return {
    id: review.id,
    title: review.title,
    contentType: review.source.contentType,
    state: review.state,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
    hats: review.hats.length,
    completed: review.runs.filter((run) => run.state === 'completed').length,
    engines: [...new Set(review.runs.map((run) => run.engine))],
    reviewMode: classifyReviewMode(review),
    costUsd: Math.round(review.runs.reduce((sum, run) => sum + run.costUsd, 0) * 10000) / 10000,
    verdict: review.report?.target.verdict,
    revisionRound: review.revisionRound,
    parentReviewId: review.parentReviewId,
    fixture: review.fixture === true,
    requestedBy: review.requestedBy,
    workSpecId: review.workSpecId,
    versionHash: review.source.versionHash,
  };
}

function todaysEmployeeReviews(store: ReviewBoardStore, employeeId: string): number {
  const day = now().slice(0, 10);
  return store.reviews.filter((review) => review.requestedBy.kind === 'employee' && review.requestedBy.id === employeeId && review.createdAt.startsWith(day)).length;
}

export type ReviewSubmitInput = ReviewSubmission & {
  allowExternalProviders?: boolean;
  start?: boolean;
  /** When true (default once a catalogue exists), automatic panels use JSON personalities. */
  preferPersonalities?: boolean;
};

export const reviewBoardService = {
  state(): Result<{
    ready: true;
    hats: ReviewerHat[];
    categories: Record<string, string>;
    presets: PanelPreset[];
    reviews: ReturnType<typeof reviewSummary>[];
    settings: ReviewBoardSettings;
    analyst: { id: string; name: string } | null;
    engine: { mode: 'model' | 'mock'; reason?: string; note?: string };
    contentTypes: readonly string[];
    rubrics: typeof RUBRICS;
    disclaimer: string;
    realFeedback: RealFeedback[];
    demo: boolean;
    personalities: {
      total: number;
      items: Personality[];
      collections: Array<{ id: string; name: string; count: number }>;
    };
    examples: ReturnType<typeof listExampleSummaries>;
    liveReviewAvailable: boolean;
    liveReviewHint?: string;
  }> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const store = readReviewBoardStore(libraryRoot);
    const employee = analyst();
    const reason = mockReason();
    const bundled = loadBundledCatalogue();
    const personalities = resolvePersonalityRegistry(libraryRoot);
    const liveReviewAvailable = Boolean(employee) && !reason;
    return {
      ok: true,
      ready: true,
      hats: resolveHats(store, { includeInactive: true }),
      categories: HAT_CATEGORY_LABELS,
      presets: resolvePresets(store),
      reviews: store.reviews.map(reviewSummary),
      settings: store.settings,
      analyst: employee ? { id: employee.id, name: employee.name ?? employee.title } : null,
      engine: reason ? { mode: 'mock', reason, note: MOCK_REVIEWER_NOTE } : { mode: 'model' },
      contentTypes: REVIEW_CONTENT_TYPES,
      rubrics: RUBRICS,
      disclaimer: SIMULATION_DISCLAIMER,
      realFeedback: store.realFeedback,
      demo: Boolean(activeDemo()),
      personalities: {
        total: personalities.length,
        items: personalities,
        collections: bundled.collections.map((item) => ({
          id: item.id,
          name: item.name,
          count: personalities.filter((p) => p.collectionId === item.id).length,
        })),
      },
      examples: listExampleSummaries(),
      liveReviewAvailable,
      ...(liveReviewAvailable ? {} : { liveReviewHint: reason ?? (employee ? undefined : 'Hire an Audience Review Analyst to run live reviews. You can still browse personalities and open demonstration reviews.') }),
    };
  },

  get(reviewId: string): Result<{ review: AudienceReview; markdown: string; reviewMode: ReturnType<typeof classifyReviewMode> }> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const review = readReviewBoardStore(libraryRoot).reviews.find((item) => item.id === reviewId);
    if (!review) return { ok: false, message: 'Review not found.', code: 'not_found' };
    return { ok: true, review, markdown: renderReviewMarkdown(review), reviewMode: classifyReviewMode(review) };
  },

  /** Bundled demonstration review. No model call; always available. */
  async example(exampleId: string): Promise<Result<{ review: AudienceReview; markdown: string; demonstration: true; reviewMode: ReturnType<typeof classifyReviewMode> }>> {
    if (!root()) return { ok: false, message: 'Open a library first.' };
    const issues = exampleIntegrity();
    if (issues.length) return { ok: false, message: `Demonstration catalogue is incomplete: ${issues[0]}` };
    const review = await buildExampleReview(exampleId);
    if (!review) return { ok: false, message: 'Example not found.', code: 'not_found' };
    return { ok: true, review, markdown: renderReviewMarkdown(review), demonstration: true, reviewMode: classifyReviewMode(review) };
  },

  suggestPanel(input: { contentType?: string; intendedAudience?: string; objective?: string; hats?: number; required?: string[]; excluded?: string[] }) {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false as const, message: 'Open a library first.' };
    const store = readReviewBoardStore(libraryRoot);
    const contentType = (REVIEW_CONTENT_TYPES as readonly string[]).includes(String(input.contentType)) ? input.contentType as ReviewSubmission['contentType'] : 'other';
    const selection = selectPanel({
      hats: resolveHats(store),
      contentType,
      intendedAudience: input.intendedAudience ?? '',
      objective: input.objective ?? '',
      count: Math.min(store.settings.maxPanelSize, Math.max(1, Number(input.hats) || store.settings.defaultPanelSize)),
      ...(input.required ? { required: input.required } : {}),
      ...(input.excluded ? { excluded: input.excluded } : {}),
    });
    return {
      ok: true as const,
      rubric: rubricFamilyFor(contentType),
      rationale: selection.rationale,
      hats: selection.hats.map((item) => ({ id: item.hat.id, name: item.hat.name, kind: item.hat.kind, category: item.hat.category, target: item.target, reasons: item.reasons })),
    };
  },

  estimate(input: ReviewSubmitInput): Result<{ hats: Array<{ id: string; name: string; mode: string; target: boolean; because: string }>; estimate: ReturnType<typeof estimateReview>; engine: 'model' | 'mock'; mode: string }> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const store = readReviewBoardStore(libraryRoot);
    const plan = planReview({
      store,
      submission: { ...input, libraryRoot, preferPersonalities: input.preferPersonalities ?? true },
      requestedBy: { kind: 'human', id: 'library-owner' },
      newId: (prefix) => `${prefix}-preview`,
      now: now(),
    });
    if (!plan.ok) return { ok: false, message: plan.message, code: plan.code };
    const engine = mockReason() ? 'mock' : 'model';
    const estimate = estimateReview({ text: plan.text, review: plan.review, hats: plan.review.hats.length, usdPer1kTokens: engine === 'mock' ? 0 : 0.002 });
    return {
      ok: true,
      engine,
      mode: plan.review.config.mode,
      estimate,
      hats: plan.review.hats.map((hat) => ({ id: hat.id, name: hat.name, mode: hat.mode, target: hat.target, because: hat.selectedBecause })),
    };
  },

  /** Plan, save the exact version, then run as Work in the background. Returns immediately. */
  async submit(input: ReviewSubmitInput, requestedBy: ReviewRequester = { kind: 'human', id: 'library-owner' }): Promise<Result<{ review: ReturnType<typeof reviewSummary>; workSpecId: string; message: string }>> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    let store = readReviewBoardStore(libraryRoot);
    if (requestedBy.kind === 'employee') {
      if (!store.settings.employeeRequestsEnabled) return { ok: false, code: 'employee_requests_disabled', message: 'Employees may not request audience reviews in this library.' };
      if (todaysEmployeeReviews(store, requestedBy.id) >= store.settings.employeeDailyReviews) return { ok: false, code: 'daily_limit', message: `Daily limit of ${store.settings.employeeDailyReviews} review(s) reached for this employee.` };
      input = { ...input, maxBudgetUsd: Math.min(input.maxBudgetUsd ?? store.settings.employeeMaxBudgetUsd, store.settings.employeeMaxBudgetUsd), allowExternalProviders: false };
    }
    const employee = analyst();
    if (!employee) return { ok: false, code: 'no_analyst', message: 'Hire an Audience Review Analyst (Organisation → add position) to run the Review Board.' };
    const plan = planReview({
      store,
      submission: { ...input, libraryRoot, preferPersonalities: input.preferPersonalities ?? true },
      requestedBy,
      analystEmployeeId: employee.id,
      newId,
      now: now(),
    });
    if (!plan.ok) return { ok: false, message: plan.message, code: plan.code };
    const engine = mockReason() ? 'mock' : 'model';
    const estimate = estimateReview({ text: plan.text, review: plan.review, hats: plan.review.hats.length, usdPer1kTokens: engine === 'mock' ? 0 : 0.002 });
    const specId = generateEntityId('WSPEC');
    const review: AudienceReview = {
      ...plan.review,
      workSpecId: specId,
      runs: plan.review.runs.map((run) => ({ ...run, engine })),
    };
    saveSourceSnapshot(libraryRoot, review.source.versionHash, plan.text);
    store = upsertReview(store, review, now());
    write(libraryRoot, store);
    const spec = {
      ...buildReviewWorkSpec({
        review,
        specId,
        organizationId: libraryService.query({ entityType: 'company' })[0]?.id ?? 'organisation',
        analystEmployeeId: employee.id,
        requesterId: requestedBy.kind === 'employee' ? requestedBy.id : 'library-owner',
        estimatedCostPerHat: estimate.estimatedCostPerHat,
        passesPerHat: estimate.passesPerHat,
        newId,
        now: now(),
      }),
      ...(input.allowExternalProviders ? { externalProvidersAllowed: true } : {}),
    };
    const saved = await workEngineService.submitSpecified(spec, { start: false });
    if (!saved.ok) return saved;
    if (input.start !== false) void workEngineService.advance(specId);
    return {
      ok: true,
      review: reviewSummary(review),
      workSpecId: specId,
      message: `${review.hats.length} reviewer(s) queued${engine === 'mock' ? ' with the offline mock reviewer' : ''}. Track it here or under Work.`,
    };
  },

  async cancel(reviewId: string): Promise<Result<{ message: string }>> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const store = readReviewBoardStore(libraryRoot);
    const review = store.reviews.find((item) => item.id === reviewId);
    if (!review) return { ok: false, message: 'Review not found.' };
    const runs = review.runs.map((run) => (run.state === 'pending' ? { ...run, state: 'canceled' as const } : run));
    write(libraryRoot, upsertReview(store, { ...review, runs, state: 'canceled', updatedAt: now() }, now()));
    if (review.workSpecId) await workEngineService.cancel(review.workSpecId);
    return { ok: true, message: 'Canceled. Finished reviewers are kept.' };
  },

  /** Rerun only the chosen hats on the same version; the rest are carried over unchanged. */
  async rerun(input: { reviewId: string; hatIds: string[]; start?: boolean }): Promise<Result<{ review: ReturnType<typeof reviewSummary>; workSpecId: string; message: string }>> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const store = readReviewBoardStore(libraryRoot);
    const original = store.reviews.find((item) => item.id === input.reviewId);
    if (!original) return { ok: false, message: 'Review not found.' };
    const text = readSourceSnapshot(libraryRoot, original.source.versionHash);
    if (text === undefined) return { ok: false, message: 'The reviewed text is no longer stored, so it cannot be rerun.' };
    const result = await this.submit({
      title: original.title,
      text,
      contentType: original.source.contentType,
      ...(original.source.mediaDescription ? { mediaDescription: original.source.mediaDescription } : {}),
      objective: original.config.objective,
      intendedAudience: original.config.intendedAudience,
      mode: original.config.mode,
      depth: original.config.depth,
      language: original.config.language,
      maxBudgetUsd: original.config.maxBudgetUsd,
      consolidation: original.config.consolidation,
      hatSnapshots: original.hats,
      ...(original.config.informedContext ? { informedContext: original.config.informedContext } : {}),
      start: false,
    });
    if (!result.ok) return result;
    const next = readReviewBoardStore(libraryRoot);
    const fresh = next.reviews.find((item) => item.id === result.review.id)!;
    const rerun = new Set(input.hatIds);
    const runs = fresh.runs.map((run) => {
      if (rerun.has(run.hatId)) {
        return { ...run, bypassCache: true };
      }
      const old = original.runs.find((item) => item.hatId === run.hatId);
      return old && (old.state === 'completed' || old.state === 'partial')
        ? { ...old, id: run.id, engine: 'cache' as const, cachedFromRunId: old.id, costUsd: 0, modelCalls: 0, promptTokens: 0, completionTokens: 0 }
        : run;
    });
    write(libraryRoot, upsertReview(next, { ...fresh, runs, parentReviewId: original.id, revisionRound: original.revisionRound }, now()));
    if (input.start !== false) void workEngineService.advance(result.workSpecId);
    return { ...result, message: `Rerunning ${rerun.size} reviewer(s); ${runs.length - rerun.size} carried over.` };
  },

  compare(input: { baselineReviewId: string; revisedReviewId: string }) {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false as const, message: 'Open a library first.' };
    const store = readReviewBoardStore(libraryRoot);
    const a = store.reviews.find((item) => item.id === input.baselineReviewId);
    const b = store.reviews.find((item) => item.id === input.revisedReviewId);
    if (!a || !b) return { ok: false as const, message: 'Both reviews must exist.' };
    return { ok: true as const, comparison: compareReviews(a, b) };
  },

  saveHat(input: { hat: Partial<ReviewerHat> }): Result<{ hat: ReviewerHat }> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const store = readReviewBoardStore(libraryRoot);
    const allHats = resolveHats(store, { includeInactive: true });
    const rawId = typeof input.hat?.id === 'string' ? input.hat.id.trim() : '';
    const taken = new Set([
      ...ROLE_HATS.map((item) => item.id),
      ...HAT_CATALOGUE.map((item) => item.id),
      ...store.hats.map((item) => item.id),
    ]);
    const id = rawId || slugifyHatId(String(input.hat?.name ?? ''), taken);
    const existing = allHats.find((item) => item.id === id);
    const requestedScope = input.hat?.scope ?? existing?.scope ?? 'organisation';
    const hat: ReviewerHat = {
      readingPreferences: [],
      genrePreferences: [],
      motivations: [],
      expectations: [],
      objections: [],
      emphasis: [],
      audienceTags: [],
      facets: [],
      familiarity: 'some',
      attention: 'steady',
      families: 'any',
      readingMode: 'cold',
      category: 'custom',
      kind: 'reader',
      owner: existing?.owner ?? 'library-owner',
      status: 'active',
      ...existing,
      ...input.hat,
      id,
      name: String(input.hat?.name ?? existing?.name ?? '').trim(),
      description: String(input.hat?.description ?? existing?.description ?? '').trim(),
      perspective: String(input.hat?.perspective ?? existing?.perspective ?? '').trim(),
      scope: requestedScope === 'global' && existing?.scope !== 'global' ? 'organisation' : requestedScope,
      version: (existing?.version ?? 0) + 1,
      updatedAt: now(),
      createdAt: existing?.createdAt ?? now(),
    };
    const issues = validateHat(hat);
    if (issues.length) return { ok: false, code: 'invalid_hat', message: issues.map((item) => `${item.field}: ${item.message}`).join(' ') };
    write(libraryRoot, { ...store, hats: [...store.hats.filter((item) => item.id !== hat.id), hat] });
    return { ok: true, hat };
  },

  deleteHat(input: { hatId: string }): Result<{ deletedId: string; archivedBuiltIn: boolean }> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const hatId = String(input.hatId ?? '').trim();
    if (!hatId) return { ok: false, message: 'Hat id is required.' };
    const store = readReviewBoardStore(libraryRoot);
    const builtIn = [...ROLE_HATS, ...HAT_CATALOGUE].find((item) => item.id === hatId);
    if (builtIn) {
      const current = store.hats.find((item) => item.id === hatId) ?? builtIn;
      const archived: ReviewerHat = { ...current, status: 'archived', updatedAt: now() };
      write(libraryRoot, { ...store, hats: [...store.hats.filter((item) => item.id !== hatId), archived] });
      return { ok: true, deletedId: hatId, archivedBuiltIn: true };
    }
    const exists = store.hats.some((item) => item.id === hatId);
    if (!exists) return { ok: false, message: 'Hat not found.', code: 'not_found' };
    write(libraryRoot, { ...store, hats: store.hats.filter((item) => item.id !== hatId) });
    return { ok: true, deletedId: hatId, archivedBuiltIn: false };
  },

  savePersonality(input: { personality: Partial<Personality> }): Result<{ personality: Personality }> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const allExisting = resolvePersonalityRegistry(libraryRoot, { includeInactive: true });
    const rawId = typeof input.personality?.id === 'string' ? input.personality.id.trim() : '';
    const taken = new Set(allExisting.map((item) => item.id));
    const id = rawId || slugifyPersonalityId(String(input.personality?.name ?? ''), taken);
    const existing = allExisting.find((item) => item.id === id);
    const collectionId = input.personality?.collectionId !== undefined
      ? input.personality.collectionId.trim()
      : (existing?.collectionId ?? '');
    const timestamp = now();
    const candidate: Personality = normalisePersonality({
      schema: PERSONALITY_SCHEMA,
      schemaVersion: PERSONALITY_SCHEMA_VERSION,
      id,
      version: input.personality?.version?.trim() || existing?.version || '1.0.0',
      name: String(input.personality?.name ?? existing?.name ?? '').trim(),
      description: String(input.personality?.description ?? existing?.description ?? '').trim(),
      status: input.personality?.status ?? existing?.status ?? 'active',
      ...(collectionId ? { collectionId } : {}),
      author: input.personality?.author ?? existing?.author ?? 'library-owner',
      ...(input.personality?.extends ? { extends: input.personality.extends } : existing?.extends ? { extends: existing.extends } : {}),
      ...(input.personality?.avatar ? { avatar: input.personality.avatar } : existing?.avatar ? { avatar: existing.avatar } : {}),
      tags: input.personality?.tags ?? existing?.tags ?? [],
      profile: { ...(existing?.profile ?? {}), ...(input.personality?.profile ?? {}) },
      traits: { ...(existing?.traits ?? {}), ...(input.personality?.traits ?? {}) },
      behaviour: { ...(existing?.behaviour ?? {}), ...(input.personality?.behaviour ?? {}) },
      knowledge: {
        spoilerPolicy: 'submitted_content_only',
        ...(existing?.knowledge ?? {}),
        ...(input.personality?.knowledge ?? {}),
      },
      applicability: { ...(existing?.applicability ?? {}), ...(input.personality?.applicability ?? {}) },
      ...(input.personality?.reviewGuidance
        ? { reviewGuidance: input.personality.reviewGuidance }
        : existing?.reviewGuidance
          ? { reviewGuidance: existing.reviewGuidance }
          : {}),
      createdAt: existing?.createdAt ?? timestamp,
      updatedAt: timestamp,
    });
    const issues = validatePersonality(candidate);
    if (issues.length) {
      return { ok: false, code: 'invalid_personality', message: issues.map((item) => `${item.path}: ${item.message}`).join(' ') };
    }
    const saved = upsertPersonality(libraryRoot, candidate, timestamp);
    if (!saved.ok) return { ok: false, code: 'invalid_personality', message: saved.message };
    return { ok: true, personality: saved.personality };
  },

  deletePersonality(input: { personalityId: string }): Result<{ deletedId: string; archivedBuiltIn: boolean }> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const personalityId = String(input.personalityId ?? '').trim();
    if (!personalityId) return { ok: false, message: 'Personality id is required.' };
    const res = deleteLibraryPersonality(libraryRoot, personalityId, now());
    if (!res.ok) return { ok: false, message: res.message, code: 'not_found' };
    return res;
  },

  createHatFromDescription(input: { description: string; name?: string; scope?: 'organisation' | 'temporary'; kind?: 'reader' | 'specialist'; save?: boolean }): Result<{ hat: ReviewerHat; saved: boolean }> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    if (!input.description?.trim()) return { ok: false, message: 'Describe the reader first.' };
    const hat = hatFromDescription({ description: input.description, ...(input.name ? { name: input.name } : {}), scope: input.scope ?? 'temporary', owner: 'library-owner', now: now(), ...(input.kind ? { kind: input.kind } : {}) });
    if (!input.save) return { ok: true, hat, saved: false };
    const saved = this.saveHat({ hat });
    return saved.ok ? { ok: true, hat: saved.hat, saved: true } : saved;
  },

  duplicateHat(input: { hatId: string; name?: string }): Result<{ hat: ReviewerHat }> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const source = resolveHats(readReviewBoardStore(libraryRoot), { includeInactive: true }).find((item) => item.id === input.hatId);
    if (!source) return { ok: false, message: 'Hat not found.' };
    return this.saveHat({ hat: duplicateHat(source, { ...(input.name ? { name: input.name } : {}), owner: 'library-owner', now: now() }) });
  },

  setHatStatus(input: { hatId: string; status: ReviewerHat['status'] }): Result<{ hat: ReviewerHat }> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const store = readReviewBoardStore(libraryRoot);
    const hat = resolveHats(store, { includeInactive: true }).find((item) => item.id === input.hatId);
    if (!hat) return { ok: false, message: 'Hat not found.' };
    const next = { ...hat, status: input.status, updatedAt: now() };
    write(libraryRoot, { ...store, hats: [...store.hats.filter((item) => item.id !== hat.id), next] });
    return { ok: true, hat: next };
  },

  savePreset(input: { preset: PanelPreset }): Result<{ preset: PanelPreset }> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const store = readReviewBoardStore(libraryRoot);
    const known = new Set(resolveHats(store, { includeInactive: true }).map((hat) => hat.id));
    const preset = { ...input.preset, scope: 'organisation' as const, targetHatIds: input.preset.targetHatIds.filter((id) => input.preset.hatIds.includes(id)) };
    if (!preset.name.trim() || !preset.hatIds.length) return { ok: false, message: 'A preset needs a name and at least one hat.' };
    const unknown = preset.hatIds.filter((id) => !known.has(id));
    if (unknown.length) return { ok: false, message: `Unknown hat(s): ${unknown.join(', ')}.` };
    write(libraryRoot, { ...store, presets: [...store.presets.filter((item) => item.id !== preset.id), preset] });
    return { ok: true, preset };
  },

  decideRecommendation(input: { reviewId: string; recommendationId: string; status: 'accepted' | 'rejected' | 'open'; reason?: string }): Result<{ message: string }> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const store = readReviewBoardStore(libraryRoot);
    const review = store.reviews.find((item) => item.id === input.reviewId);
    if (!review?.report) return { ok: false, message: 'Review or report not found.' };
    if (input.status === 'rejected' && !input.reason?.trim()) return { ok: false, message: 'Say why it does not fit the work. The reason is kept with the review.' };
    const recommendations = review.report.recommendations.map((rec) => (rec.id === input.recommendationId
      ? { ...rec, status: input.status, decidedBy: 'library-owner', decidedAt: now(), ...(input.reason ? { reason: input.reason.trim() } : {}) }
      : rec));
    write(libraryRoot, upsertReview(store, { ...review, report: { ...review.report, recommendations }, updatedAt: now() }, now()));
    return { ok: true, message: 'Recorded. Nothing in the work was changed.' };
  },

  recordRealFeedback(input: Omit<RealFeedback, 'id' | 'recordedAt' | 'recordedBy'>): Result<{ feedback: RealFeedback }> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const store = readReviewBoardStore(libraryRoot);
    if (!input.reviewId && !input.sourceVersionHash) return { ok: false, message: 'Link the feedback to a review or a content version.' };
    const scores = Object.fromEntries(Object.entries(input.scores ?? {}).filter(([, value]) => Number.isFinite(value)).map(([key, value]) => [key, Math.max(0, Math.min(100, Number(value)))]));
    const feedback: RealFeedback = { ...input, scores, confusions: input.confusions ?? [], id: newId('RFDBK'), recordedAt: now(), recordedBy: 'library-owner' };
    write(libraryRoot, { ...store, realFeedback: [feedback, ...store.realFeedback].slice(0, 1000) });
    return { ok: true, feedback };
  },

  calibration() {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false as const, message: 'Open a library first.' };
    const store = readReviewBoardStore(libraryRoot);
    return { ok: true as const, calibration: calibrate(store.reviews, store.realFeedback) };
  },

  updateSettings(input: Partial<ReviewBoardSettings>): Result<{ settings: ReviewBoardSettings }> {
    const libraryRoot = root();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const store = readReviewBoardStore(libraryRoot);
    const clamp = (value: unknown, min: number, max: number, fallback: number) => (Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback);
    const s = store.settings;
    const settings: ReviewBoardSettings = {
      defaultPanelSize: clamp(input.defaultPanelSize, 1, 8, s.defaultPanelSize),
      maxPanelSize: clamp(input.maxPanelSize, 1, 12, s.maxPanelSize),
      targetWeight: clamp(input.targetWeight, 1, 5, s.targetWeight),
      maxRevisionRounds: clamp(input.maxRevisionRounds, 0, 10, s.maxRevisionRounds),
      employeeMaxBudgetUsd: clamp(input.employeeMaxBudgetUsd, 0, 10, s.employeeMaxBudgetUsd),
      employeeDailyReviews: clamp(input.employeeDailyReviews, 0, 100, s.employeeDailyReviews),
      employeeRequestsEnabled: typeof input.employeeRequestsEnabled === 'boolean' ? input.employeeRequestsEnabled : s.employeeRequestsEnabled,
    };
    write(libraryRoot, { ...store, settings });
    return { ok: true, settings };
  },
};

setReviewBoardToolView({
  listHats: ({ category, query }) => {
    const state = reviewBoardService.state();
    if (!state.ok) return [];
    const q = query?.toLowerCase();
    return state.hats
      .filter((hat) => hat.status === 'active' && (!category || hat.category === category) && (!q || `${hat.name} ${hat.description}`.toLowerCase().includes(q)))
      .slice(0, 40)
      .map((hat) => ({ id: hat.id, name: hat.name, category: hat.category, kind: hat.kind, familiarity: hat.familiarity, readingMode: hat.readingMode, description: hat.description }));
  },
  listPresets: () => {
    const state = reviewBoardService.state();
    return state.ok ? state.presets.map((preset) => ({ id: preset.id, name: preset.name, description: preset.description, hatIds: preset.hatIds })) : [];
  },
  listReviews: ({ limit }) => {
    const state = reviewBoardService.state();
    return state.ok ? state.reviews.slice(0, limit ?? 10) : [];
  },
  getReview: (reviewId) => {
    const found = reviewBoardService.get(reviewId);
    if (!found.ok) return null;
    const { review } = found;
    return {
      id: review.id,
      title: review.title,
      state: review.state,
      simulated: true,
      fixture: review.fixture === true,
      disclaimer: SIMULATION_DISCLAIMER,
      hats: review.hats.map((hat) => ({ id: hat.id, name: hat.name, mode: hat.mode, target: hat.target })),
      runs: review.runs.map((run) => ({ hatId: run.hatId, state: run.state, engine: run.engine, reaction: run.output?.reaction, wouldContinue: run.output?.wouldContinue, scores: run.output?.scores.map((score) => ({ criterion: score.criterion, score: score.score })), observations: run.output?.observations.slice(0, 8), coverage: run.coverage, issues: run.integrity.issues })),
      report: review.report ? { summary: review.report.executiveSummary, target: review.report.target, findings: review.report.findings, recommendations: review.report.recommendations.slice(0, 8), preserve: review.report.preserve, integrity: review.report.integrity } : undefined,
      comparison: review.comparison?.summary,
    };
  },
  suggestPanel: (input) => reviewBoardService.suggestPanel(input) as Record<string, unknown>,
  submit: async (input, requestedBy) => (await reviewBoardService.submit(input as unknown as ReviewSubmitInput, requestedBy)) as Record<string, unknown>,
  createTemporaryHat: (input) => reviewBoardService.createHatFromDescription({ ...input, scope: 'temporary', save: true }) as Record<string, unknown>,
});
