import { generateEntityId } from '@mmg/schemas';
import { readKnowledgeGapsStore } from '@mmg/domain/contextSeeds';
import {
  advanceOpportunity,
  attachAdvisorAssessment,
  buildAdvisorChallenge,
  candidateToProposal,
  collectFingerprintsFromOpportunities,
  createProductProposal,
  deferOpportunity,
  discoverOpportunities,
  formatOpportunityBrief,
  listPlanningProposals,
  listProductProposals,
  mergeDiscovered,
  opportunityToPlanningCandidate,
  opportunityToProductSeed,
  planningFingerprint,
  readOpportunityStore,
  rejectOpportunity,
  signalsFromOrganisation,
  strategicOpportunityFixtures,
  writeOpportunityStore,
  writePlanningProposal,
  writeProductProposal,
  type OpportunityHorizon,
  type OpportunitySignal,
  type StrategicOpportunity,
  type StrategicOpportunityStore,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { capabilityGraphService } from './capabilityGraphService.js';
import { workforceService } from './workforceService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function organizationId(): string | undefined {
  return libraryService.query({ entityType: 'company' })[0]?.id;
}

function newId(prefix: 'SOPP' | 'SCAND' | 'WFPROP'): string {
  try {
    return generateEntityId(prefix);
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

function save(root: string, store: StrategicOpportunityStore): void {
  writeOpportunityStore(root, store);
}

function gatherSignals(root: string, now: string) {
  const objectivesWithoutWork: Array<{ id: string; title: string }> = [];
  const frictionTitles: string[] = [];
  const milestoneTitles: string[] = [];
  const unusedCapabilities: Array<{ id: string; title: string }> = [];

  const snap = workforceService.snapshot();
  if (snap.ok) {
    const desk = snap.desk as {
      snapshot: {
        tasks: Array<{ id: string; title: string; status: string; projectId?: string }>;
        events: Array<{ title: string; category?: string }>;
        gaps: Array<{ id: string; title: string; status: string }>;
      };
    };
    const activeTasks = desk.snapshot.tasks.filter((task) => !/done|cancelled|archived/i.test(task.status));
    // Campaign/objectives from library entities
    for (const summary of libraryService.query({ entityType: 'campaign' })) {
      const detail = libraryService.get(summary.id);
      const record = detail?.record as { id?: string; title?: string; objective?: string; status?: string } | undefined;
      const title = record?.objective || record?.title || summary.title;
      if (!title) continue;
      const linked = activeTasks.some((task) => task.projectId && String(task.title).toLowerCase().includes(title.slice(0, 12).toLowerCase()));
      if (!linked && !/done|archived/i.test(record?.status ?? '')) {
        objectivesWithoutWork.push({ id: summary.id, title });
      }
    }
    for (const event of desk.snapshot.events) {
      if (/blocker|friction|manual|workaround/i.test(`${event.category ?? ''} ${event.title}`)) {
        frictionTitles.push(event.title);
      }
      if (/milestone|complete|shipped|delivered/i.test(event.title)) {
        milestoneTitles.push(event.title);
      }
    }
    for (const gap of desk.snapshot.gaps.filter((item) => item.status !== 'resolved')) {
      frictionTitles.push(gap.title);
    }
  }

  try {
    const inventory = capabilityGraphService.inventory();
    if (inventory.ok) {
      for (const item of inventory.graph.inventory) {
        if (item.status === 'available_verified' || item.status === 'available_unverified') {
          // underutilised heuristic: available with solitary or no open demand signal
          if (item.providers.length >= 1) {
            unusedCapabilities.push({ id: item.capabilityId, title: item.title });
          }
        }
      }
    }
  } catch {
    // optional
  }

  let knowledgeGapTitles: string[] = [];
  try {
    knowledgeGapTitles = readKnowledgeGapsStore(root).gaps
      .filter((gap) => gap.status === 'open' || gap.status === 'proposed' || gap.status === 'in_progress')
      .map((gap) => gap.description)
      .slice(0, 6);
  } catch {
    knowledgeGapTitles = [];
  }

  return signalsFromOrganisation({
    now,
    objectivesWithoutWork: objectivesWithoutWork.slice(0, 6),
    unusedCapabilities: unusedCapabilities.slice(0, 6),
    frictionTitles: [...new Set(frictionTitles)].slice(0, 6),
    knowledgeGapTitles,
    milestoneTitles: [...new Set(milestoneTitles)].slice(0, 4),
    irrelevantLures: [{
      title: 'Adopt viral meme generator for finance ops',
      detail: 'Flashy distraction unrelated to organisational objectives.',
    }],
  });
}

export const strategicOpportunityService = {
  list(): Result<{ store: StrategicOpportunityStore; brief: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readOpportunityStore(root);
    return {
      ok: true,
      store,
      brief: formatOpportunityBrief(store),
      message: `${store.opportunities.length} opportunity record(s).`,
    };
  },

  scan(options?: { includeFixtures?: boolean }): Result<{ store: StrategicOpportunityStore; kept: number; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const orgId = organizationId();
    if (!orgId) return { ok: false, message: 'Open a library with an organisation first.' };
    const now = new Date().toISOString();
    let store = readOpportunityStore(root, now);
    const fps = collectFingerprintsFromOpportunities(store.opportunities);
    const planning = listPlanningProposals(root);
    const pe = listProductProposals(root);
    const openFingerprints = [
      ...fps.open,
      ...planning.filter((item) => !['rejected', 'completed', 'failed'].includes(item.state)).map((item) => item.fingerprint),
      ...pe.filter((item) => item.stage !== 'rejected' && item.stage !== 'rolled_back').map((item) => item.fingerprint),
    ];
    const rejectedFingerprints = [
      ...fps.rejected,
      ...planning.filter((item) => item.state === 'rejected').map((item) => ({
        fingerprint: item.fingerprint,
        ...(item.rejectionReason ? { reason: item.rejectionReason } : {}),
      })),
      ...pe.filter((item) => item.stage === 'rejected').map((item) => ({ fingerprint: item.fingerprint })),
    ];

    let signals: OpportunitySignal[] = gatherSignals(root, now);
    if (options?.includeFixtures) {
      const fx = strategicOpportunityFixtures();
      const seen = new Set(signals.map((item) => item.fingerprintSeed));
      for (const signal of fx.signals) {
        if (!seen.has(signal.fingerprintSeed)) {
          signals.push(signal);
          seen.add(signal.fingerprintSeed);
        }
      }
    }
    const discovered = discoverOpportunities({
      scanId: newId('SCAND'),
      organizationId: orgId,
      now,
      signals,
      context: {
        organizationId: orgId,
        now,
        openFingerprints,
        rejectedFingerprints,
        deferredFingerprints: fps.deferred,
        priorOpportunityFingerprints: fps.all,
      },
      policy: store.policy,
      existing: store.opportunities,
    });

    const withIds = discovered.opportunities.map((item) => ({ ...item, id: newId('SOPP') }));
    store = mergeDiscovered(store, withIds, discovered.scan, now);
    save(root, store);
    return {
      ok: true,
      store,
      kept: discovered.scan.kept,
      message: `Scan kept ${discovered.scan.kept} of ${discovered.scan.generated} signals (dupes ${discovered.skippedDuplicates}, rejected ${discovered.skippedRejected}, irrelevant ${discovered.skippedIrrelevant}). Quantity is not a goal.`,
    };
  },

  advance(input: { opportunityId: string; stage?: StrategicOpportunity['stage'] }): Result<{ opportunity: StrategicOpportunity; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readOpportunityStore(root, now);
    const current = store.opportunities.find((item) => item.id === input.opportunityId);
    if (!current) return { ok: false, message: 'Opportunity not found.' };
    const stage = input.stage ?? (
      current.stage === 'discovered' ? 'candidate'
        : current.stage === 'candidate' ? 'investigation'
          : current.stage === 'investigation' ? 'evaluation'
            : current.stage === 'evaluation' ? 'proposal'
              : current.stage === 'proposal' ? 'approved'
                : current.stage
    );
    const next = advanceOpportunity(current, stage, now);
    if ('ok' in next && next.ok === false) return next;
    let opportunity = next as StrategicOpportunity;
    if (stage === 'evaluation' || stage === 'proposal') {
      opportunity = attachAdvisorAssessment(opportunity, buildAdvisorChallenge(opportunity), now);
    }
    store = {
      ...store,
      opportunities: store.opportunities.map((item) => item.id === opportunity.id ? opportunity : item),
      updatedAt: now,
    };
    save(root, store);
    return { ok: true, opportunity, message: `Advanced to ${opportunity.stage}.` };
  },

  decide(input: {
    opportunityId: string;
    decision: 'approve' | 'defer' | 'reject';
    reason?: string;
    deferredUntil?: string;
  }): Result<{ opportunity: StrategicOpportunity; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readOpportunityStore(root, now);
    const current = store.opportunities.find((item) => item.id === input.opportunityId);
    if (!current) return { ok: false, message: 'Opportunity not found.' };

    let opportunity: StrategicOpportunity;
    if (input.decision === 'reject') {
      const rejected = rejectOpportunity(current, input.reason ?? '', now);
      if ('ok' in rejected && rejected.ok === false) return rejected;
      opportunity = rejected as StrategicOpportunity;
    } else if (input.decision === 'defer') {
      opportunity = deferOpportunity(current, input.deferredUntil ?? now, now, input.reason);
    } else {
      const approved = advanceOpportunity(current, 'approved', now, 'Human approved candidate');
      if ('ok' in approved && approved.ok === false) return approved;
      opportunity = approved as StrategicOpportunity;
    }

    store = {
      ...store,
      opportunities: store.opportunities.map((item) => item.id === opportunity.id ? opportunity : item),
      updatedAt: now,
    };
    save(root, store);
    return {
      ok: true,
      opportunity,
      message: input.decision === 'approve'
        ? 'Approved as opportunity — still must promote into planning/PE/Work Engine for execution.'
        : `Opportunity ${input.decision}.`,
    };
  },

  promotePlanning(input: { opportunityId: string }): Result<{ planningProposalId: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const orgId = organizationId();
    if (!orgId) return { ok: false, message: 'Organisation required.' };
    const now = new Date().toISOString();
    let store = readOpportunityStore(root, now);
    const current = store.opportunities.find((item) => item.id === input.opportunityId);
    if (!current) return { ok: false, message: 'Opportunity not found.' };
    if (current.stage !== 'approved' && current.stage !== 'proposal') {
      return { ok: false, message: 'Promote only after evaluation/proposal (preferably approved).' };
    }
    if (current.novelty?.recommendation === 'reject_duplicate') {
      return { ok: false, message: 'Novelty gate blocks duplicate promotion.' };
    }

    const candidate = opportunityToPlanningCandidate(current);
    const fingerprint = planningFingerprint(candidate.fingerprintSeed);
    const existing = listPlanningProposals(root);
    if (existing.some((item) => item.fingerprint === fingerprint && !['rejected', 'completed', 'failed'].includes(item.state))) {
      return { ok: false, message: 'Matching planning proposal already open.' };
    }

    const proposal = candidateToProposal({
      id: newId('WFPROP'),
      organizationId: orgId,
      candidate,
      now,
    });
    writePlanningProposal(root, { ...proposal, state: 'proposed', updatedAt: now });

    const converted = {
      ...current,
      stage: 'converted' as const,
      linkedPlanningProposalId: proposal.id,
      updatedAt: now,
      history: [...current.history, { at: now, event: 'converted', note: proposal.id }],
    };
    store = {
      ...store,
      opportunities: store.opportunities.map((item) => item.id === current.id ? converted : item),
      updatedAt: now,
    };
    save(root, store);
    return {
      ok: true,
      planningProposalId: proposal.id,
      message: 'Promoted into planning proposals for governed review. Advisor/opportunity cannot authorise execution.',
    };
  },

  promoteProduct(input: { opportunityId: string }): Result<{ productProposalId?: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const orgId = organizationId();
    if (!orgId) return { ok: false, message: 'Organisation required.' };
    const now = new Date().toISOString();
    let store = readOpportunityStore(root, now);
    const current = store.opportunities.find((item) => item.id === input.opportunityId);
    if (!current) return { ok: false, message: 'Opportunity not found.' };
    const seed = opportunityToProductSeed(current, now);
    if (!seed) return { ok: false, message: 'This opportunity does not look like an MCC product change — use planning promote instead.' };
    const created = createProductProposal({ id: newId('WFPROP'), organizationId: orgId, seed });
    if (!created.ok) return created;
    writeProductProposal(root, created.proposal);
    const converted = {
      ...current,
      stage: 'converted' as const,
      linkedProductProposalId: created.proposal.id,
      updatedAt: now,
      history: [...current.history, { at: now, event: 'converted_pe', note: created.proposal.id }],
    };
    store = {
      ...store,
      opportunities: store.opportunities.map((item) => item.id === current.id ? converted : item),
      updatedAt: now,
    };
    save(root, store);
    return {
      ok: true,
      productProposalId: created.proposal.id,
      message: 'Promoted into Product Evolution. Still requires PE approval — not auto-implemented.',
    };
  },

  runFixtureDemo(): Result<{ opportunityIds: string[]; message: string; kept: number }> {
    const scanned = this.scan({ includeFixtures: true });
    if (!scanned.ok) return scanned;
    const ids = scanned.store.opportunities
      .filter((item) => !['rejected', 'converted'].includes(item.stage))
      .slice(0, 5)
      .map((item) => item.id);
    return {
      ok: true,
      opportunityIds: ids,
      kept: scanned.kept,
      message: `Fixture/org scan produced ${scanned.kept} kept candidate(s). Review Opportunities panel.`,
    };
  },

  setHorizons(horizons: OpportunityHorizon[]): Result<{ message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const store = readOpportunityStore(root, now);
    save(root, {
      ...store,
      policy: { ...store.policy, horizons, quantityIsNotAGoal: true },
      updatedAt: now,
    });
    return { ok: true, message: `Horizon focus updated (${horizons.join(', ')}).` };
  },

  brief(): Result<{ context: string; message: string }> {
    const listed = this.list();
    if (!listed.ok) return listed;
    return { ok: true, context: listed.brief, message: listed.message };
  },
};
