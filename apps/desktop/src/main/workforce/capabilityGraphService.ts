import fs from 'node:fs';
import path from 'node:path';
import { readSeedConfig } from '@mmg/domain';
import {
  buildCapabilityGraph,
  contractForTemplate,
  inferCapabilityRequirements,
  listWorkSpecifications,
  proposeAcquisition,
  queryCapabilityPlan,
  readCapabilityOverlay,
  readModelRegistryStore,
  readinessForRequirements,
  resolveCapability,
  strategicObjectives,
  upsertCustomCapability,
  type AcquisitionProposal,
  type CapabilityDefinition,
  type CapabilityGraph,
  type CapabilityGraphInput,
  type CapabilityId,
  type CapRequirement,
  type CapVerificationView,
  type PlanningQueryResult,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { libraryWorkRecords } from './planningService.js';
import { workforceService } from './workforceService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function jevConfigured(): boolean {
  try {
    const { app } = require('electron') as typeof import('electron');
    const file = path.join(app.getPath('userData'), 'jev-settings.json');
    if (!fs.existsSync(file)) return false;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as { apiKeyCiphertext?: string; enabled?: boolean };
    return Boolean(raw.apiKeyCiphertext);
  } catch {
    return false;
  }
}

function readAssignments(root: string): Array<{ skillId: string; version: string; target: string; targetId: string }> {
  const file = path.join(root, 'workforce', 'skills', 'assignments.json');
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { assignments?: Array<{ skillId: string; version: string; target: string; targetId: string }> };
    return Array.isArray(parsed.assignments) ? parsed.assignments : Array.isArray(parsed) ? parsed as Array<{ skillId: string; version: string; target: string; targetId: string }> : [];
  } catch {
    return [];
  }
}

function readSkillTitles(root: string): Map<string, { title: string; scriptPaths?: string[]; status?: string; enabled?: boolean }> {
  const dir = path.join(root, 'workforce', 'skills');
  const map = new Map<string, { title: string; scriptPaths?: string[]; status?: string; enabled?: boolean }>();
  if (!fs.existsSync(dir)) return map;
  for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!name.isDirectory() || name.name.startsWith('.')) continue;
    const recordFile = path.join(dir, name.name, 'record.json');
    if (!fs.existsSync(recordFile)) {
      map.set(name.name, { title: name.name });
      continue;
    }
    try {
      const record = JSON.parse(fs.readFileSync(recordFile, 'utf8')) as { id?: string; title?: string; scriptPaths?: string[]; status?: string; enabled?: boolean };
      map.set(name.name, {
        title: record.title ?? name.name,
        ...(record.scriptPaths ? { scriptPaths: record.scriptPaths } : {}),
        ...(record.status ? { status: record.status } : {}),
        ...(typeof record.enabled === 'boolean' ? { enabled: record.enabled } : {}),
      });
    } catch {
      map.set(name.name, { title: name.name });
    }
  }
  return map;
}

function readVerifications(root: string): CapVerificationView[] {
  const dir = path.join(root, 'workforce', 'capability-runs');
  if (!fs.existsSync(dir)) return [];
  const out: CapVerificationView[] = [];
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.json'))) {
    try {
      const run = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as {
        id: string;
        results: Array<{ employeeId: string; checkId: string; taskId: string; outcome: string; finishedAt: string; templateKey?: string }>;
      };
      for (const result of run.results ?? []) {
        const contract = contractForTemplate(result.templateKey);
        const check = contract.checks.find((item) => item.id === result.checkId);
        out.push({
          employeeId: result.employeeId,
          checkId: result.checkId,
          taskId: result.taskId,
          outcome: result.outcome,
          requiredCapabilities: check?.requiredCapabilities ?? [],
          at: result.finishedAt,
          runId: run.id,
        });
      }
    } catch {
      // Skip malformed runs; inventory still works without them.
    }
  }
  return out;
}

