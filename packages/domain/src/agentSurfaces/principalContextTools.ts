/**
 * Agent-surface tools for Principal Context Vaults (Iteration 46, Part G).
 * All tools use preparation / read-only verbs only and enforce backend
 * permissions BEFORE any text is returned to an agent.
 */

import type {
  ContextPreviewResult,
  EvidenceBasis,
  PrincipalNote,
  PrincipalSearchResultItem,
  PrincipalUpdateProposal,
  PrincipalVaultMetadata,
  ReviewQueueItem,
} from '../principalContext/index.js';

export type PrincipalContextToolSpec = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export type PrincipalContextToolView = {
  getStatus: () => {
    vaults: PrincipalVaultMetadata[];
    activeVaultId: string | null;
  };
  searchContext: (args: {
    query?: string;
    category?: string;
    basis?: EvidenceBasis;
    tag?: string;
    limit?: number;
  }) => { results: PrincipalSearchResultItem[]; deniedCount: number };
  readNote: (args: { pathOrDocId: string }) => {
    ok: boolean;
    note?: Pick<
      PrincipalNote,
      'docId' | 'relativePath' | 'frontmatter' | 'sensitivity' | 'body' | 'links' | 'backlinks' | 'updatedAt'
    >;
    reason?: string;
  };
  prepareContextBrief: (args: {
    taskObjective: string;
    categoryFilter?: string[];
    requiredBasis?: EvidenceBasis[];
    maxNotes?: number;
    maxTokens?: number;
    includeSensitiveIfRelevant?: boolean;
    currentExplicitInstruction?: string;
  }) => ContextPreviewResult | { ok: false; message: string };
  listReviewQueue: () => { items: ReviewQueueItem[]; count: number };
  proposeUpdate: (args: {
    kind: PrincipalUpdateProposal['kind'];
    targetPath?: string;
    proposedTitle: string;
    proposedContent: string;
    rationale: string;
  }) => { ok: boolean; proposal?: PrincipalUpdateProposal; message?: string };
};

export type PrincipalContextToolResult = {
  ok: boolean;
  tool: string;
  data?: unknown;
  error?: string;
};

export const PRINCIPAL_CONTEXT_READ_TOOLS: PrincipalContextToolSpec[] = [
  {
    name: 'getPrincipalContextStatus',
    description:
      'Inspect installed Principal Context Vault status (version, document count, review queue size, owner). Does not leak private note bodies.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'preparePrincipalContextBrief',
    description:
      'Selectively retrieve task-relevant, permission-filtered Principal Context excerpts for the current objective. Abstains on routine technical/support tasks and preserves epistemic basis & Organisational Context Seed authority.',
    inputSchema: {
      type: 'object',
      properties: {
        taskObjective: { type: 'string', description: 'The task or advisory question requiring principal context.' },
        categoryFilter: { type: 'array', items: { type: 'string' }, description: 'Optional category allowlist.' },
        requiredBasis: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional evidence basis filter (e.g. explicit-statement, recurring-observation).',
        },
        maxNotes: { type: 'number', description: 'Maximum notes to retrieve (1–8, default 4).' },
        maxTokens: { type: 'number', description: 'Token budget for excerpts (default 1200).' },
        includeSensitiveIfRelevant: {
          type: 'boolean',
          description: 'Request sensitive lived-experience notes only if explicitly relevant and authorised.',
        },
        currentExplicitInstruction: {
          type: 'string',
          description: 'Current explicit principal instruction to check for temporal conflicts against older notes.',
        },
      },
      required: ['taskObjective'],
    },
  },
  {
    name: 'searchPrincipalContext',
    description:
      'Search authorised Principal Context notes by query, category, evidence basis, or tag. Backend permissions are enforced before snippet extraction.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        category: { type: 'string' },
        basis: { type: 'string' },
        tag: { type: 'string' },
        limit: { type: 'number' },
      },
    },
  },
  {
    name: 'readPrincipalContextNote',
    description:
      'Read a single authorised Principal Context note by relativePath or docId, preserving YAML frontmatter, epistemic basis, and review state.',
    inputSchema: {
      type: 'object',
      properties: {
        pathOrDocId: { type: 'string', description: 'Relative path (e.g. 04-Collaboration-and-Judgment/Collaboration-Contract.md) or docId.' },
      },
      required: ['pathOrDocId'],
    },
  },
  {
    name: 'listPrincipalReviewQueue',
    description: 'List Principal Context notes awaiting owner review or confirmation.',
    inputSchema: { type: 'object', properties: {} },
  },
];

