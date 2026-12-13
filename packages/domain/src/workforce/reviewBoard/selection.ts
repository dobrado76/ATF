import { hatAppliesTo } from './hats.js';
import { rubricFamilyFor } from './rubrics.js';
import type { ReviewContentType, ReviewerHat } from './types.js';

const AUDIENCE_WORDS: Array<[RegExp, string[]]> = [
  [/\b(8|9|10|11|12)\b|middle[- ]grade|children|kids/i, ['young', 'middle-grade', 'children']],
  [/\b(1[2-7])\b|teen|ya\b|young adult|secondary|high school/i, ['ya', 'teen', 'young']],
  [/fantasy|magic|quest/i, ['fantasy']],
  [/science fiction|sci-?fi|\bsf\b|space/i, ['sf']],
  [/myster|detective|crime/i, ['mystery']],
  [/thriller/i, ['thriller']],
  [/romance/i, ['romance']],
  [/literary/i, ['literary']],
  [/philosoph|meaning|ethic/i, ['philosophy', 'meaningfulness']],
  [/scien|research|academic|scholar|peer/i, ['science', 'research', 'academic']],
  [/student|school|learn|education|teach/i, ['education', 'student']],
  [/non-?specialist|general public|lay|beginner|newcomer|first-time/i, ['general', 'newcomer']],
  [/linkedin/i, ['linkedin', 'professional']],
  [/instagram/i, ['instagram']],
  [/reddit/i, ['reddit']],
  [/newsletter|subscriber/i, ['newsletter']],
  [/customer|buyer|client|procurement/i, ['customer', 'buyer']],
  [/donor|supporter|funder|philanthrop/i, ['donor', 'nonprofit']],
  [/engineer|technical|operator|maintenance|manufactur/i, ['technical', 'engineering', 'manufacturing']],
  [/business|professional|executive|manager/i, ['business', 'professional']],
  [/game|player|gamer/i, ['game']],
  [/fan|returning|loyal|series/i, ['fan', 'series', 'loyal']],
  [/environment|conservation|river|catchment|climate/i, ['environment']],
  [/communit|forum|discord/i, ['community']],
  [/video|youtube|tiktok|booktok/i, ['video', 'booktok']],
  [/website|landing page|web page|visitor/i, ['web']],
];

const OBJECTIVE_HINTS: Array<[RegExp, { tags?: string[]; specialist?: boolean; facets?: string[] }]> = [
  [/accurac|fact|correct|rigou?r/i, { specialist: true, tags: ['science', 'research'] }],
  [/accessib|understand|follow|clear|comprehen/i, { tags: ['newcomer', 'accessibility', 'general'] }],
  [/engag|interest|bor|hook|lose interest|attention/i, { facets: ['behaviour:impatient', 'behaviour:distractible'] }],
  [/publish|edit|structure|pacing/i, { specialist: true }],
  [/risk|reputation|claim/i, { specialist: true, tags: ['risk', 'sceptic'] }],
  [/convert|sell|buy|sign up/i, { tags: ['customer', 'buyer'] }],
];

export function audienceTags(text: string): string[] {
  const tags = new Set<string>();
  for (const [pattern, values] of AUDIENCE_WORDS) if (pattern.test(text)) for (const value of values) tags.add(value);
  return [...tags];
}

const PLATFORM_TAGS: Partial<Record<ReviewContentType, string[]>> = {
  instagram_post: ['instagram'],
  linkedin_post: ['linkedin'],
  community_reply: ['community', 'reddit'],
  newsletter: ['newsletter'],
  web_page: ['web'],
  video_script: ['video'],
  donor_communication: ['donor'],
  grant_summary: ['donor', 'research'],
  technical_manual: ['technical'],
  product_description: ['customer', 'buyer'],
};

export type PanelCandidate = { hat: ReviewerHat; score: number; target: boolean; reasons: string[] };
export type PanelSelection = { hats: PanelCandidate[]; rationale: string };

/**
 * Pick complementary hats. Diversity means different reading expectations, not demographic
 * box-ticking: a panel avoids hats that share most facets, and always includes intended
 * readers plus at least one outside view. Deterministic for the same inputs.
 */