function gatherInput(extra: { requirements?: CapRequirement[]; workSpecId?: string; custom?: CapabilityDefinition[] } = {}): Result<{ input: CapabilityGraphInput; requirements: CapRequirement[] }> {
  const root = openRoot();
  if (!root) return { ok: false, message: 'Open a library first.' };
  const snap = workforceService.snapshot();
  if (!snap.ok) return { ok: false, message: snap.message };
  const desk = snap.desk as {
    snapshot: {
      employees: Array<{
        id: string; title: string; name?: string; status: string; actorKind: string; positionId?: string;
        preferredProviderId?: string; preferredModelId?: string; allowedCapabilities?: string[];
        standingAuthority?: string[]; allowedProjectIds?: string[];
      }>;
      positions: Array<{ id: string; title: string; templateKey?: string; requiredCapabilities?: string[] }>;
      tasks: Array<{ id: string; assignment?: { lifecycle?: string; assigneeEmployeeId?: string } }>;
    };
    workload?: Array<{ employeeId: string; openAssignments: Array<{ id: string }> }>;
  };
  const openByEmployee = new Map((desk.workload ?? []).map((row) => [row.employeeId, row.openAssignments.length]));
  const assignments = readAssignments(root);
  const skillMeta = readSkillTitles(root);
  const skillIds = new Set([...skillMeta.keys(), ...assignments.map((item) => item.skillId)]);
  const skills = [...skillIds].map((id) => {
    const meta = skillMeta.get(id) ?? { title: id };
    const assignedTo = assignments.filter((item) => item.skillId === id).map((item) => {
      if (item.target === 'employee') {
        const employee = desk.snapshot.employees.find((row) => row.id === item.targetId);
        return { kind: 'employee' as const, id: item.targetId, title: employee?.name ?? employee?.title ?? item.targetId };
      }
      if (item.target === 'position') {
        const position = desk.snapshot.positions.find((row) => row.id === item.targetId);
        return { kind: 'position' as const, id: item.targetId, title: position?.title ?? item.targetId };
      }
      return { kind: 'position' as const, id: item.targetId, title: item.targetId };
    });
    const version = assignments.find((item) => item.skillId === id)?.version;
    return { id, ...meta, title: meta.title, ...(version ? { version } : {}), assignedTo };
  });

  const registry = readModelRegistryStore(root);
  const models = registry.entries.map((entry) => {
    const published = Object.keys(entry.evidenceProfiles?.published ?? {});
    const pricing = entry.manualPricingOverride ?? entry.pricing;
    const cost = typeof pricing?.inputPerMillion === 'number' ? pricing.inputPerMillion / 1000 : undefined;
    return {
      id: entry.id,
      displayName: entry.displayName,
      availability: entry.availability,
      ...(published.length ? { capabilities: published } : {}),
      ...(typeof cost === 'number' ? { estimatedCostPer1k: cost } : {}),
    };
  });

  const records = libraryWorkRecords();
  const campaigns = records.filter((item) => item.entityType === 'campaign');
  const objectives = strategicObjectives({ campaigns, goalGraph: [] }).map((item) => ({
    id: item.id,
    title: item.title,
    projectIds: campaigns.filter((row) => row.id === item.id && row.projectId).map((row) => row.projectId!),
  }));

  let seeds: Array<{ id: string; title?: string }> = [];
  try {
    const config = readSeedConfig(root);
    seeds = (config.seeds ?? []).map((seed) => ({ id: seed.id, title: seed.title }));
  } catch {
    seeds = [];
  }

  const overlay = readCapabilityOverlay(root);
  let requirements = extra.requirements ?? [];
  let subject: CapabilityGraphInput['subject'];
  if (extra.workSpecId) {
    const spec = listWorkSpecifications(root).find((item) => item.id === extra.workSpecId);
    if (!spec) return { ok: false, message: 'Work specification not found.' };
    requirements = spec.capabilityRequirements?.length
      ? spec.capabilityRequirements
      : inferCapabilityRequirements({ workKind: spec.workKind, request: spec.request });
    subject = { kind: 'work_spec', id: spec.id, title: spec.title, workKind: spec.workKind, requirements };
  }

  const input: CapabilityGraphInput = {
    now: new Date().toISOString(),
    employees: desk.snapshot.employees.map((item) => ({
      id: item.id,
      title: item.title,
      ...(item.name ? { name: item.name } : {}),
      status: item.status,
      actorKind: item.actorKind,
      ...(item.positionId ? { positionId: item.positionId } : {}),
      templateKey: desk.snapshot.positions.find((row) => row.id === item.positionId)?.templateKey,
      ...(item.preferredProviderId ? { preferredProviderId: item.preferredProviderId } : {}),
      ...(item.preferredModelId ? { preferredModelId: item.preferredModelId } : {}),
      ...(item.allowedCapabilities ? { allowedCapabilities: item.allowedCapabilities } : {}),
      ...(item.standingAuthority ? { standingAuthority: item.standingAuthority } : {}),
      ...(item.allowedProjectIds ? { allowedProjectIds: item.allowedProjectIds } : {}),
      openAssignmentCount: openByEmployee.get(item.id)
        ?? desk.snapshot.tasks.filter((task) => task.assignment?.assigneeEmployeeId === item.id && task.assignment.lifecycle && !['completed', 'canceled', 'failed'].includes(task.assignment.lifecycle)).length,
    })),
    positions: desk.snapshot.positions.map((item) => ({
      id: item.id,
      title: item.title,
      ...(item.templateKey ? { templateKey: item.templateKey } : {}),
      ...(item.requiredCapabilities ? { requiredCapabilities: item.requiredCapabilities } : {}),
    })),
    skills,
    models,
    verifications: readVerifications(root),
    seeds,
    objectives,
    jevConfigured: jevConfigured(),
    soeAvailable: true,
    customCapabilities: extra.custom ?? overlay.customCapabilities,
    ...(subject ? { subject } : {}),
  };
  return { ok: true, input, requirements };
}