export const PRINCIPAL_CONTEXT_WRITE_TOOLS: PrincipalContextToolSpec[] = [
  {
    name: 'proposePrincipalContextUpdate',
    description:
      'Propose a clarification, correction, new note, cross-reference, or superseding statement for the Principal Context Vault. Always enters pending-owner-review; never directly edits canonical personal notes.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['new-note', 'clarification', 'correction', 'cross-reference', 'superseding-statement', 'example'],
        },
        targetPath: { type: 'string', description: 'Relative path of an existing note when clarifying or correcting.' },
        proposedTitle: { type: 'string' },
        proposedContent: { type: 'string' },
        rationale: { type: 'string' },
      },
      required: ['kind', 'proposedTitle', 'proposedContent', 'rationale'],
    },
  },
];

export const PRINCIPAL_CONTEXT_TOOL_NAMES = [
  ...PRINCIPAL_CONTEXT_READ_TOOLS.map((t) => t.name),
  ...PRINCIPAL_CONTEXT_WRITE_TOOLS.map((t) => t.name),
] as const;

export const PRINCIPAL_CONTEXT_LOOP_SYSTEM = [
  'Principal Context Governance Rules:',
  '- Principal Context informs collaboration with the principal; Organisational Context Seeds, live permissions, policies, current explicit user instructions, source code, and tests remain authoritative.',
  '- Never treat interpretive-synthesis, mixed notes, or assistant-authored metaphors as verified psychological facts.',
  '- Do not retrieve personal context for routine coding, compile errors, database migrations, or generic support tickets.',
  '- Never directly overwrite canonical personal notes; use proposePrincipalContextUpdate for owner review.',
].join('\n');

export function executePrincipalContextTool(
  view: PrincipalContextToolView,
  name: string,
  args: Record<string, unknown>,
): PrincipalContextToolResult {
  try {
    switch (name) {
      case 'getPrincipalContextStatus':
        return { ok: true, tool: name, data: view.getStatus() };
      case 'preparePrincipalContextBrief':
        return {
          ok: true,
          tool: name,
          data: view.prepareContextBrief({
            taskObjective: String(args.taskObjective ?? ''),
            categoryFilter: Array.isArray(args.categoryFilter) ? args.categoryFilter.map(String) : undefined,
            requiredBasis: Array.isArray(args.requiredBasis)
              ? (args.requiredBasis.map(String) as EvidenceBasis[])
              : undefined,
            maxNotes: typeof args.maxNotes === 'number' ? args.maxNotes : undefined,
            maxTokens: typeof args.maxTokens === 'number' ? args.maxTokens : undefined,
            includeSensitiveIfRelevant:
              typeof args.includeSensitiveIfRelevant === 'boolean' ? args.includeSensitiveIfRelevant : undefined,
            currentExplicitInstruction:
              typeof args.currentExplicitInstruction === 'string' ? args.currentExplicitInstruction : undefined,
          }),
        };
      case 'searchPrincipalContext':
        return {
          ok: true,
          tool: name,
          data: view.searchContext({
            query: typeof args.query === 'string' ? args.query : undefined,
            category: typeof args.category === 'string' ? args.category : undefined,
            basis: typeof args.basis === 'string' ? (args.basis as EvidenceBasis) : undefined,
            tag: typeof args.tag === 'string' ? args.tag : undefined,
            limit: typeof args.limit === 'number' ? args.limit : undefined,
          }),
        };
      case 'readPrincipalContextNote':
        return {
          ok: true,
          tool: name,
          data: view.readNote({ pathOrDocId: String(args.pathOrDocId ?? '') }),
        };
      case 'listPrincipalReviewQueue':
        return { ok: true, tool: name, data: view.listReviewQueue() };
      case 'proposePrincipalContextUpdate':
        return {
          ok: true,
          tool: name,
          data: view.proposeUpdate({
            kind: (String(args.kind ?? 'clarification') as PrincipalUpdateProposal['kind']),
            targetPath: typeof args.targetPath === 'string' ? args.targetPath : undefined,
            proposedTitle: String(args.proposedTitle ?? ''),
            proposedContent: String(args.proposedContent ?? ''),
            rationale: String(args.rationale ?? ''),
          }),
        };
      default:
        return { ok: false, tool: name, error: `Unknown principal context tool: ${name}` };
    }
  } catch (err) {
    return { ok: false, tool: name, error: err instanceof Error ? err.message : String(err) };
  }
}
