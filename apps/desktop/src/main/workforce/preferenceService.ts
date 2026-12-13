import { generateEntityId } from '@mmg/schemas';
import {
  authorizePreference,
  buildPreferenceBrief,
  confirmPreference,
  derivePreferenceCandidates,
  explainPreferenceFit,
  expireStaleInferences,
  formatPreferenceBrief,
  latentNeedsFromSignals,
  limitPreferenceScope,
  listDecisionRecords,
  listPlanningProposals,
  listProductProposals,
  overridePreference,
  proposeLatentNeeds,
  readAttentionStore,
  readOrgBrief,
  readPreferenceStore,
  resolveLatentNeed,
  setPreferenceStatus,
  upsertPreference,
  writePreferenceStore,
  type PreferenceAudience,
  type PreferenceCandidate,
  type PreferenceRecord,
  type PreferenceScope,
  type PreferenceStatus,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newPrefId(): string {
  try {
    return generateEntityId('PREF');
  } catch {
    return `PREF_${Date.now().toString(36)}`;
  }
}

function newNeedId(): string {
  try {
    return generateEntityId('NEED');
  } catch {
    return `NEED_${Date.now().toString(36)}`;
  }
}

export const preferenceService = {
  list(input: { includeClosed?: boolean } = {}): Result<{
    preferences: PreferenceRecord[];
    latentNeeds: ReturnType<typeof readPreferenceStore>['latentNeeds'];
    counts: { confirmed: number; inferred: number; negatives: number; latent: number };
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    let store = expireStaleInferences(readPreferenceStore(root), new Date().toISOString());
    writePreferenceStore(root, store);
    let preferences = store.preferences;
    if (!input.includeClosed) {
      preferences = preferences.filter((item) => !['rejected', 'superseded', 'expired', 'disabled', 'overridden'].includes(item.status));
    }
    const latentNeeds = store.latentNeeds.filter((item) => input.includeClosed || ['proposed', 'accepted', 'deferred'].includes(item.status));
    return {
      ok: true,
      preferences,
      latentNeeds,
      counts: {
        confirmed: preferences.filter((item) => item.status === 'confirmed' || item.classification === 'explicit').length,
        inferred: preferences.filter((item) => item.classification === 'inferred' && item.status === 'proposed').length,
        negatives: preferences.filter((item) => item.category === 'negative').length,
        latent: latentNeeds.filter((item) => item.status === 'proposed').length,
      },
    };
  },

  upsert(input: PreferenceCandidate): Result<{ preference: PreferenceRecord; created: boolean; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const allowed = authorizePreference({ kind: 'owner' }, 'mutate');
    if (!allowed.ok) return allowed;
    const now = new Date().toISOString();
    const result = upsertPreference(readPreferenceStore(root, now), {
      ...input,
      classification: input.classification ?? 'explicit',
      sourceKind: input.sourceKind ?? 'manual',
    }, { id: newPrefId(), now, actor: 'library-owner' });
    writePreferenceStore(root, result.store);
    return {
      ok: true,
      preference: result.record,
      created: result.created,
      message: result.created
        ? (result.record.classification === 'explicit' ? 'Explicit preference recorded and confirmed.' : 'Inferred preference proposed — confirm before treating as policy.')
        : 'Matched an existing preference; evidence was merged.',
    };
  },

  derive(): Result<{ candidates: number; created: number; latent: number; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    // Read library stores directly — avoid desktop service imports that cycle through workforceService.
    const planningRejections = listPlanningProposals(root)
      .filter((item) => item.state === 'rejected')
      .map((item) => ({
        id: item.id,
        state: item.state,
        rejectionReason: item.rejectionReason,
        title: item.title,
        fingerprint: item.fingerprint,
        updatedAt: item.updatedAt,
      }));
    const productRejections = listProductProposals(root)
      .filter((item) => item.stage === 'rejected')
      .map((item) => ({
        id: item.id,
        state: item.stage,
        rejectionReason: item.rejectionReason,
        title: item.title,
        fingerprint: item.fingerprint,
        updatedAt: item.updatedAt,
      }));
    const brief = readOrgBrief(root);
    const candidates = derivePreferenceCandidates({
      now,
      decisions: listDecisionRecords(root).map((item) => ({
        id: item.id,
        problem: item.problem,
        options: item.options,
        criteria: item.criteria,
        recommendation: item.recommendation,
        ...(item.outcome ? { outcome: item.outcome } : {}),
        uncertainties: item.uncertainties,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })),
      planningRejections,
      productRejections,
      orgBriefSnippet: brief ? [brief.title, ...brief.sections.map((section) => `${section.heading}\n${section.body}`)].join('\n').slice(0, 800) : undefined,
    });
    let store = readPreferenceStore(root, now);
    let created = 0;
    for (const candidate of candidates) {
      const upserted = upsertPreference(store, candidate, { id: newPrefId(), now, actor: 'preference-derive' });
      store = upserted.store;
      if (upserted.created) created += 1;
    }

    let repeated: string[] = [];
    try {
      repeated = readAttentionStore(root).items
        .filter((item) => item.type === 'repeated_manual_work' && !['resolved', 'dismissed'].includes(item.state))
        .map((item) => item.title);
    } catch {
      repeated = [];
    }
    const latent = proposeLatentNeeds(store, latentNeedsFromSignals({
      now,
      repeatedManualTitles: repeated,
      unresolvedLimitations: candidates.filter((item) => item.category === 'automation').map((item) => item.statement),
      strategicGaps: brief?.title ? [`Capabilities to advance “${brief.title}” may still be missing.`] : [],
    }), { id: () => newNeedId(), now });
    store = latent.store;
    writePreferenceStore(root, store);
    return {
      ok: true,
      candidates: candidates.length,
      created,
      latent: latent.created.length,
      message: `Derived ${created} new preference hypothes(e)s and ${latent.created.length} latent need(s) from decisions, rejections and org signals.`,
    };
  },

  confirm(input: { preferenceId: string; shareWithEmployees?: boolean; note?: string }): Result<{ preference: PreferenceRecord; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const applied = confirmPreference(readPreferenceStore(root), {
      preferenceId: input.preferenceId,
      actor: 'library-owner',
      now: new Date().toISOString(),
      ...(input.note ? { note: input.note } : {}),
      ...(input.shareWithEmployees != null ? { shareWithEmployees: input.shareWithEmployees } : {}),
    });
    if (!applied.ok) return applied;
    writePreferenceStore(root, applied.store);
    return { ok: true, preference: applied.record, message: 'Preference confirmed as explicit within its scope.' };
  },

  override(input: { preferenceId: string; statement: string; note?: string }): Result<{ preference: PreferenceRecord; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const applied = overridePreference(readPreferenceStore(root), {
      preferenceId: input.preferenceId,
      statement: input.statement,
      actor: 'library-owner',
      now: new Date().toISOString(),
      newId: newPrefId(),
      ...(input.note ? { note: input.note } : {}),
    });
    if (!applied.ok) return applied;
    writePreferenceStore(root, applied.store);
    return { ok: true, preference: applied.replacement, message: 'Override recorded. Corrections are authoritative within the stated scope.' };
  },

  setStatus(input: { preferenceId: string; status: PreferenceStatus; note?: string }): Result<{ preference: PreferenceRecord; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const applied = setPreferenceStatus(readPreferenceStore(root), {
      preferenceId: input.preferenceId,
      status: input.status,
      actor: 'library-owner',
      now: new Date().toISOString(),
      ...(input.note ? { note: input.note } : {}),
    });
    if (!applied.ok) return applied;
    writePreferenceStore(root, applied.store);
    return { ok: true, preference: applied.record, message: `Preference marked ${input.status}.` };
  },

  setScope(input: { preferenceId: string; scope: PreferenceScope }): Result<{ preference: PreferenceRecord; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const applied = limitPreferenceScope(readPreferenceStore(root), {
      preferenceId: input.preferenceId,
      scope: input.scope,
      actor: 'library-owner',
      now: new Date().toISOString(),
    });
    if (!applied.ok) return applied;
    writePreferenceStore(root, applied.store);
    return { ok: true, preference: applied.record, message: 'Scope updated.' };
  },

  resolveNeed(input: { needId: string; status: 'accepted' | 'rejected' | 'deferred'; rejectionReason?: string }): Result<{ message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const applied = resolveLatentNeed(readPreferenceStore(root), {
      needId: input.needId,
      status: input.status,
      actor: 'library-owner',
      now: new Date().toISOString(),
      ...(input.rejectionReason ? { rejectionReason: input.rejectionReason } : {}),
    });
    if (!applied.ok) return applied;
    writePreferenceStore(root, applied.store);
    return { ok: true, message: `Latent need ${input.status}.` };
  },

  brief(input: {
    audience?: PreferenceAudience;
    proposal?: string;
    allowedProjectIds?: string[];
  } = {}): Result<{
    brief: ReturnType<typeof buildPreferenceBrief>;
    context: string;
    fit?: ReturnType<typeof explainPreferenceFit>;
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const audience = input.audience ?? 'advisor';
    const store = expireStaleInferences(readPreferenceStore(root), new Date().toISOString());
    const brief = buildPreferenceBrief(store, {
      audience,
      ...(input.allowedProjectIds ? { allowedProjectIds: input.allowedProjectIds } : {}),
    });
    const fit = input.proposal?.trim()
      ? explainPreferenceFit({ proposal: input.proposal, preferences: [...brief.confirmed, ...brief.negatives, ...brief.inferredCandidates] })
      : undefined;
    return {
      ok: true,
      brief,
      context: formatPreferenceBrief(brief),
      ...(fit ? { fit } : {}),
      message: brief.summary,
    };
  },
};
