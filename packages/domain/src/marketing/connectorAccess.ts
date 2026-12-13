/**
 * What MCC may do on each outbound platform, independent of which provider
 * adapter exists. A missing or unapproved API never becomes a scraping or
 * scripted-browser fallback; it becomes a human-posted draft.
 */

/** Mirrors `HitlActionAuthorisation.connectorMode`. */
export type ConnectorAccessMode = 'api' | 'draft_only' | 'manual_assisted' | 'unsupported';

export type ChannelConnectorPolicy = {
  channel: string;
  label: string;
  /** How MCC may find discussions and audience signals. */
  discovery: 'authorised_api' | 'human_research' | 'none';
  /** How an approved item reaches the platform. */
  participation: 'api_publish' | 'manual_post';
  apiPublishing: 'available' | 'requires_platform_approval' | 'paid_plan' | 'not_offered';
  /** Who holds the send time when API publishing is used. */
  scheduling: 'mcc_local' | 'none';
  idempotentCreate: boolean;
  notes: string;
  forbidden: string[];
};

const ALWAYS_FORBIDDEN = [
  'Scraping pages the platform does not expose through an authorised API',
  'Scripted browser posting',
  'Posting, commenting or messaging without HITL approval of the exact payload',
];

export const CHANNEL_CONNECTOR_POLICIES: readonly ChannelConnectorPolicy[] = [
  {
    channel: 'linkedin',
    label: 'LinkedIn',
    discovery: 'human_research',
    participation: 'api_publish',
    apiPublishing: 'requires_platform_approval',
    scheduling: 'mcc_local',
    idempotentCreate: false,
    notes:
      'Draft and manual posting by default. API publishing is used only for a connected personal destination whose member token LinkedIn has granted. Organization pages and comments need Community Management API approval, which MCC does not assume.',
    forbidden: [...ALWAYS_FORBIDDEN, 'Organization page posting without approved Community Management API access'],
  },
  {
    channel: 'mastodon',
    label: 'Mastodon',
    discovery: 'authorised_api',
    participation: 'api_publish',
    apiPublishing: 'available',
    scheduling: 'mcc_local',
    idempotentCreate: true,
    notes:
      'Instance API with an Idempotency-Key on status creation. MCC keeps the schedule locally so it re-checks the HITL authorisation at send time instead of handing send time to the server.',
    forbidden: [...ALWAYS_FORBIDDEN],
  },
  {
    channel: 'reddit',
    label: 'Reddit',
    discovery: 'authorised_api',
    participation: 'manual_post',
    apiPublishing: 'not_offered',
    scheduling: 'none',
    idempotentCreate: false,
    notes:
      'Authorised discovery and human-reviewed participation only. MCC drafts a contribution; a person posts it under their own account and records the URL.',
    forbidden: [
      ...ALWAYS_FORBIDDEN,
      'Autonomous posts, comments or replies',
      'Unsolicited direct messages',
      'Vote or engagement manipulation',
      'Posting from multiple or undisclosed accounts',
    ],
  },
  {
    channel: 'x',
    label: 'X',
    discovery: 'human_research',
    participation: 'api_publish',
    apiPublishing: 'paid_plan',
    scheduling: 'mcc_local',
    idempotentCreate: false,
    notes: 'Manual posting until a paid API plan is explicitly authorized.',
    forbidden: [...ALWAYS_FORBIDDEN],
  },
];

const FALLBACK_POLICY: Omit<ChannelConnectorPolicy, 'channel' | 'label'> = {
  discovery: 'human_research',
  participation: 'api_publish',
  apiPublishing: 'available',
  scheduling: 'mcc_local',
  idempotentCreate: false,
  notes: 'API publishing only through a connected provider; otherwise prepared as a manual draft.',
  forbidden: [...ALWAYS_FORBIDDEN],
};

const OWNED_OR_COMMUNITY: Record<string, string> = {
  owned_site: 'MMG website',
  mmg_website: 'MMG website',
  newsletter: 'Newsletter',
  community: 'Community forum',
  other: 'Other',
};

export function channelConnectorPolicy(channel: string): ChannelConnectorPolicy {
  const key = channel.trim().toLowerCase();
  const known = CHANNEL_CONNECTOR_POLICIES.find((policy) => policy.channel === key);
  if (known) return known;
  if (key === 'community') {
    return {
      ...FALLBACK_POLICY,
      channel: key,
      label: OWNED_OR_COMMUNITY[key]!,
      participation: 'manual_post',
      apiPublishing: 'not_offered',
      scheduling: 'none',
      notes: 'Community contributions are posted by a person after review, following the community rules.',
    };
  }
  return { ...FALLBACK_POLICY, channel: key, label: OWNED_OR_COMMUNITY[key] ?? channel };
}

/**
 * Connector mode for an outbound item. `api` requires a policy that permits
 * API participation, a connected destination and, where the platform gates
 * access, confirmation that the access was granted.
 */
export function connectorModeFor(
  channel: string,
  access: { apiConnected: boolean; platformApprovalConfirmed?: boolean; paidPlanAuthorized?: boolean },
): ConnectorAccessMode {
  const policy = channelConnectorPolicy(channel);
  if (policy.participation === 'manual_post') return 'manual_assisted';
  if (!access.apiConnected) return 'manual_assisted';
  if (policy.apiPublishing === 'not_offered') return 'manual_assisted';
  if (policy.apiPublishing === 'paid_plan' && !access.paidPlanAuthorized) return 'manual_assisted';
  if (policy.apiPublishing === 'requires_platform_approval' && !access.platformApprovalConfirmed) {
    return 'manual_assisted';
  }
  return 'api';
}

/** Refuses an API provider for a channel whose policy only allows human posting. */
export function assertChannelProviderAllowed(
  channel: string,
  providerId: string,
): { ok: true } | { ok: false; message: string } {
  const policy = channelConnectorPolicy(channel);
  if (policy.participation === 'manual_post' && providerId !== 'manual') {
    return {
      ok: false,
      message: `${policy.label} is human-posted only in MCC. Use the Manual provider and record the URL after posting.`,
    };
  }
  return { ok: true };
}

/** Plain-language description of how an approved item will ship. */
export function describeConnectorMode(channel: string, mode: ConnectorAccessMode): string {
  const policy = channelConnectorPolicy(channel);
  if (mode === 'api') {
    return `${policy.label}: sent by MCC through the connected API after you approve the exact text.`;
  }
  if (mode === 'unsupported') return `${policy.label}: not supported.`;
  return `${policy.label}: you post it yourself after approval, then record the URL in MCC.`;
}
