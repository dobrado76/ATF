import { preferenceVisibleToEmployee } from './authorize.js';
import { rankPreferences } from './lifecycle.js';
import type {
  PreferenceAudience,
  PreferenceBrief,
  PreferenceRecord,
  PreferenceStore,
  LatentNeed,
} from './types.js';

/**
 * Bounded preference brief for Advisor / owner preview.
 * Employees only receive shareWithEmployees prefs overlapping their scope.
 * Inferred items are labelled as hypotheses — never as instructions.
 */
export function buildPreferenceBrief(
  store: PreferenceStore,
  input: {
    audience: PreferenceAudience;
    allowedProjectIds?: string[];
    maxItems?: number;
  },
): PreferenceBrief {
  const max = input.maxItems ?? 8;
  let pool = rankPreferences(store.preferences.filter((item) =>
    !['rejected', 'superseded', 'expired', 'disabled', 'overridden'].includes(item.status)));

  if (input.audience === 'employee') {
    pool = pool.filter((item) => preferenceVisibleToEmployee(
      item.shareWithEmployees,
      item.scope,
      { allowedProjectIds: input.allowedProjectIds },
    ));
  } else if (input.audience === 'advisor') {
    // Advisor gets confirmed/explicit first; inferred only as hypotheses.
    pool = pool.filter((item) => item.classification === 'explicit' || item.status === 'confirmed' || item.status === 'proposed');
  }

  const confirmed = pool.filter((item) => item.status === 'confirmed' || item.classification === 'explicit').slice(0, max);
  const activeExplicit = pool.filter((item) => item.classification === 'explicit' && item.status === 'active').slice(0, max);
  const inferredCandidates = pool.filter((item) => item.classification === 'inferred' && item.status === 'proposed').slice(0, max);
  const negatives = pool.filter((item) => item.category === 'negative').slice(0, max);
  const latentNeeds = (input.audience === 'employee'
    ? []
    : store.latentNeeds.filter((item) => item.status === 'proposed')).slice(0, 5);

  const summary = formatSummary({ audience: input.audience, confirmed, inferredCandidates, negatives, latentNeeds });
  return {
    confirmed,
    activeExplicit,
    inferredCandidates: input.audience === 'employee' ? [] : inferredCandidates,
    negatives,
    latentNeeds,
    summary,
    inferredAreHypotheses: true,
  };
}

export function formatPreferenceBrief(brief: PreferenceBrief): string {
  const lines = [
    'User intent & preferences (scoped — inferred items are hypotheses, not instructions):',
    brief.summary,
    ...brief.confirmed.slice(0, 4).map((item) => `- Explicit/confirmed (${item.category}): ${item.statement}`),
    ...brief.negatives.slice(0, 3).map((item) => `- Avoid: ${item.statement}`),
    ...brief.inferredCandidates.slice(0, 3).map((item) => `- Inferred hypothesis (${item.confidence?.level ?? 'unknown'}): ${item.statement}`),
    ...brief.latentNeeds.slice(0, 2).map((item) => `- Latent need [${item.kind}]: ${item.statement}`),
  ];
  return lines.join('\n');
}

/**
 * Preference-aware recommendation note: explain fit without blindly locking out alternatives.
 */
export function explainPreferenceFit(input: {
  proposal: string;
  preferences: readonly PreferenceRecord[];
}): { fits: string[]; tensions: string[]; note: string } {
  const fits: string[] = [];
  const tensions: string[] = [];
  const hay = input.proposal.toLowerCase();
  for (const pref of input.preferences.slice(0, 12)) {
    if (['rejected', 'disabled', 'expired', 'superseded'].includes(pref.status)) continue;
    const tokens = pref.statement.toLowerCase().split(/\W+/).filter((token) => token.length > 4).slice(0, 6);
    const hit = tokens.some((token) => hay.includes(token));
    if (pref.category === 'negative' && hit) {
      tensions.push(`Conflicts with negative preference: ${pref.statement.slice(0, 100)}`);
    } else if (hit && pref.classification === 'explicit') {
      fits.push(`Aligns with explicit preference: ${pref.statement.slice(0, 100)}`);
    } else if (hit && pref.classification === 'inferred') {
      fits.push(`May align with inferred hypothesis: ${pref.statement.slice(0, 100)}`);
    }
  }
  const note = [
    fits.length ? fits[0] : 'No strong preference alignment detected from the registry.',
    tensions.length ? tensions[0] : null,
    'Do not treat historical familiarity as binding when circumstances change; Advisor may challenge preferences with trade-offs.',
  ].filter(Boolean).join(' ');
  return { fits, tensions, note };
}

function formatSummary(input: {
  audience: PreferenceAudience;
  confirmed: PreferenceRecord[];
  inferredCandidates: PreferenceRecord[];
  negatives: PreferenceRecord[];
  latentNeeds: LatentNeed[];
}): string {
  if (input.audience === 'employee') {
    return input.confirmed.length
      ? `${input.confirmed.length} shared preference(s) apply to this employee’s authorised work.`
      : 'No shared preferences are visible for this employee’s scope.';
  }
  return [
    input.confirmed.length ? `${input.confirmed.length} confirmed/explicit preference(s).` : 'No confirmed preferences yet.',
    input.inferredCandidates.length ? `${input.inferredCandidates.length} inferred hypothes(e)s awaiting confirmation.` : null,
    input.negatives.length ? `${input.negatives.length} negative preference(s).` : null,
    input.latentNeeds.length ? `${input.latentNeeds.length} latent need hypothes(e)s.` : null,
  ].filter(Boolean).join(' ');
}
