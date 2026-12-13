import { mergeCapabilityCatalog } from './catalog.js';
import { resolveCapability, resolveRequirementSet } from './resolve.js';
import {
  CAPABILITY_GRAPH_SCHEMA,
  CAPABILITY_GRAPH_SCHEMA_VERSION,
  type CapEdge,
  type CapNode,
  type CapabilityGraph,
  type CapabilityGraphInput,
  type CapRequirement,
} from './types.js';

function nodeId(kind: string, id: string): string {
  return `${kind}:${id}`;
}

/** Build a live capability dependency graph from existing workforce, skills, models and verification evidence. */
export function buildCapabilityGraph(input: CapabilityGraphInput, requirements?: CapRequirement[]): CapabilityGraph {
  const catalog = mergeCapabilityCatalog(input.customCapabilities ?? []);
  const nodes: CapNode[] = [];
  const edges: CapEdge[] = [];
  const seen = new Set<string>();

  const addNode = (node: CapNode) => {
    if (seen.has(node.id)) return;
    seen.add(node.id);
    nodes.push(node);
  };
  const addEdge = (from: string, to: string, relation: CapEdge['relation'], note?: string) => {
    const id = `${relation}:${from}->${to}`;
    if (seen.has(id)) return;
    seen.add(id);
    edges.push({ id, from, to, relation, ...(note ? { note } : {}) });
  };

  for (const def of catalog) {
    addNode({ id: nodeId('capability', def.id), kind: 'capability', title: def.title, capabilityId: def.id, summary: def.summary });
    for (const dep of def.dependsOn ?? []) {
      addNode({ id: nodeId('capability', dep), kind: 'capability', title: dep, capabilityId: dep });
      addEdge(nodeId('capability', def.id), nodeId('capability', dep), 'depends_on');
    }
  }

  for (const employee of input.employees) {
    addNode({
      id: nodeId('employee', employee.id),
      kind: 'employee',
      title: employee.name ?? employee.title,
      ref: { kind: 'employee', id: employee.id, title: employee.name ?? employee.title },
      summary: `${employee.title}${employee.openAssignmentCount ? ` · ${employee.openAssignmentCount} open` : ''}`,
    });
    if (employee.positionId) {
      const position = input.positions.find((item) => item.id === employee.positionId);
      if (position) {
        addNode({ id: nodeId('position', position.id), kind: 'position', title: position.title, ref: { kind: 'position', id: position.id, title: position.title } });
        addEdge(nodeId('employee', employee.id), nodeId('position', position.id), 'assigned_to');
      }
    }
    if (employee.preferredProviderId) {
      addNode({ id: nodeId('provider', employee.preferredProviderId), kind: 'provider', title: employee.preferredProviderId, ref: { kind: 'provider', id: employee.preferredProviderId } });
      addEdge(nodeId('employee', employee.id), nodeId('provider', employee.preferredProviderId), 'uses');
    }
    if (employee.preferredModelId) {
      addNode({ id: nodeId('model', employee.preferredModelId), kind: 'model', title: employee.preferredModelId, ref: { kind: 'model', id: employee.preferredModelId } });
      addEdge(nodeId('employee', employee.id), nodeId('model', employee.preferredModelId), 'uses');
    }
  }

  for (const skill of input.skills) {
    addNode({ id: nodeId('skill', skill.id), kind: 'skill', title: skill.title, ref: { kind: 'skill', id: skill.id, title: skill.title } });
    for (const assignee of skill.assignedTo) {
      addEdge(nodeId('skill', skill.id), nodeId(assignee.kind, assignee.id), 'assigned_to');
    }
  }

  for (const model of input.models) {
    addNode({
      id: nodeId('model', model.id),
      kind: 'model',
      title: model.displayName,
      ref: { kind: 'model', id: model.id, title: model.displayName },
      status: model.availability === 'temporarily_unavailable' ? 'temporarily_unavailable' : model.availability === 'retired' ? 'unsupported' : 'available_unverified',
    });
  }

  for (const seed of input.seeds ?? []) {
    addNode({ id: nodeId('seed', seed.id), kind: 'seed', title: seed.title ?? seed.id, ref: { kind: 'seed', id: seed.id, title: seed.title } });
  }

  for (const objective of input.objectives ?? []) {
    addNode({ id: nodeId('objective', objective.id), kind: 'objective', title: objective.title, ref: { kind: 'objective', id: objective.id, title: objective.title } });
  }

  if (input.subject) {
    addNode({
      id: nodeId(input.subject.kind, input.subject.id),
      kind: input.subject.kind,
      title: input.subject.title,
      ref: { kind: input.subject.kind, id: input.subject.id, title: input.subject.title },
    });
  }

  const inventory = catalog.map((def) => {
    const resolved = resolveCapability(def.id, input);
    addNode({
      id: nodeId('capability', def.id),
      kind: 'capability',
      title: def.title,
      capabilityId: def.id,
      status: resolved.status,
      summary: def.summary,
    });
    for (const provider of resolved.providers) {
      addNode({
        id: nodeId(provider.kind, provider.id),
        kind: provider.kind,
        title: provider.title ?? provider.id,
        ref: provider,
      });
      addEdge(nodeId(provider.kind, provider.id), nodeId('capability', def.id), 'provides');
    }
    for (const evidence of resolved.evidence.filter((item) => item.verified)) {
      addEdge(nodeId('check', evidence.ref), nodeId('capability', def.id), 'verified_by', evidence.note);
    }
    return resolved;
  });

  const reqs = requirements ?? input.subject?.requirements ?? [];
  for (const req of reqs) {
    if (input.subject) addEdge(nodeId(input.subject.kind, input.subject.id), nodeId('capability', req.capabilityId), 'requires', req.role);
    if (req.groupId && req.role === 'alternative') {
      const siblings = reqs.filter((item) => item.groupId === req.groupId && item.capabilityId !== req.capabilityId);
      for (const sibling of siblings) {
        addEdge(nodeId('capability', req.capabilityId), nodeId('capability', sibling.capabilityId), 'alternative', req.groupId);
      }
    }
  }

  const subject = reqs.length ? resolveRequirementSet(reqs, input) : undefined;

  return {
    schema: CAPABILITY_GRAPH_SCHEMA,
    schemaVersion: CAPABILITY_GRAPH_SCHEMA_VERSION,
    builtAt: input.now,
    nodes,
    edges,
    capabilities: catalog,
    inventory,
    ...(subject ? { subject } : {}),
  };
}
