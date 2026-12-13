/** Institutional Resilience & Recovery — durable autonomy without silent data loss. */

export const INSTITUTIONAL_RESILIENCE_SCHEMA = 'mcc.institutional-resilience';
export const INSTITUTIONAL_RESILIENCE_SCHEMA_VERSION = 1;

/** Explicit failure domains MCC can detect and recover from. */
export type FailureDomain =
  | 'renderer_crash'
  | 'main_process_crash'
  | 'supervisor_crash'
  | 'database_failure'
  | 'network_disconnection'
  | 'provider_outage'
  | 'model_timeout'
  | 'tool_failure'
  | 'agent_session_loss'
  | 'interrupted_assignment'
  | 'incomplete_filesystem_operation'
  | 'corrupted_retrieval_index'
  | 'invalid_software_update'
  | 'broken_dependency'
  | 'interrupted_deployment';

export type RetryClass =
  | 'safe_retry'
  | 'idempotent_resume'
  | 'reconcile_required'
  | 'human_review_required'
  | 'do_not_retry';

export type IncidentSeverity = 'info' | 'warning' | 'critical';

export type IncidentStatus =
  | 'open'
  | 'recovering'
  | 'recovered'
  | 'needs_human'
  | 'failed'
  | 'dismissed';

export type RecoverableJobKind =
  | 'work_specification'
  | 'assignment'
  | 'index_rebuild'
  | 'context_seed_rebuild'
  | 'deployment'
  | 'backup'
  | 'provider_failover'
  | 'import'
  | 'filesystem_write';

export type RecoverableJobStatus =
  | 'pending'
  | 'in_progress'
  | 'awaiting_review'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type IntegrityFindingKind =
  | 'referential_integrity'
  | 'orphaned_assignment'
  | 'missing_library_resource'
  | 'broken_context_seed_dependency'
  | 'index_corruption'
  | 'invalid_execution_checkpoint'
  | 'incomplete_import'
  | 'unfinished_deployment';

export type BackupComponent =
  | 'library_metadata'
  | 'configuration_manifest'
  | 'context_seed_manifests'
  | 'skill_assignments'
  | 'work_specifications'
  | 'decision_approval_history'
  | 'organisation_chart'
  | 'product_evolution'
  | 'model_intelligence';

/** Disposable caches — rebuild from authoritative sources; never sole copy of knowledge. */
export type DisposableCache =
  | 'entity_index'
  | 'context_seed_index'
  | 'snapshot_cache'
  | 'generated_catalogue';

export type DeploymentGate =
  | 'build_isolation'
  | 'run_tests'
  | 'verify_migrations'
  | 'capture_recoverable_state'
  | 'deploy_via_supervisor'
  | 'health_checks'
  | 'operational_readiness'
  | 'rollback_or_recovery_mode';

export type ResilienceIncident = {
  id: string;
  domain: FailureDomain;
  title: string;
  summary: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  retryClass: RetryClass;
  relatedEntityIds: string[];
  detectedAt: string;
  updatedAt: string;
  recoveredAt?: string;
  diagnostics: string[];
  recoveryActions: string[];
  /** Restart alone does not repair corrupted state. */
  restartInsufficient: boolean;
  history: Array<{ at: string; event: string; note?: string }>;
};

export type RecoverableJob = {
  id: string;
  kind: RecoverableJobKind;
  title: string;
  status: RecoverableJobStatus;
  relatedIncidentIds: string[];
  relatedEntityIds: string[];
  checkpointRef?: string;
  idempotencyKey: string;
  leaseHolder?: string;
  leaseUntil?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
};

export type IntegrityFinding = {
  id: string;
  kind: IntegrityFindingKind;
  title: string;
  detail: string;
  relatedEntityIds: string[];
  /** Prefer repair from authoritative data — never silent delete. */
  suggestedRepair: string;
  silentDeleteForbidden: true;
  detectedAt: string;
  resolvedAt?: string;
};

export type BackupStatusEntry = {
  id: string;
  label: string;
  createdAt: string;
  components: BackupComponent[];
  disposableExcluded: DisposableCache[];
  pathHint?: string;
  consistent: boolean;
  notes: string[];
};

export type DeploymentRecoveryPlan = {
  id: string;
  proposalId?: string;
  gates: Array<{ gate: DeploymentGate; status: 'pending' | 'passed' | 'failed' | 'skipped'; note?: string }>;
  /** Schema changes that cannot safely roll back need an explicit plan. */
  irreversibleMigrationPlan?: string;
  rollbackAvailable: boolean;
  recoveryMode: boolean;
  updatedAt: string;
};

export type ProviderFailoverRecord = {
  id: string;
  fromProviderId: string;
  toProviderId?: string;
  authorised: boolean;
  workPreserved: true;
  skillsPreserved: boolean;
  contextPreserved: boolean;
  capabilityChangeNote: string;
  at: string;
};

export type ResiliencePolicy = {
  /** Fault injection never targets the live user library. */
  faultInjectionLiveForbidden: true;
  /** Restart does not repair corrupted state by itself. */
  restartDoesNotHealCorruption: true;
  /** Silent deletes of inconsistent records are forbidden. */
  silentDeleteForbidden: true;
  /** Disposable caches are not the only copy of institutional knowledge. */
  cachesNotAuthoritative: true;
  autoFailoverRequiresAuthorisation: true;
  maxOpenIncidents: number;
};

export type InstitutionalResilienceStore = {
  schema: typeof INSTITUTIONAL_RESILIENCE_SCHEMA;
  schemaVersion: number;
  policy: ResiliencePolicy;
  incidents: ResilienceIncident[];
  jobs: RecoverableJob[];
  integrityFindings: IntegrityFinding[];
  backups: BackupStatusEntry[];
  deploymentPlans: DeploymentRecoveryPlan[];
  providerFailovers: ProviderFailoverRecord[];
  supervisorSnapshot?: {
    at: string;
    running: boolean;
    supervisorOwned: boolean;
    canRestart: boolean;
    message: string;
  };
  updatedAt: string;
};
