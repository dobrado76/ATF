import { defaultProfileForFormat } from '../../marketingCampaignEngine/pipeline.js';
import type { CampaignContentItem, CampaignEngineRun, ContentFormat } from '../../marketingCampaignEngine/types.js';
import { ANALYST_ROLE, type ReviewContentType } from '../reviewBoard/index.js';
import { CHIEF_EDITOR_ROLE, WRITER_ROLE, type EditorialCycle } from './types.js';

const VALID_CONTENT_FORMATS = new Set<ContentFormat>([
  'full_article',
  'short_essay',
  'research_summary',
  'linkedin_post',
  'newsletter_digest',
  'community_contribution',
  'forum_reply',
  'social_thread',
  'video_script',
  'podcast_outline',
  'promotional_description',
  'event_announcement',
]);

export function normaliseContentFormat(format: string): ContentFormat {
  const clean = format.trim().toLowerCase() as ContentFormat;
  if (VALID_CONTENT_FORMATS.has(clean)) return clean;
  if (clean.includes('article') || clean.includes('blog')) return 'full_article';
  if (clean.includes('essay')) return 'short_essay';
  if (clean.includes('newsletter') || clean.includes('digest')) return 'newsletter_digest';
  if (clean.includes('linkedin')) return 'linkedin_post';
  if (clean.includes('thread') || clean.includes('social')) return 'social_thread';
  if (clean.includes('forum') || clean.includes('reply')) return 'forum_reply';
  if (clean.includes('community')) return 'community_contribution';
  if (clean.includes('video')) return 'video_script';
  if (clean.includes('podcast')) return 'podcast_outline';
  if (clean.includes('event')) return 'event_announcement';
  return 'promotional_description';
}

export function mapContentFormatToReviewType(format: string): ReviewContentType {
  const canonical = normaliseContentFormat(format);
  switch (canonical) {
    case 'full_article':
    case 'short_essay':
    case 'research_summary':
      return 'blog_post';
    case 'newsletter_digest':
      return 'newsletter';
    case 'linkedin_post':
    case 'social_thread':
    case 'community_contribution':
    case 'forum_reply':
      return 'social_post';
    case 'promotional_description':
    case 'event_announcement':
      return 'marketing_copy';
    default:
      return 'other';
  }
}

export type StaffLookupSnapshot = {
  positions: ReadonlyArray<{ id: string; templateKey?: string; title?: string }>;
  employees: ReadonlyArray<{ id: string; name?: string; title: string; positionId?: string; status: string }>;
};

export type ResolvedEditorialStaff = {
  chiefEditor: { id: string; name: string };
  writer?: { id: string; name: string };
  analyst?: { id: string; name: string };
};

/**
 * Resolve active Editorial department staff from a Workforce snapshot.
 * Returns a clear blocker when no active Chief Editor is staffed on the org chart.
 */
export function resolveEditorialStaff(
  snapshot: StaffLookupSnapshot | undefined,
): { ok: true; staff: ResolvedEditorialStaff } | { ok: false; code: 'no_editorial_unit'; message: string } {
  if (!snapshot) {
    return {
      ok: false,
      code: 'no_editorial_unit',
      message: 'Cannot commission editorial material: Workforce org chart is unavailable. Open a library with an active Editorial unit and Chief Editor.',
    };
  }
  const activeByRole = (role: string) => {
    const posIds = new Set(snapshot.positions.filter((p) => p.templateKey === role).map((p) => p.id));
    return snapshot.employees.find((e) => e.status === 'active' && e.positionId && posIds.has(e.positionId));
  };
  const chiefEditor =
    activeByRole(CHIEF_EDITOR_ROLE) ??
    snapshot.employees.find((e) => e.status === 'active' && /chief\s+editor/i.test(e.title));
  if (!chiefEditor) {
    return {
      ok: false,
      code: 'no_editorial_unit',
      message:
        'Cannot commission editorial material: no active Editorial unit or Chief Editor is staffed on the org chart. Add an Editorial unit with an active Chief Editor before commissioning material.',
    };
  }
  const writer =
    activeByRole(WRITER_ROLE) ??
    activeByRole('writing_partner') ??
    snapshot.employees.find((e) => e.status === 'active' && /\bwriter\b/i.test(e.title));
  const analyst = activeByRole(ANALYST_ROLE);
  return {
    ok: true,
    staff: {
      chiefEditor: { id: chiefEditor.id, name: chiefEditor.name ?? chiefEditor.title },
      ...(writer ? { writer: { id: writer.id, name: writer.name ?? writer.title } } : {}),
      ...(analyst ? { analyst: { id: analyst.id, name: analyst.name ?? analyst.title } } : {}),
    },
  };
}

