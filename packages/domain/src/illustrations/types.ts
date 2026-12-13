/**
 * Self-illustrating application resources.
 *
 * These are read-only MCC artefacts shipped with the app. They never become
 * organisational records in a library. New libraries stay empty of fictional
 * employees, projects and decisions while users can still explore how a
 * universal capability looks and works.
 */

export const ILLUSTRATION_DISCLAIMER =
  'Demonstration content shipped with MCC. It is not part of this organisation’s records and was not generated for your library.';

export const ILLUSTRATION_SURFACES = [
  'work_specification',
  'campaign_plan',
  'hitl_approval',
  'skill_usage',
  'review_board',
  'media_project',
  'organisational_deliverable',
  'mission_control',
  'benchmark_suite',
  'competency_readiness',
] as const;

export type IllustrationSurface = (typeof ILLUSTRATION_SURFACES)[number];

export const ILLUSTRATION_SURFACE_LABELS: Record<IllustrationSurface, string> = {
  work_specification: 'Work Specification',
  campaign_plan: 'Campaign plan',
  hitl_approval: 'Publication approval',
  skill_usage: 'Skill usage',
  review_board: 'Audience Review Board',
  media_project: 'Media Project',
  organisational_deliverable: 'Organisational Deliverable',
  mission_control: 'Mission Control',
  benchmark_suite: 'Organisational Benchmark Suite',
  competency_readiness: 'Competency & Mission Readiness',
};

export type IllustrationSummary = {
  id: string;
  surface: IllustrationSurface;
  title: string;
  blurb: string;
  teaches: string[];
};

export type CapabilityIllustration = IllustrationSummary & {
  /** Short walkthrough in Markdown. */
  narrative: string;
  /** Structured view for UI panes — not a library entity. */
  snapshot: Record<string, unknown>;
  origin: 'application_resource';
  fictional: true;
  disclaimer: string;
};
