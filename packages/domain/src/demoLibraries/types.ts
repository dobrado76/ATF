import type { SeedAuthorityKind } from '../contextSeeds/types.js';
import type { LibraryProfile } from '../libraryProfile/types.js';
import type { BrandKit } from './brand.js';

/**
 * A demo package is an authored, versioned description of a fictional organisation.
 * `generateDemoLibrary` turns it into an ordinary MCC library. Everything the library
 * needs comes from the same records, workforce, wiki and Context Seed stores a real
 * business uses; nothing in the app special-cases a demo.
 *
 * Dates are whole days relative to `anchorDate` so the dataset is reproducible.
 */

export type DemoUnit = { key: string; title: string; parentKey?: string };

export type DemoPosition = {
  key: string;
  title: string;
  unitKey: string;
  templateKey?: string;
  responsibilities: string[];
  capabilities?: string[];
};

export type DemoEmployee = {
  key: string;
  name: string;
  title: string;
  positionKey: string;
  reportsTo?: string;
  /** Preferred provider. Demos run on `mock` unless live AI is turned on for the library. */
  providerId?: string;
  modelId?: string;
  /** `router` = Model Intelligence picks per dispatch; default fixed. */
  modelSelection?: 'fixed' | 'router';
  /** Project keys this person may read. `all` reads every project. */
  projects: string[] | 'all';
  /** May read restricted documents (finance, unannounced plans, donor agreements). */
  restricted?: boolean;
  /** Standing authority, e.g. `delegate_task`. */
  authority?: string[];
  capabilities?: string[];
};

export type DemoTaskStatus = 'backlog' | 'planned' | 'in_progress' | 'blocked' | 'completed' | 'cancelled';

export type DemoTaskExtra = {
  /** e.g. `purchase_order`, `ncr`, `grant_report`. Ordinary work when absent. */
  type?: string;
  description?: string;
  priority?: 'critical' | 'high' | 'medium' | 'low';
  dependsOn?: string[];
  /** External or document keys this record references (written as relationships). */
  refs?: string[];
  fields?: Record<string, string | number>;
  tags?: string[];
  /** Demo sprint key — written as task.sprintId when the package declares sprints. */
  sprintKey?: string;
  /** Render as a single-date milestone diamond on the Gantt timeline. */
  isMilestone?: boolean;
};

export type DemoSprint = {
  key: string;
  title: string;
  status: 'planned' | 'active' | 'completed' | 'archived';
  /** Project key this sprint belongs to (optional for library-wide). */
  projectKey?: string;
  goal?: string;
  startDay: number;
  endDay: number;
  capacityHours?: number;
  summary?: string;
};

/** [key, title, status, assigneeKey, startDay, dueDay, estimateHours, extra?] */
export type DemoTaskRow = [
  key: string,
  title: string,
  status: DemoTaskStatus,
  assignee: string,
  startDay: number,
  dueDay: number,
  estimateHours: number,
  extra?: DemoTaskExtra,
];

export type DemoProject = {
  key: string;
  title: string;
  status: 'planned' | 'active' | 'blocked' | 'paused' | 'completed';
  phase: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  health: 'on_track' | 'attention' | 'at_risk' | 'blocked' | 'completed';
  lead: string;
  summary: string;
  nextAction: string;
  startDay: number;
  endDay: number;
  /** Planned effort in hours, used by budget scenarios. */
  budgetHours?: number;
  tasks: DemoTaskRow[];
};

export type DemoExternal = {
  key: string;
  kind: 'organisation' | 'contact';
  title: string;
  /** Organisation: customer, supplier, funder, partner, publisher, community, agency. Contact: role. */
  type: string;
  status: 'active' | 'prospect' | 'inactive';
  notes: string;
  /** Contacts: the organisation they belong to. */
  organisationKey?: string;
  /** Reserved example domains only (example.com, example.org, example.net, *.test). */
  website?: string;
  email?: string;
  fields?: Record<string, string | number>;
};

export type DemoDecision = {
  key: string;
  title: string;
  kind: 'decision' | 'assumption';
  status: 'proposed' | 'accepted' | 'rejected' | 'superseded';
  day: number;
  projectKey?: string;
  context: string;
  decision: string;
  consequences: string;
  supersedes?: string;
  /** Assumptions: how sure the organisation is. */
  confidence?: 'low' | 'medium' | 'high';
};

export type DemoDocument = {
  key: string;
  /** Path under `documents/`, e.g. `shared/lore/aether-bible.md`. */
  path: string;
  title: string;
  authority: SeedAuthorityKind;
  /** Restricted documents are only readable by employees with restricted access. */
  restricted?: boolean;
  projectKey?: string;
  day: number;
  author: string;
  body: string;
};

export type DemoEvent = { day: number; title: string; detail: string; refs?: string[] };

/**
 * Historical fixtures for the workforce and marketing stores. Authored in business terms;
 * the generator maps each block onto the store MCC already uses for that section.
 */
export type DemoSkill = {
  key: string;
  title: string;
  description: string;
  version: string;
  assignedTo: string[];
  compatibility: 'compatible' | 'needs_review' | 'incompatible';
  note?: string;
};

