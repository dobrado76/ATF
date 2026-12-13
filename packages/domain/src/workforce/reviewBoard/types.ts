/**
 * Virtual Audience Review Board.
 *
 * One employee (the Audience Review Analyst) wears many reviewer hats. Each hat is an
 * execution profile, not an employee: it runs as its own Work Engine step with its own
 * prompt, model call, cost and output, and never sees another hat's feedback.
 *
 * Everything here is simulated reader response. It is not market research, it is not a
 * sample of real readers, and it never approves or blocks publication.
 */

export const REVIEW_BOARD_SCHEMA = 'mcc.review-board';
export const REVIEW_BOARD_SCHEMA_VERSION = 1;

export const REVIEW_CONTENT_TYPES = [
  'fiction_excerpt',
  'fiction_chapter',
  'short_story',
  'manuscript',
  'research_paper',
  'technical_article',
  'philosophical_essay',
  'educational_material',
  'blog_post',
  'newsletter',
  'social_post',
  'instagram_post',
  'linkedin_post',
  'community_reply',
  'marketing_copy',
  'product_description',
  'web_page',
  'video_script',
  'technical_manual',
  'proposal',
  'donor_communication',
  'grant_summary',
  'business_communication',
  'other',
] as const;
export type ReviewContentType = (typeof REVIEW_CONTENT_TYPES)[number];

/** Which rubric a content type is judged by. */
export type RubricFamily = 'fiction' | 'scholarly' | 'blog' | 'social' | 'video' | 'marketing' | 'instructional' | 'general';

export type HatCategory =
  | 'young_readers'
  | 'fiction'
  | 'scholarly'
  | 'behaviour'
  | 'marketing'
  | 'editorial'
  | 'organisation'
  | 'custom';

/** Readers react; specialists critique. Both are useful and they are not interchangeable. */
export type HatKind = 'reader' | 'specialist';

/** How much the hat already knows about the work or its world. */
export type HatFamiliarity = 'newcomer' | 'some' | 'expert' | 'returning_fan';
export type HatAttention = 'skims' | 'steady' | 'deep' | 'distractible';

/**
 * Cold: the content and its minimal stated context only. Informed: plus background the
 * requester supplies (earlier chapters, Context Seed passages). Newcomer hats always read cold.
 */
export type ReadingMode = 'cold' | 'informed';

export type HatScope = 'global' | 'organisation' | 'temporary';
export type HatStatus = 'active' | 'disabled' | 'archived';
export type ModelTier = 'economy' | 'standard' | 'premium';

