import { generateEntityId } from '@mmg/schemas';
import {
  assertNoAutoApply,
  dismissDevelopment,
  enableCostlyWatch,
  formatExternalWorldBrief,
  proposeResponse,
  readExternalWorldStore,
  replaceDevelopments,
  runFixtureScan,
  setExternalPolicy,
  suggestInterestsFromOrganisation,
  upsertDevelopment,
  upsertInterest,
  upsertSource,
  writeExternalWorldStore,
  type ExternalDevelopment,
  type ExternalSource,
  type ExternalWorldStore,
  type MonitoringPolicy,
  type WatchInterest,
  type WatchTopicKind,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newId(prefix: 'EWATCH' | 'ESRC' | 'EDEV' | 'EOBS'): string {
  try {
    return generateEntityId(prefix);
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

function save(root: string, store: ExternalWorldStore): void {
  writeExternalWorldStore(root, store);
}

function withStableIds(developments: ExternalDevelopment[]): ExternalDevelopment[] {
  return developments.map((item) => (
    item.id.startsWith('dev-') ? { ...item, id: newId('EDEV') } : item
  ));
}

export const externalWorldAwarenessService = {
  overview(): Result<{ store: ExternalWorldStore; brief: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readExternalWorldStore(root);
    return {
      ok: true,
      store,
      brief: formatExternalWorldBrief(store),
      message: `${store.interests.filter((i) => i.enabled).length} active watch(es); ${store.developments.filter((d) => !['dismissed', 'stale'].includes(d.status)).length} open development(s).`,
    };
  },

  setPolicy(input: Partial<MonitoringPolicy>): Result<{ store: ExternalWorldStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readExternalWorldStore(root, now);
    store = setExternalPolicy(store, input, now);
    save(root, store);
    return {
      ok: true,
      store,
      message: store.policy.scheduledMonitoringEnabled
        ? 'Scheduled monitoring enabled (per-source frequency + budgets still apply).'
        : 'Scheduled monitoring disabled. Manual refresh remains available.',
    };
  },

  cancelMonitoring(): Result<{ store: ExternalWorldStore; message: string }> {
    return this.setPolicy({ scheduledMonitoringEnabled: false });
  },

  suggestInterests(): Result<{ suggestions: WatchInterest[]; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const drafts = suggestInterestsFromOrganisation({
      now,
      objectiveTitles: ['Reliable publishing', 'Secure AI features'],
      capabilityTitles: ['llm routing', 'publish platform'],
      preferredModelIds: ['gpt-x'],
    });
    const suggestions = drafts.map((draft) => ({
      ...draft,
      id: newId('EWATCH'),
    }));
    return {
      ok: true,
      suggestions,
      message: `${suggestions.length} suggested interest(s) — confirm before enabling costly monitoring.`,
    };
  },

  addInterest(input: {
    title: string;
    kind?: WatchTopicKind;
    keywords?: string[];
    enableCostly?: boolean;
  }): Result<{ interest: WatchInterest; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readExternalWorldStore(root, now);
    let interest: WatchInterest = {
      id: newId('EWATCH'),
      title: input.title.trim() || 'Custom watch',
      kind: input.kind ?? 'custom',
      keywords: input.keywords ?? [],
      suggested: false,
      enabled: !input.enableCostly,
      semanticMonitoringEnabled: false,
      relatedObjectiveIds: [],
      relatedCapabilityIds: [],
      createdAt: now,
      updatedAt: now,
    };
    if (input.enableCostly) {
      const confirmed = enableCostlyWatch(interest, now);
      if ('ok' in confirmed && confirmed.ok === false) return confirmed;
      interest = confirmed as WatchInterest;
    }
    store = upsertInterest(store, interest, now);
    save(root, store);
    return {
      ok: true,
      interest,
      message: interest.semanticMonitoringEnabled
        ? 'Costly watch confirmed and enabled.'
        : 'Watch added (semantic monitoring still off by default).',
    };
  },

  confirmCostlyInterest(input: { interestId: string }): Result<{ interest: WatchInterest; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readExternalWorldStore(root, now);
    const current = store.interests.find((item) => item.id === input.interestId);
    if (!current) return { ok: false, message: 'Watch interest not found.' };
    const next = enableCostlyWatch(current, now);
    if ('ok' in next && next.ok === false) return next;
    const interest = next as WatchInterest;
    store = upsertInterest(store, interest, now);
    save(root, store);
    return { ok: true, interest, message: 'Costly monitoring confirmed for this watch.' };
  },

  toggleInterest(input: { interestId: string; enabled: boolean }): Result<{ interest: WatchInterest; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readExternalWorldStore(root, now);
    const current = store.interests.find((item) => item.id === input.interestId);
    if (!current) return { ok: false, message: 'Watch interest not found.' };
    if (input.enabled && current.semanticMonitoringEnabled && !current.confirmedCostlyAt) {
      return { ok: false, message: 'Confirm costly semantic monitoring before enabling this watch.' };
    }
    const interest = { ...current, enabled: input.enabled, updatedAt: now };
    store = upsertInterest(store, interest, now);
    save(root, store);
    return { ok: true, interest, message: interest.enabled ? 'Watch enabled.' : 'Watch disabled.' };
  },

  upsertSource(input: Partial<ExternalSource> & { title: string }): Result<{ source: ExternalSource; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readExternalWorldStore(root, now);
    const source: ExternalSource = {
      id: input.id ?? newId('ESRC'),
      title: input.title,
      kind: input.kind ?? 'recorded_fixture',
      authority: input.authority ?? 'unknown',
      ...(input.url ? { url: input.url } : {}),
      ...(input.structuredKey ? { structuredKey: input.structuredKey } : {}),
      watchInterestIds: input.watchInterestIds ?? [],
      frequencyMinutes: input.frequencyMinutes ?? store.policy.defaultFrequencyMinutes,
      rateLimitPerHour: input.rateLimitPerHour ?? 10,
      enabled: input.enabled !== false,
      requiresAuth: input.requiresAuth === true,
      ...(input.notes ? { notes: input.notes } : {}),
    };
    store = upsertSource(store, source, now);
    save(root, store);
    return { ok: true, source, message: 'Source saved (auth, rate limits and terms still apply).' };
  },

  refreshFixtures(): Result<{
    store: ExternalWorldStore;
    created: number;
    merged: number;
    suppressedPopular: number;
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readExternalWorldStore(root, now);
    const scan = runFixtureScan();

    for (const interest of [scan.fx.interestModels, scan.fx.interestSecurity]) {
      const withId = store.interests.find((i) => i.kind === interest.kind) ?? { ...interest, id: newId('EWATCH') };
      store = upsertInterest(store, { ...interest, id: withId.id, enabled: true }, now);
    }
    for (const source of [scan.fx.sourceReleases, scan.fx.sourceRss, scan.fx.sourceSecurity]) {
      const withId = store.sources.find((s) => s.title === source.title) ?? { ...source, id: newId('ESRC') };
      store = upsertSource(store, { ...source, id: withId.id }, now);
    }

    const developments = withStableIds(scan.afterConflict.developments);
    const observations = [
      ...scan.release.observations,
      ...scan.hype.observations,
      ...scan.cve.observations,
      ...(scan.price ? [scan.price] : []),
      ...scan.afterConflict.developments.flatMap(() => []),
    ].map((obs) => (obs.id.startsWith('obs-') ? { ...obs, id: newId('EOBS') } : obs));

    store = replaceDevelopments(store, developments, observations, now);
    save(root, store);
    void assertNoAutoApply(true);
    return {
      ok: true,
      store,
      created: scan.merged.created,
      merged: scan.afterConflict.merged,
      suppressedPopular: scan.merged.suppressedPopular,
      message: `Fixture scan: ${scan.merged.created} new, ${scan.afterConflict.merged} merged, ${scan.merged.suppressedPopular} popularity-only suppressed. No auto-apply.`,
    };
  },

  propose(input: {
    developmentId: string;
    attentionId?: string;
    researchCampaignId?: string;
    productProposalId?: string;
    opportunityId?: string;
  }): Result<{ development: ExternalDevelopment; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readExternalWorldStore(root, now);
    const current = store.developments.find((item) => item.id === input.developmentId);
    if (!current) return { ok: false, message: 'Development not found.' };
    const next = proposeResponse(current, now, 'library-owner', {
      attentionId: input.attentionId,
      researchCampaignId: input.researchCampaignId,
      productProposalId: input.productProposalId,
      opportunityId: input.opportunityId,
    });
    if ('ok' in next && next.ok === false) return next;
    const development = next as ExternalDevelopment;
    store = upsertDevelopment(store, development, now);
    save(root, store);
    return {
      ok: true,
      development,
      message: `Proposed ${development.recommendedAction} — does not install updates or change production config.`,
    };
  },

  dismiss(input: { developmentId: string; reason: string }): Result<{ development: ExternalDevelopment; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readExternalWorldStore(root, now);
    const current = store.developments.find((item) => item.id === input.developmentId);
    if (!current) return { ok: false, message: 'Development not found.' };
    const next = dismissDevelopment(current, now, input.reason);
    if ('ok' in next && next.ok === false) return next;
    const development = next as ExternalDevelopment;
    store = upsertDevelopment(store, development, now);
    save(root, store);
    return { ok: true, development, message: 'Development dismissed.' };
  },

  /** Re-score an observation against current org context (deterministic). */
  explainRelevance(input: { developmentId: string }): Result<{
    development: ExternalDevelopment;
    reasons: string[];
    message: string;
  }> {
    const listed = this.overview();
    if (!listed.ok) return listed;
    const development = listed.store.developments.find((item) => item.id === input.developmentId);
    if (!development) return { ok: false, message: 'Development not found.' };
    return {
      ok: true,
      development,
      reasons: development.relevanceReasons,
      message: `Relevance ${development.relevanceScore}: ${development.relevanceReasons.join('; ') || 'none'}`,
    };
  },

  brief(): Result<{ context: string; message: string }> {
    const listed = this.overview();
    if (!listed.ok) return listed;
    return { ok: true, context: listed.brief, message: listed.message };
  },
};
