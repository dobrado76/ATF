import { generateEntityId } from '@mmg/schemas';
import { OpenAiCompatibleProvider } from '@mmg/domain';
import {
  advisorModelRecommendations,
  appendModelUsageEvent,
  applyManualPricingOverride,
  applyPublishedProfilesToEntries,
  buildUsageOverviewCards,
  buildVerifiedRoutingTable,
  checkModelUsageBudget,
  classifyAndReclassifyModelFailure,
  classifyRoutingTaskSlot,
  classifyTaskComplexity,
  COPILOT_CLI_CONNECTION_ID,
  discoverCopilotCliModels,
  discoverModelsForConnection,
  discoverSpecialisedMediaStudioModels,
  ELEVENLABS_API_CONNECTION_ID,
  NOTEBOOKLM_STUDIO_CONNECTION_ID,
  effectiveModelSelection,
  emptyModelRegistryStore,
  estimateExecutionCostUsd,
  lifecycleEventsToProductSeeds,
  listModelEvaluationRuns,
  listModelUsageEvents,
  mergeEvaluationEntries,
  proposeModelEvaluations,
  readModelRegistryStore,
  readModelUsageBudgetsStore,
  reconcileDiscoveredModels,
  recordOperationalOutcome,
  resolveForDispatch,
  requiredStrengthForComplexity,
  resolveHierarchicalPolicy,
  runCapabilityVerificationSuite,
  runModelEvaluationSuite,
  selectAdaptiveModel,
  buildTaskJevShortlist,
  selectModelWithJev,
  upsertModelUsageBudget,
  writeModelEvaluationRun,
  writeModelRegistryStore,
  type CapabilityProbeRunner,
  type DispatchRuntime,
  type Employee,
  type EmployeeModelConstraints,
  type ModelEvaluationRun,
  type ModelPricing,
  type ModelRegistryEntry,
  type ModelRegistryStore,
  type ModelUsageBudget,
  type ModelUsageEvent,
  type OperationalOutcomeRecord,
  type ResolveForDispatchResult,
  type RoutingPolicyConfig,
  type VerifiedRoutingTable,
} from '@mmg/domain/workforce';
import { normalizeAiConnectionsSettings } from '../../shared/aiConnections.js';
import { COPILOT_MODEL_FALLBACK } from '../../shared/copilotModelFallback.js';
import { demoLiveAiAllowed, refuseInDemo } from '../demoIsolation.js';
import { libraryService } from '../libraryService.js';
import { loadSettings } from '../settingsStore.js';
import { listCopilotModels } from './copilotAgent.js';
import { jevService } from './jevService.js';
import { productEvolutionService } from './productEvolutionService.js';

/** Employee fields used for routing — QA/approver candidates omit some Employee-required fields. */
type RoutingEmployee = {
  id: string;
  title?: string;
  positionId?: string;
  preferredModelId?: string;
  preferredProviderId?: string;
  allowedCapabilities?: string[];
  modelSelection?: Employee['modelSelection'];
};
export type ResolveForDispatchServiceInput = {
  taskId?: string;
  title: string;
  description?: string;
  workKind?: string;
  employee?: RoutingEmployee;
  projectId?: string;
  taskPolicy?: Partial<RoutingPolicyConfig>;
  criticalApproved?: boolean;
  /** GitHub Copilot engineer / QA / CTO CLI vs OpenAI-compatible tool-loop vs image generation. */
  dispatchRuntime?: DispatchRuntime;
  /** Optional explicit mode override (e.g. `'router'` for image_generation endpoint routing). */
  mode?: 'fixed' | 'router';
  /** Skip appending the decision to routing history (preview). */
  preview?: boolean;
  skipBudgetCheck?: boolean;
};

/** Graphic / design seats that should prefer image-capable catalog models. */
export function employeeRequiresImageCapable(employee?: {
  title?: string;
  allowedCapabilities?: string[];
} | null): boolean {
  if (!employee) return false;
  const caps = (employee.allowedCapabilities ?? []).map((c) => c.toLowerCase());
  if (caps.some((c) => /^(?:design|image|art|graphic|illustration|visual)/.test(c) || c.includes('image'))) {
    return true;
  }
  return /\b(?:graphic designer|illustrator|art director|visual designer)\b/i.test(employee.title ?? '');
}

let fallbackStore: ModelRegistryStore = emptyModelRegistryStore();

function seedSpecialisedMediaStudiosIfMissing(entries: readonly ModelRegistryEntry[]): {
  entries: ModelRegistryEntry[];
  addedCount: number;
} {
  const existingIds = new Set(entries.map((e) => e.id));
  const curated = discoverSpecialisedMediaStudioModels().entries;
  const missing = curated.filter((e) => !existingIds.has(e.id));
  if (!missing.length) return { entries: [...entries], addedCount: 0 };
  return { entries: [...entries, ...missing], addedCount: missing.length };
}