export type ReviewerHat = {
  id: string;
  version: number;
  name: string;
  description: string;
  category: HatCategory;
  kind: HatKind;
  /** First-person framing the reviewer adopts. */
  perspective: string;
  lifeStage?: string;
  expertise?: string;
  readingPreferences: string[];
  genrePreferences: string[];
  motivations: string[];
  expectations: string[];
  objections: string[];
  familiarity: HatFamiliarity;
  attention: HatAttention;
  /** Criterion ids this hat pays most attention to. */
  emphasis: string[];
  families: RubricFamily[] | 'any';
  /** Audience words used by automatic selection, e.g. `ya`, `fantasy`, `philosophy`. */
  audienceTags: string[];
  /** Distinguishing traits. Panels avoid hats that share most of them. */
  facets: string[];
  readingMode: ReadingMode;
  routing?: { tier?: ModelTier; modelId?: string };
  scope: HatScope;
  owner: string;
  status: HatStatus;
  /** Natural-language description a custom hat was created from, kept verbatim. */
  sourceDescription?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type PanelPreset = {
  id: string;
  name: string;
  description: string;
  hatIds: string[];
  families: RubricFamily[];
  /** Hats in the preset that are the intended readership; they weigh more in audience fit. */
  targetHatIds: string[];
  scope: 'global' | 'organisation';
  status: 'active' | 'archived';
};

export type RubricCriterion = {
  id: string;
  label: string;
  question: string;
  /** Audience-fit criteria weigh target readers more heavily in weighted aggregates. */
  audienceFit?: boolean;
  /** Comprehension-type criteria, used by calibration to spot over-optimistic clarity. */
  comprehension?: boolean;
  /** Interest-type criteria, used by calibration to spot over-optimistic interest. */
  interest?: boolean;
};

export type Rubric = { family: RubricFamily; label: string; criteria: RubricCriterion[] };

export type ReviewMode = 'excerpt' | 'chapter' | 'multi_chapter' | 'full_manuscript';
export type ReviewDepth = 'quick' | 'standard' | 'comprehensive';
export type ConsolidationStrategy = 'transparent' | 'target_weighted';

export type SourceKind = 'text' | 'library_file' | 'entity' | 'promotion' | 'work_artefact' | 'attachment';

/** The exact version reviewed. Text lives once per version under `review-board/sources/<hash>.txt`. */
export type ReviewSource = {
  kind: SourceKind;
  ref?: string;
  title: string;
  contentType: ReviewContentType;
  versionHash: string;
  chars: number;
  paragraphs: number;
  segments: Array<{ index: number; title: string; firstParagraph: number; lastParagraph: number }>;
  /** Text description of an image or other media, when the content is not text. */
  mediaDescription?: string;
  capturedAt: string;
};

export type InformedContext = {
  /** Background the requester chose to give informed hats. Never shown to cold hats. */
  summary: string;
  refs: string[];
  /** Where background stops, e.g. "Chapters 1–3 only". Readers never get canon past it. */
  boundary?: string;
};

export type ReviewConfig = {
  objective: string;
  intendedAudience: string;
  mode: ReviewMode;
  depth: ReviewDepth;
  language: string;
  maxBudgetUsd: number;
  consolidation: ConsolidationStrategy;
  targetWeight: number;
  informedContext?: InformedContext;
  baselineReviewId?: string;
  presetId?: string;
};

export type ReviewHatSnapshot = ReviewerHat & {
  /** Reading mode actually used for this review. */
  mode: ReadingMode;
  target: boolean;
  selectedBecause: string;
  /**
   * When set, this seat is a composed personality + role hat. The resolved personality
   * is snapshotted so historical reviews stay readable after the live definition changes.
   */
  personalityId?: string;
  personalityVersion?: string;
  /** Opaque resolved personality JSON (mcc.personality). Kept for replay; not re-resolved. */
  personalitySnapshot?: Record<string, unknown>;
};

export type SourceAnchor = { paragraph: number; excerpt?: string };

export type ObservationKind = 'observed' | 'interpretation' | 'reaction' | 'suggestion';
export type Sentiment = 'positive' | 'negative' | 'mixed';
export type Severity = 'minor' | 'moderate' | 'major';
export type Confidence = 'low' | 'medium' | 'high';

export type HatScore = {
  criterion: string;
  score: number;
  confidence: Confidence;
  reason: string;
  anchor?: SourceAnchor;
};

export type HatObservation = {
  kind: ObservationKind;
  text: string;
  sentiment: Sentiment;
  severity: Severity;
  criterion?: string;
  anchor?: SourceAnchor;
  /** False when the quoted excerpt was not found in the reviewed text. */
  anchorVerified?: boolean;
};

export type HatReviewOutput = {
  reaction: string;
  wouldContinue: 'yes' | 'maybe' | 'no';
  wouldShare: 'yes' | 'maybe' | 'no';
  scores: HatScore[];
  observations: HatObservation[];
  confusions: Array<{ text: string; anchor?: SourceAnchor }>;
  disengagedAt?: { paragraph: number; reason: string };
  overall?: number;
};

export type HatRunState = 'pending' | 'running' | 'completed' | 'partial' | 'failed' | 'canceled';

export type HatRunCoverage = {
  segmentsTotal: number;
  /** Segments whose full text this hat read. */
  directlyRead: number[];
  /** The final judgement came from this hat's own notes, not a fresh read of every page. */
  fromNotes: boolean;
};

export type HatRun = {
  id: string;
  hatId: string;
  workStepId?: string;
  state: HatRunState;
  readingMode: ReadingMode;
  providerId?: string;
  model?: string;
  /** `mock` runs use text heuristics, not a model reading. */
  engine: 'model' | 'mock' | 'cache' | 'fixture';
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  modelCalls: number;
  /** Hash of everything the hat was given. Equal inputs may reuse an earlier run. */
  inputDigest?: string;
  coverage: HatRunCoverage;
  output?: HatReviewOutput;
  /** Private longitudinal notes for long documents, one per segment read. */
  notes?: string[];
  integrity: { issues: string[]; validAnchors: number; droppedAnchors: number };
  cachedFromRunId?: string;
  /** When true (explicit rerun target), skip cache lookup and execute this hat fresh. */
  bypassCache?: boolean;
  error?: string;
};

export type ReviewState = 'queued' | 'running' | 'completed' | 'partial' | 'failed' | 'canceled';

export type CriterionAggregate = {
  criterion: string;
  label: string;
  scores: Array<{ hatId: string; score: number; target: boolean }>;
  mean: number;
  median: number;
  min: number;
  max: number;
  range: number;
  stdev: number;
  /** Configured panel aggregate. Not a forecast. */
  weightedMean: number;
  targetMean?: number;
  agreement: 'consensus' | 'mixed' | 'polarised';
};

export type BoardFinding = {
  id: string;
  kind: 'consensus_strength' | 'consensus_weakness' | 'minority' | 'polarising' | 'contradiction' | 'audience_difference';
  text: string;
  hatIds: string[];
  criterion?: string;
  anchors: SourceAnchor[];
  targetAudienceInvolved: boolean;
};

export type RecommendationStatus = 'open' | 'accepted' | 'rejected';

export type BoardRecommendation = {
  id: string;
  text: string;
  priority: number;
  severity: Severity;
  hatIds: string[];
  targetAudienceInvolved: boolean;
  anchors: SourceAnchor[];
  criterion?: string;
  /** Reader reactions are not editorial instructions. */
  basis: 'reader_reaction' | 'specialist_critique';
  status: RecommendationStatus;
  decidedBy?: string;
  decidedAt?: string;
  reason?: string;
};

export type TargetAssessment = {
  verdict: 'works' | 'mixed' | 'does_not_work' | 'no_target_hats';
  hatIds: string[];
  summary: string;
};

export type BoardReport = {
  generatedAt: string;
  executiveSummary: string;
  target: TargetAssessment;
  criteria: CriterionAggregate[];
  findings: BoardFinding[];
  recommendations: BoardRecommendation[];
  preserve: string[];
  integrity: {
    hatsCompleted: number;
    hatsTotal: number;
    partial: string[];
    failed: string[];
    anchorsVerified: number;
    anchorsDropped: number;
    notesOnlyHats: string[];
    /** Which model produced which hats. Hats on one model share its blind spots. */
    models: Array<{ model: string; hatIds: string[] }>;
    /** Set when two or more hats shared a model, so their agreement is not independent. */
    correlationNote?: string;
  };
  costUsd: number;
  modelCalls: number;
  disclaimer: string;
};

export type CriterionDelta = { criterion: string; hatId: string; before: number; after: number; delta: number };

export type ComparisonReport = {
  baselineReviewId: string;
  sharedHatIds: string[];
  missingHatIds: string[];
  sameRubric: boolean;
  improvements: CriterionDelta[];
  regressions: CriterionDelta[];
  resolved: string[];
  remaining: string[];
  summary: string;
};

export type ReviewRequester = { kind: 'human' | 'employee'; id: string; label?: string };

export type AudienceReview = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  requestedBy: ReviewRequester;
  analystEmployeeId?: string;
  source: ReviewSource;
  config: ReviewConfig;
  rubric: RubricFamily;
  hats: ReviewHatSnapshot[];
  state: ReviewState;
  workSpecId?: string;
  runs: HatRun[];
  report?: BoardReport;
  comparison?: ComparisonReport;
  /** Earlier review of a previous version this one revises. */
  parentReviewId?: string;
  revisionRound: number;
  /** Always true: the Board simulates readers. */
  simulated: true;
  /** Part of a demo organisation's fictional history; MCC did not run it. */
  fixture?: boolean;
  tags?: string[];
};

