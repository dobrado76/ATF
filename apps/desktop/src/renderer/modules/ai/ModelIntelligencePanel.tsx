import { useEffect, useMemo, useState } from 'react';
import { STRENGTH_BAND_LABEL, strengthBandFromScore, type ModelStrengthBand } from '@mmg/domain/workforce/modelStrength';
import { Eye, EyeOff, FlaskConical, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { usePersistedTab } from '../../hooks/useModuleMemory';
import { flashStatus } from '../../state/statusBar';

type MiTab = 'catalog' | 'routing_table' | 'compare' | 'policies' | 'evaluation' | 'history' | 'usage';

type UsageCard = {
  key: string;
  title: string;
  scopeLabel: string;
  period: string;
  periodKey: string;
  costUsd: number;
  runs: number;
  tokens: number;
  limitUsd?: number;
  limitRuns?: number;
  hardLimit: boolean;
  usedRatio: number | null;
  remainingUsd?: number | null;
  remainingRuns?: number | null;
};

type UsageEvent = {
  id: string;
  recordedAt: string;
  providerId: string;
  modelId: string;
  employeeId?: string;
  confidence: string;
  estimatedCostUsd?: number | null;
  totalTokens?: number;
};

type Rating = {
  domain: string;
  score: number | null;
  evidenceClass?: string;
  samples: number;
  uncertainty?: number;
  source?: string;
  notes?: string;
};

type ModelEntry = {
  id: string;
  provider: string;
  providerModelId: string;
  displayName: string;
  availability: string;
  isLocal: boolean;
  runtimeCompatibility?: string[];
  metadata: {
    contextWindow?: number;
    toolCalling?: boolean;
    structuredOutput?: boolean;
    modalities?: {
      textIn?: boolean;
      textOut?: boolean;
      imageIn?: boolean;
      imageOut?: boolean;
      audio?: boolean;
    };
  };
  pricing: { billingUnit: string; inputPerMillion?: number; outputPerMillion?: number; confidence: string };
  manualPricingOverride?: { billingUnit: string; inputPerMillion?: number; outputPerMillion?: number; confidence: string };
  localState?: { loaded?: boolean; quantisation?: string };
  evidenceProfiles: {
    published: Record<string, Rating>;
    mcc_benchmark: Record<string, Rating>;
    observed_operational: Record<string, Rating>;
  };
  latencyMsP50?: number;
  lastDiscoveredAt: string;
};

type RoutingDecision = {
  id: string;
  taskTitle?: string;
  tier: string;
  selectedModelId?: string;
  providerId?: string;
  providerModelId?: string;
  deterministicTool?: string;
  expectedSuccessProb: number;
  expectedCostUsd: number | null;
  effectiveCostOfQualityUsd: number | null;
  estimatedTokens: number;
  preferenceUsed: string;
  selectionSource?: 'jev' | 'deterministic_table';
  jevRationale?: string;
  routingSlot?: string;
  explanation: string;
  actualCostUsd?: number;
  verificationOutcome?: string;
  decidedAt: string;
  candidatesEvaluated: Array<{ modelId: string; eligible: boolean; rejectionReason?: string; capabilityScore: number | null }>;
};

type RoutingTableCandidate = {
  modelId: string;
  provider: string;
  providerModelId: string;
  displayName: string;
  availability: string;
  verificationStatus: 'verified' | 'reclassified' | 'unverified' | 'failed';
  verified: boolean;
  jsonModeSupported: boolean;
  score: number | null;
  weakestScore?: number | null;
  strength?: ModelStrengthBand;
  inputPerMillion?: number | null;
  outputPerMillion?: number | null;
  tokenCostKnown?: boolean;
  rankScore: number;
  estimatedCostUsd: number | null;
  latencyMsP50?: number;
  isLocal: boolean;
  reason: string;
};

type RoutingTableSlot = {
  slot: string;
  label: string;
  description: string;
  primary?: RoutingTableCandidate;
  fallbacks: RoutingTableCandidate[];
  verifiedCount: number;
  unverifiedCount: number;
  excludedCount: number;
};

type VerifiedRoutingTable = {
  builtAt: string;
  policyPreference: string;
  slots: Record<string, RoutingTableSlot>;
};

type EvalRun = {
  id: string;
  mode: string;
  suiteTitle: string;
  totalCostUsd: number;
  startedAt: string;
  results: Array<{ modelId: string; domain: string; passed: number; total: number; score: number; avgLatencyMs: number; costUsd: number; costPerSuccessUsd: number | null }>;
};

type MiState = {
  store: {
    entries: ModelEntry[];
    routingTable?: VerifiedRoutingTable;
    defaultPolicy: {
      preference: string;
      localOnly?: boolean;
      maxExecutionCostUsd?: number;
      maxRetries: number;
      maxEscalationDepth: number;
      explorationBudgetUsd?: number;
      useJevRouting?: boolean;
    };
    routingHistory: RoutingDecision[];
    lifecycleEvents: Array<{ id: string; kind: string; summary: string; detectedAt: string }>;
    lastRefreshAt?: string;
  };
  routingTable?: VerifiedRoutingTable;
  jevStatus?: { configured: boolean; model: string; endpoint: string };
  evaluations: EvalRun[];
  evaluationProposals: Array<{ id: string; modelId: string; reason: string; estimatedEvaluationCostUsd: number }>;
  advisorRecommendations: Array<{ recommendation: string; evidence: string }>;
};

const MI_TABS = ['catalog', 'routing_table', 'compare', 'policies', 'evaluation', 'history', 'usage'] as const;

const ROUTING_SLOT_ORDER = [
  'chat_tool_loop',
  'coding_agent',
  'computer_use',
  'image_generation',
  'vision_analysis',
  'diagram_generation',
  'presentation_deck',
  'research_synthesis',
  'structured_extraction',
  'creative_writing',
  'routine_fast',
  'realtime_audio',
  'tts',
  'audio_transcription',
  'music_generation',
  'sound_effects',
  'voice_studio',
  'video_generation',
  'notebooklm_media',
  'embedding',
] as const;

function verificationBadgeMeta(status: RoutingTableCandidate['verificationStatus']): { label: string; badgeClass: string } {
  if (status === 'verified') return { label: 'Verified', badgeClass: 'is-ok' };
  if (status === 'reclassified') return { label: 'Reclassified', badgeClass: 'is-warn' };
  if (status === 'failed') return { label: 'Failed', badgeClass: 'is-danger' };
  return { label: 'Unverified', badgeClass: 'is-muted' };
}

const CORE_DOMAIN_ORDER = [
  'general_reasoning',
  'software_development',
  'debugging',
  'planning',
  'scientific_research',
  'evidence_synthesis',
  'technical_writing',
  'creative_writing',
  'structured_extraction',
  'tool_use',
  'instruction_following',
  'long_context',
  'multilingual',
  'agentic_completion',
] as const;

const DOMAIN_LABELS: Record<string, string> = {
  general_reasoning: 'Reasoning',
  software_development: 'Software Dev',
  debugging: 'Debugging',
  planning: 'Planning',
  scientific_research: 'Research',
  evidence_synthesis: 'Synthesis',
  technical_writing: 'Tech Writing',
  creative_writing: 'Creative',
  structured_extraction: 'Extraction',
  tool_use: 'Tool Use',
  instruction_following: 'Instructions',
  long_context: 'Long Context',
  multilingual: 'Multilingual',
  agentic_completion: 'Agentic',
  image_generation: 'Image Gen',
  music_generation: 'Music Gen',
  sound_effects: 'Sound FX',
  speech_generation: 'Speech / TTS',
  speech_to_text: 'Speech-to-Text',
  realtime_voice: 'Realtime Voice',
  voice_transformation: 'Voice STS',
  audio_isolation: 'Audio Isolation',
  voice_cloning: 'Voice Cloning',
  dubbing_translation: 'Dubbing',
  video_generation: 'Video Gen',
  infographic_design: 'Infographics',
  presentation_design: 'Presentations',
  audio_overview: 'Audio Overview',
  video_explainer: 'Video Explainer',
  study_synthesis: 'Study & Synthesis',
  computer_use: 'Computer Use',
  semantic_embedding: 'Embeddings',
  content_moderation: 'Moderation',
};

type CapabilityFilterKey =
  | 'chat'
  | 'coding'
  | 'computer_use'
  | 'vision'
  | 'image'
  | 'music'
  | 'sound'
  | 'speech'
  | 'stt'
  | 'voice_studio'
  | 'realtime'
  | 'video'
  | 'notebooklm'
  | 'embedding'
  | 'moderation';

const CAPABILITY_FILTER_OPTIONS: ReadonlyArray<{ id: CapabilityFilterKey; label: string }> = [
  { id: 'chat', label: 'Chat & Reasoning' },
  { id: 'coding', label: 'Coding' },
  { id: 'computer_use', label: 'Computer Use' },
  { id: 'vision', label: 'Vision' },
  { id: 'image', label: 'Image' },
  { id: 'music', label: 'Music' },
  { id: 'sound', label: 'Sound FX' },
  { id: 'speech', label: 'Speech (TTS)' },
  { id: 'stt', label: 'Speech-to-Text' },
  { id: 'voice_studio', label: 'Voice Studio' },
  { id: 'realtime', label: 'Realtime Audio' },
  { id: 'video', label: 'Video' },
  { id: 'notebooklm', label: 'NotebookLM' },
  { id: 'embedding', label: 'Embeddings' },
  { id: 'moderation', label: 'Moderation' },
];

const CAPABILITY_LABEL_MAP: Record<CapabilityFilterKey, string> = Object.fromEntries(
  CAPABILITY_FILTER_OPTIONS.map((o) => [o.id, o.label]),
) as Record<CapabilityFilterKey, string>;

function entryCapabilities(entry: ModelEntry): Set<CapabilityFilterKey> {
  const caps = new Set<CapabilityFilterKey>();
  const runtimes = new Set(entry.runtimeCompatibility ?? []);
  const domains = new Set<string>([
    ...Object.keys(entry.evidenceProfiles.observed_operational),
    ...Object.keys(entry.evidenceProfiles.mcc_benchmark),
    ...Object.keys(entry.evidenceProfiles.published),
  ]);
  const bare = (entry.providerModelId.trim().toLowerCase().replace(/^models\//, '').split('/').pop() ?? '').split(':')[0] ?? '';

  if (runtimes.has('openai_compatible') || runtimes.has('tool_loop') || domains.has('general_reasoning')) {
    caps.add('chat');
  }
  if (runtimes.has('coding_agent') || domains.has('software_development') || /coder|codex|composer|antigravity/i.test(bare)) {
    caps.add('coding');
  }
  if (
    runtimes.has('computer_use')
    || domains.has('computer_use')
    || /computer-use/i.test(bare)
    || /^claude-(?:opus|sonnet)-(?:4|5)/i.test(bare)
    || /^gpt-(?:5\.[4-9]|6)(?:[.-]|$)/i.test(bare)
  ) {
    caps.add('computer_use');
  }
  if (entry.metadata.modalities?.imageIn) {
    caps.add('vision');
  }
  if (
    runtimes.has('image_generation')
    || entry.metadata.modalities?.imageOut
    || domains.has('image_generation')
    || /^(?:dall-e|gpt-image|imagen|(?:gemini-)?nano-banana|flux|sdxl|stable-diffusion)(?:[.-]|$)/.test(bare)
    || /^gemini[^/]*-image/.test(bare)
  ) {
    caps.add('image');
  }
  if (runtimes.has('music_generation') || domains.has('music_generation') || /^(?:lyria|eleven_music)(?:[_.-]|$)/.test(bare)) {
    caps.add('music');
  }
  if (runtimes.has('sound_effects') || domains.has('sound_effects') || /^eleven_sound_effects(?:[_.-]|$)/.test(bare)) {
    caps.add('sound');
  }
  if (runtimes.has('tts') || domains.has('speech_generation') || /^tts(?:[.-]|$)|-tts(?:[.-]|$)|^eleven_(?:v\d|multilingual_v|flash_v|turbo_v)/.test(bare)) {
    caps.add('speech');
  }
  if (runtimes.has('audio_transcription') || domains.has('speech_to_text') || /^(?:whisper|scribe)(?:[_.-]|$)|(?:^|-)transcribe(?:[.-]|$)/.test(bare)) {
    caps.add('stt');
  }
  if (
    runtimes.has('voice_transformation')
    || runtimes.has('audio_isolation')
    || runtimes.has('voice_cloning')
    || runtimes.has('dubbing')
    || domains.has('voice_transformation')
    || domains.has('audio_isolation')
    || domains.has('voice_cloning')
    || domains.has('dubbing_translation')
  ) {
    caps.add('voice_studio');
  }
  if (runtimes.has('realtime_audio') || domains.has('realtime_voice') || /^eleven_conversational_ai|-(?:native-audio|realtime|live)(?:[.-]|$)/.test(bare)) {
    caps.add('realtime');
  }
  if (runtimes.has('video_generation') || domains.has('video_generation') || domains.has('video_explainer') || /^(?:sora|veo|genie)(?:[.-]|$)/.test(bare)) {
    caps.add('video');
  }
  if (runtimes.has('notebooklm_studio') || entry.provider === 'notebooklm' || /^notebooklm(?:[.-]|$)/.test(bare)) {
    caps.add('notebooklm');
  }
  if (runtimes.has('embedding') || domains.has('semantic_embedding') || /embedding/.test(bare)) {
    caps.add('embedding');
  }
  if (runtimes.has('moderation') || domains.has('content_moderation') || /moderation/.test(bare)) {
    caps.add('moderation');
  }
  return caps;
}

function matchesCapabilityFilter(
  caps: Set<CapabilityFilterKey>,
  selected: readonly CapabilityFilterKey[],
  mode: 'any' | 'all',
): boolean {
  if (selected.length === 0) return true;
  if (mode === 'all') return selected.every((c) => caps.has(c));
  return selected.some((c) => caps.has(c));
}

function classifyUtilityModelLabel(entry: ModelEntry): string | null {
  const bare = (entry.providerModelId.trim().toLowerCase().replace(/^models\//, '').split('/').pop() ?? '').split(':')[0] ?? '';
  if (/^(?:text-embedding-|embedding-|gemini-embedding|nomic-embed|mxbai-embed|bge-|e5-|jina-embeddings)/.test(bare)) return 'Embeddings';
  if (/^(?:whisper|scribe)(?:[_.-]|$)/.test(bare) || /(?:^|-)transcribe(?:[.-]|$)/.test(bare)) return 'Speech-to-Text';
  if (/^(?:lyria|eleven_music)(?:[_.-]|$)/.test(bare)) return 'Music Generation';
  if (/^eleven_sound_effects(?:[_.-]|$)/.test(bare)) return 'Sound Effects';
  if (/^eleven_(?:english|multilingual)_sts(?:[_.-]|$)/.test(bare)) return 'Voice Transformation';
  if (/^eleven_audio_isolation(?:[_.-]|$)/.test(bare)) return 'Audio Isolation';
  if (/^eleven_voice_(?:design|clon)/.test(bare)) return 'Voice Design & Cloning';
  if (/^eleven_dubbing(?:[_.-]|$)/.test(bare)) return 'Dubbing & Translation';
  if (/^eleven_conversational_ai(?:[_.-]|$)/.test(bare) || /-native-audio/.test(bare) || /(?:^|-)(?:realtime|live|audio)(?:[.-]|$)/.test(bare)) return 'Realtime Audio';
  if (/^(?:tts|eleven_(?:v\d|multilingual_v|flash_v|turbo_v|monolingual_v))/.test(bare) || /-tts(?:[.-]|$)/.test(bare)) return 'Speech Generation (TTS)';
  if (/^(?:dall-e|gpt-image|imagen|flux|sdxl|stable-diffusion|(?:gemini-)?nano-banana)(?:[.-]|$)/.test(bare) || /^gemini[^/]*-image/.test(bare)) return 'Image Generation';
  if (/^notebooklm(?:[.-]|$)/.test(bare)) return 'NotebookLM Studio';
  if (/^(?:sora|veo|genie)(?:[.-]|$)/.test(bare)) return 'Video Generation';
  if (/^(?:omni-moderation|text-moderation|moderation)(?:[.-]|$)/.test(bare)) return 'Moderation';
  if (/^(?:(?:text-)?(?:babbage|davinci|curie|ada)|code-davinci|aqa)(?:[.-]|$)/.test(bare)) return 'Legacy / Specialised';
  if (entry.metadata.modalities?.textOut === false) return 'Media / Utility';
  return null;
}

function resolveBestDomainRating(entry: ModelEntry, domain: string): Rating | undefined {
  const obs = entry.evidenceProfiles.observed_operational[domain];
  const bench = entry.evidenceProfiles.mcc_benchmark[domain];
  const pub = entry.evidenceProfiles.published[domain];
  if (obs && obs.score !== null && obs.samples >= 3) return obs;
  if (bench && bench.score !== null) return bench;
  if (obs && obs.score !== null) return obs;
  if (pub && pub.score !== null) return pub;
  return undefined;
}

function strengthBadgeClass(band: ModelStrengthBand): string {
  if (band === 'frontier') return 'kf-badge is-accent';
  if (band === 'strong') return 'kf-badge is-ok';
  if (band === 'competent') return 'kf-badge is-info';
  if (band === 'limited') return 'kf-badge is-warn';
  if (band === 'fragile') return 'kf-badge is-danger';
  return 'kf-badge is-muted';
}

/** Weakest rated domain is the strength identity — a model is only as safe as its weakest relevant skill. */
function entryStrength(entry: ModelEntry): { band: ModelStrengthBand; weakest: number | null } {
  const domains = new Set<string>([
    ...Object.keys(entry.evidenceProfiles.observed_operational),
    ...Object.keys(entry.evidenceProfiles.mcc_benchmark),
    ...Object.keys(entry.evidenceProfiles.published),
  ]);
  const scores: number[] = [];
  for (const domain of domains) {
    const rating = resolveBestDomainRating(entry, domain);
    if (rating?.score !== null && rating?.score !== undefined) scores.push(rating.score);
  }
  if (!scores.length) return { band: 'unknown', weakest: null };
  const weakest = Math.min(...scores);
  return { band: strengthBandFromScore(weakest), weakest };
}

function formatContextWindow(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '—';
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`;
  }
  if (value >= 1_000) {
    const thousands = value / 1_000;
    return `${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}k`;
  }
  return String(value);
}

function formatCatalogCost(price: { billingUnit: string; inputPerMillion?: number; outputPerMillion?: number; confidence: string }): { text: string; title: string } {
  if (price.billingUnit === 'local_compute') return { text: 'Local', title: 'Local compute, no per-token charge' };
  if (price.billingUnit === 'subscription') return { text: 'Plan', title: 'Subscription, no per-token rate' };
  if (price.confidence === 'unknown' || price.inputPerMillion === undefined || price.outputPerMillion === undefined) {
    return { text: '—', title: 'Token cost unknown' };
  }
  return {
    text: `$${price.inputPerMillion} / $${price.outputPerMillion}`,
    title: `Input / output USD per 1M tokens (${price.confidence})`,
  };
}

function evidenceClassMeta(evidenceClass?: string): { label: string; badgeClass: string; dotClass: string } {
  if (evidenceClass === 'observed_operational') {
    return { label: 'Observed', badgeClass: 'is-ok', dotClass: 'is-observed' };
  }
  if (evidenceClass === 'mcc_benchmark') {
    return { label: 'Benchmark', badgeClass: 'is-info', dotClass: 'is-benchmark' };
  }
  return { label: 'Published', badgeClass: 'is-accent', dotClass: 'is-published' };
}

export function ModelIntelligencePanel() {
  const [tab, setTab] = usePersistedTab<MiTab>(
    'ai.modelIntelligence',
    'tab',
    MI_TABS,
    'catalog',
  );
  const [state, setState] = useState<MiState | null>(null);
  const [busy, setBusy] = useState(false);

  // Policy draft
  const [preference, setPreference] = useState('balanced');
  const [localOnly, setLocalOnly] = useState(false);
  const [maxCost, setMaxCost] = useState('');
  const [explorationBudget, setExplorationBudget] = useState('0.25');
  const [useJevRouting, setUseJevRouting] = useState(false);
  const [probeBudgetUsd, setProbeBudgetUsd] = useState('0.10');

  // Route preview tester
  const [previewTitle, setPreviewTitle] = useState('Classify incoming document JSON');
  const [previewWorkKind, setPreviewWorkKind] = useState('operations');
  const [previewResult, setPreviewResult] = useState<RoutingDecision | null>(null);

  // Shared Catalog & Compare filters (name/ID, provider, multi-capability Any/All)
  const [compareQuery, setCompareQuery] = useState('');
  const [compareProvider, setCompareProvider] = useState('all');
  const [selectedCapabilities, setSelectedCapabilities] = useState<CapabilityFilterKey[]>([]);
  const [capabilityMatchMode, setCapabilityMatchMode] = useState<'any' | 'all'>('any');
  const [showUtilityModels, setShowUtilityModels] = useState(true);
  const [priceDraft, setPriceDraft] = useState<null | { modelId: string; input: string; output: string }>(null);

  const toggleCapability = (cap: CapabilityFilterKey) => {
    setSelectedCapabilities((prev) =>
      prev.includes(cap) ? prev.filter((item) => item !== cap) : [...prev, cap]);
  };

  // Usage & budgets
  const [usageCards, setUsageCards] = useState<UsageCard[]>([]);
  const [usageEvents, setUsageEvents] = useState<UsageEvent[]>([]);
  const [budgetTitle, setBudgetTitle] = useState('Monthly org model budget');
  const [budgetPeriod, setBudgetPeriod] = useState<'day' | 'week' | 'month'>('month');
  const [budgetLimitUsd, setBudgetLimitUsd] = useState('25');
  const [budgetLimitRuns, setBudgetLimitRuns] = useState('');
  const [budgetProvider, setBudgetProvider] = useState('');
  const [budgetModel, setBudgetModel] = useState('');
  const [budgetEmployeeId, setBudgetEmployeeId] = useState('');
  const [budgetHard, setBudgetHard] = useState(false);

  const reload = async () => {
    const res = await window.mmg.workforce.modelsGetState() as { ok: boolean } & Partial<MiState>;
    if (res.ok && res.store) {
      setState(res as MiState);
      setPreference(res.store.defaultPolicy.preference ?? 'balanced');
      setLocalOnly(Boolean(res.store.defaultPolicy.localOnly));
      setMaxCost(res.store.defaultPolicy.maxExecutionCostUsd !== undefined ? String(res.store.defaultPolicy.maxExecutionCostUsd) : '');
      setExplorationBudget(String(res.store.defaultPolicy.explorationBudgetUsd ?? 0.25));
      setUseJevRouting(Boolean(res.store.defaultPolicy.useJevRouting));
    }
    const usage = await window.mmg.workforce.modelsUsageOverview() as {
      ok?: boolean;
      cards?: UsageCard[];
      events?: UsageEvent[];
    };
    if (usage?.ok) {
      setUsageCards(Array.isArray(usage.cards) ? usage.cards : []);
      setUsageEvents(Array.isArray(usage.events) ? usage.events : []);
    }
  };

  const saveCatalogPrice = async (modelId: string) => {
    if (!priceDraft || priceDraft.modelId !== modelId) return;
    const inputPerMillion = Number(priceDraft.input);
    const outputPerMillion = Number(priceDraft.output);
    if (!Number.isFinite(inputPerMillion) || !Number.isFinite(outputPerMillion)) {
      flashStatus('Enter a number for the input price and the output price.', 'warning');
      return;
    }
    await window.mmg.workforce.modelsSetPricing({
      modelId,
      pricing: { currency: 'USD', billingUnit: 'per_1m_tokens', inputPerMillion, outputPerMillion },
    });
    setPriceDraft(null);
    await reload();
  };

  useEffect(() => {
    void reload();
  }, []);

  const refreshModels = async () => {
    setBusy(true);
    try {
      const res = await window.mmg.workforce.modelsRefresh() as { ok: boolean; message?: string };
      flashStatus(res.message ?? 'Model discovery finished.', res.ok ? 'success' : 'warning');
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const savePolicy = async () => {
    setBusy(true);
    try {
      const costNum = maxCost.trim() ? Number(maxCost) : undefined;
      const expNum = explorationBudget.trim() ? Number(explorationBudget) : 0.25;
      const res = await window.mmg.workforce.modelsSetPolicy({
        preference,
        localOnly,
        useJevRouting,
        ...(costNum !== undefined && Number.isFinite(costNum) ? { maxExecutionCostUsd: costNum } : { maxExecutionCostUsd: undefined }),
        ...(Number.isFinite(expNum) ? { explorationBudgetUsd: expNum } : {}),
      }) as { ok: boolean; message?: string };
      flashStatus(res.message ?? '', res.ok ? 'success' : 'warning');
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const toggleJevRouting = async (nextValue: boolean) => {
    setUseJevRouting(nextValue);
    setBusy(true);
    try {
      const res = await window.mmg.workforce.modelsSetPolicy({
        useJevRouting: nextValue,
      }) as { ok: boolean; message?: string };
      flashStatus(
        nextValue
          ? 'Enabled JEV-assisted model routing (uses Verified Routing Table shortlist).'
          : 'Disabled JEV-assisted model routing (deterministic table only).',
        res.ok ? 'success' : 'warning',
      );
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const verifyCatalogCapabilities = async () => {
    const budgetNum = Number(probeBudgetUsd);
    const budget = Number.isFinite(budgetNum) && budgetNum >= 0 ? budgetNum : 0.10;
    if (!window.confirm(
      `Run live capability verification probes across catalog models?\n\nThis sends minimal-token chat, JSON-mode, tool-call, and image-endpoint probes up to a hard budget cap of $${budget.toFixed(2)}. Broken or misclassified models will be automatically reclassified out of incompatible slots.`,
    )) {
      return;
    }
    setBusy(true);
    try {
      const res = await window.mmg.workforce.modelsVerifyCapabilities({
        confirmLive: true,
        budgetUsd: budget,
        maxConcurrency: 3,
      }) as { ok: boolean; message?: string };
      flashStatus(res.message ?? 'Capability verification completed.', res.ok ? 'success' : 'warning');
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const runEval = async (mode: 'deterministic' | 'live') => {
    if (mode === 'live' && !window.confirm('Run live model evaluation against configured providers? This consumes tokens up to your exploration budget.')) {
      return;
    }
    setBusy(true);
    try {
      const res = await window.mmg.workforce.modelsRunEvaluation({
        mode,
        confirmLive: mode === 'live',
        budgetUsd: Number(explorationBudget) || 0.25,
      }) as { ok: boolean; message?: string };
      flashStatus(res.message ?? '', res.ok ? 'success' : 'warning');
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const testRoute = async () => {
    if (!previewTitle.trim()) return;
    setBusy(true);
    try {
      const res = await window.mmg.workforce.modelsRoutePreview({
        title: previewTitle.trim(),
        workKind: previewWorkKind,
      }) as { ok: boolean; decision?: RoutingDecision; message?: string };
      if (res.decision) setPreviewResult(res.decision);
      flashStatus(res.decision?.explanation ?? res.message ?? '', res.ok ? 'success' : 'warning');
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const saveBudget = async () => {
    setBusy(true);
    try {
      const limitUsd = budgetLimitUsd.trim() ? Number(budgetLimitUsd) : undefined;
      const limitRuns = budgetLimitRuns.trim() ? Number(budgetLimitRuns) : undefined;
      const res = await window.mmg.workforce.modelsUpsertBudget({
        title: budgetTitle.trim() || 'Model usage budget',
        period: budgetPeriod,
        hardLimit: budgetHard,
        scope: {
          organization: true,
          ...(budgetEmployeeId.trim() ? { employeeId: budgetEmployeeId.trim() } : {}),
          ...(budgetProvider.trim() ? { providerId: budgetProvider.trim() } : {}),
          ...(budgetModel.trim() ? { modelId: budgetModel.trim() } : {}),
        },
        ...(limitUsd !== undefined && Number.isFinite(limitUsd) ? { limitUsd } : {}),
        ...(limitRuns !== undefined && Number.isFinite(limitRuns) ? { limitRuns } : {}),
      }) as { ok: boolean; message?: string };
      flashStatus(res.message ?? '', res.ok ? 'success' : 'warning');
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const entries = state?.store.entries ?? [];
  const history = state?.store.routingHistory ?? [];
  const evals = state?.evaluations ?? [];

  const availableProviders = useMemo(
    () => [...new Set(entries.map((e) => e.provider))].sort((a, b) => a.localeCompare(b)),
    [entries],
  );

  const { filteredCatalogEntries, chatCompareRows, utilityCompareRows, totalUtilityCount } = useMemo(() => {
    const q = compareQuery.trim().toLowerCase();
    const catalogRows: Array<{ entry: ModelEntry; capabilities: CapabilityFilterKey[] }> = [];
    const chatRows: Array<{
      entry: ModelEntry;
      domains: Array<{ domain: string; rating: Rating }>;
      meanScore: number | null;
      primaryClass: string | null;
    }> = [];
    const utilRows: Array<{
      entry: ModelEntry;
      utilityLabel: string;
      domains: Array<{ domain: string; rating: Rating }>;
      meanScore: number | null;
    }> = [];
    let allUtilCount = 0;

    for (const m of entries) {
      const utilLabel = classifyUtilityModelLabel(m);
      if (utilLabel) allUtilCount += 1;
      const caps = entryCapabilities(m);
      if (compareProvider !== 'all' && m.provider !== compareProvider) continue;
      if (!matchesCapabilityFilter(caps, selectedCapabilities, capabilityMatchMode)) continue;
      const capLabels = [...caps].map((c) => CAPABILITY_LABEL_MAP[c]);
      if (q) {
        const hay = `${m.displayName} ${m.providerModelId} ${m.provider} ${utilLabel ?? ''} ${capLabels.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      catalogRows.push({ entry: m, capabilities: [...caps] });

      if (utilLabel) {
        const uDomainSet = new Set<string>([
          ...Object.keys(m.evidenceProfiles.observed_operational),
          ...Object.keys(m.evidenceProfiles.mcc_benchmark),
          ...Object.keys(m.evidenceProfiles.published),
        ]);
        const uResolved = [...uDomainSet]
          .sort()
          .map((domain) => ({ domain, rating: resolveBestDomainRating(m, domain) }))
          .filter((item): item is { domain: string; rating: Rating } => Boolean(item.rating && item.rating.score !== null));
        const uMean = uResolved.length > 0
          ? Math.round(uResolved.reduce((sum, item) => sum + (item.rating.score ?? 0), 0) / uResolved.length)
          : null;
        utilRows.push({ entry: m, utilityLabel: utilLabel, domains: uResolved, meanScore: uMean });
        continue;
      }

      const domainSet = new Set<string>([
        ...Object.keys(m.evidenceProfiles.observed_operational),
        ...Object.keys(m.evidenceProfiles.mcc_benchmark),
        ...Object.keys(m.evidenceProfiles.published),
      ]);
      const orderedDomains = [
        ...CORE_DOMAIN_ORDER.filter((d) => domainSet.has(d)),
        ...[...domainSet].filter((d) => !(CORE_DOMAIN_ORDER as readonly string[]).includes(d)).sort(),
      ];
      const resolved = orderedDomains
        .map((domain) => ({ domain, rating: resolveBestDomainRating(m, domain) }))
        .filter((item): item is { domain: string; rating: Rating } => Boolean(item.rating && item.rating.score !== null));

      const meanScore = resolved.length > 0
        ? Math.round(resolved.reduce((sum, item) => sum + (item.rating.score ?? 0), 0) / resolved.length)
        : null;

      let primaryClass: string | null = null;
      if (resolved.some((item) => item.rating.evidenceClass === 'observed_operational')) {
        primaryClass = 'observed_operational';
      } else if (resolved.some((item) => item.rating.evidenceClass === 'mcc_benchmark')) {
        primaryClass = 'mcc_benchmark';
      } else if (resolved.some((item) => item.rating.evidenceClass === 'published')) {
        primaryClass = 'published';
      }

      chatRows.push({ entry: m, domains: resolved, meanScore, primaryClass });
    }

    chatRows.sort((a, b) =>
      (b.meanScore ?? -1) - (a.meanScore ?? -1)
      || a.entry.displayName.localeCompare(b.entry.displayName));
    utilRows.sort((a, b) =>
      (b.meanScore ?? -1) - (a.meanScore ?? -1)
      || a.entry.displayName.localeCompare(b.entry.displayName));
    catalogRows.sort((a, b) =>
      a.entry.provider.localeCompare(b.entry.provider)
      || a.entry.displayName.localeCompare(b.entry.displayName));

    return {
      filteredCatalogEntries: catalogRows,
      chatCompareRows: chatRows,
      utilityCompareRows: utilRows,
      totalUtilityCount: allUtilCount,
    };
  }, [entries, compareQuery, compareProvider, selectedCapabilities, capabilityMatchMode]);

  const renderCapabilityFilterBar = () => (
    <div className="mi-cap-bar" data-testid="mi-capability-filter-bar">
      <div className="mi-cap-chips" role="group" aria-label="Filter models by capability">
        {CAPABILITY_FILTER_OPTIONS.map((opt) => {
          const active = selectedCapabilities.includes(opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              className={`mi-cap-chip${active ? ' is-active' : ''}`}
              aria-pressed={active}
              data-testid={`mi-cap-chip-${opt.id}`}
              onClick={() => toggleCapability(opt.id)}
            >
              {opt.label}
            </button>
          );
        })}
        {selectedCapabilities.length > 0 ? (
          <button
            type="button"
            className="mi-cap-chip is-clear"
            onClick={() => setSelectedCapabilities([])}
            title="Clear capability filters"
          >
            Clear ({selectedCapabilities.length})
          </button>
        ) : null}
      </div>
      <div className="mi-cap-mode-toggle" role="group" aria-label="Capability match mode">
        <button
          type="button"
          className={`mi-cap-mode-btn${capabilityMatchMode === 'any' ? ' is-active' : ''}`}
          aria-pressed={capabilityMatchMode === 'any'}
          data-testid="mi-cap-mode-any"
          title="Match models with ANY of the selected capabilities"
          onClick={() => setCapabilityMatchMode('any')}
        >
          Any
        </button>
        <button
          type="button"
          className={`mi-cap-mode-btn${capabilityMatchMode === 'all' ? ' is-active' : ''}`}
          aria-pressed={capabilityMatchMode === 'all'}
          data-testid="mi-cap-mode-all"
          title="Match models with ALL of the selected capabilities"
          onClick={() => setCapabilityMatchMode('all')}
        >
          All
        </button>
      </div>
    </div>
  );

  return (
    <section className="panel panel-titled" style={{ marginTop: 16 }} data-testid="model-intelligence-panel">
      <div className="panel-titlebar">
        <h3>Model Intelligence &amp; Adaptive Routing</h3>
        <div className="button-row">
          <button type="button" className="btn primary" data-testid="mi-refresh-btn" disabled={busy} onClick={() => void refreshModels()}>
            Discover models
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void window.mmg.workforce.modelsProposeLifecycle().then((res) => {
              const body = res as { ok: boolean; message?: string };
              flashStatus(body.message ?? '', body.ok ? 'info' : 'warning');
            })}
          >
            Propose lifecycle updates
          </button>
        </div>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub" style={{ marginTop: 0 }}>
          Catalogued models: <strong>{entries.length}</strong> · Policy: <strong>{state?.store.defaultPolicy.preference ?? 'balanced'}</strong> · Routing decisions recorded: <strong>{history.length}</strong>
          {state?.store.lastRefreshAt ? ` · Last refresh: ${state.store.lastRefreshAt.slice(0, 19).replace('T', ' ')}` : ''}
          {' '}· Employees use <strong>Model Router</strong> or a fixed preferred model.
        </p>

        <div className="documents-view-toggle" role="tablist" aria-label="Model Intelligence views" style={{ marginBottom: 12 }}>
          {([
            ['catalog', 'Model Catalog'],
            ['routing_table', 'Routing Table'],
            ['compare', 'Capability Comparison'],
            ['policies', 'Routing Policies'],
            ['evaluation', 'Model Evaluation'],
            ['history', 'Routing History'],
            ['usage', 'Usage & budgets'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              data-testid={`mi-tab-${id}`}
              className={`documents-view-toggle-btn${tab === id ? ' is-active' : ''}`}
              aria-selected={tab === id}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'catalog' ? (
          <div data-testid="mi-view-catalog">
            {entries.length === 0 ? (
              <p className="page-sub">No models discovered yet. Click <strong>Discover models</strong> to query configured connections without spending inference tokens.</p>
            ) : (
              <>
                <div className="mi-compare-toolbar" style={{ marginBottom: 8 }}>
                  <div className="mi-compare-filters">
                    <input
                      type="search"
                      className="mi-filter-input"
                      value={compareQuery}
                      onChange={(e) => setCompareQuery(e.target.value)}
                      placeholder="Filter by name, ID, provider, or capability…"
                      aria-label="Filter catalog models"
                      data-testid="mi-catalog-search"
                    />
                    <select
                      className="mi-filter-select"
                      value={compareProvider}
                      onChange={(e) => setCompareProvider(e.target.value)}
                      aria-label="Filter catalog by provider"
                      data-testid="mi-catalog-provider"
                    >
                      <option value="all">All providers ({availableProviders.length})</option>
                      {availableProviders.map((prov) => (
                        <option key={prov} value={prov}>{prov}</option>
                      ))}
                    </select>
                  </div>
                  <span className="mi-compare-summary">
                    Showing <strong>{filteredCatalogEntries.length}</strong> of {entries.length}
                  </span>
                </div>
                {renderCapabilityFilterBar()}
                {filteredCatalogEntries.length === 0 ? (
                  <p className="page-sub">No models match the current search and capability filters.</p>
                ) : (
                  <div className="mi-catalog-scroll">
                    <table className="table mi-catalog-table">
                      <thead>
                        <tr>
                          <th>Model</th>
                          <th>Strength</th>
                          <th>Capabilities</th>
                          <th>Context</th>
                          <th>Tools</th>
                          <th>Cost / 1M</th>
                          <th aria-label="Actions" />
                        </tr>
                      </thead>
                      <tbody>
                        {filteredCatalogEntries.map(({ entry: m, capabilities }) => {
                          const price = m.manualPricingOverride ?? m.pricing;
                          const strength = entryStrength(m);
                          const cost = formatCatalogCost(price);
                          const editing = priceDraft?.modelId === m.id;
                          const disabled = m.availability === 'disabled_by_policy';
                          return (
                            <tr key={m.id} className={disabled ? 'is-disabled' : undefined}>
                              <td>
                                <div className="mi-catalog-name">
                                  <strong>{m.displayName}</strong>
                                  <span>
                                    {m.provider}
                                    {m.isLocal ? ' · Local' : ''}
                                    {disabled ? ' · Disabled' : ''}
                                    {m.localState?.quantisation ? ` · ${m.localState.quantisation}` : ''}
                                  </span>
                                </div>
                              </td>
                              <td>
                                {strength.band === 'unknown' ? '—' : (
                                  <span
                                    className={strengthBadgeClass(strength.band)}
                                    title={strength.weakest === null
                                      ? 'No capability evidence yet'
                                      : `Weakest domain ${strength.weakest}/100`}
                                  >
                                    {STRENGTH_BAND_LABEL[strength.band]}
                                  </span>
                                )}
                              </td>
                              <td className="mi-catalog-caps">
                                {capabilities.length
                                  ? capabilities.map((cap) => CAPABILITY_LABEL_MAP[cap]).join(' · ')
                                  : '—'}
                              </td>
                              <td title={m.metadata.contextWindow ? `${m.metadata.contextWindow} tokens` : 'Context window unknown'}>
                                {formatContextWindow(m.metadata.contextWindow)}
                              </td>
                              <td>{m.metadata.toolCalling === undefined ? '—' : m.metadata.toolCalling ? 'Yes' : 'No'}</td>
                              <td title={m.latencyMsP50 ? `${cost.title}. About ${m.latencyMsP50} ms` : cost.title}>
                                {editing && priceDraft ? (
                                  <span className="mi-catalog-price">
                                    <input
                                      aria-label={`Input USD per 1M tokens for ${m.displayName}`}
                                      value={priceDraft.input}
                                      onChange={(event) => setPriceDraft({ ...priceDraft, input: event.target.value })}
                                    />
                                    <input
                                      aria-label={`Output USD per 1M tokens for ${m.displayName}`}
                                      value={priceDraft.output}
                                      onChange={(event) => setPriceDraft({ ...priceDraft, output: event.target.value })}
                                      onKeyDown={(event) => {
                                        if (event.key === 'Enter') void saveCatalogPrice(m.id);
                                        if (event.key === 'Escape') setPriceDraft(null);
                                      }}
                                    />
                                  </span>
                                ) : cost.text}
                              </td>
                              <td>
                                <div className="button-row">
                                  {editing ? (
                                    <>
                                      <button type="button" className="btn" onClick={() => void saveCatalogPrice(m.id)}>Save</button>
                                      <button type="button" className="btn" onClick={() => setPriceDraft(null)}>Cancel</button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      className="btn"
                                      onClick={() => setPriceDraft({
                                        modelId: m.id,
                                        input: String(price.inputPerMillion ?? ''),
                                        output: String(price.outputPerMillion ?? ''),
                                      })}
                                    >
                                      Price
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="btn"
                                    onClick={() => void window.mmg.workforce.modelsSetAvailability({
                                      modelId: m.id,
                                      availability: disabled ? 'discovered' : 'disabled_by_policy',
                                    }).then(() => void reload())}
                                  >
                                    {disabled ? 'Enable' : 'Disable'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        ) : null}

        {tab === 'routing_table' ? (
          <div data-testid="mi-view-routing-table" className="mi-rt-root">
            <div className="mi-compare-toolbar">
              <div className="mi-rt-controls">
                <label className="mi-rt-budget-field" title="Hard USD budget cap for live capability verification probes">
                  <span>Probe cap ($)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="mi-filter-input mi-rt-budget-input"
                    value={probeBudgetUsd}
                    onChange={(e) => setProbeBudgetUsd(e.target.value)}
                    aria-label="Capability verification budget cap in USD"
                    data-testid="mi-rt-budget-input"
                  />
                </label>
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy || entries.length === 0}
                  onClick={() => void verifyCatalogCapabilities()}
                  data-testid="mi-rt-verify-btn"
                >
                  <ShieldCheck size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
                  Verify Catalog Capabilities
                </button>
                <label className="mi-rt-jev-toggle" data-testid="mi-rt-jev-toggle">
                  <input
                    type="checkbox"
                    checked={useJevRouting}
                    disabled={busy}
                    onChange={(e) => void toggleJevRouting(e.target.checked)}
                    aria-label="Use JEV for routing decisions"
                  />
                  <span>Use JEV for routing decisions</span>
                  {state?.jevStatus?.configured ? (
                    <span className="kf-badge is-ok" title={`JEV configured (${state.jevStatus.model})`}>
                      <Sparkles size={11} style={{ marginRight: 3 }} />
                      JEV Ready
                    </span>
                  ) : (
                    <span className="kf-badge is-muted" title="Configure JEV API key under Settings → Integrations → JEV Decision Service">
                      JEV Not Configured
                    </span>
                  )}
                </label>
              </div>
              <div className="mi-compare-actions">
                <button
                  type="button"
                  className="kf-icon-btn is-accent"
                  disabled={busy}
                  onClick={() => void refreshModels()}
                  title="Discover models & rebuild Verified Routing Table"
                  aria-label="Discover models and rebuild Verified Routing Table"
                  data-testid="mi-rt-refresh-btn"
                >
                  <RefreshCw size={14} />
                </button>
              </div>
            </div>

            {(() => {
              const table = state?.routingTable ?? state?.store.routingTable;
              if (!table || Object.keys(table.slots).length === 0) {
                return (
                  <p className="page-sub">
                    No routing table built yet. Click <strong>Discover models</strong> to populate canonical task slots.
                  </p>
                );
              }
              return (
                <>
                  <div className="mi-compare-legend">
                    <span className="mi-compare-summary">
                      Policy: <strong>{table.policyPreference}</strong> · Built {table.builtAt.slice(0, 19).replace('T', ' ')}
                    </span>
                    <div className="mi-evidence-badges" aria-label="Verification status legend">
                      <span className="kf-badge is-ok" title="Passed live capability probes or verified operational runs">Verified</span>
                      <span className="kf-badge is-warn" title="Auto-reclassified from an incompatible runtime/slot">Reclassified</span>
                      <span className="kf-badge is-muted" title="Discovered from provider metadata; not yet probed">Unverified</span>
                    </div>
                  </div>
                  <div className="mi-rt-grid" data-testid="mi-rt-grid">
                    {ROUTING_SLOT_ORDER.map((slotKey) => {
                      const slot = table.slots[slotKey];
                      if (!slot) return null;
                      const primaryBadge = slot.primary ? verificationBadgeMeta(slot.primary.verificationStatus) : null;
                      return (
                        <div key={slotKey} className="mi-rt-slot-card" data-testid={`mi-rt-slot-${slotKey}`}>
                          <div className="mi-rt-slot-head">
                            <div className="mi-rt-slot-title">
                              <strong>{slot.label}</strong>
                              <p className="mi-rt-slot-desc">{slot.description}</p>
                            </div>
                            <div className="mi-rt-slot-counts">
                              {slot.verifiedCount > 0 ? (
                                <span className="kf-badge is-ok" title={`${slot.verifiedCount} verified model(s) eligible`}>
                                  {slot.verifiedCount}v
                                </span>
                              ) : null}
                              {slot.unverifiedCount > 0 ? (
                                <span className="kf-badge is-muted" title={`${slot.unverifiedCount} unverified model(s) eligible`}>
                                  {slot.unverifiedCount}u
                                </span>
                              ) : null}
                            </div>
                          </div>

                          {slot.primary ? (
                            <div className="mi-rt-primary">
                              <div className="mi-rt-primary-row">
                                <strong>{slot.primary.displayName}</strong>
                                <div className="mi-evidence-badges">
                                  <span className="kf-badge">{slot.primary.provider}</span>
                                  {primaryBadge ? (
                                    <span className={`kf-badge ${primaryBadge.badgeClass}`} title={slot.primary.reason}>
                                      {primaryBadge.label}
                                    </span>
                                  ) : null}
                                  {!slot.primary.jsonModeSupported ? (
                                    <span className="kf-badge is-warn" title="response_format JSON mode skipped automatically">
                                      No JSON mode
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                              <div className="mi-rt-primary-meta">
                                {slot.primary.strength ? (
                                  <span className={strengthBadgeClass(slot.primary.strength)} title="Weakest-link strength for this slot">
                                    {STRENGTH_BAND_LABEL[slot.primary.strength]}
                                  </span>
                                ) : null}
                                {' '}
                                Score: {slot.primary.weakestScore ?? slot.primary.score ?? 'unrated'}
                                {slot.primary.weakestScore != null || slot.primary.score != null ? '/100' : ''}
                                {' · '}
                                {slot.primary.tokenCostKnown && slot.primary.inputPerMillion != null && slot.primary.outputPerMillion != null
                                  ? `$${slot.primary.inputPerMillion}/$${slot.primary.outputPerMillion} per 1M`
                                  : 'token cost unknown'}
                                {' · '}
                                Est: {slot.primary.estimatedCostUsd === null ? 'unknown' : `$${slot.primary.estimatedCostUsd.toFixed(4)}`}
                                {slot.primary.latencyMsP50 ? ` · ~${slot.primary.latencyMsP50} ms` : ''}
                              </div>
                            </div>
                          ) : (
                            <p className="page-sub mi-compare-empty-note">
                              No eligible model for this slot.
                            </p>
                          )}

                          {slot.fallbacks.length > 0 ? (
                            <div className="mi-rt-fallbacks" aria-label="Fallback models">
                              {slot.fallbacks.map((fb) => {
                                const fbBadge = verificationBadgeMeta(fb.verificationStatus);
                                return (
                                  <span
                                    key={fb.modelId}
                                    className="mi-rt-fallback-chip"
                                    title={`${fb.displayName} (${fb.provider}) — ${fb.reason}`}
                                  >
                                    <span>{fb.displayName}</span>
                                    <span className={`kf-badge ${fbBadge.badgeClass}`}>{fbBadge.label}</span>
                                  </span>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </>
              );
            })()}
          </div>
        ) : null}

        {tab === 'compare' ? (
          <div data-testid="mi-view-compare" className="mi-compare-root">
            <div className="mi-compare-toolbar">
              <div className="mi-compare-filters">
                <input
                  type="search"
                  className="mi-filter-input"
                  value={compareQuery}
                  onChange={(e) => setCompareQuery(e.target.value)}
                  placeholder="Filter by name, ID, provider, or capability…"
                  aria-label="Filter models by name, ID, provider, or capability"
                  data-testid="mi-compare-search"
                />
                <select
                  className="mi-filter-select"
                  value={compareProvider}
                  onChange={(e) => setCompareProvider(e.target.value)}
                  aria-label="Filter by provider"
                  data-testid="mi-compare-provider"
                >
                  <option value="all">All providers ({availableProviders.length})</option>
                  {availableProviders.map((prov) => (
                    <option key={prov} value={prov}>{prov}</option>
                  ))}
                </select>
                {totalUtilityCount > 0 ? (
                  <button
                    type="button"
                    className={`kf-icon-btn mi-utility-toggle${showUtilityModels ? ' is-active is-info' : ''}`}
                    onClick={() => setShowUtilityModels((prev) => !prev)}
                    title={showUtilityModels ? 'Hide non-chat utility models' : `Show ${totalUtilityCount} non-chat utility model(s)`}
                    aria-label={showUtilityModels ? 'Hide non-chat utility models' : `Show ${totalUtilityCount} non-chat utility models`}
                    aria-pressed={showUtilityModels}
                    data-testid="mi-compare-toggle-utility"
                  >
                    {showUtilityModels ? <Eye size={14} /> : <EyeOff size={14} />}
                    <span className="mi-utility-toggle-count">{totalUtilityCount}</span>
                  </button>
                ) : null}
              </div>
              <div className="mi-compare-actions">
                <button
                  type="button"
                  className="kf-icon-btn is-accent"
                  disabled={busy}
                  onClick={() => void refreshModels()}
                  title="Discover models & sync published capability profiles"
                  aria-label="Discover models and sync published capability profiles"
                  data-testid="mi-compare-refresh"
                >
                  <RefreshCw size={14} />
                </button>
                <button
                  type="button"
                  className="kf-icon-btn is-ok"
                  disabled={busy || entries.length === 0}
                  onClick={() => void runEval('deterministic')}
                  title="Run deterministic evaluation ($0)"
                  aria-label="Run deterministic evaluation ($0)"
                  data-testid="mi-compare-eval-btn"
                >
                  <FlaskConical size={14} />
                </button>
              </div>
            </div>

            {renderCapabilityFilterBar()}

            {entries.length === 0 ? (
              <p className="page-sub">Discover or evaluate models to compare domain profiles.</p>
            ) : (
              <>
                <div className="mi-compare-legend">
                  <span className="mi-compare-summary">
                    Showing <strong>{chatCompareRows.length}</strong> chat/reasoning model(s)
                    {totalUtilityCount > 0 && !showUtilityModels ? ` · ${totalUtilityCount} utility hidden` : ''}
                  </span>
                  <div className="mi-evidence-badges" aria-label="Evidence precedence">
                    <span className="kf-badge is-ok" title="Measured from verified operational workforce runs (highest precedence when n >= 3)">Observed</span>
                    <span className="kf-badge is-info" title="Measured from MCC deterministic or live benchmark evaluation suites">Benchmark</span>
                    <span className="kf-badge is-accent" title="Versioned published reference capability baseline">Published</span>
                  </div>
                </div>

                {chatCompareRows.length === 0 && (!showUtilityModels || utilityCompareRows.length === 0) ? (
                  <p className="page-sub">No models match the current search and capability filters.</p>
                ) : chatCompareRows.length > 0 ? (
                  <ul className="mi-compare-list">
                    {chatCompareRows.map(({ entry: m, domains, meanScore, primaryClass }) => {
                      const primaryMeta = primaryClass ? evidenceClassMeta(primaryClass) : null;
                      const strength = entryStrength(m);
                      return (
                        <li key={m.id} className="mi-compare-card" data-testid={`mi-compare-row-${m.providerModelId}`}>
                          <div className="mi-compare-card-head">
                            <div className="mi-compare-card-title">
                              <strong>{m.displayName}</strong>
                              <span className="kf-badge">{m.provider}</span>
                              {m.isLocal ? <span className="kf-badge is-ok">Local</span> : null}
                              <span
                                className={strengthBadgeClass(strength.band)}
                                title={strength.weakest === null ? 'No capability evidence yet' : `Weakest domain ${strength.weakest}/100`}
                              >
                                {STRENGTH_BAND_LABEL[strength.band]}
                              </span>
                              {m.availability === 'deprecated' || m.availability === 'temporarily_unavailable' ? (
                                <span className="kf-badge is-warn">{m.availability}</span>
                              ) : null}
                            </div>
                            <div className="mi-compare-card-meta">
                              {primaryMeta ? (
                                <span className={`kf-badge ${primaryMeta.badgeClass}`}>{primaryMeta.label}</span>
                              ) : (
                                <span className="kf-badge is-muted">Unrated</span>
                              )}
                              {meanScore !== null ? (
                                <span className="mi-mean-score" title="Mean score across rated capability domains">
                                  {meanScore}
                                  <small>/100</small>
                                </span>
                              ) : null}
                            </div>
                          </div>

                          {domains.length === 0 ? (
                            <p className="page-sub mi-compare-empty-note">
                              No published baseline or evaluation scores yet — run deterministic evaluation or a live benchmark.
                            </p>
                          ) : (
                            <div className="mi-domain-grid">
                              {domains.map(({ domain, rating }) => {
                                const meta = evidenceClassMeta(rating.evidenceClass);
                                const label = DOMAIN_LABELS[domain] ?? domain.replace(/_/g, ' ');
                                const uncText = rating.uncertainty !== undefined ? ` ±${rating.uncertainty}` : '';
                                const tooltip = `${label}: ${rating.score}/100${uncText} (${meta.label}, n=${rating.samples})${rating.source ? ` · ${rating.source}` : ''}${rating.notes ? ` — ${rating.notes}` : ''}`;
                                return (
                                  <span key={domain} className="mi-domain-chip" title={tooltip}>
                                    <span className={`mi-ev-dot ${meta.dotClass}`} aria-hidden="true" />
                                    <span className="mi-domain-name">{label}</span>
                                    <strong className="mi-domain-score">{rating.score}</strong>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}

                {showUtilityModels && utilityCompareRows.length > 0 ? (
                  <div className="mi-utility-section" data-testid="mi-compare-utility-section">
                    <h4>Specialised Media, Audio, NotebookLM &amp; Utility Models ({utilityCompareRows.length})</h4>
                    <p className="page-sub">
                      Music, sound effects, speech/TTS, STT, voice studio, image/video generation, NotebookLM studio, embeddings, and moderation models scored on their specialised domains (never mixed into text-chat routing).
                    </p>
                    <ul className="mi-compare-list">
                      {utilityCompareRows.map(({ entry: m, utilityLabel, domains, meanScore }) => (
                        <li key={m.id} className="mi-compare-card is-utility">
                          <div className="mi-compare-card-head">
                            <div className="mi-compare-card-title">
                              <strong>{m.displayName}</strong>
                              <span className="kf-badge">{m.provider}</span>
                              <span className="kf-badge is-muted">{utilityLabel}</span>
                            </div>
                            <div className="mi-compare-card-meta">
                              {meanScore !== null ? (
                                <span className="mi-mean-score" title="Mean score across specialised capability domains">
                                  {meanScore}
                                  <small>/100</small>
                                </span>
                              ) : (
                                <span className="mi-compare-utility-note">Specialised utility</span>
                              )}
                            </div>
                          </div>
                          {domains.length > 0 ? (
                            <div className="mi-domain-grid">
                              {domains.map(({ domain, rating }) => {
                                const meta = evidenceClassMeta(rating.evidenceClass);
                                const label = DOMAIN_LABELS[domain] ?? domain.replace(/_/g, ' ');
                                const uncText = rating.uncertainty !== undefined ? ` ±${rating.uncertainty}` : '';
                                const tooltip = `${label}: ${rating.score}/100${uncText} (${meta.label}, n=${rating.samples})${rating.source ? ` · ${rating.source}` : ''}${rating.notes ? ` — ${rating.notes}` : ''}`;
                                return (
                                  <span key={domain} className="mi-domain-chip" title={tooltip}>
                                    <span className={`mi-ev-dot ${meta.dotClass}`} aria-hidden="true" />
                                    <span className="mi-domain-name">{label}</span>
                                    <strong className="mi-domain-score">{rating.score}</strong>
                                  </span>
                                );
                              })}
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            )}

            {state?.advisorRecommendations.length ? (
              <div className="mi-advisor-section">
                <h4>Advisor notes</h4>
                <ul className="workforce-assignment-list">
                  {state.advisorRecommendations.map((r, i) => (
                    <li key={i} className="workforce-assignment-row">
                      <span>{r.recommendation} <small>({r.evidence})</small></span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}

        {tab === 'policies' ? (
          <div data-testid="mi-view-policies">
            <div className="workforce-org-editor" style={{ marginBottom: 12 }}>
              <label className="form-field">
                <span className="form-field-label">Preference</span>
                <span className="form-field-control">
                  <select value={preference} onChange={(e) => setPreference(e.target.value)} data-testid="mi-policy-preference">
                    <option value="economy">Economy (cheapest verified success)</option>
                    <option value="balanced">Balanced (quality &amp; cost)</option>
                    <option value="quality">Quality (highest capability)</option>
                    <option value="fastest">Fastest (lowest latency)</option>
                    <option value="local_first">Local-first (LM Studio / loopback priority)</option>
                  </select>
                </span>
              </label>
              <label className="form-field">
                <span className="form-field-label">Max cost / task ($)</span>
                <span className="form-field-control">
                  <input value={maxCost} placeholder="unlimited" inputMode="decimal" onChange={(e) => setMaxCost(e.target.value)} />
                </span>
              </label>
              <label className="form-field">
                <span className="form-field-label">Exploration budget ($)</span>
                <span className="form-field-control">
                  <input value={explorationBudget} inputMode="decimal" onChange={(e) => setExplorationBudget(e.target.value)} />
                </span>
              </label>
              <label className="form-field">
                <span className="form-field-label">Local only</span>
                <span className="form-field-inline">
                  <input type="checkbox" checked={localOnly} onChange={(e) => setLocalOnly(e.target.checked)} />
                  <span>Restrict cloud model calls</span>
                </span>
              </label>
              <label className="form-field">
                <span className="form-field-label">JEV routing</span>
                <span className="form-field-inline">
                  <input type="checkbox" checked={useJevRouting} onChange={(e) => setUseJevRouting(e.target.checked)} />
                  <span>Use JEV (jevService.decide) to select from the Verified Routing Table shortlist</span>
                </span>
              </label>
              <div className="button-row">
                <button type="button" className="btn primary" disabled={busy} onClick={() => void savePolicy()} data-testid="mi-policy-save">
                  Save routing policy
                </button>
              </div>
            </div>

            <h4>Test Adaptive Router</h4>
            <div className="workforce-org-editor">
              <label className="form-field">
                <span className="form-field-label">Task prompt/title</span>
                <span className="form-field-inline">
                  <input value={previewTitle} onChange={(e) => setPreviewTitle(e.target.value)} data-testid="mi-route-title" />
                  <select value={previewWorkKind} onChange={(e) => setPreviewWorkKind(e.target.value)}>
                    <option value="operations">operations</option>
                    <option value="software">software</option>
                    <option value="research">research</option>
                    <option value="writing">writing</option>
                  </select>
                  <button type="button" className="btn" disabled={busy} onClick={() => void testRoute()} data-testid="mi-route-preview-btn">
                    Simulate route
                  </button>
                </span>
              </label>
            </div>
            {previewResult ? (
              <p className="page-sub" data-testid="mi-route-preview-output">
                Tier: <strong>{previewResult.tier}</strong> · {previewResult.explanation}
              </p>
            ) : null}
          </div>
        ) : null}

        {tab === 'evaluation' ? (
          <div data-testid="mi-view-evaluation">
            <div className="button-row" style={{ marginBottom: 10 }}>
              <button type="button" className="btn primary" disabled={busy} onClick={() => void runEval('deterministic')} data-testid="mi-eval-deterministic">
                Run deterministic evaluation ($0)
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => void runEval('live')}>
                Run live evaluation (budgeted)…
              </button>
            </div>
            {state?.evaluationProposals.length ? (
              <p className="page-sub">
                Suggested evaluations: {state.evaluationProposals.map((p) => p.reason).join(' · ')}
              </p>
            ) : null}
            {evals.length === 0 ? <p className="page-sub">No model evaluation runs yet.</p> : (
              <ul className="workforce-assignment-list">
                {evals.slice(0, 6).map((run) => (
                  <li key={run.id} className="workforce-assignment-row">
                    <div>
                      <strong>{run.suiteTitle}</strong>
                      <small> · {run.mode} · ${run.totalCostUsd.toFixed(4)} · {run.startedAt.slice(0, 19).replace('T', ' ')}</small>
                      <p className="page-sub">
                        {run.results.map((r) => `${r.modelId.split('::')[2] ?? r.modelId} [${r.domain}]: ${r.score}%`).join(' · ')}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {tab === 'history' ? (
          <div data-testid="mi-view-history">
            {history.length === 0 ? <p className="page-sub">No adaptive routing decisions recorded yet.</p> : (
              <ul className="workforce-assignment-list">
                {history.slice(0, 20).map((row) => (
                  <li key={row.id} className="workforce-assignment-row">
                    <div>
                      <strong>{row.taskTitle || row.id}</strong>
                      <small>
                        {' · '}{row.tier}
                        {row.routingSlot ? ` · ${row.routingSlot}` : ''}
                        {' · '}{row.providerModelId ?? row.deterministicTool ?? 'unassigned'}
                        {' · '}{row.preferenceUsed}
                        {row.selectionSource ? ` · ${row.selectionSource === 'jev' ? 'JEV' : 'Table'}` : ''}
                      </small>
                      <p className="page-sub">{row.explanation}</p>
                      {row.jevRationale ? <p className="page-sub">JEV rationale: {row.jevRationale}</p> : null}
                      <p className="page-sub">
                        Est. cost: {row.expectedCostUsd === null ? 'unknown' : `$${row.expectedCostUsd.toFixed(4)}`}
                        {row.actualCostUsd !== undefined ? ` · Actual: $${row.actualCostUsd.toFixed(4)}` : ''}
                        {row.verificationOutcome ? ` · Verification: ${row.verificationOutcome}` : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {tab === 'usage' ? (
          <div data-testid="mi-view-usage">
            <p className="page-sub">
              BCC-tracked model usage and owner limits (library-local). This is not a scrape of GitHub Copilot/Claude vendor dashboards.
              Unknown prices are never treated as $0 under a hard USD cap.
            </p>

            {usageCards.length === 0 ? (
              <p className="page-sub">No budgets configured yet. Add a limit below — empty budgets mean no BCC metering gate.</p>
            ) : (
              <ul className="workforce-assignment-list" data-testid="mi-usage-cards">
                {usageCards.map((card) => (
                  <li key={card.key} className="workforce-assignment-row">
                    <div>
                      <strong>{card.title}</strong>
                      <small> · {card.period} · {card.scopeLabel} · {card.hardLimit ? 'hard' : 'soft'}</small>
                      <p className="page-sub">
                        Period {card.periodKey}: ${card.costUsd.toFixed(4)} · {card.runs} run(s) · {card.tokens} tokens
                        {card.limitUsd !== undefined
                          ? ` · $${card.remainingUsd?.toFixed(4) ?? '?'} remaining of $${card.limitUsd.toFixed(2)}`
                          : ''}
                        {card.limitRuns !== undefined
                          ? ` · ${card.remainingRuns ?? '?'} runs remaining of ${card.limitRuns}`
                          : ''}
                        {card.usedRatio !== null ? ` · ${Math.round(card.usedRatio * 100)}% used` : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <h4>Add / update budget</h4>
            <div className="workforce-org-editor" style={{ marginBottom: 12 }}>
              <label className="form-field">
                <span className="form-field-label">Title</span>
                <span className="form-field-control">
                  <input value={budgetTitle} onChange={(e) => setBudgetTitle(e.target.value)} aria-label="Budget title" />
                </span>
              </label>
              <label className="form-field">
                <span className="form-field-label">Period</span>
                <span className="form-field-control">
                  <select value={budgetPeriod} onChange={(e) => setBudgetPeriod(e.target.value as 'day' | 'week' | 'month')} aria-label="Budget period">
                    <option value="day">Day</option>
                    <option value="week">Week</option>
                    <option value="month">Month</option>
                  </select>
                </span>
              </label>
              <label className="form-field">
                <span className="form-field-label">Limit USD</span>
                <span className="form-field-control">
                  <input value={budgetLimitUsd} inputMode="decimal" onChange={(e) => setBudgetLimitUsd(e.target.value)} placeholder="optional" aria-label="Budget USD limit" />
                </span>
              </label>
              <label className="form-field">
                <span className="form-field-label">Limit runs</span>
                <span className="form-field-control">
                  <input value={budgetLimitRuns} inputMode="numeric" onChange={(e) => setBudgetLimitRuns(e.target.value)} placeholder="optional" aria-label="Budget run limit" />
                </span>
              </label>
              <label className="form-field">
                <span className="form-field-label">Employee id</span>
                <span className="form-field-control">
                  <input value={budgetEmployeeId} onChange={(e) => setBudgetEmployeeId(e.target.value)} placeholder="MMG-EMP-… (optional)" aria-label="Budget employee scope" />
                </span>
              </label>
              <label className="form-field">
                <span className="form-field-label">Provider filter</span>
                <span className="form-field-control">
                  <input value={budgetProvider} onChange={(e) => setBudgetProvider(e.target.value)} placeholder="e.g. openai (optional)" aria-label="Budget provider scope" />
                </span>
              </label>
              <label className="form-field">
                <span className="form-field-label">Model filter</span>
                <span className="form-field-control">
                  <input value={budgetModel} onChange={(e) => setBudgetModel(e.target.value)} placeholder="provider model id (optional)" aria-label="Budget model scope" />
                </span>
              </label>
              <label className="form-field">
                <span className="form-field-label">Hard limit</span>
                <span className="form-field-inline">
                  <input type="checkbox" checked={budgetHard} onChange={(e) => setBudgetHard(e.target.checked)} aria-label="Hard budget limit" />
                  <span>Block dispatch at 100% (soft warn at 80%)</span>
                </span>
              </label>
              <div className="button-row">
                <button type="button" className="btn primary" disabled={busy} onClick={() => void saveBudget()} data-testid="mi-budget-save">
                  Save budget
                </button>
              </div>
            </div>

            <h4>Recent usage events</h4>
            {usageEvents.length === 0 ? (
              <p className="page-sub">No usage events recorded yet.</p>
            ) : (
              <ul className="workforce-assignment-list" data-testid="mi-usage-events">
                {usageEvents.slice(0, 30).map((ev) => (
                  <li key={ev.id} className="workforce-assignment-row">
                    <div>
                      <strong>{ev.modelId}</strong>
                      <small> · {ev.providerId} · {ev.confidence} · {ev.recordedAt.slice(0, 19).replace('T', ' ')}</small>
                      <p className="page-sub">
                        {ev.employeeId ? `${ev.employeeId} · ` : ''}
                        {ev.totalTokens !== undefined ? `${ev.totalTokens} tokens · ` : ''}
                        cost: {ev.estimatedCostUsd === null || ev.estimatedCostUsd === undefined ? 'unknown' : `$${ev.estimatedCostUsd.toFixed(4)}`}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
