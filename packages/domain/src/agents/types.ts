export type IntegrationPermission =
  | 'read_context'
  | 'return_proposal'
  | 'export_package'
  | 'import_result'
  | 'marketing_transport';

export type IntegrationKind =
  | 'manual'
  | 'anythingllm'
  | 'flowise'
  | 'hermes'
  | 'custom_http';

export type RegisteredIntegration = {
  id: string;
  name: string;
  kind: IntegrationKind;
  enabled: boolean;
  endpointUrl?: string;
  permissions: IntegrationPermission[];
  /** Hermes (and similar) require explicit security acknowledgement. */
  securityReviewAccepted?: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
};

export type AuditEvent = {
  id: string;
  at: string;
  integrationId?: string;
  action: string;
  ok: boolean;
  detail: string;
  provider?: string;
  operationId?: string;
  sourceRecordId?: string;
  sourceRevision?: string;
  destinationKey?: string;
  permission?: IntegrationPermission;
  status?: ExternalActionAuditStatus;
  safeErrorSummary?: string;
};

export type ExternalActionActor =
  | { kind: 'user'; userId?: string }
  | { kind: 'integration'; integrationId: string };

export type ExternalActionName = 'schedule' | 'publish_now' | 'update' | 'cancel' | 'confirm';

export type ExternalSideEffectAuthorization = {
  actor: ExternalActionActor;
  provider: string;
  permission: 'marketing_transport';
  sourcePromotionId: string;
  expectedRevision: string;
  currentRevision: string;
  destinationKey: string;
  action: ExternalActionName;
};

export type ExternalSideEffectAuthorizationResult =
  | { ok: true; actor: ExternalActionActor }
  | {
      ok: false;
      code:
        | 'invalid_contract'
        | 'stale_revision'
        | 'unregistered'
        | 'disabled'
        | 'forbidden';
      message: string;
    };

export type ExternalActionAuditStatus = 'succeeded' | 'failed' | 'indeterminate';

export type ExternalActionAuditInput = {
  integrationId?: string;
  provider: string;
  operationId: string;
  sourceRecordId: string;
  sourceRevision: string;
  destinationKey: string;
  permission: 'marketing_transport';
  action: ExternalActionName;
  status: ExternalActionAuditStatus;
  safeErrorSummary?: string;
};

export type ToolName =
  | 'read_context_package'
  | 'list_entities'
  | 'submit_proposal'
  | 'export_context'
  | 'import_result';

export type ToolCall = {
  tool: ToolName;
  integrationId: string;
  args?: Record<string, unknown>;
};

export type ToolCallResult =
  | { ok: true; data: unknown }
  | { ok: false; code: 'unregistered' | 'disabled' | 'forbidden' | 'invalid' | 'upstream'; message: string };