export type RealFeedbackSource = 'beta_reader' | 'customer' | 'survey' | 'published_review' | 'analytics' | 'editor';

/** Genuine audience evidence. Kept apart from simulated reviews and never averaged with them. */
export type RealFeedback = {
  id: string;
  source: RealFeedbackSource;
  sourceVersionHash?: string;
  reviewId?: string;
  /** The hat whose prediction this evidence is compared with. */
  hatId?: string;
  audienceNote: string;
  scores: Record<string, number>;
  confusions: string[];
  notes: string;
  recordedBy: string;
  recordedAt: string;
};

export type ReviewTriggerEvent =
  | 'before_publication_approval'
  | 'after_revision'
  | 'chapter_completed'
  | 'campaign_draft'
  | 'before_handoff';

export type ReviewTrigger = {
  id: string;
  event: ReviewTriggerEvent;
  enabled: boolean;
  presetId?: string;
  hats: number;
  depth: ReviewDepth;
  maxBudgetUsd: number;
  contentTypes: ReviewContentType[];
};

export type ReviewBoardSettings = {
  defaultPanelSize: number;
  maxPanelSize: number;
  targetWeight: number;
  maxRevisionRounds: number;
  /** Ceiling for a review another employee requests. */
  employeeMaxBudgetUsd: number;
  employeeDailyReviews: number;
  employeeRequestsEnabled: boolean;
};

export type ReviewBoardStore = {
  schema: typeof REVIEW_BOARD_SCHEMA;
  schemaVersion: typeof REVIEW_BOARD_SCHEMA_VERSION;
  /** Organisation and temporary hats, plus edited copies of catalogue hats (same id). */
  hats: ReviewerHat[];
  presets: PanelPreset[];
  reviews: AudienceReview[];
  realFeedback: RealFeedback[];
  triggers: ReviewTrigger[];
  settings: ReviewBoardSettings;
  updatedAt: string;
};

export const SIMULATION_DISCLAIMER =
  'Simulated reader response from AI-generated perspectives. Not empirical reader research, not a sample of real people, and not a forecast. Hats running on the same model are not independent opinions: their diversity is partly constructed by prompting and their errors may be correlated. It never approves publication.';
