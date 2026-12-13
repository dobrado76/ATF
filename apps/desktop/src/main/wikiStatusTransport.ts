/**
 * Wiki status transport shaping for Phone / remote callers.
 * Full vault catalogues stay in-process; list mode strips bodies and heavy dumps
 * so library-access IPC does not timeout on first paint.
 */

export type WikiStatusMode = 'full' | 'list';

export type WikiStatusTransportPage = {
  id: string;
  path: string;
  title: string;
  description: string;
  body?: string;
  markdown?: string;
  hash: string;
  aliases?: string[];
  backlinks?: Array<{ fromTitle: string }>;
  agentRelevance: string;
  explicitAgentRelevance?: string;
  inheritedAgentRelevanceFrom?: string;
  ownerRead?: boolean;
};

export type WikiStatusTransportProposal = {
  id: string;
  status: string;
  summary: string;
  pages: Array<{ relativePath: string; markdown?: string; baseHash?: string; rationale?: string }>;
  snapshots?: unknown[];
  [key: string]: unknown;
};

export type WikiStatusTransport = {
  ok: true;
  vaultPath: string;
  ready: boolean;
  pages: WikiStatusTransportPage[];
  folderRelevance: Record<string, string>;
  proposals: WikiStatusTransportProposal[];
  folders: string[];
  findings: unknown[];
  coverage: unknown;
  discoveryComplete: false;
  mode?: WikiStatusMode;
};

const EMPTY_COVERAGE = {
  interface: { documented: [] as string[], undocumented: [] as string[] },
  discoveryComplete: false as const,
};

/** Normalize explicit mode; remote Phone defaults to list when unset. */
export function resolveWikiStatusMode(
  explicit: WikiStatusMode | undefined,
  remoteCaller: boolean,
): WikiStatusMode {
  if (explicit === 'full' || explicit === 'list') return explicit;
  return remoteCaller ? 'list' : 'full';
}

function listProposal(proposal: WikiStatusTransportProposal): WikiStatusTransportProposal {
  return {
    id: proposal.id,
    status: proposal.status,
    summary: proposal.summary,
    pages: (proposal.pages ?? []).map((page) => ({
      relativePath: page.relativePath,
    })),
    createdAt: typeof proposal.createdAt === 'string' ? proposal.createdAt : undefined,
    assignmentId: typeof proposal.assignmentId === 'string' ? proposal.assignmentId : undefined,
  };
}

/**
 * Project a full in-process status into a transport payload.
 * List mode: metadata pages, pending proposals without markdown/snapshots, no findings/coverage dump.
 */
export function projectWikiStatusForTransport(
  status: WikiStatusTransport,
  mode: WikiStatusMode,
): WikiStatusTransport {
  if (mode === 'full') {
    return { ...status, mode: 'full' };
  }
  return {
    ok: true,
    vaultPath: status.vaultPath,
    ready: status.ready,
    pages: status.pages.map((page) => ({
      id: page.id,
      path: page.path,
      title: page.title,
      description: page.description,
      hash: page.hash,
      agentRelevance: page.agentRelevance,
      ...(page.explicitAgentRelevance ? { explicitAgentRelevance: page.explicitAgentRelevance } : {}),
      ...(page.inheritedAgentRelevanceFrom
        ? { inheritedAgentRelevanceFrom: page.inheritedAgentRelevanceFrom }
        : {}),
      ownerRead: Boolean(page.ownerRead),
    })),
    folderRelevance: status.folderRelevance,
    proposals: status.proposals
      .filter((proposal) => proposal.status === 'pending')
      .map(listProposal),
    folders: status.folders,
    findings: [],
    coverage: EMPTY_COVERAGE,
    discoveryComplete: false,
    mode: 'list',
  };
}

/** Rough byte estimate for regression assertions (JSON string length). */
export function estimateWikiStatusPayloadBytes(status: WikiStatusTransport): number {
  return JSON.stringify(status).length;
}
