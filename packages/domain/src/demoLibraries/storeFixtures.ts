import { createHash } from 'node:crypto';
import path from 'node:path';
import { bindPayload } from '../hitl/binding.js';
import { HITL_SCHEMA, HITL_SCHEMA_VERSION, type HitlActionAuthorisation, type HitlActionType, type HitlState, type HitlStore } from '../hitl/types.js';
import { NEWS_INTEL_SCHEMA, NEWS_INTEL_SCHEMA_VERSION, defaultNewsConfig, type NewsIntelligenceStore } from '../newsIntelligence/types.js';
import { demoFolioFiles } from '../newsFolio/demoVault.js';
import { DEMO_FIXTURE_ORIGIN, DEMO_FIXTURE_TAG } from '../libraryProfile/provenance.js';
import { assumptionFingerprint } from '../workforce/assumptions/fingerprint.js';
import { ASSUMPTION_SCHEMA, ASSUMPTION_SCHEMA_VERSION, type AssumptionRecord, type AssumptionStatus, type AssumptionStore, type AssumptionSubjectRef } from '../workforce/assumptions/types.js';
import type { DecisionRecord } from '../workforce/decisionRecords.js';
import { discoverCursorCliModels, emptyModelRegistryStore } from '../workforce/modelIntelligence/index.js';
import type { ModelEvaluationRun } from '../workforce/modelIntelligence/types.js';
import { RESOURCE_ECONOMICS_SCHEMA, RESOURCE_ECONOMICS_SCHEMA_VERSION, type ResourceEconomicsStore } from '../workforce/resourceEconomics/types.js';
import type { SkillAssignment, SkillRecord } from '../workforce/skills.js';
import { renderSkillWikiMarkdown, skillWikiRelativePath } from '../workforce/skillWikiContent.js';
import { STRATEGIC_OPPORTUNITY_SCHEMA, STRATEGIC_OPPORTUNITY_SCHEMA_VERSION, type OpportunityStage, type StrategicOpportunity, type StrategicOpportunityStore } from '../workforce/strategicOpportunities/types.js';
import type { DemoApproval, DemoCampaign, DemoCampaignPost, DemoEngineeringOutcome, DemoPackage, DemoWorkLogHistoryItem } from './types.js';
import { makeQaLoopEvidence, makeQaPassEvidence } from '../workforce/index.js';
import { buildScaffoldFiles, emptyApplicationSpec, stoppedRuntime } from '../applicationStudio/index.js';
import { defaultParametersFor, defaultSimulationConfig, modelById } from '../scenarioLaboratory/index.js';
import { DEFAULT_PERMISSIONS_BY_ROLE } from '../externalCollaboration/index.js';
import { buildDemoEmailIntelStore } from '../emailIntelligence/fixtures.js';
import { buildDemoBusinessOpsStore } from '../businessOperations/fixtures.js';
import { buildDemoAdvancedOpsStore } from '../advancedOperations/fixtures.js';


export type StoreFixtureContext = {
  ids: {
    company: string;
    ip: string;
    employee: (key: string) => string;
    position: (key: string) => string;
    project: (key: string) => string;
    task: (key: string) => string;
    /** Deterministic id in the package's namespace. */
    mint: (prefix: string, key: string) => string;
  };
  index: Map<string, { id: string; entityType: string; title: string }>;
  at: (day: number, hour?: number) => string;
  write: (relative: string, body: string | Uint8Array) => void;
};

const SCHEMA_BASE = 'mmg://schemas/entities';
const FIXTURE_NOTE = 'Historical fixture: part of this fictional organisation’s history before the demo began. MCC did not produce or send it.';
const SYNTHETIC_APPROVER = { kind: 'human' as const, id: 'demo-fixture', label: 'Synthetic approval (demo fixture)' };
const METRIC_RESULT_KEYS = ['impressions', 'clicks', 'engagements'] as const;

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function slug(text: string): string {
  return text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item';
}

