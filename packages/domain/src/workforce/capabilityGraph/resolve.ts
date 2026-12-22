import { assessSkillCompatibility, capabilitiesForProvider } from '../skillRuntime.js';
import { capabilityDefinition, mergeCapabilityCatalog } from './catalog.js';
import type {
  AcquisitionProposal,
  CapEmployeeView,
  CapEvidence,
  CapabilityDefinition,
  CapabilityGraphInput,
  CapabilityId,
  CapabilityResolution,
  CapModelView,
  CapProviderRef,
  CapRequirement,
  CapResolutionStatus,
  CapSkillView,
  CapVerificationView,
  RequirementSetResolution,
} from './types.js';

const STATUS_RANK: Record<CapResolutionStatus, number> = {
  available_verified: 0,
  available_unverified: 1,
  partially_compatible: 2,
  temporarily_unavailable: 3,
  permission_denied: 4,
  unsupported: 5,
  missing: 6,
  unknown: 7,
};

export function betterStatus(a: CapResolutionStatus, b: CapResolutionStatus): CapResolutionStatus {
  return STATUS_RANK[a] <= STATUS_RANK[b] ? a : b;
}

function isSatisfied(status: CapResolutionStatus): boolean {
  return status === 'available_verified' || status === 'available_unverified' || status === 'partially_compatible';
}

function skillProvides(skill: CapSkillView, def: CapabilityDefinition): boolean {
  const hay = `${skill.id} ${skill.title}`.toLowerCase();
  return (def.skillHints ?? []).some((hint) => hay.includes(hint.toLowerCase()));
}

function modelProvides(model: CapModelView, def: CapabilityDefinition): boolean {
  if (model.availability === 'retired' || model.availability === 'deprecated') return false;
  const needs = def.modelNeeds ?? [];
  if (!needs.length) return def.id === 'model_inference' && model.availability !== 'temporarily_unavailable';
  const caps = (model.capabilities ?? []).map((item) => item.toLowerCase());
  const name = `${model.id} ${model.displayName}`.toLowerCase();
  return needs.some((need) => caps.includes(need.toLowerCase()) || name.includes(need.toLowerCase()));
}

function runtimeSupports(providerId: string | undefined, def: CapabilityDefinition): CapResolutionStatus | null {
  if (!def.runtimeNeeds?.length) return null;
  if (!providerId) return 'missing';
  const runtime = capabilitiesForProvider(providerId);
  let worst: CapResolutionStatus = 'available_unverified';
  for (const need of def.runtimeNeeds) {
    const value = runtime.capabilities[need];
    if (value === true) continue;
    if (value === false) return runtime.known ? 'unsupported' : 'unknown';
    worst = 'unknown';
  }
  return worst;
}

function toolAvailable(toolId: string, input: CapabilityGraphInput): CapResolutionStatus {
  if (toolId === 'jev') return input.jevConfigured ? 'available_unverified' : 'missing';
  if (toolId === 'soe') return input.soeAvailable !== false ? 'available_unverified' : 'missing';
  if (toolId === 'git' || toolId === 'copilot_engineer' || toolId === 'node_test' || toolId === 'shell' || toolId === 'filesystem') {
    const eng = input.employees.find((item) => item.status === 'active' && (item.preferredProviderId === 'copilot' || item.preferredProviderId === 'claude_code' || item.preferredProviderId === 'codex'));
    if (!eng) return 'missing';
    const runtime = capabilitiesForProvider(eng.preferredProviderId ?? 'copilot');
    if (toolId === 'shell' || toolId === 'git' || toolId === 'node_test' || toolId === 'copilot_engineer') {
      return runtime.capabilities.shell === true ? 'available_unverified' : runtime.capabilities.shell === false ? 'unsupported' : 'unknown';
    }
    return runtime.capabilities.filesystem_read === true ? 'available_unverified' : 'missing';
  }
  if (toolId === 'http' || toolId === 'mcp') {
    const eng = input.employees.find((item) => item.status === 'active' && item.preferredProviderId);
    if (!eng?.preferredProviderId) return 'missing';
    const runtime = capabilitiesForProvider(eng.preferredProviderId);
    const key = toolId === 'mcp' ? 'mcp_tools' : 'network';
    const value = runtime.capabilities[key];
    if (value === true) return 'available_unverified';
    if (value === false) return 'unsupported';
    return 'unknown';
  }
  if (toolId === 'markdown' || toolId === 'settings') return 'available_unverified';
  return 'unknown';
}