export function selectPanel(input: {
  hats: readonly ReviewerHat[];
  contentType: ReviewContentType;
  intendedAudience: string;
  objective: string;
  count: number;
  required?: string[];
  excluded?: string[];
}): PanelSelection {
  const family = rubricFamilyFor(input.contentType);
  const wanted = new Set([...audienceTags(`${input.intendedAudience} ${input.objective}`), ...(PLATFORM_TAGS[input.contentType] ?? [])]);
  const audienceOnly = new Set([...audienceTags(input.intendedAudience), ...(PLATFORM_TAGS[input.contentType] ?? [])]);
  const hints = OBJECTIVE_HINTS.filter(([pattern]) => pattern.test(input.objective)).map(([, hint]) => hint);
  const wantsSpecialist = hints.some((hint) => hint.specialist);
  const hintTags = new Set(hints.flatMap((hint) => hint.tags ?? []));
  const hintFacets = new Set(hints.flatMap((hint) => hint.facets ?? []));
  const excluded = new Set(input.excluded ?? []);
  const count = Math.max(1, Math.min(input.count, 15));

  const candidates: PanelCandidate[] = input.hats
    .filter((hat) => hat.status === 'active' && hatAppliesTo(hat, family) && !excluded.has(hat.id))
    .map((hat) => {
      const reasons: string[] = [];
      const audienceHits = hat.audienceTags.filter((tag) => audienceOnly.has(tag));
      const hits = hat.audienceTags.filter((tag) => wanted.has(tag) || hintTags.has(tag));
      let score = hits.length * 3 + audienceHits.length * 2;
      if (audienceHits.length) reasons.push(`matches the intended audience (${audienceHits.join(', ')})`);
      if (hat.families !== 'any') {
        score += 2;
        reasons.push(`made for ${family} content`);
      }
      if (hat.facets.some((facet) => hintFacets.has(facet))) {
        score += 2;
        reasons.push('tests the stated objective');
      }
      if (wantsSpecialist && hat.kind === 'specialist') {
        score += 2;
        reasons.push('the objective asks for specialist critique');
      }
      if (hat.scope === 'organisation') score += 1;
      return { hat, score, target: audienceHits.length > 0, reasons };
    })
    .sort((a, b) => b.score - a.score || a.hat.id.localeCompare(b.hat.id));

  const picked: PanelCandidate[] = [];
  const take = (candidate: PanelCandidate | undefined, reason?: string) => {
    if (!candidate || picked.some((item) => item.hat.id === candidate.hat.id) || picked.length >= count) return;
    picked.push(reason ? { ...candidate, reasons: [...candidate.reasons, reason] } : candidate);
  };
  for (const id of input.required ?? []) take(candidates.find((item) => item.hat.id === id), 'requested');

  const overlap = (hat: ReviewerHat) => Math.max(0, ...picked.map((item) => {
    const shared = hat.facets.filter((facet) => item.hat.facets.includes(facet)).length;
    return shared / Math.max(1, Math.min(hat.facets.length, item.hat.facets.length));
  }));
  const next = (filter: (item: PanelCandidate) => boolean) => candidates
    .filter((item) => filter(item) && !picked.some((p) => p.hat.id === item.hat.id))
    .map((item) => ({ item, adjusted: item.score - overlap(item.hat) * 6 }))
    .sort((a, b) => b.adjusted - a.adjusted || a.item.hat.id.localeCompare(b.item.hat.id))[0]?.item;

  take(next((item) => item.target && item.hat.kind === 'reader'), 'intended reader');
  if (count >= 3) take(next((item) => item.hat.familiarity === 'newcomer' || item.hat.facets.includes('motivation:none')), 'outside view: has not met this material before');
  if (count >= 4 || wantsSpecialist) take(next((item) => item.hat.kind === 'specialist'), 'specialist critique alongside reader reactions');
  if (count >= 4) take(next((item) => item.target && item.hat.kind === 'reader'), 'second intended reader, different expectations');
  while (picked.length < count) {
    const candidate = next(() => true);
    if (!candidate) break;
    if (overlap(candidate.hat) >= 0.75 && candidates.length > picked.length + 1) {
      const alternative = next((item) => overlap(item.hat) < 0.75);
      take(alternative ?? candidate, alternative ? 'adds a different reading expectation' : undefined);
    } else {
      take(candidate);
    }
  }

  const rationale = picked.length
    ? `Picked ${picked.length} hat(s) for ${family} content aimed at “${input.intendedAudience || 'an unstated audience'}”: ${picked.filter((item) => item.target).length} intended reader(s), ${picked.filter((item) => item.hat.kind === 'specialist').length} specialist(s), ${picked.filter((item) => item.hat.familiarity === 'newcomer').length} newcomer(s).`
    : 'No active hat fits this content type.';
  return { hats: picked, rationale };
}
