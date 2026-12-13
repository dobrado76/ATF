import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { writeAtomic } from '../wiki/paths.js';
import { defaultPasdEscalationPolicy } from './escalationPolicy.js';
import { resolveOrganisationalEscalationRecipient } from './escalationRouting.js';
import {
  PASD_ESCALATION_POLICY_SCHEMA,
  PASD_ESCALATION_SCHEMA,
  PASD_ESCALATION_SCHEMA_VERSION,
  type PasdActorContext,
  type PasdEscalationKind,
  type PasdEscalationPackage,
  type PasdEscalationPolicy,
  type PasdEscalationStore,
  type PasdInstanceContext,
} from './escalationTypes.js';
import { evaluatePasdPrivileges } from './escalationPolicy.js';
import type { WorkRosterEntry } from '../workforce/workEngine/types.js';

export function pasdEscalationRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'pasd-escalations');
}

function storePath(libraryRoot: string): string {
  return path.join(pasdEscalationRoot(libraryRoot), 'registry.json');
}

function policyPath(libraryRoot: string): string {
  return path.join(pasdEscalationRoot(libraryRoot), 'policy.json');
}

export function emptyPasdEscalationStore(now = new Date().toISOString()): PasdEscalationStore {
  return {
    schema: PASD_ESCALATION_SCHEMA,
    schemaVersion: PASD_ESCALATION_SCHEMA_VERSION,
    updatedAt: now,
    items: [],
  };
}

export function readPasdEscalationPolicy(libraryRoot: string, now = new Date().toISOString()): PasdEscalationPolicy {
  const file = policyPath(libraryRoot);
  if (!fs.existsSync(file)) return defaultPasdEscalationPolicy(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as PasdEscalationPolicy;
    if (parsed.schema !== PASD_ESCALATION_POLICY_SCHEMA) return defaultPasdEscalationPolicy(now);
    return {
      ...defaultPasdEscalationPolicy(now),
      ...parsed,
      schemaVersion: PASD_ESCALATION_SCHEMA_VERSION,
      escalationRoleKeys: parsed.escalationRoleKeys?.length ? parsed.escalationRoleKeys : ['chief_of_staff', 'cto'],
      grantedActorIds: parsed.grantedActorIds ?? [],
    };
  } catch {
    return defaultPasdEscalationPolicy(now);
  }
}

export function writePasdEscalationPolicy(libraryRoot: string, policy: PasdEscalationPolicy): void {
  fs.mkdirSync(pasdEscalationRoot(libraryRoot), { recursive: true });
  writeAtomic(policyPath(libraryRoot), Buffer.from(`${JSON.stringify(policy, null, 2)}\n`, 'utf8'));
}

export function readPasdEscalationStore(libraryRoot: string, now = new Date().toISOString()): PasdEscalationStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyPasdEscalationStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as PasdEscalationStore;
    if (parsed.schema !== PASD_ESCALATION_SCHEMA || !Array.isArray(parsed.items)) {
      return emptyPasdEscalationStore(now);
    }
    return { ...parsed, schemaVersion: PASD_ESCALATION_SCHEMA_VERSION, items: parsed.items };
  } catch {
    return emptyPasdEscalationStore(now);
  }
}

export function writePasdEscalationStore(libraryRoot: string, store: PasdEscalationStore): void {
  fs.mkdirSync(pasdEscalationRoot(libraryRoot), { recursive: true });
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(store, null, 2)}\n`, 'utf8'));
}

export type SubmitPasdEscalationInput = {
  libraryRoot: string;
  kind: PasdEscalationKind;
  instance: PasdInstanceContext;
  actor: PasdActorContext;
  roster: readonly WorkRosterEntry[];
  summary: string;
  expectedBehaviour?: string;
  actualBehaviour?: string;
  userImpact?: string;
  proposedImprovement?: string;
  originalQuestion?: string;
  conversationExcerpt?: string;
  epistemicStatus?: string;
  documentationGap?: boolean;
  appVersion?: string;
  serverVersion?: string;
  route?: string;
  moduleId?: string;
  pasdDocumentVersionHint?: string;
  documentHash?: string;
  screenshotRefs?: string[];
  now?: string;
};

export function submitPasdEscalation(input: SubmitPasdEscalationInput):
  | { ok: true; item: PasdEscalationPackage; privileges: ReturnType<typeof evaluatePasdPrivileges> }
  | { ok: false; message: string; privileges: ReturnType<typeof evaluatePasdPrivileges> } {
  const now = input.now ?? new Date().toISOString();
  const policy = readPasdEscalationPolicy(input.libraryRoot, now);
  /** Library policy is authoritative for remote escalation allowance; client cannot self-grant. */
  const effectiveInstance: PasdInstanceContext = {
    ...input.instance,
    developmentEscalationAllowed: policy.developmentEscalationAllowed,
  };
  const privileges = evaluatePasdPrivileges({ instance: effectiveInstance, actor: input.actor, policy });

  if (input.kind === 'feedback') {
    if (!privileges.canReportIssue) {
      return { ok: false, message: 'Feedback reporting is unavailable.', privileges };
    }
  } else if (!privileges.canEscalateOrg) {
    return {
      ok: false,
      message: `Organisational escalation denied. ${privileges.reasons.join(' ')}`,
      privileges,
    };
  }

  const summary = input.summary.trim();
  if (!summary) return { ok: false, message: 'Summary is required.', privileges };

  const recipient = input.kind === 'escalation'
    ? resolveOrganisationalEscalationRecipient({ roster: input.roster, policy })
    : {
      resolution: 'admin_review' as const,
      honesty: 'Ordinary feedback enters the review queue — it does not command an organisational agent.',
    };

  const item: PasdEscalationPackage = {
    id: `PASD-ESC-${randomUUID().slice(0, 8)}`,
    kind: input.kind,
    status: recipient.resolution === 'role' && input.kind === 'escalation' ? 'assigned' : 'queued',
    createdAt: now,
    updatedAt: now,
    reporterActorId: input.actor.actorId,
    reporterLabel: input.actor.actorLabel,
    summary,
    expectedBehaviour: input.expectedBehaviour?.trim() || undefined,
    actualBehaviour: input.actualBehaviour?.trim() || undefined,
    userImpact: input.userImpact?.trim() || undefined,
    proposedImprovement: input.proposedImprovement?.trim() || undefined,
    originalQuestion: input.originalQuestion?.trim() || undefined,
    conversationExcerpt: input.conversationExcerpt?.slice(0, 4000) || undefined,
    epistemicStatus: input.epistemicStatus,
    documentationGap: input.documentationGap === true,
    appVersion: input.appVersion,
    serverVersion: input.serverVersion,
    route: input.route,
    moduleId: input.moduleId,
    pasdDocumentVersionHint: input.pasdDocumentVersionHint,
    documentHash: input.documentHash,
    screenshotRefs: input.screenshotRefs?.slice(0, 12),
    instanceId: effectiveInstance.instanceId,
    instanceLocation: effectiveInstance.location,
    remoteInstanceId: effectiveInstance.remoteInstanceId,
    recipient,
    assignedEmployeeId: recipient.employeeId,
  };

  const store = readPasdEscalationStore(input.libraryRoot, now);
  store.items = [item, ...store.items].slice(0, 500);
  store.updatedAt = now;
  writePasdEscalationStore(input.libraryRoot, store);
  return { ok: true, item, privileges };
}

export function listPasdEscalations(libraryRoot: string, limit = 50): PasdEscalationPackage[] {
  return readPasdEscalationStore(libraryRoot).items.slice(0, limit);
}