function verificationFor(employeeId: string, def: CapabilityDefinition, verifications: readonly CapVerificationView[]): CapVerificationView | undefined {
  const chips = new Set((def.verificationChips ?? def.employeeChips ?? []).map((item) => item.toLowerCase()));
  if (!chips.size) return undefined;
  return verifications
    .filter((item) => item.employeeId === employeeId && item.outcome === 'passed')
    .find((item) => item.requiredCapabilities.some((cap) => chips.has(cap.toLowerCase())));
}

function employeeClaim(employee: CapEmployeeView, def: CapabilityDefinition): boolean {
  const chips = new Set((employee.allowedCapabilities ?? []).map((item) => item.toLowerCase()));
  return (def.employeeChips ?? []).some((chip) => chips.has(chip.toLowerCase()));
}

function authorityOk(employee: CapEmployeeView, def: CapabilityDefinition): boolean {
  const needs = def.authorityNeeds ?? [];
  if (!needs.length) return true;
  const held = new Set(employee.standingAuthority ?? []);
  return needs.every((need) => held.has(need) || held.has('manage_organization'));
}

/** Resolve one capability against the live workforce. Position/skill titles alone never yield verified. */
export function resolveCapability(capabilityId: CapabilityId, input: CapabilityGraphInput, visiting = new Set<string>()): CapabilityResolution {
  const catalog = mergeCapabilityCatalog(input.customCapabilities ?? []);
  const def = capabilityDefinition(capabilityId, catalog) ?? {
    id: capabilityId,
    title: capabilityId,
    summary: 'Custom or unknown capability.',
    tags: [],
  };
  if (visiting.has(capabilityId)) {
    return {
      capabilityId,
      title: def.title,
      status: 'unknown',
      providers: [],
      evidence: [],
      blockers: [`Dependency cycle involving ${capabilityId}.`],
      reasons: ['A cycle was detected while resolving dependencies.'],
    };
  }
  visiting.add(capabilityId);

  const providers: CapProviderRef[] = [];
  const evidence: CapEvidence[] = [];
  const blockers: string[] = [];
  const reasons: string[] = [];
  /** Best status from a direct provider of THIS capability (not merely a dependency). */
  let provided: CapResolutionStatus | null = null;
  let denied = false;
  let depsOk = true;

  const offer = (next: CapResolutionStatus) => {
    provided = provided ? betterStatus(provided, next) : next;
  };

  for (const dep of def.dependsOn ?? []) {
    const child = resolveCapability(dep, input, visiting);
    if (!isSatisfied(child.status)) {
      depsOk = false;
      blockers.push(...child.blockers.length ? child.blockers : [`Missing dependency: ${child.title}.`]);
      reasons.push(`Depends on ${child.title}: ${child.status.replaceAll('_', ' ')}.`);
    } else {
      evidence.push(...child.evidence.slice(0, 2));
    }
  }

  for (const employee of input.employees.filter((item) => item.status === 'active')) {
    if (!authorityOk(employee, def)) {
      if (employeeClaim(employee, def) || (def.authorityNeeds?.length && !(employee.standingAuthority?.length))) {
        blockers.push(`${employee.name ?? employee.title} lacks authority for ${def.title}.`);
        denied = true;
        reasons.push(`${employee.name ?? employee.title} is blocked by permissions.`);
      }
      continue;
    }
    const verified = verificationFor(employee.id, def, input.verifications);
    const claims = employeeClaim(employee, def);
    const runtime = runtimeSupports(employee.preferredProviderId, def);
    if (verified) {
      providers.push({ kind: 'employee', id: employee.id, title: employee.name ?? employee.title });
      providers.push({ kind: 'check', id: verified.checkId, title: verified.taskId });
      evidence.push({ kind: 'capability_check', ref: verified.runId, note: `${verified.checkId} passed`, at: verified.at, verified: true });
      offer('available_verified');
      reasons.push(`${employee.name ?? employee.title} passed ${verified.checkId}.`);
      continue;
    }
    if (claims) {
      providers.push({ kind: 'employee', id: employee.id, title: employee.name ?? employee.title });
      evidence.push({ kind: 'employee_chip', ref: employee.id, note: `allowedCapabilities claims ${(def.employeeChips ?? []).join(', ')}` });
      if (runtime === 'unsupported') {
        offer('unsupported');
        blockers.push(`${employee.preferredProviderId ?? 'runtime'} cannot provide the runtime ${def.title} needs.`);
        reasons.push(`${employee.name ?? employee.title} has the chip, but the runtime is incompatible.`);
      } else if (runtime === 'unknown') {
        offer('unknown');
        reasons.push(`${employee.name ?? employee.title} has the chip; runtime support is unknown.`);
      } else {
        offer('available_unverified');
        reasons.push(`${employee.name ?? employee.title} has the chip, but no operational test has verified ${def.title}.`);
      }
    } else if (
      runtime === 'available_unverified'
      && def.runtimeNeeds?.length
      && !def.employeeChips?.length
      && !def.skillHints?.length
      && def.id !== 'model_inference'
      && !(def.modelNeeds?.length)
    ) {
      providers.push({ kind: 'employee', id: employee.id, title: employee.name ?? employee.title });
      offer('available_unverified');
      reasons.push(`${employee.name ?? employee.title}'s runtime can host ${def.title}, unverified.`);
    }
  }

  for (const skill of input.skills.filter((item) => item.enabled !== false && item.status !== 'retired')) {
    if (!skillProvides(skill, def)) continue;
    providers.push({ kind: 'skill', id: skill.id, title: skill.title });
    if (!skill.assignedTo.length) {
      reasons.push(`Skill ${skill.title} could provide ${def.title} but is not assigned to anyone.`);
      blockers.push(`Skill ${skill.id} is installed but unassigned.`);
      continue;
    }
    for (const assignee of skill.assignedTo) {
      const employee = input.employees.find((item) => item.id === assignee.id);
      const providerId = employee?.preferredProviderId ?? 'unknown';
      const compat = assessSkillCompatibility({ id: skill.id, title: skill.title, scriptPaths: skill.scriptPaths, description: skill.title }, providerId);
      evidence.push({ kind: 'skill', ref: `${skill.id}@${skill.version ?? 'default'}`, note: compat.summary });
      if (compat.status === 'compatible') offer('available_unverified');
      else if (compat.status === 'limited') offer('partially_compatible');
      else if (compat.status === 'incompatible') {
        offer('unsupported');
        blockers.push(`${skill.title} is incompatible with ${providerId}.`);
      } else offer('unknown');
      reasons.push(`Skill ${skill.title} → ${assignee.title ?? assignee.id}: ${compat.summary}`);
    }
  }

  let modelAvailable = false;
  let modelUnavailable = false;
  for (const model of input.models) {
    if (!(def.id === 'model_inference' || modelProvides(model, def))) continue;
    providers.push({ kind: 'model', id: model.id, title: model.displayName });
    if (model.availability === 'temporarily_unavailable') {
      modelUnavailable = true;
      blockers.push(`Model ${model.displayName} is temporarily unavailable.`);
      reasons.push(`${model.displayName} matches but is temporarily unavailable.`);
    } else if (model.availability === 'retired' || model.availability === 'deprecated') {
      reasons.push(`${model.displayName} is ${model.availability}.`);
    } else {
      modelAvailable = true;
      offer('available_unverified');
      reasons.push(`Model ${model.displayName} is available.`);
    }
  }
  if ((def.id === 'model_inference' || (def.modelNeeds?.length ?? 0) > 0) && modelUnavailable && !modelAvailable) {
    offer('temporarily_unavailable');
  }

  for (const toolId of def.toolProviders ?? []) {
    const toolStatus = toolAvailable(toolId, input);
    providers.push({ kind: 'tool', id: toolId, title: toolId });
    if (toolStatus === 'missing') {
      blockers.push(`Tool ${toolId} is not available in the current environment.`);
      reasons.push(`Tool ${toolId} is missing.`);
    } else if (!def.employeeChips?.length) {
      // Pure tool/runtime capabilities may be offered by the tool itself.
      offer(toolStatus);
      reasons.push(`Tool ${toolId}: ${toolStatus.replaceAll('_', ' ')}.`);
    } else {
      reasons.push(`Tool ${toolId}: ${toolStatus.replaceAll('_', ' ')} (supporting only; an employee claim or verification is still required).`);
    }
  }

  if (def.id === 'model_inference' && !input.models.length) {
    const withProvider = input.employees.filter((item) => item.status === 'active' && item.preferredProviderId && item.preferredProviderId !== 'mock');
    if (withProvider.length) {
      offer('available_unverified');
      reasons.push('Employees have preferred providers; model registry has no entries yet.');
      for (const employee of withProvider.slice(0, 3)) providers.push({ kind: 'provider', id: employee.preferredProviderId!, title: employee.preferredProviderId });
    }
  }

  let status: CapResolutionStatus;
  if (!depsOk) status = 'missing';
  else if (provided && isSatisfied(provided)) status = provided;
  else if (provided === 'temporarily_unavailable') status = 'temporarily_unavailable';
  else if (denied && !provided) status = 'permission_denied';
  else if (provided) status = provided;
  else status = 'missing';

  if (status === 'missing' && !reasons.length) reasons.push(`No employee, skill, model or tool currently provides ${def.title}.`);

  visiting.delete(capabilityId);
  const preferredPath = providers.filter((item) => item.kind === 'employee' || item.kind === 'tool' || item.kind === 'skill').slice(0, 4);
  return {
    capabilityId,
    title: def.title,
    status,
    providers,
    evidence,
    blockers: [...new Set(blockers)],
    reasons,
    ...(preferredPath.length ? { preferredPath } : {}),
  };
}

