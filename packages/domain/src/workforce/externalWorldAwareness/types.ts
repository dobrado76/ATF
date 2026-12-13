/** External World Awareness — selective monitoring, not unrestricted news aggregation. */

export const EXTERNAL_WORLD_SCHEMA = 'mcc.external-world-awareness';
export const EXTERNAL_WORLD_SCHEMA_VERSION = 1;

export type WatchTopicKind =
  | 'ai_models_providers'
  | 'agent_frameworks'
  | 'skills_mcp'
  | 'software_libraries'
  | 'security_advisories'
  | 'scientific_research'
  | 'publication_platforms'
  | 'regulations'
  | 'market_developments'
  | 'comparable_product_capabilities'
  | 'custom';

export type SourceKind =
  | 'official_api'
  | 'release_feed'
  | 'github_releases'
  | 'package_registry'
  | 'research_metadata'
  | 'rss_atom'
  | 'public_website'
  | 'configured_connector'
  | 'recorded_fixture';

export type SourceAuthority = 'official' | 'primary' | 'secondary' | 'aggregator' | 'unknown';

export type ChangeKind =
  | 'new_release'
  | 'deprecation'
  | 'price_change'
  | 'api_change'
  | 'security_vulnerability'
  | 'research_finding'
  | 'new_capability'
  | 'deadline'
  | 'assumption_impact';

export type DevelopmentStatus =
  | 'detected'
  | 'under_review'
  | 'informational'
  | 'attention_raised'
  | 'research_proposed'
  | 'model_eval_proposed'
  | 'security_review_proposed'
  | 'product_evolution_proposed'
  | 'opportunity_proposed'
  | 'dismissed'
  | 'stale';

export type RecommendedAction =
  | 'inform'
  | 'raise_attention'
  | 'start_research'
  | 'run_model_evaluation'
  | 'security_review'
  | 'product_evolution'
  | 'strategic_opportunity'
  | 'none';

export type WatchInterest = {
  id: string;
  title: string;
  kind: WatchTopicKind;
  keywords: string[];
  /** Derived from org goals/dependencies — still needs confirmation for costly monitors. */
  suggested: boolean;
  enabled: boolean;
  /** Costly semantic monitoring off unless confirmed. */
  semanticMonitoringEnabled: boolean;
  confirmedCostlyAt?: string;
  relatedObjectiveIds: string[];
  relatedCapabilityIds: string[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
};

export type ExternalSource = {
  id: string;
  title: string;
  kind: SourceKind;
  authority: SourceAuthority;
  url?: string;
  /** Structured identity for deterministic compare (package name, model id, CVE feed, etc.). */
  structuredKey?: string;
  watchInterestIds: string[];
  frequencyMinutes: number;
  rateLimitPerHour: number;
  enabled: boolean;
  requiresAuth: boolean;
  lastFetchedAt?: string;
  lastError?: string;
  notes?: string;
};

export type ExternalObservation = {
  id: string;
  sourceId: string;
  sourceUrl?: string;
  observedAt: string;
  changeKind: ChangeKind;
  title: string;
  summary: string;
  /** Deterministic fingerprint of structured payload when available. */
  contentFingerprint: string;
  structured?: Record<string, string | number | boolean>;
  authority: SourceAuthority;
};

export type ExternalDevelopment = {
  id: string;
  fingerprint: string;
  title: string;
  changeKind: ChangeKind;
  summary: string;
  watchInterestIds: string[];
  sourceIds: string[];
  sourceUrls: string[];
  firstDetectedAt: string;
  lastVerifiedAt: string;
  affectedEntities: Array<{ kind: string; id: string; title?: string }>;
  relevanceScore: number;
  relevanceReasons: string[];
  /** Popular ≠ relevant. */
  popularityOnly: boolean;
  status: DevelopmentStatus;
  recommendedAction: RecommendedAction;
  investigationNote?: string;
  linkedAttentionId?: string;
  linkedResearchCampaignId?: string;
  linkedProductProposalId?: string;
  linkedOpportunityId?: string;
  history: Array<{ at: string; event: string; note?: string }>;
};

export type MonitoringPolicy = {
  scheduledMonitoringEnabled: boolean;
  defaultFrequencyMinutes: number;
  inferenceBudgetUsdPerDay: number;
  networkRequestsPerHour: number;
  /** Expensive semantic monitoring default off. */
  semanticMonitoringDefault: false;
  /** No external change auto-authorises software/org modification. */
  autoApplyForbidden: true;
  requireConfirmationForCostlyWatches: true;
};

export type ExternalWorldStore = {
  schema: typeof EXTERNAL_WORLD_SCHEMA;
  schemaVersion: number;
  policy: MonitoringPolicy;
  interests: WatchInterest[];
  sources: ExternalSource[];
  developments: ExternalDevelopment[];
  /** Recent raw observations (bounded). */
  observations: ExternalObservation[];
  updatedAt: string;
};
