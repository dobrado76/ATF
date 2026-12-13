import type { AgentRelevance } from './relevance.js';
export type { AgentRelevance } from './relevance.js';

/** Wiki scope lives on the employee. An empty project list grants no project pages. */

export type KnowledgeScope = {
  organization: boolean;
  projectIds: string[];
  restricted: boolean;
};

export type KnowledgePrincipal = {
  id: string;
  kind: 'root' | 'employee';
  organization: boolean;
  projectIds: string[];
  restricted: boolean;
  assignmentSourceIds: string[];
};

export type ScopedResource = {
  scope: 'organization' | 'project' | 'restricted';
  projectIds: string[];
  /** Workforce / agent relevance. 'ignore' marks a page or folder as human-only (excluded from employees). */
  agentRelevance?: AgentRelevance;
};

export function principalFromEmployee(
  id: string,
  scope: Partial<KnowledgeScope> | undefined,
  assignmentSourceIds: readonly string[],
): KnowledgePrincipal {
  return {
    id,
    kind: 'employee',
    organization: scope?.organization === true,
    projectIds: Array.isArray(scope?.projectIds) ? scope.projectIds.filter((item) => typeof item === 'string') : [],
    restricted: scope?.restricted === true,
    assignmentSourceIds: [...assignmentSourceIds],
  };
}

/** The approving human. This is an explicit role, not an empty allow-list. */
export function rootPrincipal(id = 'approving-human'): KnowledgePrincipal {
  return {
    id,
    kind: 'root',
    organization: true,
    projectIds: [],
    restricted: true,
    assignmentSourceIds: [],
  };
}

export function canReadScoped(principal: KnowledgePrincipal, resource: ScopedResource): boolean {
  if (principal.kind === 'root') return true;
  if (resource.agentRelevance === 'ignore') return false;
  if (resource.scope === 'restricted') {
    if (!principal.restricted) return false;
    if (resource.projectIds.length > 0 && !resource.projectIds.some((id) => principal.projectIds.includes(id))) return false;
    return true;
  }
  if (resource.scope === 'project') {
    if (resource.projectIds.length === 0) return false;
    return resource.projectIds.some((id) => principal.projectIds.includes(id));
  }
  return principal.organization === true;
}

export function canReadSource(principal: KnowledgePrincipal, source: ScopedResource & { id: string }): boolean {
  if (principal.kind !== 'root' && !principal.assignmentSourceIds.includes(source.id)) return false;
  return canReadScoped(principal, source);
}