/** Build structured initial draft text from a Marketing commission brief. */
export function buildInitialEditorialDraft(input: {
  title: string;
  brief: string;
  channel: string;
  format: string;
  targetAudience?: string;
  ipTitle?: string;
}): string {
  return [
    input.title.trim(),
    input.ipTitle ? `Subject IP: ${input.ipTitle} | Channel: ${input.channel} | Format: ${input.format}` : `Channel: ${input.channel} | Format: ${input.format}`,
    input.targetAudience ? `Target audience: ${input.targetAudience}` : undefined,
    input.brief.trim(),
  ]
    .filter((line): line is string => Boolean(line && line.trim()))
    .join('\n\n');
}

/**
 * Attach a reviewed Editorial cycle draft back to a Marketing Campaign Engine run.
 * Preserves the strict HITL boundary: attached items remain `draft` (never `approved`).
 */
export function attachEditorialDraftToRun(input: {
  run: CampaignEngineRun;
  cycle: EditorialCycle;
  channel: string;
  format: ContentFormat;
  now: string;
  itemId?: string;
  connectorMode?: CampaignContentItem['connectorMode'];
}): { run: CampaignEngineRun; item: CampaignContentItem } {
  const finalVersion = input.cycle.versions.at(-1)!;
  const handoff = input.cycle.ownerHandoff;
  const channelNorm = input.channel.trim().toLowerCase() || 'other';

  const existing =
    (input.itemId ? input.run.contentPlan.find((c) => c.id === input.itemId) : undefined) ??
    input.run.contentPlan.find(
      (c) =>
        c.approvalState !== 'approved' &&
        (c.channelHint ?? '').toLowerCase() === channelNorm &&
        c.format === input.format,
    );

  const linkFields = {
    editorialCycleId: input.cycle.id,
    ...(input.cycle.workSpecId ? { editorialWorkSpecId: input.cycle.workSpecId } : {}),
    ...(handoff ? { editorialHandoffId: handoff.id } : {}),
    editorialVersionHash: finalVersion.versionHash,
  };

  let attached: CampaignContentItem;
  let contentPlan: CampaignContentItem[];

  if (existing && existing.approvalState !== 'approved') {
    attached = {
      ...existing,
      title: input.cycle.title,
      body: finalVersion.text,
      channelHint: channelNorm,
      authoredBy: 'employee',
      stage: 'human_approval',
      approvalState: 'draft',
      ...linkFields,
    };
    contentPlan = input.run.contentPlan.map((c) => (c.id === existing.id ? attached : c));
  } else {
    attached = {
      id: `${input.run.id}_ed_${input.cycle.id}`,
      format: input.format,
      editorialProfile: defaultProfileForFormat(input.format),
      title: input.cycle.title,
      body: finalVersion.text,
      channelHint: channelNorm,
      stage: 'human_approval',
      valuableWithoutLink: true,
      sources: [`editorial:${input.cycle.id}`],
      approvalState: 'draft',
      connectorMode: input.connectorMode ?? 'manual_assisted',
      authoredBy: 'employee',
      ...linkFields,
    };
    contentPlan = [...input.run.contentPlan, attached];
  }

  const channelIds = input.run.channelIds.includes(channelNorm)
    ? input.run.channelIds
    : [...input.run.channelIds, channelNorm];

  const ipIds =
    input.cycle.marketingLink?.ipId && !input.run.ipIds.includes(input.cycle.marketingLink.ipId)
      ? [...input.run.ipIds, input.cycle.marketingLink.ipId]
      : input.run.ipIds;

  return {
    item: attached,
    run: {
      ...input.run,
      ipIds,
      channelIds,
      contentPlan,
      updatedAt: input.now,
      history: [
        ...input.run.history,
        {
          at: input.now,
          event: 'editorial_material_attached',
          note: `Editorial cycle ${input.cycle.id} (version ${finalVersion.versionHash.slice(0, 12)}) attached to ${attached.id}; awaiting owner HITL approval.`,
        },
      ],
    },
  };
}
