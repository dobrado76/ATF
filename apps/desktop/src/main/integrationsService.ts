import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  authorizeToolCall,
  buildContextPackage,
  createIntegrationId,
  createProposalId,
  invokeRegisteredWorkflow,
  parseWorkflowResult,
  readIndex,
  rebuildIndex,
  recordAudit,
  type AuditEvent,
  type ContextScope,
  type ExternalActionAuditInput,
  type IntegrationKind,
  type IntegrationPermission,
  type RegisteredIntegration,
  type ToolName,
} from '@mmg/domain';
import { serializeCanonicalJson } from '@mmg/schemas';
import type {
  AuditEventDto,
  ContextPackageDto,
  IntegrationDto,
} from '../shared/contracts.js';
import { libraryService } from './libraryService.js';
import {
  applyGenericIntegrationProposal,
  applySummary,
  applyRelationships,
  assetDirOf,
} from './proposalApply.js';

function integrationsPath(): string {
  return path.join(app.getPath('userData'), 'integrations.json');
}

function auditPath(): string {
  return path.join(app.getPath('userData'), 'integration-audit.json');
}

function proposalsPath(): string {
  return path.join(app.getPath('userData'), 'integration-proposals.json');
}

function exportDir(): string {
  return path.join(app.getPath('userData'), 'context-exports');
}

const DEFAULT_PERMISSIONS: IntegrationPermission[] = [
  'read_context',
  'return_proposal',
  'export_package',
  'import_result',
];

export function listIntegrations(): IntegrationDto[] {
  const file = integrationsPath();
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8')) as IntegrationDto[];
}

function persistIntegrations(rows: RegisteredIntegration[]): void {
  fs.mkdirSync(path.dirname(integrationsPath()), { recursive: true });
  fs.writeFileSync(integrationsPath(), serializeCanonicalJson(rows), 'utf8');
}

export function listAudit(): AuditEventDto[] {
  const file = auditPath();
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8')) as AuditEventDto[];
}

function persistAudit(events: AuditEvent[]): void {
  fs.writeFileSync(auditPath(), serializeCanonicalJson(events), 'utf8');
}

function appendAudit(partial: Omit<AuditEvent, 'id' | 'at'>): void {
  persistAudit(recordAudit(listAudit() as AuditEvent[], partial));
}

function redactExternalErrorSummary(summary: string | undefined): string | undefined {
  if (!summary) return undefined;
  const redacted = summary
    .replace(/bearer\s+[^\s,;]+/gi, 'Bearer [redacted]')
    .replace(
      /\b(authorization|api[-_ ]?key|token|secret|password)\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;}]+)/gi,
      '$1=[redacted]',
    )
    .replace(/\b(post\s*body|request\s*body|payload)\s*[:=].*$/gi, '$1=[redacted]')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 240);
  return redacted || undefined;
}

/** Append only structured, bounded and redacted external-operation audit data. */
export function appendExternalActionAudit(input: ExternalActionAuditInput): void {
  const safeErrorSummary = redactExternalErrorSummary(input.safeErrorSummary);
  appendAudit({
    ...(input.integrationId ? { integrationId: input.integrationId } : {}),
    action: input.action,
    ok: input.status === 'succeeded',
    detail:
      safeErrorSummary ??
      `${input.provider} external action ${input.status}`,
    provider: input.provider,
    operationId: input.operationId,
    sourceRecordId: input.sourceRecordId,
    sourceRevision: input.sourceRevision,
    destinationKey: input.destinationKey,
    permission: input.permission,
    status: input.status,
    ...(safeErrorSummary ? { safeErrorSummary } : {}),
  });
}

