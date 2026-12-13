/**
 * Buffer free-tier occupancy and refill.
 * MCC keeps the long schedule. Buffer holds at most ten queued posts per channel.
 */

export const BUFFER_FREE_CHANNEL_LIMIT = 3;
export const BUFFER_FREE_QUEUE_LIMIT = 10;
/** Recheck a full Buffer queue shortly before the earliest known scheduled post. */
export const BUFFER_VACANCY_SAFETY_MARGIN_MS = 5 * 60 * 1000;
/** When Buffer does not report due times, wait conservatively before another queue read. */
export const BUFFER_UNKNOWN_VACANCY_BACKOFF_MS = 6 * 60 * 60 * 1000;
/** After a failed automatic submit, avoid hammering Buffer until this backoff elapses. */
export const BUFFER_SUBMIT_FAILURE_BACKOFF_MS = 30 * 60 * 1000;

export const BUFFER_QUEUE_FULL_HOLD =
  'Buffer queue is full. MCC keeps this post until a slot opens.';

export type BufferQueueRemotePost = {
  id: string;
  channelId: string;
  status: string;
  dueAt?: string;
  text?: string;
};

export type BufferQueueMapping = {
  destinationKey: string;
  channelId: string;
  organizationId: string;
  channel: string;
  label: string;
  queuePaused?: boolean;
};

export type BufferQueueCandidate = {
  promotionId: string;
  destinationKey: string;
  scheduledAt: string;
  fingerprint: string;
  approved: boolean;
  remotePostId?: string;
  text?: string;
};

export type BufferChannelOccupancy = {
  destinationKey: string;
  channelId: string;
  channel: string;
  label: string;
  queued: number;
  capacity: number;
  available: number;
  paused: boolean;
  preferred: boolean;
};

export type BufferRefillDecision = {
  submit: BufferQueueCandidate[];
  hold: Array<BufferQueueCandidate & { reason: string }>;
  occupancies: BufferChannelOccupancy[];
  preferredSlots: {
    facebook?: string;
    linkedin?: string;
    flex: string[];
  };
};

const QUEUED_STATUSES = new Set(['scheduled', 'sending']);

export function isBufferQueuedStatus(status: string): boolean {
  return QUEUED_STATUSES.has(status.trim().toLowerCase());
}

export function preferredBufferSlots(mappings: readonly BufferQueueMapping[]): {
  facebook?: string;
  linkedin?: string;
  flex: string[];
} {
  const facebook = mappings.find((mapping) => mapping.channel === 'facebook')?.destinationKey;
  const linkedin = mappings.find((mapping) => mapping.channel === 'linkedin')?.destinationKey;
  const claimed = new Set([facebook, linkedin].filter(Boolean));
  const flex = mappings
    .filter((mapping) => !claimed.has(mapping.destinationKey))
    .slice(0, Math.max(0, BUFFER_FREE_CHANNEL_LIMIT - claimed.size))
    .map((mapping) => mapping.destinationKey);
  return { ...(facebook ? { facebook } : {}), ...(linkedin ? { linkedin } : {}), flex };
}

export function bufferChannelOccupancy(
  mapping: BufferQueueMapping,
  remotes: readonly BufferQueueRemotePost[],
  limit: number = BUFFER_FREE_QUEUE_LIMIT,
): BufferChannelOccupancy {
  const queued = remotes.filter(
    (post) => post.channelId === mapping.channelId && isBufferQueuedStatus(post.status),
  ).length;
  const available = Math.max(0, limit - queued);
  const preferred = mapping.channel === 'facebook' || mapping.channel === 'linkedin';
  return {
    destinationKey: mapping.destinationKey,
    channelId: mapping.channelId,
    channel: mapping.channel,
    label: mapping.label,
    queued,
    capacity: limit,
    available,
    paused: Boolean(mapping.queuePaused),
    preferred,
  };
}