export function resolveRequirementSet(requirements: readonly CapRequirement[], input: CapabilityGraphInput): RequirementSetResolution {
  const items = requirements.map((item) => resolveCapability(item.capabilityId, input));
  const byId = new Map(items.map((item) => [item.capabilityId, item]));
  const blocking: CapabilityResolution[] = [];
  const optionalGaps: CapabilityResolution[] = [];
  const explanation: string[] = [];

  const mandatory = requirements.filter((item) => item.role === 'mandatory' && !item.groupId);
  for (const req of mandatory) {
    const resolved = byId.get(req.capabilityId)!;
    if (!isSatisfied(resolved.status)) {
      blocking.push(resolved);
      explanation.push(`Missing mandatory capability: ${resolved.title} (${resolved.status.replaceAll('_', ' ')}).`);
    } else {
      explanation.push(`${resolved.title}: ${resolved.status.replaceAll('_', ' ')}.`);
    }
  }

  const groups = new Map<string, CapRequirement[]>();
  for (const req of requirements.filter((item) => item.groupId)) {
    const list = groups.get(req.groupId!) ?? [];
    list.push(req);
    groups.set(req.groupId!, list);
  }
  for (const [groupId, members] of groups) {
    const resolved = members.map((item) => byId.get(item.capabilityId)!);
    const ok = resolved.some((item) => isSatisfied(item.status));
    if (!ok) {
      blocking.push(...resolved);
      explanation.push(`Alternative group ${groupId} has no usable option (${resolved.map((item) => item.title).join(' / ')}).`);
    } else {
      const chosen = resolved.find((item) => isSatisfied(item.status))!;
      explanation.push(`Alternative group ${groupId} satisfied by ${chosen.title}.`);
    }
  }

  for (const req of requirements.filter((item) => item.role === 'optional')) {
    const resolved = byId.get(req.capabilityId)!;
    if (!isSatisfied(resolved.status)) optionalGaps.push(resolved);
  }

  return {
    requirements: [...requirements],
    items,
    ready: blocking.length === 0,
    blocking,
    optionalGaps,
    explanation,
  };
}