export function saveIntegration(
  input: Partial<IntegrationDto> & { name: string; kind: string },
): IntegrationDto {
  const all = listIntegrations() as RegisteredIntegration[];
  const now = new Date().toISOString();
  const existing = input.id ? all.find((i) => i.id === input.id) : undefined;
  const row: RegisteredIntegration = {
    id: existing?.id ?? createIntegrationId(),
    name: input.name,
    kind: input.kind as IntegrationKind,
    enabled: input.enabled ?? existing?.enabled ?? true,
    endpointUrl: input.endpointUrl ?? existing?.endpointUrl,
    permissions: (input.permissions as IntegrationPermission[] | undefined) ??
      existing?.permissions ??
      DEFAULT_PERMISSIONS,
    securityReviewAccepted:
      input.securityReviewAccepted ?? existing?.securityReviewAccepted ?? false,
    notes: input.notes ?? existing?.notes,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  if (row.kind === 'hermes' && !row.securityReviewAccepted) {
    row.enabled = false;
  }
  const next = existing
    ? all.map((i) => (i.id === existing.id ? row : i))
    : [...all, row];
  persistIntegrations(next);
  appendAudit({
    integrationId: row.id,
    action: 'integration.save',
    ok: true,
    detail: `Saved ${row.name} (${row.kind})`,
  });
  return row;
}

export function deleteIntegration(id: string): void {
  const next = (listIntegrations() as RegisteredIntegration[]).filter((i) => i.id !== id);
  persistIntegrations(next);
  appendAudit({
    integrationId: id,
    action: 'integration.delete',
    ok: true,
    detail: `Deleted integration ${id}`,
  });
}

export function authorize(input: {
  integrationId: string;
  tool: string;
}): { ok: true } | { ok: false; code: string; message: string } {
  const result = authorizeToolCall(listIntegrations() as RegisteredIntegration[], {
    integrationId: input.integrationId,
    tool: input.tool as ToolName,
  });
  if (!result.ok) {
    appendAudit({
      integrationId: input.integrationId,
      action: `tool.${input.tool}`,
      ok: false,
      detail: result.message,
    });
    return result;
  }
  appendAudit({
    integrationId: input.integrationId,
    action: `tool.${input.tool}`,
    ok: true,
    detail: 'authorized',
  });
  return { ok: true };
}

export function exportContext(input: {
  integrationId: string;
  scope: ContextScope;
  focusId?: string;
}): { ok: true; package: ContextPackageDto } | { ok: false; message: string } {
  const auth = authorize({ integrationId: input.integrationId, tool: 'export_context' });
  if (!auth.ok) return { ok: false, message: auth.message };

  try {
    const root = libraryService.assertOpen();
    const index = readIndex(root) ?? rebuildIndex(root);
    const pkg = buildContextPackage({
      libraryRoot: root,
      index,
      scope: input.scope,
      focusId: input.focusId,
      includeRecords: true,
    });
    fs.mkdirSync(exportDir(), { recursive: true });
    const file = path.join(exportDir(), `${input.integrationId}-${Date.now()}.json`);
    fs.writeFileSync(file, serializeCanonicalJson(pkg), 'utf8');
    appendAudit({
      integrationId: input.integrationId,
      action: 'export_context',
      ok: true,
      detail: file,
    });
    return { ok: true, package: pkg };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    appendAudit({
      integrationId: input.integrationId,
      action: 'export_context',
      ok: false,
      detail: message,
    });
    return { ok: false, message };
  }
}

export function importResult(input: {
  integrationId: string;
  raw: unknown;
}): { ok: true; proposalId: string } | { ok: false; message: string } {
  const auth = authorize({ integrationId: input.integrationId, tool: 'import_result' });
  if (!auth.ok) return { ok: false, message: auth.message };

  const parsed = parseWorkflowResult(input.raw);
  if (!parsed.ok) {
    appendAudit({
      integrationId: input.integrationId,
      action: 'import_result',
      ok: false,
      detail: parsed.message,
    });
    return { ok: false, message: parsed.message };
  }

  const proposalId = createProposalId();
  const file = proposalsPath();
  const existing = fs.existsSync(file)
    ? (JSON.parse(fs.readFileSync(file, 'utf8')) as unknown[])
    : [];
  const row = {
    id: proposalId,
    integrationId: input.integrationId,
    status: 'pending',
    createdAt: new Date().toISOString(),
    ...parsed.value,
  };
  fs.writeFileSync(file, serializeCanonicalJson([row, ...existing].slice(0, 200)), 'utf8');
  appendAudit({
    integrationId: input.integrationId,
    action: 'import_result',
    ok: true,
    detail: `Proposal ${proposalId} (${parsed.value.kind})`,
  });
  return { ok: true, proposalId };
}

export async function invokeIntegration(input: {
  integrationId: string;
  payload: Record<string, unknown>;
}): Promise<{ ok: true; body: unknown } | { ok: false; message: string }> {
  const integrations = listIntegrations() as RegisteredIntegration[];
  const integration = integrations.find((i) => i.id === input.integrationId);
  if (!integration) {
    appendAudit({
      integrationId: input.integrationId,
      action: 'invoke',
      ok: false,
      detail: 'unregistered',
    });
    return { ok: false, message: 'Integration not registered' };
  }

  const auth = authorizeToolCall(integrations, {
    integrationId: input.integrationId,
    tool: 'submit_proposal',
  });
  if (!auth.ok) {
    appendAudit({
      integrationId: input.integrationId,
      action: 'invoke',
      ok: false,
      detail: auth.message,
    });
    return { ok: false, message: auth.message };
  }

  const result = await invokeRegisteredWorkflow({
    integration,
    payload: input.payload,
  });
  if (!result.ok) {
    appendAudit({
      integrationId: input.integrationId,
      action: 'invoke',
      ok: false,
      detail: result.message,
    });
    // Core isolation: failure only recorded here
    return { ok: false, message: result.message };
  }

  appendAudit({
    integrationId: input.integrationId,
    action: 'invoke',
    ok: true,
    detail: `HTTP ${result.status}`,
  });

  // If body looks like a workflow result, store as proposal automatically
  const parsed = parseWorkflowResult(result.body);
  if (parsed.ok) {
    importResult({ integrationId: input.integrationId, raw: result.body });
  }

  return { ok: true, body: result.body };
}

interface StoredIntegrationProposal {
  id: string;
  integrationId: string;
  status: string;
  createdAt: string;
  title: string;
  kind: string;
  payload: Record<string, unknown>;
}

export function listIntegrationProposals(): StoredIntegrationProposal[] {
  const file = proposalsPath();
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8')) as StoredIntegrationProposal[];
}

export function setIntegrationProposalStatus(id: string, status: 'approved' | 'rejected'): void {
  const all = listIntegrationProposals();
  const next = all.map((p) => (p.id === id ? { ...p, status } : p));
  fs.writeFileSync(proposalsPath(), serializeCanonicalJson(next), 'utf8');
}

/**
 * Apply an integration-returned proposal to canonical records. Mirrors AI apply:
 * summaries → summary.md; relationships → relationship entities. Everything is
 * validated + atomically written through the library service (never bypassed).
 */
export function applyIntegrationProposal(id: string): { ok: boolean; message: string; created?: string[] } {
  const all = listIntegrationProposals();
  const idx = all.findIndex((p) => p.id === id);
  if (idx < 0) return { ok: false, message: `Proposal not found: ${id}` };
  const proposal = all[idx]!;
  if (proposal.status !== 'approved') {
    return {
      ok: false,
      message: `Proposal ${id} must be approved before it can be applied.`,
    };
  }
  const payload = proposal.payload ?? {};
  const provenance = `integration:${proposal.integrationId}`;
  const entityId = typeof payload.entityId === 'string' ? payload.entityId : undefined;

  let outcome: { ok: boolean; message: string; created?: string[] };
  if (proposal.kind === 'campaign' || proposal.kind === 'promotion') {
    outcome = applyGenericIntegrationProposal({
      proposalId: proposal.id,
      integrationId: proposal.integrationId,
      title: proposal.title,
      kind: proposal.kind,
      payload,
    });
  } else if (typeof payload.summary === 'string' && entityId) {
    outcome = applySummary(entityId, payload.summary, provenance);
  } else if (Array.isArray(payload.relationships)) {
    outcome = applyRelationships(entityId, payload.relationships, entityId ? assetDirOf(entityId) : undefined);
  } else {
    outcome = {
      ok: false,
      message: `Proposal kind '${proposal.kind}' has no auto-apply mapping. Review manually.`,
    };
  }

  if (outcome.ok) {
    all[idx] = { ...proposal, status: 'applied' };
    fs.writeFileSync(proposalsPath(), serializeCanonicalJson(all), 'utf8');
    appendAudit({
      integrationId: proposal.integrationId,
      action: 'apply_proposal',
      ok: true,
      detail: outcome.message,
    });
  } else {
    appendAudit({
      integrationId: proposal.integrationId,
      action: 'apply_proposal',
      ok: false,
      detail: outcome.message,
    });
  }
  return outcome;
}