function readStore(): { root?: string; store: ModelRegistryStore } {
  const root = libraryService.getRoot() ?? undefined;
  const rawStore = root ? readModelRegistryStore(root) : fallbackStore;
  const copilotEntries = discoverCopilotCliModels({ models: COPILOT_MODEL_FALLBACK }).entries;
  const existingModelIds = new Set(rawStore.entries.map((entry) => entry.id));
  const seededCopilot = [
    ...rawStore.entries,
    ...copilotEntries.filter((entry) => !existingModelIds.has(entry.id)),
  ];
  const seeded = seedSpecialisedMediaStudiosIfMissing(seededCopilot);
  const backfilled = applyPublishedProfilesToEntries(seeded.entries);
  if (seeded.addedCount > 0 || seededCopilot.length !== rawStore.entries.length || backfilled.updatedCount > 0 || !rawStore.routingTable) {
    const entries = backfilled.entries;
    const routingTable = buildVerifiedRoutingTable(entries, rawStore.defaultPolicy);
    const next = writeStore(root, {
      ...rawStore,
      entries,
      routingTable,
    });
    return { root, store: next };
  }
  return { root, store: rawStore };
}

function writeStore(root: string | undefined, store: ModelRegistryStore): ModelRegistryStore {
  const withTable: ModelRegistryStore = {
    ...store,
    routingTable: buildVerifiedRoutingTable(store.entries, store.defaultPolicy),
  };
  if (!root) {
    fallbackStore = withTable;
    return withTable;
  }
  return writeModelRegistryStore(root, withTable);
}

function safeJevStatus(): { configured: boolean; model: string; endpoint: string } {
  try {
    const status = jevService.status();
    return { configured: status.configured, model: status.model, endpoint: status.endpoint };
  } catch {
    return { configured: false, model: '', endpoint: '' };
  }
}