function hash(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** Fixture history never sits after the anchor date, so it cannot pass for work done during a run. */
function past(day: number): number {
  return Math.min(day, 0);
}

function campaignSlug(campaign: DemoCampaign): string {
  return slug(campaign.title);
}

function assetDir(pkg: DemoPackage, campaign: DemoCampaign): string {
  return path.join('ip', pkg.ip.slug, 'assets', `${campaignSlug(campaign)}-content`);
}

function promotionChannel(channel: DemoCampaignPost['channel']): string {
  return channel === 'website' ? 'other' : channel;
}

const APPROVAL_ACTION: Record<string, { actionType: HitlActionType; targetSystem: string; risk: HitlActionAuthorisation['risk'] }> = {
  mastodon: { actionType: 'public_post', targetSystem: 'mastodon', risk: 'medium' },
  linkedin: { actionType: 'public_post', targetSystem: 'linkedin', risk: 'medium' },
  bluesky: { actionType: 'public_post', targetSystem: 'bluesky', risk: 'medium' },
  reddit: { actionType: 'community_comment', targetSystem: 'reddit', risk: 'medium' },
  youtube: { actionType: 'public_post', targetSystem: 'youtube', risk: 'medium' },
  instagram: { actionType: 'public_post', targetSystem: 'instagram', risk: 'medium' },
  website: { actionType: 'blog_publish', targetSystem: 'website', risk: 'medium' },
  newsletter: { actionType: 'newsletter_send', targetSystem: 'newsletter', risk: 'high' },
  media_release: { actionType: 'public_post', targetSystem: 'press', risk: 'high' },
  purchase_order: { actionType: 'financial_commitment', targetSystem: 'procurement', risk: 'high' },
  customer_email: { actionType: 'external_disclosure', targetSystem: 'email', risk: 'medium' },
  funder_report_submission: { actionType: 'external_disclosure', targetSystem: 'funder_portal', risk: 'high' },
};

function approvalAction(channel: string) {
  return APPROVAL_ACTION[channel] ?? { actionType: 'external_disclosure' as const, targetSystem: channel, risk: 'medium' as const };
}

function pendingPosts(pkg: DemoPackage): Array<{ campaign: DemoCampaign; post: DemoCampaignPost }> {
  return pkg.stores.campaigns.flatMap((campaign) =>
    campaign.posts.filter((post) => post.state === 'pending_approval').map((post) => ({ campaign, post })),
  );
}

/** Ids of the library entities the store fixtures create. Store rows are listed too, so runs can tell them apart. */
function routedFixturePair(pkg: DemoPackage) {
  const sePosKeys = new Set(pkg.positions.filter((p) => p.templateKey === 'software_engineer').map((p) => p.key));
  const seEmp = pkg.employees.find((e) => sePosKeys.has(e.positionKey));
  const nonEngEmp = pkg.employees.find((e) => !sePosKeys.has(e.positionKey) && e.key !== 'cos');
  return seEmp && nonEngEmp ? { seEmp, nonEngEmp } : null;
}

/**
 * Non-engineering employees for presence showcase:
 * queued, blocked, awaiting-your-approval, and stalled.
 * Softeng may also hold a Failed Assignments-band fixture; that ranks above
 * stallable lifecycles, so stalled must live on a separate employee.
 */
function presenceFixtureTriple(pkg: DemoPackage) {
  const sePosKeys = new Set(pkg.positions.filter((p) => p.templateKey === 'software_engineer').map((p) => p.key));
  const candidates = pkg.employees.filter((e) => !sePosKeys.has(e.positionKey));
  if (candidates.length < 4) return null;
  return {
    queuedEmp: candidates[0]!,
    blockedEmp: candidates[1]!,
    approvalEmp: candidates[2]!,
    stalledEmp: candidates[3]!,
  };
}

/** Marketing Manager seat for departmental awaiting_review Approve/Suggest/Discard demo. */
function marketingDepartmentalReviewEmp(pkg: DemoPackage) {
  const marketingPosKeys = new Set(
    pkg.positions.filter((p) => p.templateKey === 'marketing_manager').map((p) => p.key),
  );
  return pkg.employees.find((e) => marketingPosKeys.has(e.positionKey)) ?? null;
}

export function storeFixtureIds(pkg: DemoPackage, ids: StoreFixtureContext['ids']): string[] {
  const s = pkg.stores;
  const out: string[] = [];
  for (const campaign of s.campaigns) {
    out.push(ids.mint('CAMPAIGN', campaign.key), ids.mint('ASSET', campaign.key));
    for (const post of campaign.posts) {
      out.push(ids.mint('PROMO', post.key));
      if (post.results) for (const metric of METRIC_RESULT_KEYS) out.push(ids.mint('OBS', `${post.key}.${metric}`));
    }
  }
  if (s.campaigns.some((campaign) => campaign.posts.some((post) => post.results))) {
    for (const metric of METRIC_RESULT_KEYS) out.push(ids.mint('METRIC', `campaign.${metric}`));
  }
  for (const metric of s.metrics) {
    out.push(ids.mint('METRIC', metric.key));
    metric.observations.forEach((_, n) => out.push(ids.mint('OBS', `${metric.key}.${n}`)));
  }
  for (const period of budgetPeriods(pkg)) {
    out.push(ids.mint('METRIC', `budget.${period}`), ids.mint('OBS', `budget.${period}`));
  }
  out.push(ids.mint('BUDGET', 'organisation'));
  for (const approval of s.approvals) out.push(ids.mint('HITL', approval.key));
  for (const { post } of pendingPosts(pkg)) out.push(ids.mint('HITL', post.key));
  for (const entry of s.journal) out.push(ids.mint('WDEC', entry.key));
  for (const assumption of s.assumptions) out.push(ids.mint('ASSUM', assumption.key));
  for (const opportunity of s.opportunities) out.push(ids.mint('OPP', opportunity.key));
  for (const evaluation of s.evaluations) out.push(ids.mint('MEVAL', evaluation.key));
  for (const key of activityKeys(pkg)) out.push(ids.mint('EVENT', key));
  if (routedFixturePair(pkg)) {
    out.push(
      ids.task('routed-compact-sidebar'),
      ids.task('queued-followup-tests'),
      ids.task('planned-softeng-amend-target'),
      ids.task('failed-skipped-run'),
      ids.task('completed-softeng-reorder-target'),
      ids.mint('EVENT', 'routed-desk-instruction'),
      ids.mint('EVENT', 'routed-desk-decision'),
      ids.mint('EVENT', 'routed-desk-reply'),
    );
  }
  if (presenceFixtureTriple(pkg)) {
    out.push(
      ids.task('presence-queued-brief'),
      ids.task('presence-blocked-vendor'),
      ids.task('presence-awaiting-approval'),
      ids.task('presence-stalled-dispatch'),
    );
  }
  if (marketingDepartmentalReviewEmp(pkg)) {
    out.push(ids.task('dept-review-campaign-brief'));
  }
  for (const item of pkg.workLogHistory ?? []) {
    out.push(
      ids.task(`wl-${item.key}`),
      ids.mint('WFEXEC', `wl-${item.key}`),
      ids.mint('EVENT', `wl-${item.key}-outcome`),
    );
  }
  return out;
}

function budgetPeriods(pkg: DemoPackage): string[] {
  return [...new Set(pkg.stores.budget.lines.map((line) => line.period))];
}

/** One event per bounced QA round, plus the closing audit event. Keys are stable so ids stay deterministic. */
function engineeringOutcomeKeys(outcome: DemoEngineeringOutcome): string[] {
  const bounced = Math.max(0, outcome.rounds - (outcome.outcome === 'auto_merged' ? 1 : 0));
  return [
    ...Array.from({ length: bounced }, (_, n) => `engineering.${outcome.key}.round${n + 1}`),
    `engineering.${outcome.key}.final`,
  ];
}

function activityKeys(pkg: DemoPackage): string[] {
  const keys: string[] = [];
  for (const project of pkg.projects) {
    for (const row of project.tasks) if (row[2] === 'completed' && row[3]) keys.push(`task.${row[0]}`);
  }
  for (const approval of pkg.stores.approvals) if (approval.state !== 'pending_approval') keys.push(`approval.${approval.key}`);
  for (const evaluation of pkg.stores.evaluations) keys.push(`evaluation.${evaluation.key}`);
  for (const outcome of pkg.engineeringOutcomes ?? []) keys.push(...engineeringOutcomeKeys(outcome));
  return keys;
}

/** Write workforce, marketing and news store fixtures. Every row is marked as a historical fixture. */
export function writeStoreFixtures(pkg: DemoPackage, _root: string, context: StoreFixtureContext): void {
  const { ids, index, at, write } = context;
  const s = pkg.stores;
  const names = new Map(pkg.employees.map((item) => [item.key, item.name]));
  const nameOf = (key: string) => names.get(key) ?? key;
  const ref = (key: string) => index.get(key);
  const anchor = at(0);

  // Skills Bank: one record and one SKILL.md per skill, plus assignments.
  const assignments: SkillAssignment[] = [];
  for (const skill of s.skills) {
    const skillId = slug(skill.key);
    const tags = [DEMO_FIXTURE_TAG, ...(skill.compatibility === 'compatible' ? [] : [`compatibility-${skill.compatibility.replace('_', '-')}`])];
    const record: SkillRecord = {
      id: skillId,
      title: skill.title,
      description: skill.description,
      tags,
      currentVersion: skill.version,
      status: 'active',
      enabled: skill.compatibility !== 'incompatible',
      origin: { kind: 'mcc', label: 'Demo fixture' },
      updatedAt: anchor,
    };
    write(path.join('workforce', 'skills', skillId, 'record.json'), json(record));
    write(path.join('workforce', 'skills', skillId, skill.version, 'SKILL.md'), [
      '---',
      `name: ${skillId}`,
      `description: ${JSON.stringify(skill.description)}`,
      '---',
      '',
      `# ${skill.title}`,
      '',
      skill.description,
      '',
      ...(skill.note ? ['## Notes', '', skill.note, ''] : []),
      `Assigned to: ${skill.assignedTo.map(nameOf).join(', ')}.`,
      '',
    ].join('\n'));
    // Seed ≥1 skill wiki page (and the rest) so Discover/slash docs demos have vault pages.
    // Uses light skillWikiContent — does not pull the wiki vault write stack into fixtures.
    write(path.join('knowledge-vault', skillWikiRelativePath(skillId)), renderSkillWikiMarkdown(record));
    for (const key of skill.assignedTo) {
      if (names.has(key)) assignments.push({ skillId, version: skill.version, target: 'employee', targetId: ids.employee(key) });
    }
  }
  write(path.join('workforce', 'skills', 'assignments.json'), json({ assignments }));

  // Decision Journal.
  for (const entry of s.journal) {
    const record: DecisionRecord = {
      id: ids.mint('WDEC', entry.key),
      createdAt: at(past(entry.day)),
      updatedAt: at(past(entry.day)),
      employeeId: ids.employee(entry.decidedBy),
      problem: `${entry.title}: ${entry.question}`,
      options: [entry.chosen, ...entry.alternatives.map((item) => item.option)],
      criteria: entry.alternatives.map((item) => `Against “${item.option}”: ${item.whyNot}`),
      recommendation: `${entry.chosen}. ${entry.rationale}`,
      evidence: entry.related.map((key) => ref(key)?.title).filter((title): title is string => !!title),
      uncertainties: entry.openQuestions,
      jevUsed: false,
      outcome: entry.status === 'pending'
        ? 'Pending.'
        : `${entry.status === 'revisited' ? 'Revisited' : 'Decided'} by ${nameOf(entry.decidedBy)}.${entry.followUps?.length ? ` Follow-ups: ${entry.followUps.map((key) => ref(key)?.title ?? key).join('; ')}.` : ''}`,
      policyProfile: DEMO_FIXTURE_ORIGIN,
    };
    write(path.join('workforce', 'decisions', `${record.id}.json`), json(record));
  }

  // Assumptions registry.
  const subjectKind = (entityType: string): AssumptionSubjectRef['kind'] =>
    entityType === 'project' ? 'project' : entityType === 'task' ? 'task' : entityType === 'decision' ? 'decision' : entityType === 'document' ? 'seed' : 'other';
  const assumptionStatus: Record<string, AssumptionStatus> = { open: 'under_investigation', supported: 'supported', contradicted: 'contradicted', retired: 'superseded' };
  const assumptions: AssumptionRecord[] = s.assumptions.map((item) => {
    const subjects = item.related.flatMap((key) => {
      const hit = ref(key);
      return hit ? [{ kind: subjectKind(hit.entityType), id: hit.id, title: hit.title }] : [];
    });
    const when = at(past(item.day));
    return {
      schema: ASSUMPTION_SCHEMA,
      schemaVersion: ASSUMPTION_SCHEMA_VERSION,
      id: ids.mint('ASSUM', item.key),
      fingerprint: assumptionFingerprint(item.statement, subjects[0]?.id),
      statement: item.statement,
      domain: 'organisation',
      status: assumptionStatus[item.status] ?? 'unverified',
      origin: 'manual',
      confidence: { level: item.confidence, provenance: 'author', note: 'Set by the fictional owner before the demo began.' },
      impactIfIncorrect: item.confidence === 'high' ? 'high' : 'medium',
      validationMethod: 'Review the linked evidence and records.',
      reviewTriggers: ['on_evidence_change', 'on_decision_review'],
      proposingEmployeeId: ids.employee(item.owner),
      subjects,
      dependents: [],
      evidence: [
        ...item.evidenceFor.map((note, n) => ({ kind: 'note', ref: `fixture:${item.key}:for:${n}`, note, at: when, polarity: 'supporting' as const })),
        ...item.evidenceAgainst.map((note, n) => ({ kind: 'note', ref: `fixture:${item.key}:against:${n}`, note, at: when, polarity: 'contradicting' as const })),
      ],
      history: [{ at: when, actor: nameOf(item.owner), event: 'recorded', note: FIXTURE_NOTE }],
      createdAt: when,
      updatedAt: when,
    };
  });
  const assumptionStore: AssumptionStore = { schema: ASSUMPTION_SCHEMA, schemaVersion: ASSUMPTION_SCHEMA_VERSION, updatedAt: anchor, assumptions };
  write(path.join('workforce', 'assumptions', 'registry.json'), json(assumptionStore));

  // Strategic opportunities.
  const stage: Record<string, OpportunityStage> = { candidate: 'candidate', evaluating: 'evaluation', promoted: 'approved', dismissed: 'rejected' };
  const weight = { low: 1, medium: 2, high: 3 } as const;
  const linkedNews = new Set(s.news.items.map((item) => item.opportunityKey).filter(Boolean));
  const opportunities: StrategicOpportunity[] = s.opportunities.map((item) => {
    const when = at(past(item.day));
    return {
      id: ids.mint('OPP', item.key),
      organizationId: ids.company,
      title: item.title,
      source: linkedNews.has(item.key) ? 'external_condition' : 'unaddressed_objective',
      horizon: item.effort === 'low' ? 'short_term' : item.effort === 'medium' ? 'medium_term' : 'long_term',
      stage: stage[item.status] ?? 'candidate',
      fingerprint: hash(`${pkg.id}:${item.key}`).slice(0, 32),
      strategicAlignment: item.summary,
      requiredCapabilities: [],
      evidence: item.evidence.map((note, n) => ({ kind: 'note', ref: `fixture:${item.key}:${n}`, note, claimKind: 'observation' as const, at: when })),
      ...(item.dismissedReason ? { rejectionReason: item.dismissedReason } : {}),
      rankScore: Math.round((weight[item.value] / weight[item.effort]) * 100) / 100,
      history: [{ at: when, event: 'recorded', note: `${nameOf(item.owner)}. ${FIXTURE_NOTE}` }],
      createdAt: when,
      updatedAt: when,
    };
  });
  const opportunityStore: StrategicOpportunityStore = {
    schema: STRATEGIC_OPPORTUNITY_SCHEMA,
    schemaVersion: STRATEGIC_OPPORTUNITY_SCHEMA_VERSION,
    opportunities,
    scans: [],
    policy: { maxOpenCandidates: 8, preferPortfolioBalance: true, horizons: ['short_term', 'medium_term', 'long_term', 'exploratory'], quantityIsNotAGoal: true },
    updatedAt: anchor,
  };
  write(path.join('workforce', 'strategic-opportunities', 'registry.json'), json(opportunityStore));

  // Human-in-the-loop: historical decisions plus drafts waiting for a person. None can be dispatched.
  const actions: HitlActionAuthorisation[] = [];
  const hitlRow = (input: {
    id: string;
    channel: string;
    title: string;
    body: string;
    day: number;
    requestedBy: string;
    state: HitlState;
    note?: string;
    campaignId?: string;
    subjectEntityId?: string;
  }): HitlActionAuthorisation => {
    const action = approvalAction(input.channel);
    const created = at(past(input.day));
    const decided = at(past(input.day), 15);
    const requester = { kind: 'employee' as const, id: ids.employee(input.requestedBy), label: nameOf(input.requestedBy) };
    const decidedState = input.state !== 'pending_approval' && input.state !== 'revision_requested';
    return {
      id: input.id,
      schema: HITL_SCHEMA,
      schemaVersion: HITL_SCHEMA_VERSION,
      organisationId: ids.company,
      requestingEmployeeId: ids.employee(input.requestedBy),
      ...(input.campaignId ? { campaignId: input.campaignId } : {}),
      ...(input.subjectEntityId ? { subjectEntityId: input.subjectEntityId, subjectEntityType: 'promotion' } : {}),
      actionType: action.actionType,
      targetSystem: action.targetSystem,
      connectorMode: 'draft_only',
      risk: action.risk,
      state: input.state,
      binding: bindPayload({ channel: input.channel, title: input.title, body: input.body }),
      preview: {
        title: input.title,
        body: input.body,
        ...(input.note ? { reason: input.note } : {}),
        warnings: ['Synthetic demo fixture. Approving it cannot authorise a real external action.'],
      },
      ...(input.state === 'approved' || input.state === 'completed' ? { approvedAt: decided, approvedBy: SYNTHETIC_APPROVER } : {}),
      ...(input.state === 'rejected' ? { rejectedAt: decided, rejectedBy: SYNTHETIC_APPROVER, rejectionReason: input.note ?? 'Rejected.' } : {}),
      ...(input.state === 'completed'
        ? { executedAt: decided, executionResult: { ok: true, message: 'Recorded as part of the fictional history. MCC did not send this.' } }
        : {}),
      createdAt: created,
      updatedAt: decidedState ? decided : created,
      audit: [
        { at: created, by: requester, kind: 'requested', detail: FIXTURE_NOTE },
        ...(decidedState || input.state === 'revision_requested'
          ? [{ at: decided, by: SYNTHETIC_APPROVER, kind: input.state, ...(input.note ? { detail: input.note } : {}) }]
          : []),
      ],
    };
  };
  for (const approval of s.approvals) {
    const campaign = approval.campaignKey ? s.campaigns.find((item) => item.key === approval.campaignKey) : undefined;
    actions.push(hitlRow({
      id: ids.mint('HITL', approval.key),
      channel: approval.channel,
      title: approval.title,
      body: approval.body,
      day: approval.day,
      requestedBy: approval.requestedBy,
      state: approval.state as DemoApproval['state'],
      ...(approval.decisionNote ? { note: approval.decisionNote } : {}),
      ...(campaign ? { campaignId: ids.mint('CAMPAIGN', campaign.key) } : {}),
    }));
  }
  for (const { campaign, post } of pendingPosts(pkg)) {
    actions.push(hitlRow({
      id: ids.mint('HITL', post.key),
      channel: post.channel,
      title: post.title,
      body: post.body,
      day: post.day,
      requestedBy: campaign.owner,
      state: 'pending_approval',
      campaignId: ids.mint('CAMPAIGN', campaign.key),
      subjectEntityId: ids.mint('PROMO', post.key),
    }));
  }
  const hitl: HitlStore = { schema: HITL_SCHEMA, schemaVersion: HITL_SCHEMA_VERSION, updatedAt: anchor, actions };
  write(path.join('workforce', 'hitl', 'authorisations.json'), json(hitl));

  // News: fictional feeds that never refresh on their own.
  const categories = [...new Set([...s.news.feeds.map((feed) => feed.category), ...s.news.items.map((item) => item.category)])];
  const folderId = (category: string) => `folder-${slug(category)}`;
  const feedId = (key: string) => ids.mint('NFEED', key);
  const itemId = (key: string) => ids.mint('NEWS', key);
  const news: NewsIntelligenceStore = {
    schema: NEWS_INTEL_SCHEMA,
    schemaVersion: NEWS_INTEL_SCHEMA_VERSION,
    config: { ...defaultNewsConfig(), refreshInterval: 'manual', aiMode: 'disabled', paused: true },
    folders: categories.map((category) => ({ id: folderId(category), title: category })),
    feeds: s.news.feeds.map((feed) => ({
      id: feedId(feed.key),
      title: feed.title,
      url: feed.url,
      enabled: false,
      folderId: folderId(feed.category),
      tags: [feed.category, DEMO_FIXTURE_TAG],
      lastFetchedAt: at(-1),
      lastSuccessAt: at(-1),
      itemCount: s.news.items.filter((item) => item.feedKey === feed.key).length,
    })),
    profiles: [{
      id: 'profile-organisation',
      title: `${pkg.name} interests`,
      enabled: true,
      scope: 'organisation',
      topics: categories,
      keywords: [],
      entities: [],
      excludedSubjects: [],
      preferredFeedIds: s.news.feeds.map((feed) => feedId(feed.key)),
      languages: ['en'],
      projectIds: [],
      objectiveIds: [],
      contextSeedIds: [],
      relevanceThreshold: 0.5,
      freshnessHours: 24 * 30,
      createdAt: at(-120),
      updatedAt: anchor,
    }],
    items: [...s.news.items].sort((a, b) => b.day - a.day).map((item) => ({
      id: itemId(item.key),
      feedId: feedId(item.feedKey),
      guid: `demo:${pkg.id}:${item.key}`,
      title: item.title,
      author: 'Synthetic fixture',
      summary: item.summary,
      publishedAt: at(past(item.day), 7),
      fetchedAt: at(past(item.day), 8),
      contentFingerprint: hash(`${item.title}\n${item.summary}`),
      categories: [item.category],
      language: 'en',
      read: item.day < -7,
      ...(item.saved ? { saved: true } : {}),
      relevance: {
        score: item.relevance,
        reasons: [`Matches ${item.category}.`, ...(item.opportunityKey ? [`Linked to opportunity “${ref(item.opportunityKey)?.title ?? s.opportunities.find((o) => o.key === item.opportunityKey)?.title ?? item.opportunityKey}”.`] : [])],
        marketingCandidate: item.relevance >= 0.75,
        analysedAt: at(past(item.day), 9),
        analysedBy: 'rules',
      },
      analysisStatus: 'scored',
    })),
    digests: s.news.digests.map((digest) => ({
      id: ids.mint('NDIGEST', digest.key),
      title: digest.title,
      createdAt: at(past(digest.day), 8),
      windowLabel: at(past(digest.day)).slice(0, 10),
      profileId: 'profile-organisation',
      itemIds: digest.itemKeys.map(itemId),
      markdown: [
        `# ${digest.title}`,
        '',
        digest.summary,
        '',
        ...digest.itemKeys.flatMap((key) => {
          const item = s.news.items.find((row) => row.key === key);
          return item ? [`- **${item.title}** — ${item.summary}`] : [];
        }),
        '',
        `_${FIXTURE_NOTE}_`,
        '',
      ].join('\n'),
    })),
    metrics: {
      fetchedTotal: s.news.items.length,
      newArticles: s.news.items.filter((item) => item.day >= -7).length,
      duplicates: 0,
      relevantCandidates: s.news.items.filter((item) => item.relevance >= 0.5).length,
      aiEvaluations: 0,
      failedFeeds: 0,
      lastRefreshAt: at(-1),
    },
    updatedAt: anchor,
  };
  write(path.join('workforce', 'news-intelligence', 'registry.json'), json(news));
  for (const file of demoFolioFiles({
    now: anchor,
    feeds: s.news.feeds,
    items: s.news.items.slice(0, 2).map((item) => ({
      key: item.key,
      title: item.title,
      summary: item.summary,
      feedKey: item.feedKey,
      publishedAt: at(item.day, 9),
    })),
  })) {
    write(file.relative, file.body);
  }

  // Campaigns: one content asset per campaign carries its promotions.
  const resultMetricIds = Object.fromEntries(METRIC_RESULT_KEYS.map((key) => [key, ids.mint('METRIC', `campaign.${key}`)])) as Record<(typeof METRIC_RESULT_KEYS)[number], string>;
  if (s.campaigns.some((campaign) => campaign.posts.some((post) => post.results))) {
    for (const key of METRIC_RESULT_KEYS) {
      write(path.join('metrics', 'definitions', `${resultMetricIds[key]}.json`), json({
        $schema: `${SCHEMA_BASE}/metric-definition`,
        schemaVersion: '1.0.0',
        id: resultMetricIds[key],
        entityType: 'metric_definition',
        title: `Campaign ${key}`,
        key: `campaign.${key}`,
        description: `Synthetic ${key} recorded for fixture posts. Not real platform data.`,
        unit: 'count',
        category: 'marketing',
        direction: 'higher_better',
        aggregation: 'latest_per_promotion_sum',
        status: 'active',
        createdAt: at(-365),
        updatedAt: anchor,
        fields: { provenance: DEMO_FIXTURE_ORIGIN },
      }));
    }
  }
  const baseSiteUrl = (pkg.profile.identity.links?.[0]?.url ?? `https://${pkg.id}.example.com`).replace(/\/+$/, '');
  for (let campaignIdx = 0; campaignIdx < s.campaigns.length; campaignIdx += 1) {
    const campaign = s.campaigns[campaignIdx]!;
    const campaignId = ids.mint('CAMPAIGN', campaign.key);
    const assetId = ids.mint('ASSET', campaign.key);
    const dir = assetDir(pkg, campaign);
    const slug = campaignSlug(campaign);
    const code = `${pkg.id.slice(0, 3).toUpperCase()}-${String(campaignIdx + 1).padStart(2, '0')}`;
    const assetPageUrl = `${baseSiteUrl}/assets/${slug}`;
    const projectId = campaign.projectKey ? ref(campaign.projectKey)?.id : undefined;
    write(path.join(dir, 'asset.json'), json({
      $schema: `${SCHEMA_BASE}/asset`,
      schemaVersion: '1.0.0',
      id: assetId,
      entityType: 'asset',
      title: `${campaign.title} content`,
      slug: `${slug}-content`,
      code,
      assetType: 'media_collection',
      status: campaign.status === 'completed' ? 'published' : campaign.status === 'planned' ? 'drafting' : 'active_development',
      priority: campaign.status === 'active' ? 'high' : 'medium',
      ipId: ids.ip,
      links: [
        {
          id: `link-${slug}-url`,
          kind: 'url',
          label: `${campaign.title} brief`,
          value: assetPageUrl,
        },
        {
          id: `link-${slug}-gh`,
          kind: 'github_repo',
          label: 'Source repository',
          value: `${pkg.id}-demo/${slug}`,
        },
      ],
      tags: [DEMO_FIXTURE_TAG, 'campaign-content'],
      createdAt: at(past(campaign.startDay - 14)),
      updatedAt: anchor,
      extensions: { provenance: DEMO_FIXTURE_ORIGIN, campaignId, catalogCode: code },
    }));
    write(
      path.join(dir, 'summary.md'),
      `# ${campaign.title} content\n\n${campaign.objective}\n\n- **Audience:** ${campaign.audience}\n- **Brief URL:** ${assetPageUrl}\n`,
    );
    const pending = campaign.posts.some((post) => post.state === 'pending_approval');
    write(path.join('ip', pkg.ip.slug, 'campaigns', campaignSlug(campaign), 'campaign.json'), json({
      $schema: `${SCHEMA_BASE}/campaign`,
      schemaVersion: '1.0.0',
      id: campaignId,
      entityType: 'campaign',
      title: campaign.title,
      slug: campaignSlug(campaign),
      status: campaign.status === 'paused' ? 'active' : campaign.status,
      ipId: ids.ip,
      ...(projectId ? { projectId } : {}),
      assetIds: [assetId],
      channels: [...new Set(campaign.channels.map(promotionChannel))],
      deliverables: campaign.posts.map((post) => ({
        title: post.title,
        channel: promotionChannel(post.channel),
        status: post.state === 'published_fixture' ? 'done' : post.state === 'draft' ? 'in_progress' : 'planned',
        dueAt: at(post.day, 10),
      })),
      approvalState: campaign.status === 'completed' ? 'approved' : pending ? 'pending_review' : 'draft',
      startsAt: at(campaign.startDay),
      endsAt: at(campaign.endDay, 18),
      objective: campaign.objective,
      audience: campaign.audience,
      keyMessage: campaign.brief,
      notes: [
        `Owner: ${nameOf(campaign.owner)}.`,
        ...(campaign.status === 'paused' ? ['Paused.'] : []),
        ...(campaign.outcome ? [`Outcome: ${campaign.outcome}`] : []),
        'Published posts in this campaign are historical fixtures. Their results are synthetic, not real platform data.',
      ].join(' '),
    }));
    for (const post of campaign.posts) {
      const promotionId = ids.mint('PROMO', post.key);
      const published = post.state === 'published_fixture';
      write(path.join(dir, 'promotions', `${promotionId}.json`), json({
        $schema: `${SCHEMA_BASE}/promotion`,
        schemaVersion: '1.0.0',
        id: promotionId,
        entityType: 'promotion',
        title: post.title,
        assetId,
        campaignId,
        channel: promotionChannel(post.channel),
        status: published ? 'published' : 'planned',
        body: post.body,
        ...(published ? { tags: [DEMO_FIXTURE_TAG] } : {}),
        scheduledAt: at(post.day, 10),
        approvalState: published || post.state === 'scheduled' ? 'approved' : post.state === 'pending_approval' ? 'pending_review' : 'draft',
        provenance: { sourceKind: published ? 'import' : 'human' },
        ...(published ? { publishedAt: at(past(post.day), 10) } : {}),
      }));
      if (!post.results) continue;
      for (const key of METRIC_RESULT_KEYS) {
        const id = ids.mint('OBS', `${post.key}.${key}`);
        write(path.join('metrics', 'observations', `${id}.json`), json({
          $schema: `${SCHEMA_BASE}/metric-observation`,
          schemaVersion: '1.0.0',
          id,
          entityType: 'metric_observation',
          title: `${post.title} — ${key}`,
          metricId: resultMetricIds[key],
          value: post.results[key],
          observedAt: at(past(post.day + 7), 12),
          note: 'Synthetic fixture result. Not real platform data.',
          ipId: ids.ip,
          assetId,
          campaignId,
          promotionId,
          createdAt: at(past(post.day + 7), 12),
          fields: { provenance: DEMO_FIXTURE_ORIGIN },
        }));
      }
    }
  }

  // Operational metrics.
  for (const metric of s.metrics) {
    const metricId = ids.mint('METRIC', metric.key);
    const projectId = metric.projectKey ? ref(metric.projectKey)?.id : undefined;
    write(path.join('metrics', 'definitions', `${metricId}.json`), json({
      $schema: `${SCHEMA_BASE}/metric-definition`,
      schemaVersion: '1.0.0',
      id: metricId,
      entityType: 'metric_definition',
      title: metric.title,
      key: slug(metric.key),
      unit: metric.unit,
      category: 'operations',
      direction: metric.direction === 'higher_is_better' ? 'higher_better' : 'lower_better',
      aggregation: 'latest',
      ...(metric.target !== undefined ? { target: metric.target } : {}),
      status: 'active',
      createdAt: at(past(metric.observations[0]?.[0] ?? -90)),
      updatedAt: anchor,
      fields: { provenance: DEMO_FIXTURE_ORIGIN, ...(projectId ? { projectId } : {}) },
    }));
    metric.observations.forEach(([day, value], n) => {
      const id = ids.mint('OBS', `${metric.key}.${n}`);
      write(path.join('metrics', 'observations', `${id}.json`), json({
        $schema: `${SCHEMA_BASE}/metric-observation`,
        schemaVersion: '1.0.0',
        id,
        entityType: 'metric_observation',
        title: `${metric.title} — ${at(past(day)).slice(0, 10)}`,
        metricId,
        value,
        observedAt: at(past(day), 17),
        createdAt: at(past(day), 17),
        fields: { provenance: DEMO_FIXTURE_ORIGIN },
      }));
    });
  }

  // Finance: spend against plan per period, derived from the budget lines.
  const currency = s.budget.currency;
  for (const period of budgetPeriods(pkg)) {
    const lines = s.budget.lines.filter((line) => line.period === period);
    const planned = lines.reduce((sum, line) => sum + line.planned, 0);
    const actual = lines.reduce((sum, line) => sum + line.actual, 0);
    const metricId = ids.mint('METRIC', `budget.${period}`);
    write(path.join('metrics', 'definitions', `${metricId}.json`), json({
      $schema: `${SCHEMA_BASE}/metric-definition`,
      schemaVersion: '1.0.0',
      id: metricId,
      entityType: 'metric_definition',
      title: `Spend against plan — ${period}`,
      key: `budget.${slug(period)}`,
      description: `Actual spend as a percentage of planned spend for ${period}, from the budget lines in the finance overview.`,
      unit: '%',
      category: 'finance',
      direction: 'lower_better',
      aggregation: 'latest',
      target: 100,
      status: 'active',
      createdAt: at(-180),
      updatedAt: anchor,
      fields: { provenance: DEMO_FIXTURE_ORIGIN, currency, planned, actual },
    }));
    const obsId = ids.mint('OBS', `budget.${period}`);
    write(path.join('metrics', 'observations', `${obsId}.json`), json({
      $schema: `${SCHEMA_BASE}/metric-observation`,
      schemaVersion: '1.0.0',
      id: obsId,
      entityType: 'metric_observation',
      title: `Spend against plan — ${period}`,
      metricId,
      value: planned ? Math.round((actual / planned) * 1000) / 10 : 0,
      observedAt: at(0, 8),
      note: `${actual.toLocaleString('en-GB')} ${currency} spent of ${planned.toLocaleString('en-GB')} ${currency} planned.`,
      createdAt: at(0, 8),
      fields: { provenance: DEMO_FIXTURE_ORIGIN },
    }));
  }
  const money = (value: number) => `${value.toLocaleString('en-GB')} ${currency}`;
  const totals = s.budget.lines.reduce((sum, line) => ({ planned: sum.planned + line.planned, actual: sum.actual + line.actual, forecast: sum.forecast + line.forecast }), { planned: 0, actual: 0, forecast: 0 });
  write(path.join('knowledge-vault', 'organization', 'budget-and-capacity.md'), [
    `# Budget and capacity`,
    '',
    `Figures in ${currency}. Variance is actual minus planned. Forecast is the expected final spend for the period.`,
    '',
    '| Line | Period | Category | Owner | Planned | Actual | Forecast | Variance |',
    '| --- | --- | --- | --- | ---: | ---: | ---: | ---: |',
    ...s.budget.lines.map((line) =>
      `| ${line.title} | ${line.period} | ${line.category} | ${nameOf(line.owner)} | ${money(line.planned)} | ${money(line.actual)} | ${money(line.forecast)} | ${money(line.actual - line.planned)} |`),
    `| **Total** | | | | **${money(totals.planned)}** | **${money(totals.actual)}** | **${money(totals.forecast)}** | **${money(totals.actual - totals.planned)}** |`,
    '',
    '## Capacity',
    '',
    '| Resource | Period | Available | Allocated | Utilisation |',
    '| --- | --- | ---: | ---: | ---: |',
    ...s.budget.capacity.map((row) =>
      `| ${row.resource}${row.projectKey && ref(row.projectKey) ? ` (${ref(row.projectKey)?.title})` : ''} | ${row.period} | ${row.available} ${row.unit} | ${row.allocated} ${row.unit} | ${row.available ? Math.round((row.allocated / row.available) * 100) : 0}% |`),
    '',
    `_${FIXTURE_NOTE}_`,
    '',
  ].join('\n'));

  // AI spend: one organisation policy, nothing spent. Demos run on the mock provider unless live AI is opted in.
  const budgetId = ids.mint('BUDGET', 'organisation');
  write(path.join('workforce', 'budgets', `${budgetId}.json`), json({
    $schema: `${SCHEMA_BASE}/budget_policy`,
    schemaVersion: '1.0.0',
    id: budgetId,
    entityType: 'budget_policy',
    title: `${pkg.name} AI spend`,
    organizationId: ids.company,
    scope: 'organization',
    scopeId: ids.company,
    monthlyLimit: 25,
    perAssignmentLimit: 3,
    perExecutionLimit: 1,
    spent: 0,
    reserved: 0,
    allowPaidFallback: false,
    createdAt: at(-30),
    updatedAt: anchor,
  }));
  const resources: ResourceEconomicsStore = {
    schema: RESOURCE_ECONOMICS_SCHEMA,
    schemaVersion: RESOURCE_ECONOMICS_SCHEMA_VERSION,
    pools: [
      {
        id: 'pool-ai-inference',
        kind: 'ai_inference_budget',
        title: 'AI inference budget',
        unit: 'usd',
        capacity: { value: 25, unit: 'usd', provenance: 'observed', note: 'Monthly limit from the organisation spend policy.' },
        reserved: { value: 0, unit: 'usd', provenance: 'observed' },
        allocated: { value: 0, unit: 'usd', provenance: 'observed' },
        consumed: { value: 0, unit: 'usd', provenance: 'observed', note: 'Demo libraries use the mock provider until live AI is turned on.' },
        hardLimit: 25,
        refillPolicy: 'monthly',
      },
      {
        id: 'pool-human-approval',
        kind: 'human_approval',
        title: 'Human approvals',
        unit: 'approvals',
        capacity: { value: 10, unit: 'approvals', provenance: 'assumed', note: 'Reviews a person can handle in a week.' },
        reserved: { value: actions.filter((row) => row.state === 'pending_approval').length, unit: 'approvals', provenance: 'observed' },
        allocated: { value: 0, unit: 'approvals', provenance: 'observed' },
        consumed: { value: 0, unit: 'approvals', provenance: 'observed' },
        refillPolicy: 'manual',
      },
    ],
    demands: [],
    reservations: [],
    plans: [],
    actuals: [],
    diagnostics: [],
    policy: { strategy: 'balanced', fairnessWeight: 0.5, preventStarvation: true, securityGatesImmutable: true },
    updatedAt: anchor,
  };
  write(path.join('workforce', 'resource-economics', 'registry.json'), json(resources));

  // Meeting Room example (synthetic — distinct from live organisational meetings).
  {
    const cosId = ids.employee('cos');
    const meetingId = ids.mint('MROOM', 'demo-meeting');
    const when = at(past(3), 14);
    write(path.join('workforce', 'meeting-room', 'registry.json'), json({
      schema: 'mcc.meeting-room',
      schemaVersion: 1,
      updatedAt: when,
      meetings: [{
        id: meetingId,
        libraryId: ids.company,
        title: pkg.id === 'emberforge'
          ? 'Narrative direction — Echoes of Aether (demo fixture)'
          : pkg.id === 'meridian'
            ? 'Engineering change & supplier risk (demo fixture)'
            : 'Evidence review & grant planning (demo fixture)',
        purpose: 'Synthetic example meeting for Meeting Room demos — not a live organisational record.',
        mode: 'text',
        status: 'concluded',
        templateId: pkg.id === 'watershed' ? 'research-committee' : pkg.id === 'meridian' ? 'technical-architecture' : 'creative-editorial',
        moderatorEmployeeId: cosId,
        humanAttendeeIds: ['human'],
        participants: [
          { employeeId: cosId, displayName: nameOf('cos'), roleLabel: 'Chief of Staff', isModerator: true, canSpeak: true, invitedAt: when },
        ],
        agenda: [
          { id: ids.mint('MAG', 'a1'), title: 'Context', order: 0, status: 'done' },
          { id: ids.mint('MAG', 'a2'), title: 'Options', order: 1, status: 'done' },
          { id: ids.mint('MAG', 'a3'), title: 'Next steps', order: 2, status: 'done' },
        ],
        attachments: [],
        turns: [
          {
            id: ids.mint('MTRN', 't1'),
            seq: 1,
            kind: 'human',
            speakerId: 'human',
            speakerName: 'Principal',
            text: 'Open with the key constraint and invite relevant specialists only.',
            createdAt: when,
          },
          {
            id: ids.mint('MTRN', 't2'),
            seq: 2,
            kind: 'moderator',
            speakerId: cosId,
            speakerName: nameOf('cos'),
            text: 'Agreed — we will keep turns selective, record dissent, and leave approval to you.',
            createdAt: when,
          },
        ],
        decisions: [{
          id: ids.mint('MDEC', 'd1'),
          question: 'Proceed with the recommended option after human review?',
          alternatives: ['Defer', 'Proceed after review'],
          recommendation: 'Proceed after review',
          supportingTurnIds: [],
          dissentingViews: [],
          evidenceRefs: [],
          requiredAuthority: 'human_principal',
          status: 'proposed',
          createdAt: when,
          updatedAt: when,
        }],
        actionItems: [{
          id: ids.mint('MACT', 'act1'),
          title: 'Prepare follow-up brief for the principal',
          status: 'accepted',
          sourceTurnIds: [],
          createdAt: when,
          updatedAt: when,
        }],
        openQuestions: ['What evidence is still missing?'],
        summary: 'Demo fixture meeting — reopen Meeting Room to continue with live employee turns.',
        deliverableIds: [],
        budget: {
          maxAiTurns: 24,
          maxDurationMs: 3600000,
          costCeilingUsd: 5,
          aiTurnsUsed: 1,
          costUsdUsed: 0,
          startedAt: when,
          endedAt: when,
        },
        startedAt: when,
        concludedAt: when,
        version: 1,
        createdAt: when,
        updatedAt: when,
      }],
    }));
  }

  // Application Studio example (real scaffolded source under applications/).
  {
    const when = at(past(2), 11);
    const templateId = pkg.id === 'emberforge'
      ? 'emberforge-game-kpi'
      : pkg.id === 'meridian'
        ? 'meridian-production-planner'
        : pkg.id === 'watershed'
          ? 'watershed-environment'
          : 'interactive-dashboard';
    const projectId = ids.mint('APP', 'demo-app');
    const title = pkg.id === 'emberforge'
      ? 'Echoes live-ops KPI dashboard'
      : pkg.id === 'meridian'
        ? 'Production & delivery scenario planner'
        : 'Watershed environmental monitoring';
    const objective = pkg.id === 'emberforge'
      ? 'Monitor DAU, revenue and retention by mode for Echoes of Aether.'
      : pkg.id === 'meridian'
        ? 'Compare base vs overtime capacity against weekly demand.'
        : 'Monitor turbidity and dissolved oxygen across field sites.';
    const sourceRelativePath = `applications/${projectId}`;
    const files = buildScaffoldFiles(templateId, title);
    for (const file of files) {
      write(path.join(sourceRelativePath, file.relativePath), file.contents.endsWith('\n') ? file.contents : `${file.contents}\n`);
    }
    write(path.join('workforce', 'application-studio', 'registry.json'), json({
      schema: 'mcc.application-studio',
      schemaVersion: 1,
      updatedAt: when,
      projects: [{
        id: projectId,
        libraryId: ids.company,
        title,
        objective,
        applicationClass: templateId.includes('planner') || templateId.includes('production') ? 'analytical-tool' : 'interactive-dashboard',
        templateId,
        sourceRelativePath,
        stack: { runtime: 'static-web', language: 'html-js', bundler: 'none', uiFramework: 'vanilla', charting: 'canvas' },
        specification: {
          ...emptyApplicationSpec(objective),
          acceptanceCriteria: ['filters or controls work', 'preview starts on loopback', 'export or recalculate works'],
        },
        requirementsText: objective,
        dependencies: [],
        dataBindings: files.some((f) => f.relativePath.startsWith('data/'))
          ? [{ id: ids.mint('ADAT', 'demo-data'), kind: 'bundled-json', label: 'Bundled dataset', relativePath: 'data/dataset.json' }]
          : [],
        runtimeConfig: {},
        environmentVariables: {},
        previewConfig: { entryRelativePath: 'app', allowedHosts: ['127.0.0.1', 'localhost'] },
        versionHistory: [{ id: ids.mint('AREV', 'v1'), label: 'v1', createdAt: when, summary: `Demo scaffold (${templateId})` }],
        relatedWorkSpecificationIds: [],
        verificationEvidenceIds: [],
        deploymentState: 'development',
        deliverableIds: [],
        runtime: stoppedRuntime(),
        version: 1,
        createdAt: when,
        updatedAt: when,
      }],
    }));
  }

  // Scenario Laboratory example (executable parametric model — not a second Digital Twin).
  {
    const when = at(past(1), 15);
    const modelId = pkg.id === 'emberforge'
      ? 'game-budget-release'
      : pkg.id === 'meridian'
        ? 'production-capacity'
        : pkg.id === 'watershed'
          ? 'funding-allocation'
          : 'financial-projection';
    const model = modelById(modelId)!;
    const projectId = ids.mint('SLP', 'demo-scenario');
    const variantId = ids.mint('SLV', 'baseline');
    const title = pkg.id === 'emberforge'
      ? 'Echoes budget & release scenarios'
      : pkg.id === 'meridian'
        ? 'Capacity vs supplier disruption'
        : 'Riverbend funding allocation scenarios';
    write(path.join('workforce', 'scenario-laboratory', 'registry.json'), json({
      schema: 'mcc.scenario-laboratory',
      schemaVersion: 1,
      updatedAt: when,
      projects: [{
        id: projectId,
        libraryId: ids.company,
        title,
        objective: model.description,
        modelId: model.id,
        modelVersion: model.version,
        baselineVariantId: variantId,
        variants: [{
          id: variantId,
          label: 'Baseline',
          kind: 'baseline',
          differsFromBaseline: [],
          parameters: defaultParametersFor(model),
        }],
        constraints: [],
        dataSourceNotes: ['Demo fixture — synthetic assumptions for Scenario Lab.'],
        unitNotes: model.parameters.map((p) => `${p.id}: ${p.unit}`),
        simulationConfig: defaultSimulationConfig({ seed: 42 }),
        runs: [],
        validationEvidenceIds: [],
        conclusions: [],
        relatedAssumptionIds: [],
        relatedDecisionIds: [],
        relatedDeliverableIds: [],
        relatedTwinRunIds: [],
        relatedWorkSpecificationIds: [],
        version: 1,
        createdAt: when,
        updatedAt: when,
      }],
    }));
  }

  // External Collaboration Portal fixture (synthetic — real invite send disabled).
  {
    const when = at(past(1), 16);
    const packageId = ids.mint('XPKG', 'demo-portal');
    const inviteId = ids.mint('XINV', 'demo-invite');
    const grantId = ids.mint('XGRN', 'demo-grant');
    const title = pkg.id === 'emberforge'
      ? 'Beta tester review — story trailer pack'
      : pkg.id === 'meridian'
        ? 'Customer design approval — fixture drawing'
        : 'Research collaborator review — evidence annex';
    const resourceTitle = pkg.id === 'emberforge'
      ? 'Story trailer brief'
      : pkg.id === 'meridian'
        ? 'GS-12 fixture drawing'
        : 'Year 2 evidence annex draft';
    const resourceId = pkg.id === 'emberforge'
      ? 'doc-trailer-brief'
      : pkg.id === 'meridian'
        ? 'doc-ecr-gs12'
        : 'doc-grant-report-draft';
    const email = pkg.id === 'emberforge'
      ? 'beta.tester@example.com'
      : pkg.id === 'meridian'
        ? 'customer.approver@example.com'
        : 'collaborator@example.org';
    const role = pkg.id === 'meridian' ? 'approver' as const : 'reviewer' as const;
    write(path.join('workforce', 'external-collaboration', 'registry.json'), json({
      schema: 'mcc.external-collaboration',
      schemaVersion: 1,
      updatedAt: when,
      invitations: [{
        id: inviteId,
        libraryId: ids.company,
        email,
        displayName: pkg.id === 'emberforge' ? 'Beta Tester (demo)' : pkg.id === 'meridian' ? 'Customer Approver (demo)' : 'Research Collaborator (demo)',
        role,
        permissions: DEFAULT_PERMISSIONS_BY_ROLE[role],
        grants: [
          { id: grantId, kind: 'review_package', resourceId: packageId, title },
          { id: ids.mint('XGRN', 'demo-doc'), kind: 'document', resourceId, title: resourceTitle },
        ],
        reviewPackageId: packageId,
        status: 'pending',
        tokenHash: 'demo-fixture-not-a-real-token-hash',
        tokenHint: 'demo…fix',
        expiresAt: at(past(-14), 12),
        createdAt: when,
        updatedAt: when,
        sendAttempted: false,
        audit: [{ at: when, actor: 'demo-fixture', event: 'invitation_created', detail: 'Synthetic — send disabled' }],
      }],
      collaborators: [],
      packages: [{
        id: packageId,
        libraryId: ids.company,
        title,
        objective: 'Synthetic external review package for demo — not a live invitation.',
        instructions: 'Open External Portal and create a fresh invitation for a real local token session. This fixture invitation cannot be accepted.',
        permittedActions: ['read', 'comment', 'submit_feedback'],
        grants: [{ id: ids.mint('XGRN', 'pkg-doc'), kind: 'document', resourceId, title: resourceTitle }],
        feedbackForm: [
          { id: 'overall', label: 'Overall assessment', kind: 'text' },
          { id: 'ready', label: 'Ready to proceed?', kind: 'yes_no' },
        ],
        status: 'open',
        versionLabel: 'v1',
        deliverableIds: [],
        documentIds: [resourceId],
        createdAt: when,
        updatedAt: when,
      }],
      comments: [],
      feedback: [],
      audit: [{ at: when, actor: 'demo-fixture', event: 'package_created', detail: packageId }],
    }));
  }

  // Memory Explorer saved views (bookmarks only — graph federates live decisions/assumptions).
  {
    const when = at(past(-1), 11);
    const viewId = ids.mint('MVIEW', 'demo');
    const focusTitle = pkg.id === 'emberforge'
      ? 'Narrative canon decision trail'
      : pkg.id === 'meridian'
        ? 'Engineering evidence trail'
        : 'Research claim trail';
    const query = pkg.id === 'emberforge'
      ? 'canon'
      : pkg.id === 'meridian'
        ? 'ECR'
        : 'evidence';
    write(path.join('workforce', 'memory-explorer', 'registry.json'), json({
      schema: 'mcc.memory-explorer',
      schemaVersion: 1,
      updatedAt: when,
      views: [{
        id: viewId,
        title: focusTitle,
        query,
        mode: 'graph',
        relationFilters: [],
        kindFilters: [],
        notes: 'Synthetic bookmark — Memory Explorer federates Decision Journal and Assumptions; not a second knowledge DB.',
        createdAt: when,
        updatedAt: when,
      }],
    }));
  }

  // Executive Command prefs + synthetic briefing history (projection reads live Attention/HITL/Deliverables).
  {
    const when = at(past(-1), 12);
    const briefId = ids.mint('BRIEF', 'demo');
    const headline = pkg.id === 'emberforge'
      ? 'Release risks and art deliverables need attention'
      : pkg.id === 'meridian'
        ? 'Supplier and engineering approvals pending'
        : 'Grant deadline and research progress';
    write(path.join('workforce', 'executive-command', 'registry.json'), json({
      schema: 'mcc.executive-command',
      schemaVersion: 1,
      updatedAt: when,
      prefs: {
        depth: 'standard',
        format: 'text',
        quietNonCritical: false,
        relevantProjectIds: [],
        defaultLookbackHours: 24,
      },
      briefings: [{
        id: briefId,
        libraryId: ids.company,
        generatedAt: when,
        windowFrom: at(past(-1), 8),
        windowTo: when,
        depth: 'standard',
        format: 'text',
        headline,
        narrative: 'Synthetic demo briefing history — prepare a live briefing after opening the library. Empty windows are reported plainly; progress is not invented.',
        items: [],
        emptyActivity: false,
        unsubstantiatedCount: 0,
        sourceSummary: ['demo-fixture'],
      }],
      acks: [],
      lastVisitAt: when,
    }));
  }

  // Email Intelligence synthetic mailbox (OAuth not connected).
  {
    const when = at(past(-1), 13);
    const flavour = pkg.id === 'meridian' ? 'meridian' as const : pkg.id === 'watershed' ? 'watershed' as const : 'emberforge' as const;
    write(path.join('workforce', 'email-intelligence', 'registry.json'), json(
      buildDemoEmailIntelStore({ libraryId: ids.company, now: when, flavour }),
    ));
    write(path.join('workforce', 'business-operations', 'registry.json'), json(
      buildDemoBusinessOpsStore({ libraryId: ids.company, now: when, flavour }),
    ));
    write(path.join('workforce', 'advanced-operations', 'registry.json'), json(
      buildDemoAdvancedOpsStore({ libraryId: ids.company, now: when, flavour }),
    ));
  }

  // Model evaluations.
  for (const evaluation of s.evaluations) {
    const run: ModelEvaluationRun = {
      id: ids.mint('MEVAL', evaluation.key),
      startedAt: at(past(evaluation.day), 10),
      finishedAt: at(past(evaluation.day), 11),
      mode: 'deterministic',
      suiteTitle: `${evaluation.title} — ${nameOf(evaluation.employeeKey)} (historical fixture)`,
      budgetUsd: 0,
      totalCostUsd: 0,
      results: [{
        modelId: evaluation.model,
        domain: 'instruction_following',
        passed: evaluation.passed ? 1 : 0,
        total: 1,
        score: evaluation.score,
        avgLatencyMs: 0,
        costUsd: 0,
        costPerSuccessUsd: null,
        caseDetails: [{ caseId: evaluation.key, ok: evaluation.passed, detail: [evaluation.finding, evaluation.correction ? `Correction: ${evaluation.correction}` : ''].filter(Boolean).join(' ') }],
      }],
    };
    write(path.join('workforce', 'model-evaluations', `${run.id}.json`), json(run));
  }

  // Model Router usage budgets (BCC-tracked; not vendor dashboard scrapes). Emberforge only.
  if (pkg.id === 'emberforge') {
    const when = at(past(1), 12);
    // Seed Cursor coding_agent catalog so Softeng Model Router can resolve without a live --list-models refresh.
    const cursorSeed = discoverCursorCliModels({
      models: [
        { id: 'composer-2.5', label: 'Composer 2.5' },
        { id: 'composer-2', label: 'Composer 2' },
        { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
        { id: 'auto', label: 'Auto' },
      ],
      now: when,
    });
    const registry = emptyModelRegistryStore();
    const seedId = cursorSeed.entries[0]?.id ?? 'cursor:cursor-cli:composer-2.5';
    write(path.join('workforce', 'model-intelligence.json'), json({
      ...registry,
      entries: cursorSeed.entries,
      lastRefreshAt: when,
      lifecycleEvents: [{
        id: ids.mint('MLEV', 'cursor-seed'),
        kind: 'new_model',
        modelId: seedId,
        provider: 'cursor',
        summary: 'Demo fixture: Cursor CLI catalog seeded for Softeng Model Router.',
        detectedAt: when,
      }],
    }));
    write(path.join('workforce', 'model-usage', 'budgets.json'), json({
      version: '1.0.0',
      budgets: [{
        id: ids.mint('MBUD', 'weekly-router'),
        title: 'Weekly Model Router soft cap',
        scope: { organization: true },
        period: 'week',
        limitUsd: 15,
        softWarnRatio: 0.8,
        hardLimit: false,
        createdAt: when,
        updatedAt: when,
      }, {
        id: ids.mint('MBUD', 'glyph-image-runs'),
        title: 'Glyph image seat weekly runs',
        scope: { employeeId: ids.employee('graphic-designer'), organization: true },
        period: 'week',
        limitRuns: 40,
        softWarnRatio: 0.8,
        hardLimit: true,
        createdAt: when,
        updatedAt: when,
      }, {
        id: ids.mint('MBUD', 'softeng-employee'),
        title: 'Softeng weekly runs',
        scope: { employeeId: ids.employee('eng'), organization: true },
        period: 'week',
        limitRuns: 80,
        softWarnRatio: 0.8,
        hardLimit: false,
        createdAt: when,
        updatedAt: when,
      }],
      periodTotals: [],
    }));
  }

  // Workforce activity: completed assignments, approval decisions and evaluations.
  const event = (key: string, input: { title: string; day: number; category: string; actor?: string; projectKey?: string; severity?: 'info' | 'attention'; detail?: string }) => {
    const id = ids.mint('EVENT', key);
    const when = at(past(input.day), 16);
    const projectId = input.projectKey ? ref(input.projectKey)?.id : undefined;
    write(path.join('workforce', 'events', `${id}.json`), json({
      $schema: `${SCHEMA_BASE}/workforce_event`,
      schemaVersion: '1.0.0',
      id,
      entityType: 'workforce_event',
      title: input.title,
      organizationId: ids.company,
      at: when,
      category: input.category,
      ...(input.actor && names.has(input.actor) ? { actorEmployeeId: ids.employee(input.actor) } : {}),
      correlationId: `demo:${key}`,
      severity: input.severity ?? 'info',
      confidentiality: 'business',
      ...(projectId ? { projectId } : {}),
      detail: [input.detail, FIXTURE_NOTE].filter(Boolean).join(' '),
      createdAt: when,
      updatedAt: when,
    }));
  };
  for (const project of pkg.projects) {
    for (const row of project.tasks) {
      if (row[2] !== 'completed' || !row[3]) continue;
      event(`task.${row[0]}`, { title: `${nameOf(row[3])} completed “${row[1]}”`, day: row[5], category: 'assignment_completed', actor: row[3], projectKey: project.key });
    }
  }
  for (const approval of s.approvals) {
    if (approval.state === 'pending_approval') continue;
    event(`approval.${approval.key}`, {
      title: `Approval ${approval.state.replace('_', ' ')}: ${approval.title}`,
      day: approval.day,
      category: 'approval_decided',
      actor: approval.requestedBy,
      ...(approval.decisionNote ? { detail: approval.decisionNote } : {}),
    });
  }
  for (const evaluation of s.evaluations) {
    event(`evaluation.${evaluation.key}`, {
      title: `${evaluation.passed ? 'Evaluation passed' : 'Evaluation failed'}: ${evaluation.title}`,
      day: evaluation.day,
      category: 'model_evaluation',
      actor: evaluation.employeeKey,
      severity: evaluation.passed ? 'info' : 'attention',
      detail: evaluation.finding,
    });
  }

  // QA-driven Engineering history: the same event titles the Workforce service records at run time.
  for (const outcome of pkg.engineeringOutcomes ?? []) {
    const qaName = nameOf(outcome.qaKey);
    const engineerName = nameOf(outcome.assigneeKey);
    const keys = engineeringOutcomeKeys(outcome);
    const bounced = keys.length - 1;
    keys.slice(0, bounced).forEach((key, n) => {
      event(key, {
        title: `QA iterating (round ${n + 1}/${outcome.maxRounds}): ${qaName} sent findings back to ${engineerName} on “${outcome.title}”`,
        day: outcome.day - (bounced - n),
        category: 'decision',
        actor: outcome.qaKey,
        ...(outcome.projectKey ? { projectKey: outcome.projectKey } : {}),
        detail: outcome.finding ?? 'QA found an issue and returned it to the assignee on the same branch. The owner was not asked.',
      });
    });
    const changed = `${outcome.files.length} file(s): ${outcome.files.join(', ')}`;
    event(keys[keys.length - 1]!, {
      title: outcome.outcome === 'auto_merged'
        ? `QA-approved & merged by ${qaName}: “${outcome.title}” — ${outcome.files.length} file(s) into local main (not pushed).`
        : `Escalated to Owner: “${outcome.title}” — ${outcome.escalationReason ?? 'owner review required'}`,
      day: outcome.day,
      category: 'decision',
      actor: outcome.qaKey,
      severity: outcome.outcome === 'escalated' ? 'attention' : 'info',
      ...(outcome.projectKey ? { projectKey: outcome.projectKey } : {}),
      detail: `${outcome.summary} Verified in ${outcome.rounds} round(s) of ${outcome.maxRounds}. Changed ${changed}.${outcome.outcome === 'auto_merged' ? ' No owner Approve was needed and nothing was pushed.' : ' Waiting at To Approve with QA’s report.'}`,
    });
  }

  const briefing = deskBriefing(pkg.id);
  const conversationId = ids.mint('CONV', 'desk');
  const askedAt = at(past(-1), 9);
  const repliedAt = at(past(-1), 10);
  write(path.join('workforce', 'cto-conversations.json'), json({
    conversations: [{
      id: conversationId,
      employeeId: ids.employee('cos'),
      title: 'Desk briefing',
      createdAt: askedAt,
      updatedAt: repliedAt,
      origin: 'desktop',
    }],
  }));
  const chat = (key: string, title: string, category: 'instruction' | 'reply', when: string) => {
    const id = ids.mint('EVENT', key);
    write(path.join('workforce', 'events', `${id}.json`), json({
      $schema: `${SCHEMA_BASE}/workforce_event`,
      schemaVersion: '1.0.0',
      id,
      entityType: 'workforce_event',
      title,
      organizationId: ids.company,
      at: when,
      category,
      actorEmployeeId: ids.employee('cos'),
      correlationId: conversationId,
      severity: 'info',
      confidentiality: 'business',
      detail: FIXTURE_NOTE,
      createdAt: when,
      updatedAt: when,
    }));
  };
  chat('desk-ask', briefing.ask, 'instruction', askedAt);
  chat('desk-reply', briefing.reply, 'reply', repliedAt);
  // Consecutive Status lines — chat UI aggregates these into one bullet-list bubble.
  const statusChat = (key: string, title: string, when: string) => {
    const id = ids.mint('EVENT', key);
    write(path.join('workforce', 'events', `${id}.json`), json({
      $schema: `${SCHEMA_BASE}/workforce_event`,
      schemaVersion: '1.0.0',
      id,
      entityType: 'workforce_event',
      title,
      organizationId: ids.company,
      at: when,
      category: 'status',
      actorEmployeeId: ids.employee('cos'),
      correlationId: conversationId,
      severity: 'info',
      confidentiality: 'business',
      detail: FIXTURE_NOTE,
      createdAt: when,
      updatedAt: when,
    }));
  };
  const plusMinutes = (iso: string, minutes: number) =>
    new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();
  statusChat('desk-status-gather', 'Gathering Alpha, art batch, and festival notes for the desk brief.', plusMinutes(askedAt, 20));
  statusChat('desk-status-table', 'Formatting the milestone table for the reply.', plusMinutes(askedAt, 35));
  statusChat('desk-status-ready', 'Desk briefing is ready to review.', plusMinutes(askedAt, 50));
  // Intent-labelled system bubbles (Assignment / Decision / Blocker) — not clumped into Status.
  const systemChat = (
    key: string,
    title: string,
    category: 'objective_created' | 'decision' | 'blocker',
    when: string,
  ) => {
    const id = ids.mint('EVENT', key);
    write(path.join('workforce', 'events', `${id}.json`), json({
      $schema: `${SCHEMA_BASE}/workforce_event`,
      schemaVersion: '1.0.0',
      id,
      entityType: 'workforce_event',
      title,
      organizationId: ids.company,
      at: when,
      category,
      actorEmployeeId: ids.employee('cos'),
      correlationId: conversationId,
      severity: category === 'blocker' ? 'attention' : 'info',
      confidentiality: 'business',
      detail: FIXTURE_NOTE,
      createdAt: when,
      updatedAt: when,
    }));
  };
  systemChat(
    'desk-assignment',
    `Assignment recorded: Follow up on the ${pkg.name} desk briefing table.`,
    'objective_created',
    plusMinutes(repliedAt, 5),
  );
  systemChat(
    'desk-decision',
    `Decision: Keep the desk briefing table as the source of truth for today’s walkthrough.`,
    'decision',
    plusMinutes(repliedAt, 8),
  );
  systemChat(
    'desk-blocker',
    'Blocker: Waiting on owner confirmation before expanding the briefing scope.',
    'blocker',
    plusMinutes(repliedAt, 12),
  );

  // Attachment-bearing owner instruction from a non-engineering Desk routed to the Software Engineer.
  const routedPair = routedFixturePair(pkg);
  if (routedPair) {
    const { seEmp, nonEngEmp } = routedPair;
    const attId = `catt_${pkg.id}_sidebar_01`;
    const shotId = `catt_${pkg.id}_sidebar_shot`;
    const stagedRel = path.join('workforce', 'chat-attachments', 'staged', attId, 'compact-sidebar.txt');
    const shotRel = path.join('workforce', 'chat-attachments', 'staged', shotId, 'sidebar-shot.png');
    write(stagedRel, `Demo staged attachment (${pkg.name}): compact sidebar layout note.\n`);
    // Minimal 1×1 PNG so Assignments-row image chips can open the shared lightbox in demos.
    write(shotRel, Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    ));
    const routedTaskId = ids.task('routed-compact-sidebar');
    const routedAt = at(past(-1), 13);
    const routedReason = `this request is software/UI work and ${nonEngEmp.name} does not have software engineering capability.`;
    const routedReply = `Routed to ${seEmp.name} · ${seEmp.title} because ${routedReason}`;
    write(path.join('tasks', `${routedTaskId}.json`), json({
      $schema: 'mmg://schemas/task/1.0.0',
      schemaVersion: '1.0.0',
      id: routedTaskId,
      entityType: 'task',
      title: 'Make Workforce sidebar compact, collapsible, and resizable',
      status: 'backlog',
      priority: 'medium',
      startAt: routedAt,
      assignee: ids.employee(seEmp.key),
      assignment: {
        lifecycle: 'accepted',
        workKind: 'software',
        assigneeEmployeeId: ids.employee(seEmp.key),
        acceptedAt: routedAt,
        routedFromEmployeeId: ids.employee(nonEngEmp.key),
        routedReason,
        inputRefs: [attId, shotId],
        queueOrder: 0,
      },
      fields: {
        fixture: true,
        demoKey: 'routed-compact-sidebar',
        assigneeEmployeeId: ids.employee(seEmp.key),
      },
    }));
    const followUpTaskId = ids.task('queued-followup-tests');
    write(path.join('tasks', `${followUpTaskId}.json`), json({
      $schema: 'mmg://schemas/task/1.0.0',
      schemaVersion: '1.0.0',
      id: followUpTaskId,
      entityType: 'task',
      title: 'Add regression coverage for sidebar collapse',
      status: 'backlog',
      priority: 'medium',
      startAt: routedAt,
      assignee: ids.employee(seEmp.key),
      assignment: {
        lifecycle: 'accepted',
        workKind: 'software',
        assigneeEmployeeId: ids.employee(seEmp.key),
        acceptedAt: routedAt,
        queueOrder: 1,
      },
      fields: {
        fixture: true,
        demoKey: 'queued-followup-tests',
        assigneeEmployeeId: ids.employee(seEmp.key),
      },
    }));
    // Planned Softeng row Cosner/CTO can amend in place (same TaskId) without duplicating the queue.
    const amendTargetId = ids.task('planned-softeng-amend-target');
    write(path.join('tasks', `${amendTargetId}.json`), json({
      $schema: 'mmg://schemas/task/1.0.0',
      schemaVersion: '1.0.0',
      id: amendTargetId,
      entityType: 'task',
      title: 'Add drag-handle reorder for Assignments queue and stack secondary actions on a second row',
      description:
        'Working brief for Softeng: keep Executing pinned, allow drag reorder only within a status band, and put Amend/Reassign on a second action row. Owners may revise this description and acceptance criteria from Edit task while the row is still Planned/delegated.',
      status: 'planned',
      priority: 'high',
      startAt: routedAt,
      assignee: ids.employee(seEmp.key),
      assignment: {
        lifecycle: 'delegated',
        workKind: 'software',
        assigneeEmployeeId: ids.employee(seEmp.key),
        acceptanceCriteria: 'Status-banded FIFO Assignments queue (Executing top, active middle, Failed bottom); drag reorder within band only; secondary Amend/Reassign on a second action row.',
        acceptedAt: routedAt,
        queueOrder: 2,
      },
      fields: {
        fixture: true,
        demoKey: 'planned-softeng-amend-target',
        assigneeEmployeeId: ids.employee(seEmp.key),
      },
    }));
    // Failed Softeng row stays open (skip without removing) and sorts to the Failed band bottom
    // even with an early queueOrder — demonstrates status-banded FIFO in demos.
    const failedSkipId = ids.task('failed-skipped-run');
    write(path.join('tasks', `${failedSkipId}.json`), json({
      $schema: 'mmg://schemas/task/1.0.0',
      schemaVersion: '1.0.0',
      id: failedSkipId,
      entityType: 'task',
      title: 'Retry flaky typecheck after agent run failed',
      status: 'blocked',
      priority: 'medium',
      startAt: routedAt,
      assignee: ids.employee(seEmp.key),
      assignment: {
        lifecycle: 'failed',
        workKind: 'software',
        assigneeEmployeeId: ids.employee(seEmp.key),
        acceptedAt: routedAt,
        queueOrder: 0,
      },
      fields: {
        fixture: true,
        demoKey: 'failed-skipped-run',
        assigneeEmployeeId: ids.employee(seEmp.key),
      },
    }));
    // Completed Softeng row with the same objectiveHash shape Cosner uses — must NOT block a
    // CEO re-order of the identical title (open-only identical-work guard).
    const completedReorderId = ids.task('completed-softeng-reorder-target');
    const completedReorderTitle = 'Re-run Softeng identical-work CEO reorder probe';
    const completedSeId = ids.employee(seEmp.key);
    write(path.join('tasks', `${completedReorderId}.json`), json({
      $schema: 'mmg://schemas/task/1.0.0',
      schemaVersion: '1.0.0',
      id: completedReorderId,
      entityType: 'task',
      title: completedReorderTitle,
      status: 'completed',
      priority: 'medium',
      startAt: routedAt,
      completedAt: routedAt,
      assignee: completedSeId,
      assignment: {
        lifecycle: 'completed',
        workKind: 'software',
        assigneeEmployeeId: completedSeId,
        objectiveHash: `|${completedSeId}|${completedReorderTitle.trim().toLowerCase()}`,
        acceptanceCriteria: 'Completed once; CEO may re-order the same title afterward.',
        acceptedAt: routedAt,
      },
      fields: {
        fixture: true,
        demoKey: 'completed-softeng-reorder-target',
        assigneeEmployeeId: completedSeId,
      },
    }));
    const instrId = ids.mint('EVENT', 'routed-desk-instruction');
    const replyId = ids.mint('EVENT', 'routed-desk-reply');
    const decId = ids.mint('EVENT', 'routed-desk-decision');
    write(path.join('workforce', 'events', `${instrId}.json`), json({
      $schema: `${SCHEMA_BASE}/workforce_event`,
      schemaVersion: '1.0.0',
      id: instrId,
      entityType: 'workforce_event',
      title: 'Make Workforce sidebar compact, collapsible, and resizable',
      organizationId: ids.company,
      at: routedAt,
      category: 'instruction',
      actorEmployeeId: ids.employee(nonEngEmp.key),
      assignmentTaskId: routedTaskId,
      artifactRefs: [attId, shotId],
      severity: 'info',
      confidentiality: 'business',
      detail: JSON.stringify({
        kind: 'chat_attachments',
        attachments: [{
          id: attId,
          name: 'compact-sidebar.txt',
          kind: 'document',
          sourceKind: 'staged',
          prepStatus: 'ready',
        }, {
          id: shotId,
          name: 'sidebar-shot.png',
          kind: 'image',
          sourceKind: 'staged',
          prepStatus: 'ready',
        }],
        decisionEventId: decId,
      }),
      createdAt: routedAt,
      updatedAt: routedAt,
    }));
    write(path.join('workforce', 'events', `${decId}.json`), json({
      $schema: `${SCHEMA_BASE}/workforce_event`,
      schemaVersion: '1.0.0',
      id: decId,
      entityType: 'workforce_event',
      title: routedReply,
      organizationId: ids.company,
      at: routedAt,
      category: 'decision',
      actorEmployeeId: ids.employee(nonEngEmp.key),
      assignmentTaskId: routedTaskId,
      correlationId: instrId,
      artifactRefs: [attId, shotId],
      severity: 'info',
      confidentiality: 'business',
      createdAt: routedAt,
      updatedAt: routedAt,
    }));
    write(path.join('workforce', 'events', `${replyId}.json`), json({
      $schema: `${SCHEMA_BASE}/workforce_event`,
      schemaVersion: '1.0.0',
      id: replyId,
      entityType: 'workforce_event',
      title: `${routedReply} Linked 2 attachment(s) to ${routedTaskId}.`,
      organizationId: ids.company,
      at: routedAt,
      category: 'reply',
      actorEmployeeId: ids.employee(nonEngEmp.key),
      assignmentTaskId: routedTaskId,
      severity: 'info',
      confidentiality: 'business',
      createdAt: routedAt,
      updatedAt: routedAt,
    }));
  }

  // Open-assignment presence showcase: queued, blocked, awaiting owner approval, stalled.
  const presenceTriple = presenceFixtureTriple(pkg);
  if (presenceTriple) {
    const { queuedEmp, blockedEmp, approvalEmp, stalledEmp } = presenceTriple;
    const queuedTaskId = ids.task('presence-queued-brief');
    const blockedTaskId = ids.task('presence-blocked-vendor');
    const approvalTaskId = ids.task('presence-awaiting-approval');
    const stalledTaskId = ids.task('presence-stalled-dispatch');

    write(path.join('tasks', `${queuedTaskId}.json`), json({
      $schema: 'mmg://schemas/task/1.0.0',
      schemaVersion: '1.0.0',
      id: queuedTaskId,
      entityType: 'task',
      title: 'Prepare weekly leadership status brief',
      status: 'backlog',
      priority: 'medium',
      startAt: anchor,
      assignee: ids.employee(queuedEmp.key),
      assignment: {
        lifecycle: 'accepted',
        workKind: 'operations',
        assigneeEmployeeId: ids.employee(queuedEmp.key),
        acceptedAt: anchor,
      },
      fields: {
        fixture: true,
        demoKey: 'presence-queued-brief',
        assigneeEmployeeId: ids.employee(queuedEmp.key),
      },
    }));

    write(path.join('tasks', `${blockedTaskId}.json`), json({
      $schema: 'mmg://schemas/task/1.0.0',
      schemaVersion: '1.0.0',
      id: blockedTaskId,
      entityType: 'task',
      title: 'Confirm external localisation vendor milestone schedule',
      status: 'blocked',
      priority: 'high',
      startAt: at(past(-2), 10),
      assignee: ids.employee(blockedEmp.key),
      assignment: {
        lifecycle: 'blocked',
        workKind: 'operations',
        assigneeEmployeeId: ids.employee(blockedEmp.key),
        acceptedAt: at(past(-2), 10),
        blockedReason: 'Waiting on external vendor credentials and scope sign-off before execution can resume.',
      },
      fields: {
        fixture: true,
        demoKey: 'presence-blocked-vendor',
        assigneeEmployeeId: ids.employee(blockedEmp.key),
      },
    }));

    write(path.join('tasks', `${approvalTaskId}.json`), json({
      $schema: 'mmg://schemas/task/1.0.0',
      schemaVersion: '1.0.0',
      id: approvalTaskId,
      entityType: 'task',
      title: 'Approve milestone scope trade-off before sprint lock',
      status: 'founder_review',
      priority: 'high',
      startAt: at(past(-1), 15),
      assignee: ids.employee(approvalEmp.key),
      assignment: {
        lifecycle: 'awaiting_approval',
        workKind: 'operations',
        assigneeEmployeeId: ids.employee(approvalEmp.key),
        acceptedAt: at(past(-1), 15),
      },
      fields: {
        fixture: true,
        demoKey: 'presence-awaiting-approval',
        assigneeEmployeeId: ids.employee(approvalEmp.key),
      },
    }));

    // Accepted past the stall threshold with no execution — keeps `stalled` represented
    // even when Softeng’s Failed Assignments-band row ranks as blocked.
    write(path.join('tasks', `${stalledTaskId}.json`), json({
      $schema: 'mmg://schemas/task/1.0.0',
      schemaVersion: '1.0.0',
      id: stalledTaskId,
      entityType: 'task',
      title: 'Chase overdue art-pack intake checklist',
      status: 'backlog',
      priority: 'medium',
      startAt: at(past(-1), 8),
      assignee: ids.employee(stalledEmp.key),
      assignment: {
        lifecycle: 'accepted',
        workKind: 'operations',
        assigneeEmployeeId: ids.employee(stalledEmp.key),
        acceptedAt: at(past(-1), 8),
      },
      fields: {
        fixture: true,
        demoKey: 'presence-stalled-dispatch',
        assigneeEmployeeId: ids.employee(stalledEmp.key),
      },
    }));
  }

  // Departmental Owner review: Marq awaiting_review with visible artifact (Approve/Suggest/Discard).
  const marketingEmp = marketingDepartmentalReviewEmp(pkg);
  if (marketingEmp) {
    const deptReviewTaskId = ids.task('dept-review-campaign-brief');
    write(path.join('tasks', `${deptReviewTaskId}.json`), json({
      $schema: 'mmg://schemas/task/1.0.0',
      schemaVersion: '1.0.0',
      id: deptReviewTaskId,
      entityType: 'task',
      title: 'Story trailer campaign brief for Owner Approve',
      status: 'founder_review',
      priority: 'high',
      startAt: at(past(-1), 11),
      assignee: ids.employee(marketingEmp.key),
      assignment: {
        lifecycle: 'awaiting_review',
        workKind: 'marketing',
        assigneeEmployeeId: ids.employee(marketingEmp.key),
        acceptedAt: at(past(-1), 11),
        acceptanceCriteria: 'Campaign brief ready with channel plan; Owner Approves into departmental path without publishing.',
        outputRefs: ['doc-marketing-brief-reveal', 'campaigns/reveal-trailer'],
        evidence: [
          {
            kind: 'campaign',
            ref: 'campaigns/reveal-trailer',
            note: 'Draft campaign brief and channel plan ready for departmental Approve / Suggest / Discard.',
          },
        ],
      },
      fields: {
        fixture: true,
        demoKey: 'dept-review-campaign-brief',
        assigneeEmployeeId: ids.employee(marketingEmp.key),
      },
    }));
  }

  for (const item of pkg.workLogHistory ?? []) {
    const taskId = ids.task(`wl-${item.key}`);
    const execId = ids.mint('WFEXEC', `wl-${item.key}`);
    const eventId = ids.mint('EVENT', `wl-${item.key}-outcome`);
    const assigneeId = ids.employee(item.assigneeKey);
    const qaId = item.qaKey ? ids.employee(item.qaKey) : undefined;
    const qaName = item.qaKey ? nameOf(item.qaKey) : undefined;
    const startedAt = at(past(item.startDay), 10);
    const endedAt = at(past(item.endDay), 16);

    const taskStatus =
      item.outcome === 'discarded'
        ? 'cancelled'
        : item.outcome === 'failed'
          ? 'blocked'
          : 'completed';
    const lifecycle =
      item.outcome === 'discarded'
        ? 'canceled'
        : item.outcome === 'failed'
          ? 'failed'
          : 'completed';

    const evidence: Array<{ kind: string; ref: string; note?: string; independent?: boolean }> = [];
    if (item.outcome === 'auto_approved' && qaId && qaName) {
      evidence.push(makeQaPassEvidence(qaId, qaName, item.qaSummary ?? 'QA verified and approved.'));
      evidence.push(
        makeQaLoopEvidence({
          state: 'auto_merged',
          round: item.qaRounds ?? 1,
          maxRounds: Math.max(2, item.qaRounds ?? 1),
          detail: item.qaSummary ?? 'QA auto-merged into local main.',
        }),
      );
    } else if (item.outcome === 'approved' && qaId && qaName) {
      evidence.push(makeQaPassEvidence(qaId, qaName, item.qaSummary ?? 'QA checks passed; owner approved.'));
    }

    write(path.join('tasks', `${taskId}.json`), json({
      $schema: 'mmg://schemas/task/1.0.0',
      schemaVersion: '1.0.0',
      id: taskId,
      entityType: 'task',
      title: item.title,
      ...(item.description ? { description: item.description } : {}),
      status: taskStatus,
      priority: 'medium',
      startAt: startedAt,
      ...(taskStatus === 'completed' ? { completedAt: endedAt } : {}),
      assignee: assigneeId,
      ...(item.projectKey ? { projectId: ids.project(item.projectKey) } : {}),
      assignment: {
        lifecycle,
        workKind: item.workKind,
        assigneeEmployeeId: assigneeId,
        ...(item.acceptanceCriteria ? { acceptanceCriteria: item.acceptanceCriteria } : {}),
        acceptedAt: startedAt,
        ...(item.branch ? { outputRefs: [item.branch] } : {}),
        ...(item.outcome === 'failed' && item.decisionSummary ? { blockedReason: item.decisionSummary } : {}),
        ...(evidence.length > 0 ? { evidence } : {}),
      },
      fields: {
        fixture: true,
        demoKey: `wl-${item.key}`,
        assigneeEmployeeId: assigneeId,
      },
    }));

    write(path.join('workforce', 'executions', `${execId}.json`), json({
      $schema: 'mmg://schemas/workforce_execution/1.0.0',
      schemaVersion: '1.0.0',
      id: execId,
      entityType: 'workforce_execution',
      title: `Execute: ${item.title}`,
      organizationId: ids.company,
      assignmentTaskId: taskId,
      employeeId: assigneeId,
      providerId: item.providerId ?? 'cursor',
      ...(item.modelId ? { modelId: item.modelId } : {}),
      processState: item.outcome === 'failed' ? 'failed' : 'completed',
      liveVerified: item.liveVerified === true,
      ...(typeof item.localMs === 'number' ? { usage: { localMs: item.localMs, billingKind: 'local' } } : {}),
      ...(item.branch ? { evidenceRefs: [item.branch] } : {}),
      createdAt: startedAt,
      updatedAt: endedAt,
    }));

    const eventTitle =
      item.outcome === 'auto_approved' && qaName
        ? `QA-approved & merged by ${qaName}: ${item.title} (${(item.files ?? []).length} file(s) into local main, not pushed).`
        : item.outcome === 'approved'
          ? `Owner approved & merged: ${item.title}`
          : item.outcome === 'discarded'
            ? `Discarded assignment: ${item.title}`
            : item.outcome === 'failed'
              ? `Execution failed: ${item.title}`
              : `Completed: ${item.title}`;

    write(path.join('workforce', 'events', `${eventId}.json`), json({
      $schema: `${SCHEMA_BASE}/workforce_event`,
      schemaVersion: '1.0.0',
      id: eventId,
      entityType: 'workforce_event',
      title: eventTitle,
      organizationId: ids.company,
      at: endedAt,
      category: item.outcome === 'failed' ? 'blocker' : item.outcome === 'completed' ? 'completion' : 'decision',
      actorEmployeeId: item.outcome === 'auto_approved' && qaId ? qaId : assigneeId,
      assignmentTaskId: taskId,
      executionId: execId,
      severity: item.outcome === 'failed' ? 'attention' : 'info',
      confidentiality: 'business',
      ...(item.projectKey ? { projectId: ids.project(item.projectKey) } : {}),
      detail:
        item.outcome === 'auto_approved' && qaId && qaName
          ? JSON.stringify({
              kind: 'qa_auto_merge',
              qaEmployeeId: qaId,
              qaName,
              qaSummary: item.qaSummary ?? item.decisionSummary ?? 'QA verified and auto-merged.',
              note: 'No owner Approve was needed and nothing was pushed.',
              files: item.files ?? [],
              pushed: false,
            })
          : (item.decisionSummary ?? FIXTURE_NOTE),
      createdAt: endedAt,
      updatedAt: endedAt,
    }));

    if (item.outcome === 'approved' || item.outcome === 'auto_approved') {
      const dec: DecisionRecord = {
        id: `dec-approved-${taskId}`,
        createdAt: endedAt,
        updatedAt: endedAt,
        employeeId: item.outcome === 'auto_approved' && qaId ? qaId : assigneeId,
        problem: item.title,
        options: [],
        criteria: item.acceptanceCriteria ? [item.acceptanceCriteria] : [],
        recommendation: item.decisionSummary ?? eventTitle,
        evidence: (item.files ?? []).map((f) => `Changed: ${f}`),
        uncertainties: [],
        jevUsed: false,
        outcome:
          item.outcome === 'auto_approved' && qaName
            ? `QA Engineer ${qaName} approved and merged ${(item.files ?? []).length} file(s) into local main. Nothing was pushed.`
            : `Owner approved and merged ${(item.files ?? []).length} file(s) into local main.`,
      };
      write(path.join('workforce', 'decisions', `${dec.id}.json`), json(dec));
    }
  }

  const jarvisThreadId = ids.mint('JARVIS', 'desk');
  const jarvisAskedAt = at(past(-1), 11);
  const jarvisRepliedAt = at(past(-1), 12);
  write(path.join('workforce', 'jarvis', 'threads.json'), json({
    schema: 'mcc.jarvis-threads',
    version: 1,
    threads: [{
      id: jarvisThreadId,
      principalId: 'principal_owner',
      title: 'Owner briefing',
      createdAt: jarvisAskedAt,
      updatedAt: jarvisRepliedAt,
    }],
  }));
  write(path.join('workforce', 'jarvis', 'messages', `${jarvisThreadId}.json`), json({
    schema: 'mcc.jarvis-messages',
    version: 1,
    threadId: jarvisThreadId,
    principalId: 'principal_owner',
    messages: [
      {
        id: ids.mint('MSG', 'jarvis-ask'),
        role: 'user',
        content: 'Summarise Attention and open tasks. Draft an engineer assignment if something needs code.',
        createdAt: jarvisAskedAt,
      },
      {
        id: ids.mint('MSG', 'jarvis-reply'),
        role: 'assistant',
        content: [
          'Owner briefing (stored demo — no live model):',
          '',
          '1. Attention: open Workforce → Attention for ranked items.',
          '2. Tasks: check the board for due work.',
          '3. I am Jarvis, not a hired employee — Cosner remains Chief of Staff on the org chart.',
          '4. Ask me again with AI enabled to draft a Cosner/engineer assignment; nothing publishes from here.',
        ].join('\n'),
        createdAt: jarvisRepliedAt,
        provider: 'demo',
        model: 'fixture',
      },
    ],
  }));
}

/** A stored Chief of Staff reply so each demo shows headings, a list, and a table without a live model. */
function deskBriefing(packageId: string): { ask: string; reply: string } {
  const ask = 'What should I look at first this week? Use a heading, a short list, and a table.';
  if (packageId === 'meridian') {
    return {
      ask,
      reply: [
        '# This week at Meridian',
        '',
        'The **HX-40 housing batch** is the item that moves first. Aluminium bar is late, and Kessler has already rejected bores.',
        '',
        '- Harzmetall missed the confirmed bar date for PO-26-0733',
        '- Kessler rejected bores that passed our own inspection',
        '- The GS-12 balance still has no confirmed steel for Voss',
        '',
        '| Item | Owner | Status |',
        '| --- | --- | --- |',
        '| HX-40 bar | Procurement | Late |',
        '| Kessler bores | Quality | Open |',
        '| GS-12 gears | Planning | At risk |',
        '',
      ].join('\n'),
    };
  }
  if (packageId === 'watershed') {
    return {
      ask,
      reply: [
        '# This week at Watershed',
        '',
        'The **grant report** is the date that cannot slip. Figures still need an evidence grade before anyone treats them as findings.',
        '',
        '- Impact figures are not graded yet',
        '- November field days sit over the capacity note',
        '- Public copy must keep estimates separate from observations',
        '',
        '| Item | Owner | Status |',
        '| --- | --- | --- |',
        '| Grant report | Grants | Drafting |',
        '| Impact figures | Research | Ungraded |',
        '| Field schedule | Field | Over capacity |',
        '',
      ].join('\n'),
    };
  }
  return {
    ask,
    reply: [
      '# This week at Emberforge',
      '',
      'The **Alpha milestone** is the item that moves first. The date has already moved once.',
      '',
      '- Playtest findings are ranked and waiting on design',
      '- The outsourced art batch is in review',
      '- The festival recap must not quote impressions as unique players',
      '',
      '| Item | Owner | Status |',
      '| --- | --- | --- |',
      '| Alpha milestone | Producer | Date moved |',
      '| Art batch | Art | In review |',
      '| Festival recap | Marketing | Claim check |',
      '',
    ].join('\n'),
  };
}
