import type {
  AssetLinkRecord,
  CampaignRecord,
  PromotionRecord,
  PromotionTracking,
} from '@mmg/schemas';

type CampaignCreateField =
  | 'title'
  | 'status'
  | 'ipId'
  | 'projectId'
  | 'assetIds'
  | 'channels'
  | 'deliverables'
  | 'startsAt'
  | 'endsAt'
  | 'objective'
  | 'audience'
  | 'keyMessage'
  | 'callToAction'
  | 'notes';

type PromotionCreateField =
  | 'title'
  | 'assetId'
  | 'campaignId'
  | 'channel'
  | 'body'
  | 'callToAction'
  | 'targetUrl'
  | 'tracking'
  | 'mediaLinks';

export type IntegrationCampaignCreate = Pick<CampaignRecord, CampaignCreateField> & {
  title: string;
  status: CampaignRecord['status'];
  ipId: string;
  approvalState: 'pending_review';
};

export type IntegrationPromotionCreate = Pick<PromotionRecord, PromotionCreateField> & {
  title: string;
  assetId: string;
  channel: PromotionRecord['channel'];
  status: 'planned';
  approvalState: 'draft';
};

export type IntegrationCampaignStrategyUpdate = {
  campaignId: string;
  expectedRevision: string;
  strategy: Pick<CampaignRecord, 'objective' | 'audience' | 'keyMessage' | 'callToAction'>;
};

export type ValidatedIntegrationProposal =
  | { kind: 'campaign_create'; record: IntegrationCampaignCreate }
  | { kind: 'campaign_strategy_update'; update: IntegrationCampaignStrategyUpdate }
  | { kind: 'promotion_create'; record: IntegrationPromotionCreate };

export type IntegrationProposalValidationResult =
  | { ok: true; value: ValidatedIntegrationProposal }
  | { ok: false; message: string };

const CAMPAIGN_CREATE_FIELDS = new Set<CampaignCreateField>([
  'title',
  'status',
  'ipId',
  'projectId',
  'assetIds',
  'channels',
  'deliverables',
  'startsAt',
  'endsAt',
  'objective',
  'audience',
  'keyMessage',
  'callToAction',
  'notes',
]);

const CAMPAIGN_STRATEGY_FIELDS = new Set([
  'campaignId',
  'expectedRevision',
  'objective',
  'audience',
  'keyMessage',
  'callToAction',
]);

const PROMOTION_CREATE_FIELDS = new Set<PromotionCreateField>([
  'title',
  'assetId',
  'campaignId',
  'channel',
  'body',
  'callToAction',
  'targetUrl',
  'tracking',
  'mediaLinks',
]);

const TRACKING_FIELDS = new Set<keyof PromotionTracking>([
  'source',
  'medium',
  'campaign',
  'content',
  'term',
]);