export const modelIntelligenceService = {
  getState(): {
    ok: true;
    store: ModelRegistryStore;
    routingTable: VerifiedRoutingTable;
    jevStatus: { configured: boolean; model: string; endpoint: string };
    evaluations: ModelEvaluationRun[];
    evaluationProposals: ReturnType<typeof proposeModelEvaluations>;
    advisorRecommendations: ReturnType<typeof advisorModelRecommendations>;
  } {
    const { store } = readStore();
    const root = libraryService.getRoot();
    const routingTable = store.routingTable ?? buildVerifiedRoutingTable(store.entries, store.defaultPolicy);
    const evaluations = root ? listModelEvaluationRuns(root) : [];
    const evaluationProposals = proposeModelEvaluations({
      entries: store.entries,
      explorationBudgetUsd: store.defaultPolicy.explorationBudgetUsd ?? 0.25,
    });
    const advisorRecommendations = advisorModelRecommendations({
      entries: store.entries,
      employees: [],
    });
    return {
      ok: true,
      store,
      routingTable,
      jevStatus: safeJevStatus(),
      evaluations,
      evaluationProposals,
      advisorRecommendations,
    };
  },

  getRoutingTable(): {
    ok: true;
    routingTable: VerifiedRoutingTable;
    jevStatus: { configured: boolean; model: string; endpoint: string };
  } {
    const { store } = readStore();
    const routingTable = store.routingTable ?? buildVerifiedRoutingTable(store.entries, store.defaultPolicy);
    return {
      ok: true,
      routingTable,
      jevStatus: safeJevStatus(),
    };
  },

  async refreshDiscovery(): Promise<{
    ok: true;
    store: ModelRegistryStore;
    discoveredCount: number;
    lifecycleEventsCount: number;
    errors: string[];
    message: string;
  }> {
    const { root, store: initial } = readStore();
    const settings = normalizeAiConnectionsSettings(loadSettings());
    let entries = [...initial.entries];
    const newEvents = [...initial.lifecycleEvents];
    const errors: string[] = [];
    let discoveredCount = 0;

    for (const conn of settings.aiConnections) {
      const result = await discoverModelsForConnection({
        connection: {
          id: conn.id,
          name: conn.name,
          provider: conn.provider,
          baseUrl: conn.baseUrl,
          apiKey: conn.apiKey,
          enabled: settings.aiEnabled,
        },
      });
      if (!result.ok && result.error) {
        errors.push(`${conn.name}: ${result.error}`);
      } else {
        discoveredCount += result.entries.length;
      }
      const reconciled = reconcileDiscoveredModels({
        existing: entries,
        discovered: result.entries,
        connectionId: conn.id,
        discoverySucceeded: result.ok,
      });
      entries = reconciled.entries;
      newEvents.unshift(...reconciled.events);
    }

    // GitHub Copilot agent CLI models (coding_agent) so Softeng / engineer routes have eligible catalog entries.
    try {
      const copilotModels = await listCopilotModels();
      const copilotDiscovered = discoverCopilotCliModels({ models: copilotModels });
      discoveredCount += copilotDiscovered.entries.length;
      const copilotReconciled = reconcileDiscoveredModels({
        existing: entries,
        discovered: copilotDiscovered.entries,
        connectionId: COPILOT_CLI_CONNECTION_ID,
        discoverySucceeded: true,
      });
      entries = copilotReconciled.entries;
      newEvents.unshift(...copilotReconciled.events);
    } catch (err) {
      errors.push(`GitHub Copilot CLI: ${err instanceof Error ? err.message : String(err)}`);
      const copilotOffline = reconcileDiscoveredModels({
        existing: entries,
        discovered: [],
        connectionId: COPILOT_CLI_CONNECTION_ID,
        discoverySucceeded: false,
      });
      entries = copilotOffline.entries;
      newEvents.unshift(...copilotOffline.events);
    }

    // Specialised media & audio studios (ElevenLabs API capabilities & Google NotebookLM formats).
    const studioDiscovered = discoverSpecialisedMediaStudioModels();
    discoveredCount += studioDiscovered.entries.length;
    for (const studioConnId of [ELEVENLABS_API_CONNECTION_ID, NOTEBOOKLM_STUDIO_CONNECTION_ID]) {
      const studioSubset = studioDiscovered.entries.filter((e) => e.connectionId === studioConnId);
      const studioReconciled = reconcileDiscoveredModels({
        existing: entries,
        discovered: studioSubset,
        connectionId: studioConnId,
        discoverySucceeded: true,
      });
      entries = studioReconciled.entries;
      newEvents.unshift(...studioReconciled.events);
    }

    const now = new Date().toISOString();
    const backfilled = applyPublishedProfilesToEntries(entries, now);
    entries = backfilled.entries;

    const next = writeStore(root, {
      ...initial,
      entries,
      lifecycleEvents: newEvents.slice(0, 100),
      lastRefreshAt: now,
    });

    return {
      ok: true,
      store: next,
      discoveredCount,
      lifecycleEventsCount: newEvents.length - initial.lifecycleEvents.length,
      errors,
      message: `Model discovery complete: ${entries.length} catalogued model(s) across ${settings.aiConnections.length} connection(s) + GitHub Copilot CLI${errors.length ? ` (${errors.length} offline/warn)` : ''}.`,
    };
  },

  setDefaultPolicy(policy: Partial<RoutingPolicyConfig>): { ok: true; store: ModelRegistryStore; message: string } {
    const { root, store } = readStore();
    const next = writeStore(root, {
      ...store,
      defaultPolicy: {
        ...store.defaultPolicy,
        ...policy,
      },
    });
    return { ok: true, store: next, message: `Updated default routing policy (${next.defaultPolicy.preference}).` };
  },

  setEmployeeConstraints(employeeId: string, constraints: EmployeeModelConstraints): { ok: true; store: ModelRegistryStore; message: string } {
    const { root, store } = readStore();
    const next = writeStore(root, {
      ...store,
      scopedPolicies: {
        ...store.scopedPolicies,
        employee: {
          ...(store.scopedPolicies?.employee ?? {}),
          [employeeId]: constraints,
        },
      },
    });
    return { ok: true, store: next, message: `Updated routing constraints for ${employeeId}.` };
  },

  setManualPricing(input: {
    modelId: string;
    pricing: Omit<ModelPricing, 'confidence' | 'priceSource'> & { priceSource?: string };
  }): { ok: true; store: ModelRegistryStore; message: string } | { ok: false; message: string } {
    const { root, store } = readStore();
    const target = store.entries.find((item) => item.id === input.modelId);
    if (!target) return { ok: false, message: 'Model entry not found.' };
    const updated = applyManualPricingOverride(target, input.pricing);
    const next = writeStore(root, {
      ...store,
      entries: store.entries.map((item) => (item.id === updated.id ? updated : item)),
    });
    return { ok: true, store: next, message: `Saved manual pricing override for ${updated.displayName}.` };
  },

  setAvailability(modelId: string, availability: ModelRegistryEntry['availability']): { ok: true; store: ModelRegistryStore } | { ok: false; message: string } {
    const { root, store } = readStore();
    const target = store.entries.find((item) => item.id === modelId);
    if (!target) return { ok: false, message: 'Model entry not found.' };
    const next = writeStore(root, {
      ...store,
      entries: store.entries.map((item) => (item.id === modelId ? { ...item, availability } : item)),
    });
    return { ok: true, store: next };
  },

  routeTask(input: {
    taskId?: string;
    title: string;
    description?: string;
    workKind?: string;
    employee?: RoutingEmployee;
    projectId?: string;
    taskPolicy?: Partial<RoutingPolicyConfig>;
    criticalApproved?: boolean;
  }) {
    const { root, store } = readStore();
    const assessment = classifyTaskComplexity({
      title: input.title,
      description: input.description,
      workKind: input.workKind,
      positionTitle: input.employee?.title,
      requiredCapabilities: input.employee?.allowedCapabilities,
    });
    const empConstraints = input.employee ? store.scopedPolicies?.employee?.[input.employee.id] : undefined;
    const posPolicy = input.employee?.positionId ? store.scopedPolicies?.position?.[input.employee.positionId] : undefined;
    const projPolicy = input.projectId ? store.scopedPolicies?.project?.[input.projectId] : undefined;
    const { policy, resolvedFrom } = resolveHierarchicalPolicy({
      organization: store.defaultPolicy,
      position: posPolicy,
      employee: empConstraints,
      project: projPolicy,
      task: input.taskPolicy,
    });

    const preferredEntry = input.employee?.preferredModelId
      ? store.entries.find((e) => e.providerModelId === input.employee?.preferredModelId || e.id === input.employee?.preferredModelId)
      : undefined;

    const decision = selectAdaptiveModel({
      decisionId: `route-${Date.now().toString(36)}`,
      taskId: input.taskId,
      employeeId: input.employee?.id,
      taskTitle: input.title,
      assessment,
      candidates: store.entries,
      policy,
      resolvedFrom,
      preferredModelEntryId: empConstraints?.preferredModelEntryId ?? preferredEntry?.id,
      criticalApproved: input.criticalApproved,
    });

    const nextStore = writeStore(root, {
      ...store,
      routingHistory: [decision.decision, ...store.routingHistory].slice(0, 200),
    });

    return {
      ok: decision.ok,
      assessment,
      decision: decision.decision,
      selectedModel: decision.ok ? decision.selectedModel : undefined,
      store: nextStore,
      ...(!decision.ok ? { message: decision.message } : {}),
    };
  },

  /** Effective model selection mode (`fixed` | `router`) honoring both employee config and scoped constraints. */
  effectiveModeForEmployee(employee?: RoutingEmployee | null): 'fixed' | 'router' {
    const { store } = readStore();
    const empConstraints = employee ? store.scopedPolicies?.employee?.[employee.id] : undefined;
    return effectiveModelSelection(employee, empConstraints);
  },

  /**
   * Single resolve API for GitHub Copilot + OpenAI-compatible dispatches.
   * Honors employee modelSelection fixed|router, image-seat filters, Level-5 / unknown-price rules,
   * and owner usage budgets (soft warn / hard block).
   */
  resolveForDispatch(input: ResolveForDispatchServiceInput): {
    ok: boolean;
    blocked: boolean;
    mode: 'fixed' | 'router';
    message?: string;
    assessment: ReturnType<typeof classifyTaskComplexity>;
    decision: ResolveForDispatchResult['decision'];
    selectedModel?: ModelRegistryEntry;
    providerModelId?: string;
    providerId?: string;
    endpoint?: string;
    decisionId: string;
    budgetWarnings: string[];
    store: ModelRegistryStore;
  } {
    const { root, store } = readStore();
    const assessment = classifyTaskComplexity({
      title: input.title,
      description: input.description,
      workKind: input.workKind,
      positionTitle: input.employee?.title,
      requiredCapabilities: input.employee?.allowedCapabilities,
    });
    const empConstraints = input.employee ? store.scopedPolicies?.employee?.[input.employee.id] : undefined;
    const posPolicy = input.employee?.positionId ? store.scopedPolicies?.position?.[input.employee.positionId] : undefined;
    const projPolicy = input.projectId ? store.scopedPolicies?.project?.[input.projectId] : undefined;
    const { policy, resolvedFrom } = resolveHierarchicalPolicy({
      organization: store.defaultPolicy,
      position: posPolicy,
      employee: empConstraints,
      project: projPolicy,
      task: input.taskPolicy,
    });

    const preferredEntry = input.employee?.preferredModelId
      ? store.entries.find((e) => e.providerModelId === input.employee?.preferredModelId || e.id === input.employee?.preferredModelId)
      : undefined;
    const mode = input.mode
      ?? (input.dispatchRuntime === 'image_generation' && !input.employee?.preferredModelId
        ? 'router'
        : effectiveModelSelection(input.employee, empConstraints));
    const requireImageCapable = input.dispatchRuntime === 'image_generation'
      || empConstraints?.requireImageCapable === true
      || employeeRequiresImageCapable(input.employee);

    const dispatchRuntime: DispatchRuntime = input.dispatchRuntime
      ?? (input.employee?.preferredProviderId === 'copilot' ? 'copilot' : 'auto');
    const routingSlot = classifyRoutingTaskSlot({
      assessment,
      dispatchRuntime,
      requireImageCapable,
    });

    const resolved = resolveForDispatch({
      mode,
      preferredModelId: input.employee?.preferredModelId,
      preferredModelEntryId: empConstraints?.preferredModelEntryId ?? preferredEntry?.id,
      fallbackModelEntryId: empConstraints?.fallbackModelEntryId,
      requireImageCapable,
      dispatchRuntime,
      preferredProviderId: input.employee?.preferredProviderId,
      decisionId: `dispatch-${Date.now().toString(36)}`,
      taskId: input.taskId,
      employeeId: input.employee?.id,
      taskTitle: input.title,
      assessment,
      candidates: store.entries,
      policy,
      resolvedFrom,
      criticalApproved: input.criticalApproved,
    });

    const annotatedDecision: ResolveForDispatchResult['decision'] = {
      ...resolved.decision,
      routingSlot,
      selectionSource: resolved.decision.selectionSource ?? 'deterministic_table',
    };

    let budgetWarnings: string[] = [];
    if (resolved.ok && !input.skipBudgetCheck && root && !annotatedDecision.deterministicTool) {
      const budgets = readModelUsageBudgetsStore(root);
      const budget = checkModelUsageBudget({
        store: budgets,
        employeeId: input.employee?.id,
        providerId: resolved.providerId,
        modelId: resolved.providerModelId ?? resolved.modelId,
        expectedCostUsd: annotatedDecision.expectedCostUsd,
        expectedTokens: annotatedDecision.estimatedTokens,
      });
      budgetWarnings = budget.warnings;
      if (!budget.ok) {
        const nextStore = input.preview
          ? store
          : writeStore(root, {
            ...store,
            routingHistory: [annotatedDecision, ...store.routingHistory].slice(0, 200),
          });
        return {
          ok: false,
          blocked: true,
          mode: resolved.mode,
          message: budget.message,
          assessment,
          decision: annotatedDecision,
          decisionId: resolved.decisionId,
          budgetWarnings,
          store: nextStore,
        };
      }
    }

    const nextStore = input.preview
      ? store
      : writeStore(root, {
        ...store,
        routingHistory: [annotatedDecision, ...store.routingHistory].slice(0, 200),
      });

    return {
      ok: resolved.ok,
      blocked: resolved.blocked,
      mode: resolved.mode,
      message: resolved.message,
      assessment,
      decision: annotatedDecision,
      selectedModel: resolved.selectedModel,
      providerModelId: resolved.providerModelId,
      providerId: resolved.providerId,
      endpoint: resolved.endpoint,
      decisionId: resolved.decisionId,
      budgetWarnings,
      store: nextStore,
    };
  },

  /**
   * Async dispatch resolution that asks JEV (`jevService.decide`) to choose among models
   * that already cleared the task strength floor, when `useJevRouting` is on (the default),
   * JEV is configured, and live AI is allowed. Falls back to the cost-versus-intelligence rank.
   */
  async resolveForDispatchWithJev(input: ResolveForDispatchServiceInput & {
    jevTimeoutMs?: number;
  }) {
    const base = this.resolveForDispatch({ ...input, preview: true });
    const { root, store } = readStore();

    if (
      !base.ok
      || base.blocked
      || base.mode !== 'router'
      || base.decision.deterministicTool
    ) {
      const nextStore = input.preview
        ? store
        : writeStore(root, {
          ...store,
          routingHistory: [base.decision, ...store.routingHistory].slice(0, 200),
        });
      return { ...base, store: nextStore };
    }

    const empConstraints = input.employee ? store.scopedPolicies?.employee?.[input.employee.id] : undefined;
    const posPolicy = input.employee?.positionId ? store.scopedPolicies?.position?.[input.employee.positionId] : undefined;
    const projPolicy = input.projectId ? store.scopedPolicies?.project?.[input.projectId] : undefined;
    const { policy } = resolveHierarchicalPolicy({
      organization: store.defaultPolicy,
      position: posPolicy,
      employee: empConstraints,
      project: projPolicy,
      task: input.taskPolicy,
    });

    const jevAllowed = policy.useJevRouting === true
      && safeJevStatus().configured
      && demoLiveAiAllowed();

    let finalDecision = base.decision;
    let finalSelectedModel = base.selectedModel;
    let finalProviderModelId = base.providerModelId;
    let finalProviderId = base.providerId;
    let finalEndpoint = base.endpoint;

    if (jevAllowed && base.decision.routingSlot) {
      const requiredStrength = requiredStrengthForComplexity(base.assessment.complexity, policy.preference);
      const shortlist = buildTaskJevShortlist({
        evaluations: base.decision.candidatesEvaluated,
        entries: store.entries,
        requiredStrength,
        maxCandidates: 6,
      });

      if (shortlist.length >= 2) {
        const jevPick = await selectModelWithJev({
          taskTitle: input.title,
          taskDescription: input.description,
          slot: base.decision.routingSlot,
          requiredCapabilities: base.assessment.requiredRuntimeCapabilities,
          shortlist,
          policyPreference: policy.preference,
          complexity: base.assessment.complexity,
          complexityLabel: base.assessment.complexityLabel,
          requiredStrength,
          jevDecide: (req) => jevService.decide(req),
          timeoutMs: input.jevTimeoutMs ?? 2500,
          traceId: input.taskId ?? base.decisionId,
        });

        if (jevPick.selectionSource === 'jev') {
          const pickedEntry = store.entries.find((e) => e.id === jevPick.selectedModelId);
          if (pickedEntry) {
            finalSelectedModel = pickedEntry;
            finalProviderModelId = pickedEntry.providerModelId;
            finalProviderId = pickedEntry.provider;
            finalEndpoint = pickedEntry.endpoint;
            finalDecision = {
              ...base.decision,
              selectedModelId: pickedEntry.id,
              providerId: pickedEntry.provider,
              providerModelId: pickedEntry.providerModelId,
              endpoint: pickedEntry.endpoint,
              selectionSource: 'jev',
              jevRationale: jevPick.rationale,
              explanation: `${jevPick.rationale} (slot: ${base.decision.routingSlot})`,
            };
          }
        } else {
          finalDecision = {
            ...base.decision,
            selectionSource: 'deterministic_table',
            ...(jevPick.fallbackReason ? { jevRationale: jevPick.rationale } : {}),
          };
        }
      }
    }

    const nextStore = input.preview
      ? store
      : writeStore(root, {
        ...store,
        routingHistory: [finalDecision, ...store.routingHistory].slice(0, 200),
      });

    return {
      ...base,
      decision: finalDecision,
      selectedModel: finalSelectedModel,
      providerModelId: finalProviderModelId,
      providerId: finalProviderId,
      endpoint: finalEndpoint,
      store: nextStore,
    };
  },

  /**
   * Explicit, budget-capped capability verification & auto-reclassification runner.
   * Never auto-runs paid probes without explicit user trigger (`confirmLive: true`) & budget cap.
   */
  async verifyModelCapabilities(input: {
    modelIds?: string[];
    confirmLive?: boolean;
    budgetUsd?: number;
    maxConcurrency?: number;
  }) {
    const demo = refuseInDemo('live_ai', 'Capability verification probe');
    if (demo) return { ok: false as const, message: demo };
    if (input.confirmLive !== true) {
      return {
        ok: false as const,
        message: 'Live capability verification requires explicit confirmation (confirmLive: true) and a budget cap.',
      };
    }

    const { root, store } = readStore();
    if (!store.entries.length) {
      return { ok: false as const, message: 'No models in catalog. Run Discover models first.' };
    }
    const settings = normalizeAiConnectionsSettings(loadSettings());

    const runner: CapabilityProbeRunner = {
      async probeChat(entry, { jsonMode }) {
        const conn = settings.aiConnections.find((c) => c.id === entry.connectionId);
        const started = Date.now();
        const provider = new OpenAiCompatibleProvider({
          baseUrl: entry.endpoint,
          model: entry.providerModelId,
          apiKey: conn?.apiKey,
          skipResponseFormat: !jsonMode,
          disableResponseFormatFallback: jsonMode,
        });
        const reply = await provider.complete({
          messages: [
            {
              role: 'user',
              content: jsonMode
                ? 'Reply with a single compact JSON object: {"ok":true}'
                : 'Reply with the single word: ok',
            },
          ],
          responseFormat: jsonMode ? 'json' : 'text',
          maxTokens: 32,
          temperature: 0,
        });
        if (!reply.ok) {
          return { ok: false, error: reply.message, latencyMs: Date.now() - started };
        }
        return {
          ok: true,
          text: reply.text,
          latencyMs: reply.latencyMs,
          promptTokens: reply.usage?.promptTokens,
          completionTokens: reply.usage?.completionTokens,
          costUsd: reply.usage?.reportedCostUsd,
        };
      },

      async probeToolCall(entry) {
        const conn = settings.aiConnections.find((c) => c.id === entry.connectionId);
        const started = Date.now();
        const base = entry.endpoint.replace(/\/$/, '');
        try {
          const response = await fetch(`${base}/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(conn?.apiKey ? { Authorization: `Bearer ${conn.apiKey}` } : {}),
            },
            body: JSON.stringify({
              model: entry.providerModelId,
              messages: [{ role: 'user', content: 'Call ping tool with status="ok".' }],
              max_tokens: 32,
              tools: [
                {
                  type: 'function',
                  function: {
                    name: 'ping',
                    description: 'Health check ping',
                    parameters: {
                      type: 'object',
                      properties: { status: { type: 'string' } },
                      required: ['status'],
                    },
                  },
                },
              ],
            }),
            signal: AbortSignal.timeout(15_000),
          });
          if (!response.ok) {
            const body = await response.text().catch(() => '');
            return { ok: false, error: `HTTP ${response.status}: ${body.slice(0, 240)}`, latencyMs: Date.now() - started };
          }
          const json = (await response.json()) as {
            usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
          };
          return {
            ok: true,
            latencyMs: Date.now() - started,
            promptTokens: json.usage?.prompt_tokens,
            completionTokens: json.usage?.completion_tokens,
            costUsd: json.usage?.cost,
          };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : String(err), latencyMs: Date.now() - started };
        }
      },

      async probeImageGen(entry) {
        const conn = settings.aiConnections.find((c) => c.id === entry.connectionId);
        const started = Date.now();
        const base = entry.endpoint.replace(/\/$/, '');
        try {
          if (entry.provider === 'gemini' && !base.includes('/openai')) {
            const url = `${base}/models/${encodeURIComponent(entry.providerModelId)}:generateContent${conn?.apiKey ? `?key=${encodeURIComponent(conn.apiKey)}` : ''}`;
            const response = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: 'A minimal 1-color blue square icon.' }] }],
              }),
              signal: AbortSignal.timeout(20_000),
            });
            if (!response.ok) {
              const body = await response.text().catch(() => '');
              return { ok: false, error: `HTTP ${response.status}: ${body.slice(0, 240)}`, latencyMs: Date.now() - started };
            }
            return { ok: true, latencyMs: Date.now() - started, costUsd: 0.01 };
          }

          const response = await fetch(`${base}/images/generations`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(conn?.apiKey ? { Authorization: `Bearer ${conn.apiKey}` } : {}),
            },
            body: JSON.stringify({
              model: entry.providerModelId,
              prompt: 'Minimal solid blue square',
              n: 1,
              size: '256x256',
            }),
            signal: AbortSignal.timeout(20_000),
          });
          if (!response.ok) {
            const body = await response.text().catch(() => '');
            return { ok: false, error: `HTTP ${response.status}: ${body.slice(0, 240)}`, latencyMs: Date.now() - started };
          }
          return { ok: true, latencyMs: Date.now() - started, costUsd: 0.015 };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : String(err), latencyMs: Date.now() - started };
        }
      },
    };

    const run = await runCapabilityVerificationSuite({
      entries: store.entries,
      modelIds: input.modelIds,
      confirmLive: true,
      budgetUsd: input.budgetUsd ?? 0.10,
      maxConcurrency: input.maxConcurrency ?? 3,
      runner,
    });
    if (!run.ok) return run;

    const next = writeStore(root, {
      ...store,
      entries: run.updatedEntries,
    });

    return {
      ok: true as const,
      store: next,
      routingTable: next.routingTable!,
      results: run.results,
      totalCostUsd: run.totalCostUsd,
      budgetExhausted: run.budgetExhausted,
      verifiedCount: run.verifiedCount,
      reclassifiedCount: run.reclassifiedCount,
      failedCount: run.failedCount,
      message: `Verified ${run.verifiedCount} model(s), reclassified ${run.reclassifiedCount}, failed ${run.failedCount} ($${run.totalCostUsd.toFixed(4)} spent${run.budgetExhausted ? ', budget cap reached' : ''}).`,
    };
  },

  /**
   * Feed real operational failures (e.g. HTTP 400 "JSON mode is not enabled" or "bidiGenerateContent")
   * back into the auto-reclassification handler so broken models heal out of the routing table immediately.
   */
  recordOperationalFailure(input: {
    modelId?: string;
    providerModelId?: string;
    errorMessage: string;
    failedCheck?: 'chat' | 'json_mode' | 'tool_call' | 'image_gen' | 'vision';
  }) {
    const { root, store } = readStore();
    const target = store.entries.find((e) =>
      (input.modelId && e.id === input.modelId)
      || (input.providerModelId && (e.providerModelId === input.providerModelId || e.id === input.providerModelId)));
    if (!target) return { ok: false as const, updated: false };

    const reclass = classifyAndReclassifyModelFailure(target, input.errorMessage, {
      mode: 'operational',
      failedCheck: input.failedCheck,
    });
    const next = writeStore(root, {
      ...store,
      entries: store.entries.map((item) => (item.id === target.id ? reclass.entry : item)),
    });
    return {
      ok: true as const,
      updated: true,
      action: reclass.action,
      reason: reclass.reason,
      store: next,
    };
  },

  recordUsage(input: Omit<ModelUsageEvent, 'id' | 'recordedAt'> & { id?: string; recordedAt?: string }) {
    const root = libraryService.getRoot();
    if (!root) return { ok: false as const, message: 'No library root — cannot record model usage.' };
    const event = appendModelUsageEvent(root, input);
    return { ok: true as const, event };
  },

  listUsage(input?: { limit?: number }) {
    const root = libraryService.getRoot();
    if (!root) return { ok: true as const, events: [] as ModelUsageEvent[], cards: [], budgets: [] as ModelUsageBudget[] };
    const store = readModelUsageBudgetsStore(root);
    return {
      ok: true as const,
      events: listModelUsageEvents(root, { limit: input?.limit ?? 100 }),
      cards: buildUsageOverviewCards({ store }),
      budgets: store.budgets,
    };
  },

  upsertBudget(input: {
    id?: string;
    title: string;
    scope: ModelUsageBudget['scope'];
    period: ModelUsageBudget['period'];
    limitUsd?: number;
    limitRuns?: number;
    limitTokens?: number;
    softWarnRatio?: number;
    hardLimit?: boolean;
  }) {
    const root = libraryService.getRoot();
    if (!root) return { ok: false as const, message: 'No library root — cannot save budget.' };
    const id = input.id?.trim() || `bud-${Date.now().toString(36)}`;
    const store = upsertModelUsageBudget(root, {
      id,
      title: input.title.trim() || 'Usage budget',
      scope: input.scope ?? { organization: true },
      period: input.period ?? 'month',
      hardLimit: input.hardLimit === true,
      softWarnRatio: input.softWarnRatio,
      ...(input.limitUsd !== undefined ? { limitUsd: input.limitUsd } : {}),
      ...(input.limitRuns !== undefined ? { limitRuns: input.limitRuns } : {}),
      ...(input.limitTokens !== undefined ? { limitTokens: input.limitTokens } : {}),
    });
    return {
      ok: true as const,
      store,
      cards: buildUsageOverviewCards({ store }),
      message: `Saved budget “${input.title.trim() || id}”.`,
    };
  },

  usageOverview() {
    return this.listUsage({ limit: 50 });
  },

  recordOutcome(input: {
    decisionId?: string;
    taskId?: string;
    employeeId?: string;
    taskCategory: string;
    title: string;
    modelEntryId?: string;
    provider: string;
    runtime: string;
    skillIds?: string[];
    promptTokens?: number;
    completionTokens?: number;
    latencyMs: number;
    reportedCostUsd?: number;
    retries?: number;
    verificationOutcome: OperationalOutcomeRecord['verificationOutcome'];
    humanCorrections?: number;
    confidential?: boolean;
  }) {
    const { root, store } = readStore();
    const assessment = classifyTaskComplexity({ title: input.title, workKind: input.taskCategory });
    const entry = input.modelEntryId
      ? store.entries.find((e) => e.id === input.modelEntryId || e.providerModelId === input.modelEntryId)
      : undefined;
    const promptTokens = input.promptTokens ?? 0;
    const completionTokens = input.completionTokens ?? 0;
    const estimatedCostUsd = entry ? (estimateExecutionCostUsd(entry, promptTokens, completionTokens) ?? undefined) : undefined;

    const outcome: OperationalOutcomeRecord = {
      id: `out-${Date.now().toString(36)}`,
      decisionId: input.decisionId,
      taskId: input.taskId,
      employeeId: input.employeeId,
      taskCategory: input.taskCategory,
      domains: assessment.prioritisedDomains,
      complexity: assessment.complexity,
      modelEntryId: entry?.id ?? input.modelEntryId ?? 'unknown',
      provider: input.provider,
      runtime: input.runtime,
      skillIds: input.skillIds ?? [],
      promptTokens,
      completionTokens,
      latencyMs: input.latencyMs,
      reportedCostUsd: input.reportedCostUsd,
      estimatedCostUsd,
      retries: input.retries ?? 0,
      verificationOutcome: input.verificationOutcome,
      humanCorrections: input.humanCorrections,
      confidential: input.confidential,
      recordedAt: new Date().toISOString(),
    };

    const learned = recordOperationalOutcome(store, outcome);
    const updatedHistory = input.decisionId
      ? learned.store.routingHistory.map((row) =>
        row.id === input.decisionId
          ? {
            ...row,
            actualCostUsd: input.reportedCostUsd ?? estimatedCostUsd,
            actualTokens: promptTokens + completionTokens,
            verificationOutcome: input.verificationOutcome === 'verified_success' ? 'verified_success' as const : 'failed' as const,
          }
          : row)
      : learned.store.routingHistory;

    const next = writeStore(root, {
      ...learned.store,
      routingHistory: updatedHistory,
    });
    return { ok: true, store: next, outcome };
  },

  async runEvaluation(input: {
    mode: 'deterministic' | 'live';
    confirmLive?: boolean;
    budgetUsd?: number;
    modelIds?: string[];
  }) {
    const { root, store } = readStore();
    const models = input.modelIds?.length
      ? store.entries.filter((e) => input.modelIds!.includes(e.id))
      : store.entries.slice(0, 6);
    if (!models.length) {
      return { ok: false, message: 'Discover or add at least one model before running an evaluation.' };
    }
    const settings = normalizeAiConnectionsSettings(loadSettings());

    const res = await runModelEvaluationSuite({
      runId: generateEntityId('WFEXEC'),
      mode: input.mode,
      confirmLive: input.confirmLive,
      budgetUsd: input.budgetUsd ?? (input.mode === 'deterministic' ? 0 : 0.25),
      models,
      runner: input.mode === 'live'
        ? async (entry, tc) => {
          const conn = settings.aiConnections.find((c) => c.id === entry.connectionId);
          const provider = new OpenAiCompatibleProvider({
            baseUrl: entry.endpoint,
            model: entry.providerModelId,
            apiKey: conn?.apiKey,
          });
          const reply = await provider.complete({
            messages: [{ role: 'user', content: tc.prompt }],
            responseFormat: tc.jsonKeys?.length ? 'json' : 'text',
            maxTokens: 256,
          });
          if (!reply.ok) return { ok: false, text: reply.message, latencyMs: 0 };
          return {
            ok: true,
            text: reply.text,
            latencyMs: reply.latencyMs,
            promptTokens: reply.usage?.promptTokens,
            completionTokens: reply.usage?.completionTokens,
          };
        }
        : undefined,
    });
    if (!res.ok) return res;

    const next = writeStore(root, mergeEvaluationEntries(store, res.updatedEntries));
    if (root) writeModelEvaluationRun(root, res.run);
    return {
      ok: true,
      run: res.run,
      store: next,
      message: `Evaluated ${models.length} model(s) (${res.run.mode}, $${res.run.totalCostUsd.toFixed(4)}).`,
    };
  },

  proposeLifecycleUpdates() {
    const { store } = readStore();
    const seeds = lifecycleEventsToProductSeeds(store.lifecycleEvents);
    if (!seeds.length) {
      return { ok: true, createdCount: 0, message: 'No unacknowledged model lifecycle changes to propose.' };
    }
    return productEvolutionService.discover({
      researchNotes: seeds.map((seed, idx) => ({
        id: `ml-${idx}`,
        title: seed.title,
        detail: seed.unmetOrAnticipatedNeed,
        ref: seed.fingerprintSeed,
      })),
    });
  },
};