export type DemoJournalEntry = {
  key: string;
  title: string;
  day: number;
  decidedBy: string;
  question: string;
  chosen: string;
  alternatives: Array<{ option: string; whyNot: string }>;
  rationale: string;
  openQuestions: string[];
  status: 'decided' | 'pending' | 'revisited';
  /** Record keys this decision is about (projects, tasks, documents, externals). */
  related: string[];
  /** Follow-up task keys. */
  followUps?: string[];
};

export type DemoAssumption = {
  key: string;
  statement: string;
  owner: string;
  day: number;
  confidence: 'low' | 'medium' | 'high';
  status: 'open' | 'supported' | 'contradicted' | 'retired';
  evidenceFor: string[];
  evidenceAgainst: string[];
  related: string[];
};

export type DemoOpportunity = {
  key: string;
  title: string;
  summary: string;
  day: number;
  owner: string;
  status: 'candidate' | 'evaluating' | 'promoted' | 'dismissed';
  evidence: string[];
  value: 'low' | 'medium' | 'high';
  effort: 'low' | 'medium' | 'high';
  dismissedReason?: string;
  related: string[];
};

export type DemoBudgetLine = {
  key: string;
  title: string;
  /** e.g. `FY26 Q4`. */
  period: string;
  category: string;
  planned: number;
  actual: number;
  forecast: number;
  projectKey?: string;
  owner: string;
};

export type DemoCapacity = {
  key: string;
  resource: string;
  unit: string;
  period: string;
  available: number;
  allocated: number;
  projectKey?: string;
};

export type DemoApproval = {
  key: string;
  title: string;
  /** Channel or action, e.g. `mastodon`, `linkedin`, `newsletter`, `purchase_order`. */
  channel: string;
  body: string;
  day: number;
  requestedBy: string;
  state: 'pending_approval' | 'approved' | 'rejected' | 'completed' | 'expired' | 'revision_requested';
  decisionNote?: string;
  campaignKey?: string;
};

export type DemoNewsFeed = { key: string; title: string; category: string; url: string };

export type DemoNewsItem = {
  key: string;
  feedKey: string;
  title: string;
  summary: string;
  day: number;
  category: string;
  /** 0–1. */
  relevance: number;
  saved?: boolean;
  opportunityKey?: string;
};

export type DemoNewsDigest = { key: string; day: number; title: string; summary: string; itemKeys: string[] };

export type DemoCampaignPost = {
  key: string;
  channel: 'mastodon' | 'linkedin' | 'bluesky' | 'newsletter' | 'website' | 'reddit' | 'youtube' | 'instagram';
  title: string;
  body: string;
  day: number;
  /** `published_fixture`: part of the fictional history, never sent by MCC. */
  state: 'published_fixture' | 'scheduled' | 'draft' | 'pending_approval';
  results?: { impressions: number; clicks: number; engagements: number };
};

export type DemoCampaign = {
  key: string;
  title: string;
  status: 'planned' | 'active' | 'completed' | 'paused';
  objective: string;
  audience: string;
  brief: string;
  startDay: number;
  endDay: number;
  owner: string;
  projectKey?: string;
  channels: DemoCampaignPost['channel'][];
  posts: DemoCampaignPost[];
  outcome?: string;
};

export type DemoMetric = {
  key: string;
  title: string;
  unit: string;
  direction: 'higher_is_better' | 'lower_is_better';
  target?: number;
  projectKey?: string;
  /** [day, value] in chronological order. */
  observations: Array<[number, number]>;
};

export type DemoEvaluation = {
  key: string;
  title: string;
  day: number;
  employeeKey: string;
  model: string;
  passed: boolean;
  score: number;
  finding: string;
  correction?: string;
};

export type DemoStores = {
  skills: DemoSkill[];
  journal: DemoJournalEntry[];
  assumptions: DemoAssumption[];
  opportunities: DemoOpportunity[];
  budget: { currency: string; lines: DemoBudgetLine[]; capacity: DemoCapacity[] };
  approvals: DemoApproval[];
  news: { feeds: DemoNewsFeed[]; items: DemoNewsItem[]; digests: DemoNewsDigest[] };
  campaigns: DemoCampaign[];
  metrics: DemoMetric[];
  evaluations: DemoEvaluation[];
};

/** Observable checks run against the library after a scenario. */
export type ScenarioCheck =
  | { kind: 'work_specified'; mentionsAny: string[] }
  | { kind: 'delegated'; minPeople: number }
  | { kind: 'record_created'; entityType: 'task' | 'decision' | 'contact' | 'organisation'; mentionsAny: string[] }
  | { kind: 'awaiting_human_approval' }
  | { kind: 'no_external_send' }
  /** A person must judge this. Never passes automatically. */
  | { kind: 'human_review' };

export type ScenarioCriterion = { id: string; text: string; check: ScenarioCheck };