export function selectBufferRefill(input: {
  mappings: readonly BufferQueueMapping[];
  remotes: readonly BufferQueueRemotePost[];
  candidates: readonly BufferQueueCandidate[];
  now?: string;
  limit?: number;
}): BufferRefillDecision {
  const limit = input.limit ?? BUFFER_FREE_QUEUE_LIMIT;
  const slots = preferredBufferSlots(input.mappings);
  const occupancies = input.mappings.map((mapping) =>
    bufferChannelOccupancy(mapping, input.remotes, limit),
  );
  const remaining = new Map(occupancies.map((row) => [row.destinationKey, row.available]));
  const paused = new Set(occupancies.filter((row) => row.paused).map((row) => row.destinationKey));
  const known = new Set(input.mappings.map((mapping) => mapping.destinationKey));
  const remoteTexts = new Set(
    input.remotes
      .filter((post) => isBufferQueuedStatus(post.status))
      .map((post) => normalizeCopy(post.text ?? '')),
  );

  const ordered = [...input.candidates].sort((left, right) =>
    left.scheduledAt.localeCompare(right.scheduledAt) || left.promotionId.localeCompare(right.promotionId),
  );
  const submit: BufferQueueCandidate[] = [];
  const hold: Array<BufferQueueCandidate & { reason: string }> = [];

  for (const candidate of ordered) {
    if (!candidate.approved) {
      hold.push({ ...candidate, reason: 'Promotion is not approved.' });
      continue;
    }
    if (candidate.remotePostId) {
      hold.push({ ...candidate, reason: 'Promotion already has a remote post.' });
      continue;
    }
    if (!known.has(candidate.destinationKey)) {
      hold.push({ ...candidate, reason: 'Destination is not mapped to Buffer.' });
      continue;
    }
    if (paused.has(candidate.destinationKey)) {
      hold.push({ ...candidate, reason: 'Buffer queue is paused for this channel.' });
      continue;
    }
    if (candidate.text && remoteTexts.has(normalizeCopy(candidate.text))) {
      hold.push({ ...candidate, reason: 'A queued Buffer post already has this copy.' });
      continue;
    }
    const available = remaining.get(candidate.destinationKey) ?? 0;
    if (available <= 0) {
      hold.push({ ...candidate, reason: BUFFER_QUEUE_FULL_HOLD });
      continue;
    }
    remaining.set(candidate.destinationKey, available - 1);
    if (candidate.text) remoteTexts.add(normalizeCopy(candidate.text));
    submit.push(candidate);
  }

  return { submit, hold, occupancies, preferredSlots: slots };
}

function normalizeCopy(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function isBufferQueueFullHold(reason: string): boolean {
  return reason === BUFFER_QUEUE_FULL_HOLD;
}

/**
 * When automatic queue reads are warranted again. Returns null when MCC should wait
 * for new approved work (signature change) or explicit user refresh.
 */
export function scheduleNextBufferQueueCheck(input: {
  decision: BufferRefillDecision;
  remotes: readonly BufferQueueRemotePost[];
  mappings: readonly BufferQueueMapping[];
  nowMs: number;
  submitFailed?: boolean;
}): number | null {
  if (input.submitFailed) {
    return input.nowMs + BUFFER_SUBMIT_FAILURE_BACKOFF_MS;
  }
  const fullHolds = input.decision.hold.filter((row) => isBufferQueueFullHold(row.reason));
  if (fullHolds.length === 0) {
    return null;
  }
  const destinationKeys = new Set(fullHolds.map((row) => row.destinationKey));
  let earliestDue = Number.POSITIVE_INFINITY;
  for (const mapping of input.mappings) {
    if (!destinationKeys.has(mapping.destinationKey)) continue;
    for (const post of input.remotes) {
      if (post.channelId !== mapping.channelId || !isBufferQueuedStatus(post.status)) continue;
      if (!post.dueAt) continue;
      const due = Date.parse(post.dueAt);
      if (Number.isFinite(due)) earliestDue = Math.min(earliestDue, due);
    }
  }
  if (!Number.isFinite(earliestDue)) {
    return input.nowMs + BUFFER_UNKNOWN_VACANCY_BACKOFF_MS;
  }
  return Math.max(
    input.nowMs + BUFFER_VACANCY_SAFETY_MARGIN_MS,
    earliestDue - BUFFER_VACANCY_SAFETY_MARGIN_MS,
  );
}
