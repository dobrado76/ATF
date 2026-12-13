import { isValidEntityId } from '@mmg/schemas';
import { publishingProviders, type PublishingProviderAction } from '../marketing/publishingProvider.js';
export { authorize as authorizeWorkforceAction, HIGH_IMPACT as WORKFORCE_HIGH_IMPACT } from '../workforce/index.js';
import type {
  AuditEvent,
  ExternalSideEffectAuthorization,
  ExternalSideEffectAuthorizationResult,
  IntegrationPermission,
  RegisteredIntegration,
  ToolCall,
  ToolCallResult,
  ToolName,
} from './types.js';

const TOOL_PERMISSIONS: Record<ToolName, IntegrationPermission> = {
  read_context_package: 'read_context',
  list_entities: 'read_context',
  submit_proposal: 'return_proposal',
  export_context: 'export_package',
  import_result: 'import_result',
};

export function createIntegrationId(): string {
  return `int_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createAuditId(): string {
  return `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function assertHermesAllowed(integration: RegisteredIntegration): void {
  if (integration.kind === 'hermes' && !integration.securityReviewAccepted) {
    throw new Error('Hermes delegation requires explicit security review acceptance');
  }
}

/**
 * Tool gateway: only registered, enabled integrations with matching permissions.
 * No undeclared filesystem/shell tools exist.
 */
export function authorizeToolCall(
  integrations: RegisteredIntegration[],
  call: ToolCall,
): ToolCallResult | { ok: true; integration: RegisteredIntegration } {
  const integration = integrations.find((i) => i.id === call.integrationId);
  if (!integration) {
    return {
      ok: false,
      code: 'unregistered',
      message: `Integration not registered: ${call.integrationId}`,
    };
  }
  if (!integration.enabled) {
    return {
      ok: false,
      code: 'disabled',
      message: `Integration disabled: ${integration.name}`,
    };
  }
  try {
    assertHermesAllowed(integration);
  } catch (err) {
    return {
      ok: false,
      code: 'forbidden',
      message: err instanceof Error ? err.message : String(err),
    };
  }
  const needed = TOOL_PERMISSIONS[call.tool];
  if (!needed) {
    return {
      ok: false,
      code: 'forbidden',
      message: `Undeclared or unsupported tool: ${String(call.tool)}`,
    };
  }
  if (!integration.permissions.includes(needed)) {
    return {
      ok: false,
      code: 'forbidden',
      message: `Permission denied for tool ${call.tool}`,
    };
  }
  return { ok: true, integration };
}

const EXTERNAL_ACTIONS = new Set(['schedule', 'publish_now', 'update', 'cancel', 'confirm']);

/**
 * Pure authorization for a declared external mutation. Local proposal approval is
 * deliberately absent from this contract and can never satisfy it.
 */
export function authorizeExternalSideEffect(
  integrations: RegisteredIntegration[],
  contract: ExternalSideEffectAuthorization,
): ExternalSideEffectAuthorizationResult {
  if (
    !contract ||
    typeof contract !== 'object' ||
    typeof contract.provider !== 'string' ||
    !contract.provider.trim() ||
    contract.permission !== 'marketing_transport' ||
    typeof contract.sourcePromotionId !== 'string' ||
    !isValidEntityId(contract.sourcePromotionId, 'PROMO') ||
    typeof contract.expectedRevision !== 'string' ||
    !contract.expectedRevision ||
    typeof contract.currentRevision !== 'string' ||
    !contract.currentRevision ||
    typeof contract.destinationKey !== 'string' ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(contract.destinationKey) ||
    !EXTERNAL_ACTIONS.has(contract.action) ||
    !contract.actor ||
    typeof contract.actor !== 'object'
  ) {
    return {
      ok: false,
      code: 'invalid_contract',
      message: 'External action authorization contract is incomplete or invalid',
    };
  }
  if (contract.expectedRevision !== contract.currentRevision) {
    return {
      ok: false,
      code: 'stale_revision',
      message: 'Canonical Promotion revision changed before external authorization',
    };
  }
  const providerAction = publishingProviders.assertAction(
    contract.provider,
    contract.action as PublishingProviderAction,
  );
  if (!providerAction.ok) {
    return { ok: false, code: 'forbidden', message: providerAction.message };
  }
  if (contract.actor.kind === 'user') {
    return { ok: true, actor: contract.actor };
  }
  if (
    contract.actor.kind !== 'integration' ||
    typeof contract.actor.integrationId !== 'string' ||
    !contract.actor.integrationId
  ) {
    return {
      ok: false,
      code: 'forbidden',
      message: 'Proposal approval is not external-action authorization',
    };
  }
  const integrationId = contract.actor.integrationId;
  const integration = integrations.find(
    (candidate) => candidate.id === integrationId,
  );
  if (!integration) {
    return {
      ok: false,
      code: 'unregistered',
      message: `Integration not registered: ${integrationId}`,
    };
  }
  if (!integration.enabled) {
    return {
      ok: false,
      code: 'disabled',
      message: `Integration disabled: ${integration.name}`,
    };
  }
  try {
    assertHermesAllowed(integration);
  } catch (error) {
    return {
      ok: false,
      code: 'forbidden',
      message: error instanceof Error ? error.message : String(error),
    };
  }
  if (!integration.permissions.includes('marketing_transport')) {
    return {
      ok: false,
      code: 'forbidden',
      message: 'Integration lacks marketing_transport permission',
    };
  }
  return { ok: true, actor: contract.actor };
}

export function recordAudit(
  events: AuditEvent[],
  event: Omit<AuditEvent, 'id' | 'at'> & { id?: string; at?: string },
): AuditEvent[] {
  const full: AuditEvent = {
    ...event,
    id: event.id ?? createAuditId(),
    at: event.at ?? new Date().toISOString(),
  };
  return [full, ...events].slice(0, 500);
}

export type ImportedWorkflowResult = {
  title: string;
  kind: string;
  payload: Record<string, unknown>;
};

/**
 * Validate inbound workflow JSON before storing as a proposal.
 */
export function parseWorkflowResult(raw: unknown):
  | { ok: true; value: ImportedWorkflowResult }
  | { ok: false; message: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, message: 'Result must be a JSON object' };
  }
  const body = raw as Record<string, unknown>;
  if (typeof body.title !== 'string' || body.title.length < 1) {
    return { ok: false, message: 'Result requires title' };
  }
  if (typeof body.kind !== 'string' || body.kind.length < 1) {
    return { ok: false, message: 'Result requires kind' };
  }
  const payload =
    body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
      ? (body.payload as Record<string, unknown>)
      : body;
  return {
    ok: true,
    value: { title: body.title, kind: body.kind, payload },
  };
}
