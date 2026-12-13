/**
 * Portable simulated readers. Independent of employees, models and the Review Board.
 * A personality is who the reader is; a hat is the role they take for a review; context
 * is what they are allowed to know. Combinations are assembled at execution time.
 *
 * Trait numbers are fictional characterisation parameters. They must never be treated as
 * psychometric measurements or mapped mechanically onto review scores.
 */

export const PERSONALITY_SCHEMA = 'mcc.personality';
export const PERSONALITY_SCHEMA_VERSION = '1.0.0';
export const PERSONALITY_COLLECTION_SCHEMA = 'mcc.personality-collection';

export type PersonalityStatus = 'active' | 'disabled' | 'archived';
export type SpoilerPolicy = 'submitted_content_only' | 'informed_context_ok' | 'series_aware';
export type Verbosity = 'brief' | 'moderate' | 'elaborate';

/** Named trait dimensions 0–1. Extra keys are allowed without a schema migration. */
export type TraitMap = Record<string, number>;

export type PersonalityProfile = {
  age?: number;
  lifeStage?: string;
  education?: string;
  readingExperience?: string;
  languages?: string[];
  preferredGenres?: string[];
  favouriteTopics?: string[];
  dislikedElements?: string[];
  motivations?: string[];
  expectations?: string[];
  [key: string]: unknown;
};

export type PersonalityBehaviour = {
  readingStyle?: string;
  feedbackStyle?: string;
  verbosity?: Verbosity;
  criticismStyle?: string;
  formality?: string;
  attentionTriggers?: string[];
  disengagementTriggers?: string[];
  [key: string]: unknown;
};

export type PersonalityKnowledge = {
  baseline?: string;
  subjectFamiliarity?: Record<string, number>;
  spoilerPolicy: SpoilerPolicy;
  [key: string]: unknown;
};

export type PersonalityApplicability = {
  contentTypes?: string[];
  audienceTags?: string[];
  families?: string[];
  objectives?: string[];
  incompatible?: string[];
  [key: string]: unknown;
};

export type PersonalityReviewGuidance = {
  focus?: string[];
  instruction?: string;
  [key: string]: unknown;
};

export type Personality = {
  schema: typeof PERSONALITY_SCHEMA;
  schemaVersion: typeof PERSONALITY_SCHEMA_VERSION;
  id: string;
  version: string;
  name: string;
  description: string;
  tags?: string[];
  collectionId?: string;
  author?: string;
  status: PersonalityStatus;
  /** Up to four base ids. Cycles are rejected; later bases override earlier; this file wins. */
  extends?: string[];
  avatar?: string;
  createdAt?: string;
  updatedAt?: string;
  profile: PersonalityProfile;
  traits: TraitMap;
  behaviour: PersonalityBehaviour;
  knowledge: PersonalityKnowledge;
  applicability: PersonalityApplicability;
  reviewGuidance?: PersonalityReviewGuidance;
};

/** Fully composed personality with inheritance flattened. Stored on every review seat. */
export type ResolvedPersonality = Personality & {
  resolvedFrom: string[];
  resolvedAt: string;
};

export type PersonalityCollection = {
  schema: typeof PERSONALITY_COLLECTION_SCHEMA;
  schemaVersion: typeof PERSONALITY_SCHEMA_VERSION;
  id: string;
  version: string;
  name: string;
  description?: string;
  status: PersonalityStatus;
  personalityCount?: number;
  author?: string;
  tags?: string[];
};

export type PersonalityStore = {
  schema: 'mcc.personality-registry';
  schemaVersion: typeof PERSONALITY_SCHEMA_VERSION;
  /** Organisation and temporary personalities, plus edited copies of catalogue ids. */
  personalities: Personality[];
  /** Disabled bundled collection ids for this library. */
  disabledCollections: string[];
  updatedAt: string;
};

export const TRAIT_DEFAULTS: Readonly<TraitMap> = {
  curiosity: 0.55,
  patience: 0.55,
  skepticism: 0.5,
  empathy: 0.55,
  analyticalDepth: 0.5,
  abstractionTolerance: 0.5,
  emotionalEngagement: 0.55,
  noveltySeeking: 0.5,
  needForClarity: 0.55,
  detailOrientation: 0.5,
};

export const PERSONALITY_DISCLAIMER =
  'Simulated reader characterisation. Traits are fictional parameters for prompting, not measurements of real people, and they never force review scores.';