export const capabilityGraphService = {
  /** Live CapabilityGraphInput for other projections (passports / mission readiness). */
  getInput(extra: { requirements?: CapRequirement[]; workSpecId?: string } = {}): Result<{
    input: CapabilityGraphInput;
    requirements: CapRequirement[];
  }> {
    return gatherInput(extra);
  },

  inventory(): Result<{ graph: CapabilityGraph; message: string }> {
    const gathered = gatherInput();
    if (!gathered.ok) return gathered;
    const graph = buildCapabilityGraph(gathered.input);
    return { ok: true, graph, message: `${graph.inventory.length} capabilities assessed against the current workforce.` };
  },

  readiness(input: { workSpecId?: string; workKind?: string; request?: string; requirements?: CapRequirement[] } = {}): Result<{
    graph: CapabilityGraph;
    plan: PlanningQueryResult;
    requirements: CapRequirement[];
    message: string;
  }> {
    const requirements = input.requirements
      ?? (input.workKind || input.request
        ? inferCapabilityRequirements({ workKind: input.workKind ?? 'general', request: input.request ?? '' })
        : undefined);
    const gathered = gatherInput({ requirements, workSpecId: input.workSpecId });
    if (!gathered.ok) return gathered;
    const reqs = gathered.requirements.length ? gathered.requirements : requirements ?? [];
    if (!reqs.length) return { ok: false, message: 'Provide a work specification, a request, or an explicit requirement list.' };
    const result = readinessForRequirements(gathered.input, reqs);
    return {
      ok: true,
      graph: result.graph,
      plan: result.plan,
      requirements: reqs,
      message: result.plan.ready
        ? `Ready. Cheapest path: ${result.plan.cheapestPath?.employeeTitle ?? 'available staff'}.`
        : `Not ready. ${result.plan.missing.map((item) => item.title).join(', ') || 'No covering employee'}.`,
    };
  },

  resolve(capabilityId: string): Result<{ resolution: ReturnType<typeof resolveCapability>; acquisition: AcquisitionProposal[]; message: string }> {
    const gathered = gatherInput();
    if (!gathered.ok) return gathered;
    const resolution = resolveCapability(capabilityId as CapabilityId, gathered.input);
    const acquisition = proposeAcquisition(resolution, gathered.input);
    return { ok: true, resolution, acquisition, message: `${resolution.title}: ${resolution.status.replaceAll('_', ' ')}.` };
  },

  plan(input: { workSpecId?: string; requirements?: CapRequirement[] } = {}): Result<{ plan: PlanningQueryResult; message: string }> {
    const gathered = gatherInput({ workSpecId: input.workSpecId, requirements: input.requirements });
    if (!gathered.ok) return gathered;
    const reqs = gathered.requirements.length ? gathered.requirements : input.requirements ?? [];
    if (!reqs.length) return { ok: false, message: 'Nothing to plan against.' };
    const plan = queryCapabilityPlan(gathered.input, reqs);
    return { ok: true, plan, message: plan.ready ? 'A feasible execution path exists.' : 'No feasible path with current staffing and tools.' };
  },

  upsertCapability(definition: CapabilityDefinition): Result<{ overlay: ReturnType<typeof readCapabilityOverlay>; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    if (!definition.id?.trim() || !definition.title?.trim()) return { ok: false, message: 'A capability needs an id and a title.' };
    const overlay = upsertCustomCapability(root, { ...definition, id: definition.id.trim(), title: definition.title.trim(), summary: definition.summary ?? '', tags: definition.tags ?? [] });
    return { ok: true, overlay, message: `Saved capability ${definition.id}. The next inventory rebuild includes it.` };
  },
};