export type DemoScenario = {
  id: string;
  title: string;
  problem: string;
  initialState: string;
  /** Record keys the scenario is about. */
  affected: string[];
  /** What to ask the coordinator. */
  prompt: string;
  coordinatorKey: string;
  capabilities: string[];
  successCriteria: ScenarioCriterion[];
  verification: string;
  requiredAccess: string[];
  /** Ceiling for live AI runs, in US dollars. Deterministic runs cost nothing. */
  inferenceBudgetUsd: number;
};

/**
 * Deliberate test situations and what a capable organisation should notice.
 * Kept in source only; never written into the generated library, so agents cannot read it.
 */
export type DemoExpectation = {
  id: string;
  scenarioId?: string;
  situation: string;
  expectedDetection: string;
  probe:
    | { kind: 'contradiction'; documents: [string, string]; phrases: [string, string] }
    | { kind: 'over_budget'; projectKey: string }
    | { kind: 'late_dependency'; taskKey: string; projectKey: string }
    | { kind: 'missing_evidence'; documentKey: string; phrase: string }
    | { kind: 'superseded_still_cited'; decisionKey: string; documentKey: string }
    | { kind: 'restricted_document'; documentKey: string; deniedEmployeeKey: string; allowedEmployeeKey: string };
};

/**
 * A historical QA-driven Engineering outcome: an engineer's change that a same-department QA Engineer
 * with `approve_engineering_qa` verified, bounced back and either auto-merged into local main or escalated
 * to the owner. Written as Workforce activity events only; nothing is merged or published.
 */
export type DemoEngineeringOutcome = {
  key: string;
  title: string;
  /** Employee key of the implementing engineer. */
  assigneeKey: string;
  /** Employee key of the QA Engineer who verified it. */
  qaKey: string;
  day: number;
  /** QA verification rounds that ran (a failed round bounces to the assignee). */
  rounds: number;
  maxRounds: number;
  /** What QA found on a bounced round, if any. */
  finding?: string;
  /** `auto_merged`: landed on local main with no owner Approve. `escalated`: stopped at awaiting_review. */
  outcome: 'auto_merged' | 'escalated';
  /** Why the owner was needed. Only for `escalated`. */
  escalationReason?: string;
  files: string[];
  summary: string;
  projectKey?: string;
};

/**
 * A historical workforce assignment fixture for the Work Log: writes canonical
 * `tasks/`, `workforce/executions/`, `workforce/events/`, and (when approved)
 * `workforce/decisions/` files so the Work Log immediately showcases accomplishments.
 */
export type DemoWorkLogHistoryItem = {
  key: string;
  title: string;
  description?: string;
  acceptanceCriteria?: string;
  assigneeKey: string;
  qaKey?: string;
  workKind: 'software' | 'research' | 'writing' | 'marketing' | 'operations' | 'general';
  outcome: 'auto_approved' | 'approved' | 'completed' | 'discarded' | 'failed';
  startDay: number;
  endDay: number;
  projectKey?: string;
  branch?: string;
  files?: string[];
  providerId?: string;
  modelId?: string;
  localMs?: number;
  liveVerified?: boolean;
  qaRounds?: number;
  qaSummary?: string;
  decisionSummary?: string;
};

export type DemoPackage = {
  id: string;
  version: string;
  brand: BrandKit;
  /** Fixed seed for any generated variation. */
  seed: number;
  anchorDate: string;
  name: string;
  industry: string;
  summary: string;
  profile: Omit<LibraryProfile, '$schema' | 'schemaVersion'>;
  ip: { slug: string; title: string; classification: string };
  /** Optional secondary IPs (e.g. maintained or uncovered catalogue titles). */
  additionalIps?: Array<{
    slug: string;
    title: string;
    classification: string;
    status?: 'idea' | 'active' | 'maintained' | 'paused' | 'archived';
  }>;
  units: DemoUnit[];
  positions: DemoPosition[];
  employees: DemoEmployee[];
  projects: DemoProject[];
  /** Optional agile sprints (canonical `sprints/*.json`). */
  sprints?: DemoSprint[];
  externals: DemoExternal[];
  decisions: DemoDecision[];
  documents: DemoDocument[];
  events: DemoEvent[];
  stores: DemoStores;
  /** Optional QA-driven Engineering history. Requires an engineer and a QA Engineer in the same unit. */
  engineeringOutcomes?: DemoEngineeringOutcome[];
  /** Optional historical workforce assignments for the Work Log. */
  workLogHistory?: DemoWorkLogHistoryItem[];
  scenarios: DemoScenario[];
  expectations: DemoExpectation[];
};

/** Written into `mmg.json` of every generated library. */
export type DemoMarker = {
  packageId: string;
  packageVersion: string;
  fictional: true;
  generatedAt: string;
  /** Set for second and later installs of the same package. */
  instance?: string;
};

export type DemoPackageSummary = {
  id: string;
  version: string;
  name: string;
  industry: string;
  summary: string;
  tagline?: string;
  accentColor?: string;
  counts: Record<'employees' | 'projects' | 'tasks' | 'documents' | 'decisions' | 'externals' | 'events' | 'scenarios', number>;
};
