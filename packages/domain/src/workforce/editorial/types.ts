import type { ReviewContentType, ReviewExecutionMode, SourceAnchor } from '../reviewBoard/index.js';

/**
 * Editorial Revision Loop.
 *
 * Connects the Virtual Audience Review Board to an Editorial workflow:
 *   Draft → Audience Review Board → Chief Editor revision brief → Writer revision → Re-review → Owner publication hand-off.
 *
 * Ownership boundaries:
 * - Review Board owns review records (`workforce/review-board/registry.json`).
 * - Editorial loop owns revision cycles, briefs and hand-offs (`workforce/editorial/registry.json`).
 * - Work Engine owns execution and state transitions.
 * - HITL owns outbound publication approval. Panel feedback and Chief Editor readiness NEVER approve or trigger publication.
 * - Graphic Designer is out of panel review scope for v1 (position exists; visual review is a follow-up).
 */

export const EDITORIAL_SCHEMA = 'mcc.editorial-loop';
export const EDITORIAL_SCHEMA_VERSION = 1;
export const DEFAULT_MAX_REVISION_ROUNDS = 3;

export const CHIEF_EDITOR_ROLE = 'chief_editor';
export const WRITER_ROLE = 'content_writer';
export const GRAPHIC_DESIGNER_ROLE = 'graphic_designer';
export const VISUAL_REVIEW_SCOPE_V1 = 'deferred_v1' as const;

export type EditorialCycleStatus =
  | 'draft'
  | 'in_review'
  | 'awaiting_revision'
  | 'ready_for_owner_review'
  | 'failed'
  | 'canceled';

export type EditorialDraftVersion = {
  /** 0 = initial draft, 1 = after round 1 revision, etc. */
  round: number;
  versionHash: string;
  text: string;
  authoredBy: string;
  createdAt: string;
  revisionSummary?: string;
  basedOnBriefId?: string;
};

export type EditorialDirective = {
  id: string;
  priority: number;
  severity: 'minor' | 'moderate' | 'major';
  instruction: string;
  rationale: string;
  anchors: SourceAnchor[];
  criterion?: string;
  targetAudienceInvolved: boolean;
};

export type EditorialPolarisingFlag = {
  findingId: string;
  kind: 'polarising' | 'contradiction' | 'audience_difference';
  summary: string;
  hatIds: string[];
  criterion?: string;
  guidance: string;
};

export type ChiefEditorDecision = 'revise' | 'ready_for_owner_review';

/**
 * One concrete revision brief from the Chief Editor to the Writer.
 * The Chief Editor never rewrites the draft directly.
 */
export type ChiefEditorBrief = {
  id: string;
  round: number;
  reviewId: string;
  sourceVersionHash: string;
  createdAt: string;
  editorEmployeeId?: string;
  reviewMode: ReviewExecutionMode;
  reviewModeLabel: string;
  /** True only when a live model panel actually ran; false for offline mock or missing analyst. */
  livePanelRan: boolean;
  /** Explicit notice when no live panel ran, so downstream steps never mistake mock output for live model feedback. */
  panelNotice: string;
  summary: string;
  directives: EditorialDirective[];
  polarisingFlags: EditorialPolarisingFlag[];
  preserve: string[];
  decision: ChiefEditorDecision;
  decisionReason: string;
  /** Structural invariant: Chief Editor brief step never rewrites draft prose directly. */
  rewroteDraftDirectly: false;
};

export type EditorialRoundRecord = {
  round: number;
  /** Exact version hash reviewed by the Audience Review Board in this round. */
  reviewedVersionHash: string;
  reviewId?: string;
  reviewMode: ReviewExecutionMode;
  reviewModeLabel: string;
  livePanelRan: boolean;
  panelNotice: string;
  brief?: ChiefEditorBrief;
  /** New version hash produced by the Writer after applying `brief`, when revised. */
  revisedVersionHash?: string;
  revisionSummary?: string;
  addressedDirectives?: string[];
  completedAt: string;
};

/**
 * Owner hand-off record. Marks editorial readiness only — NEVER approves or triggers publication.
 */
export type OwnerPublicationHandoff = {
  id: string;
  cycleId: string;
  title: string;
  finalVersionHash: string;
  finalRound: number;
  finalReviewId?: string;
  handedOffAt: string;
  handedOffBy: string;
  livePanelRan: boolean;
  panelNotice: string;
  readinessSummary: string;
  openPolarisingFlags: EditorialPolarisingFlag[];
  remainingOpenDirectives: EditorialDirective[];
  reachedRoundCap: boolean;
  /** Strictly false: neither the Review Board nor the Chief Editor can approve outbound publication. */
  publicationApproved: false;
  /** Outbound publication always requires an explicit human HITL approval bound to `finalVersionHash`. */
  requiresHitlApproval: true;
  nextAction: 'owner_hitl_review';
  visualReviewScope: typeof VISUAL_REVIEW_SCOPE_V1;
};

export type EditorialMarketingLink = {
  campaignId?: string;
  proposalId?: string;
  itemId?: string;
  ipId?: string;
  channel: string;
  format: string;
  requestedByEmployeeId?: string;
};

export type EditorialCycle = {
  id: string;
  title: string;
  contentType: ReviewContentType;
  intendedAudience: string;
  objective: string;
  maxRevisionRounds: number;
  maxBudgetUsd?: number;
  allowExternalProviders?: boolean;
  status: EditorialCycleStatus;
  workSpecId?: string;
  chiefEditorEmployeeId?: string;
  writerEmployeeId?: string;
  analystEmployeeId?: string;
  /** Graphic Designer is present on the org chart, but visual review is deferred past v1. */
  visualReviewScope: typeof VISUAL_REVIEW_SCOPE_V1;
  /** Optional link back to the Marketing campaign / proposal that commissioned this piece. */
  marketingLink?: EditorialMarketingLink;
  versions: EditorialDraftVersion[];
  rounds: EditorialRoundRecord[];
  ownerHandoff?: OwnerPublicationHandoff;
  /** Historical demo fixture; MCC did not run live inference for it. */
  fixture?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type EditorialStore = {
  schema: typeof EDITORIAL_SCHEMA;
  schemaVersion: typeof EDITORIAL_SCHEMA_VERSION;
  cycles: EditorialCycle[];
  updatedAt: string;
};