export function proposeAcquisition(resolution: CapabilityResolution, input: CapabilityGraphInput): AcquisitionProposal[] {
  if (isSatisfied(resolution.status) && resolution.status !== 'partially_compatible') return [];
  const catalog = mergeCapabilityCatalog(input.customCapabilities ?? []);
  const def = capabilityDefinition(resolution.capabilityId, catalog);
  const proposals: AcquisitionProposal[] = [];
  let seq = 0;
  const id = () => `acq-${resolution.capabilityId}-${++seq}`;

  const skilled = input.skills.filter((skill) => def && skillProvides(skill, def) && skill.assignedTo.length === 0);
  for (const skill of skilled.slice(0, 2)) {
    proposals.push({
      id: id(),
      kind: 'assign_skill',
      capabilityId: resolution.capabilityId,
      title: `Assign skill ${skill.title}`,
      summary: `${skill.title} is installed and can provide ${resolution.title}, but nobody has it yet.`,
      preferReuse: true,
      costRank: 1,
      skillQuery: skill.id,
    });
  }

  const candidates = input.employees.filter((item) => item.status === 'active' && item.openAssignmentCount === 0);
  const withChip = candidates.filter((item) => def && employeeClaim(item, def));
  for (const employee of withChip.slice(0, 2)) {
    proposals.push({
      id: id(),
      kind: 'reassign_employee',
      capabilityId: resolution.capabilityId,
      title: `Use ${employee.name ?? employee.title}`,
      summary: `${employee.name ?? employee.title} already claims this capability and has no open assignments.`,
      preferReuse: true,
      costRank: 2,
      employeeId: employee.id,
    });
  }

  if (resolution.status === 'temporarily_unavailable' || resolution.blockers.some((item) => /model/i.test(item))) {
    const alt = input.models.find((item) => item.availability !== 'temporarily_unavailable' && item.availability !== 'retired');
    if (alt) {
      proposals.push({
        id: id(),
        kind: 'change_model',
        capabilityId: resolution.capabilityId,
        title: `Switch to ${alt.displayName}`,
        summary: `${alt.displayName} is available as a substitute model.`,
        preferReuse: true,
        costRank: 3,
        modelId: alt.id,
      });
    }
  }

  if (def?.toolProviders?.length) {
    for (const toolId of def.toolProviders) {
      if (toolAvailable(toolId, input) === 'missing') {
        proposals.push({
          id: id(),
          kind: toolId === 'jev' ? 'configure_provider' : 'enable_tool',
          capabilityId: resolution.capabilityId,
          title: toolId === 'jev' ? 'Configure the JEV Decision Service' : `Enable tool ${toolId}`,
          summary: `Tool ${toolId} is required for ${resolution.title} and is not available.`,
          preferReuse: true,
          costRank: 4,
          providerId: toolId,
        });
      }
    }
  }

  if (def?.authorityNeeds?.length) {
    proposals.push({
      id: id(),
      kind: 'request_authorisation',
      capabilityId: resolution.capabilityId,
      title: 'Request human authorisation',
      summary: `Standing authority ${def.authorityNeeds.join(', ')} is required. MCC will not expand permissions without approval.`,
      preferReuse: false,
      costRank: 5,
      authorityAction: def.authorityNeeds[0],
    });
  }

  if (def?.skillHints?.length) {
    proposals.push({
      id: id(),
      kind: 'install_skill',
      capabilityId: resolution.capabilityId,
      title: 'Find a community skill',
      summary: `Search the Skills Marketplace for “${def.skillHints[0]}” and install only after you approve.`,
      preferReuse: false,
      costRank: 6,
      skillQuery: def.skillHints[0],
    });
  }

  if (resolution.capabilityId === 'knowledge_curation' || resolution.capabilityId === 'scientific_citation') {
    proposals.push({
      id: id(),
      kind: 'supply_knowledge',
      capabilityId: resolution.capabilityId,
      title: 'Supply missing knowledge',
      summary: 'Add or refresh Context Seeds / wiki sources, then re-check integrity.',
      preferReuse: true,
      costRank: 4,
    });
  }

  proposals.push({
    id: id(),
    kind: 'develop_feature',
    capabilityId: resolution.capabilityId,
    title: 'Propose an MCC product improvement',
    summary: `If no existing capability can provide ${resolution.title}, raise a Product Evolution proposal. Nothing installs or purchases itself.`,
    preferReuse: false,
    costRank: 9,
    productEvolutionTitle: `Capability: ${resolution.title}`,
  });

  return proposals.sort((a, b) => a.costRank - b.costRank || a.title.localeCompare(b.title));
}