const MEDIA_LINK_FIELDS = new Set<keyof AssetLinkRecord>(['id', 'kind', 'label', 'value']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function unexpectedField(
  value: Record<string, unknown>,
  allowed: ReadonlySet<string>,
): string | undefined {
  return Object.keys(value).find((key) => !allowed.has(key));
}

function requiredString(
  value: Record<string, unknown>,
  key: string,
): { ok: true; value: string } | { ok: false; message: string } {
  const candidate = value[key];
  if (typeof candidate !== 'string' || candidate.trim().length === 0) {
    return { ok: false, message: `Proposal requires a non-empty ${key}` };
  }
  return { ok: true, value: candidate.trim() };
}

function optionalString(
  value: Record<string, unknown>,
  key: string,
): { ok: true; value?: string } | { ok: false; message: string } {
  const candidate = value[key];
  if (candidate === undefined) return { ok: true };
  if (typeof candidate !== 'string') {
    return { ok: false, message: `Proposal ${key} must be a string` };
  }
  return { ok: true, value: candidate };
}

function optionalStringArray(
  value: Record<string, unknown>,
  key: string,
): { ok: true; value?: string[] } | { ok: false; message: string } {
  const candidate = value[key];
  if (candidate === undefined) return { ok: true };
  if (!Array.isArray(candidate) || candidate.some((item) => typeof item !== 'string')) {
    return { ok: false, message: `Proposal ${key} must contain only strings` };
  }
  return { ok: true, value: [...candidate] as string[] };
}

function parseTracking(
  candidate: unknown,
): { ok: true; value?: PromotionTracking } | { ok: false; message: string } {
  if (candidate === undefined) return { ok: true };
  if (!isRecord(candidate)) {
    return { ok: false, message: 'Proposal tracking must be an object' };
  }
  const extra = unexpectedField(candidate, TRACKING_FIELDS);
  if (extra) return { ok: false, message: `Proposal tracking contains unsupported field: ${extra}` };
  const value: PromotionTracking = {};
  for (const key of TRACKING_FIELDS) {
    const parsed = optionalString(candidate, key);
    if (!parsed.ok) return parsed;
    if (parsed.value !== undefined) value[key] = parsed.value;
  }
  return { ok: true, value };
}

function parseMediaLinks(
  candidate: unknown,
): { ok: true; value?: AssetLinkRecord[] } | { ok: false; message: string } {
  if (candidate === undefined) return { ok: true };
  if (!Array.isArray(candidate)) {
    return { ok: false, message: 'Proposal mediaLinks must be an array' };
  }
  const links: AssetLinkRecord[] = [];
  for (const [index, item] of candidate.entries()) {
    if (!isRecord(item)) {
      return { ok: false, message: `Proposal mediaLinks[${index}] must be an object` };
    }
    const extra = unexpectedField(item, MEDIA_LINK_FIELDS);
    if (extra) {
      return {
        ok: false,
        message: `Proposal mediaLinks[${index}] contains unsupported field: ${extra}`,
      };
    }
    const id = requiredString(item, 'id');
    const kind = requiredString(item, 'kind');
    const value = requiredString(item, 'value');
    const label = optionalString(item, 'label');
    if (!id.ok) return id;
    if (!kind.ok) return kind;
    if (!value.ok) return value;
    if (!label.ok) return label;
    links.push({
      id: id.value,
      kind: kind.value as AssetLinkRecord['kind'],
      value: value.value,
      ...(label.value !== undefined ? { label: label.value } : {}),
    });
  }
  return { ok: true, value: links };
}

function parseCampaignStrategy(
  payload: Record<string, unknown>,
): IntegrationProposalValidationResult {
  const extra = unexpectedField(payload, CAMPAIGN_STRATEGY_FIELDS);
  if (extra) {
    return { ok: false, message: `Campaign strategy proposal contains unsupported field: ${extra}` };
  }
  const campaignId = requiredString(payload, 'campaignId');
  const expectedRevision = requiredString(payload, 'expectedRevision');
  if (!campaignId.ok) return campaignId;
  if (!expectedRevision.ok) return expectedRevision;

  const strategy: IntegrationCampaignStrategyUpdate['strategy'] = {};
  for (const key of ['objective', 'audience', 'keyMessage', 'callToAction'] as const) {
    const parsed = optionalString(payload, key);
    if (!parsed.ok) return parsed;
    if (parsed.value !== undefined) strategy[key] = parsed.value;
  }
  if (Object.keys(strategy).length === 0) {
    return { ok: false, message: 'Campaign strategy proposal requires at least one strategy field' };
  }
  return {
    ok: true,
    value: {
      kind: 'campaign_strategy_update',
      update: {
        campaignId: campaignId.value,
        expectedRevision: expectedRevision.value,
        strategy,
      },
    },
  };
}

function parseCampaignCreate(
  title: string,
  payload: Record<string, unknown>,
): IntegrationProposalValidationResult {
  const extra = unexpectedField(payload, CAMPAIGN_CREATE_FIELDS);
  if (extra) {
    return { ok: false, message: `Campaign proposal contains unsupported field: ${extra}` };
  }
  const ipId = requiredString(payload, 'ipId');
  if (!ipId.ok) return ipId;
  const payloadTitle = optionalString(payload, 'title');
  const status = optionalString(payload, 'status');
  const projectId = optionalString(payload, 'projectId');
  const assetIds = optionalStringArray(payload, 'assetIds');
  const channels = optionalStringArray(payload, 'channels');
  if (!payloadTitle.ok) return payloadTitle;
  if (!status.ok) return status;
  if (!projectId.ok) return projectId;
  if (!assetIds.ok) return assetIds;
  if (!channels.ok) return channels;
  if (payload.deliverables !== undefined && !Array.isArray(payload.deliverables)) {
    return { ok: false, message: 'Proposal deliverables must be an array' };
  }

  const record: IntegrationCampaignCreate = {
    title: payloadTitle.value?.trim() || title.trim(),
    status: (status.value ?? 'planned') as CampaignRecord['status'],
    ipId: ipId.value,
    approvalState: 'pending_review',
  };
  if (!record.title) return { ok: false, message: 'Campaign proposal requires a title' };
  if (projectId.value !== undefined) record.projectId = projectId.value;
  if (assetIds.value !== undefined) record.assetIds = assetIds.value;
  if (channels.value !== undefined) {
    record.channels = channels.value as CampaignRecord['channels'];
  }
  if (payload.deliverables !== undefined) {
    record.deliverables = structuredClone(payload.deliverables) as CampaignRecord['deliverables'];
  }
  for (const key of [
    'startsAt',
    'endsAt',
    'objective',
    'audience',
    'keyMessage',
    'callToAction',
    'notes',
  ] as const) {
    const parsed = optionalString(payload, key);
    if (!parsed.ok) return parsed;
    if (parsed.value !== undefined) record[key] = parsed.value;
  }
  return { ok: true, value: { kind: 'campaign_create', record } };
}

function parsePromotionCreate(
  title: string,
  payload: Record<string, unknown>,
): IntegrationProposalValidationResult {
  const extra = unexpectedField(payload, PROMOTION_CREATE_FIELDS);
  if (extra) {
    return { ok: false, message: `Promotion proposal contains unsupported field: ${extra}` };
  }
  const assetId = requiredString(payload, 'assetId');
  const channel = requiredString(payload, 'channel');
  const payloadTitle = optionalString(payload, 'title');
  const campaignId = optionalString(payload, 'campaignId');
  const tracking = parseTracking(payload.tracking);
  const mediaLinks = parseMediaLinks(payload.mediaLinks);
  if (!assetId.ok) return assetId;
  if (!channel.ok) return channel;
  if (!payloadTitle.ok) return payloadTitle;
  if (!campaignId.ok) return campaignId;
  if (!tracking.ok) return tracking;
  if (!mediaLinks.ok) return mediaLinks;

  const record: IntegrationPromotionCreate = {
    title: payloadTitle.value?.trim() || title.trim(),
    assetId: assetId.value,
    channel: channel.value as PromotionRecord['channel'],
    status: 'planned',
    approvalState: 'draft',
  };
  if (!record.title) return { ok: false, message: 'Promotion proposal requires a title' };
  if (campaignId.value !== undefined) record.campaignId = campaignId.value;
  if (tracking.value !== undefined) record.tracking = tracking.value;
  if (mediaLinks.value !== undefined) record.mediaLinks = mediaLinks.value;
  for (const key of ['body', 'callToAction', 'targetUrl'] as const) {
    const parsed = optionalString(payload, key);
    if (!parsed.ok) return parsed;
    if (parsed.value !== undefined) record[key] = parsed.value;
  }
  return { ok: true, value: { kind: 'promotion_create', record } };
}

/**
 * Strictly shape supported integration proposals before any canonical write.
 * Channel, URL and nested schema semantics remain enforced by LibraryService.create.
 */
export function validateIntegrationProposal(input: {
  kind: string;
  title: string;
  payload: unknown;
}): IntegrationProposalValidationResult {
  if (typeof input.kind !== 'string' || typeof input.title !== 'string') {
    return { ok: false, message: 'Proposal kind and title must be strings' };
  }
  if (!isRecord(input.payload)) {
    return { ok: false, message: 'Proposal payload must be an object' };
  }
  if (input.kind === 'campaign') {
    if ('campaignId' in input.payload || 'expectedRevision' in input.payload) {
      return parseCampaignStrategy(input.payload);
    }
    return parseCampaignCreate(input.title, input.payload);
  }
  if (input.kind === 'promotion') {
    return parsePromotionCreate(input.title, input.payload);
  }
  return { ok: false, message: `Unsupported integration proposal kind: ${input.kind}` };
}
