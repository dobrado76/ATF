import { describe, expect, it } from 'vitest';
import {
  BUFFER_FREE_QUEUE_LIMIT,
  BUFFER_VACANCY_SAFETY_MARGIN_MS,
  preferredBufferSlots,
  scheduleNextBufferQueueCheck,
  selectBufferRefill,
} from './bufferRollingQueue.js';

const facebook = {
  destinationKey: 'facebook-mmg',
  channelId: 'buf-fb',
  organizationId: 'org',
  channel: 'facebook',
  label: 'Example Page',
};
const linkedin = {
  destinationKey: 'linkedin-mmg',
  channelId: 'buf-li',
  organizationId: 'org',
  channel: 'linkedin',
  label: 'MMG LinkedIn',
};
const extra = {
  destinationKey: 'x-flex',
  channelId: 'buf-x',
  organizationId: 'org',
  channel: 'x',
  label: 'X',
};

describe('buffer rolling queue', () => {
  it('prefers Facebook and LinkedIn without using remote account ids', () => {
    const slots = preferredBufferSlots([extra, facebook, linkedin]);
    expect(slots.facebook).toBe('facebook-mmg');
    expect(slots.linkedin).toBe('linkedin-mmg');
    expect(slots.flex).toEqual(['x-flex']);
  });

  it('submits the earliest approved posts and holds the rest when a channel is full', () => {
    const remotes = Array.from({ length: BUFFER_FREE_QUEUE_LIMIT - 1 }, (_, index) => ({
      id: `remote-${index}`,
      channelId: 'buf-fb',
      status: 'scheduled',
    }));
    const decision = selectBufferRefill({
      mappings: [facebook, linkedin],
      remotes,
      candidates: [
        {
          promotionId: 'later',
          destinationKey: 'facebook-mmg',
          scheduledAt: '2026-12-01T09:00:00.000Z',
          fingerprint: 'b',
          approved: true,
        },
        {
          promotionId: 'sooner',
          destinationKey: 'facebook-mmg',
          scheduledAt: '2026-11-03T09:00:00.000Z',
          fingerprint: 'a',
          approved: true,
        },
        {
          promotionId: 'draft',
          destinationKey: 'facebook-mmg',
          scheduledAt: '2026-11-02T09:00:00.000Z',
          fingerprint: 'c',
          approved: false,
        },
      ],
    });
    expect(decision.submit.map((item) => item.promotionId)).toEqual(['sooner']);
    expect(decision.hold.map((item) => item.promotionId)).toEqual(['draft', 'later']);
    expect(decision.occupancies[0]?.available).toBe(1);
  });

  it('skips a paused channel and a duplicate queued copy', () => {
    const decision = selectBufferRefill({
      mappings: [{ ...linkedin, queuePaused: true }, facebook],
      remotes: [{ id: 'r1', channelId: 'buf-fb', status: 'scheduled', text: 'Same copy' }],
      candidates: [
        {
          promotionId: 'paused',
          destinationKey: 'linkedin-mmg',
          scheduledAt: '2026-11-03T09:00:00.000Z',
          fingerprint: 'p',
          approved: true,
        },
        {
          promotionId: 'dup',
          destinationKey: 'facebook-mmg',
          scheduledAt: '2026-11-03T09:00:00.000Z',
          fingerprint: 'd',
          approved: true,
          text: 'same copy',
        },
      ],
    });
    expect(decision.submit).toEqual([]);
    expect(decision.hold.map((item) => item.reason).sort()).toEqual([
      'A queued Buffer post already has this copy.',
      'Buffer queue is paused for this channel.',
    ]);
  });

  it('schedules the next queue read before the earliest known Buffer due time', () => {
    const remotes = Array.from({ length: BUFFER_FREE_QUEUE_LIMIT }, (_, index) => ({
      id: `remote-${index}`,
      channelId: 'buf-fb',
      status: 'scheduled',
      dueAt: index === 0 ? '2026-11-03T12:00:00.000Z' : '2026-12-01T09:00:00.000Z',
    }));
    const decision = selectBufferRefill({
      mappings: [facebook],
      remotes,
      candidates: [
        {
          promotionId: 'waiting',
          destinationKey: 'facebook-mmg',
          scheduledAt: '2026-11-10T09:00:00.000Z',
          fingerprint: 'w',
          approved: true,
        },
      ],
    });
    const nowMs = Date.parse('2026-11-03T10:00:00.000Z');
    const next = scheduleNextBufferQueueCheck({
      decision,
      remotes,
      mappings: [facebook],
      nowMs,
    });
    expect(next).toBe(Date.parse('2026-11-03T12:00:00.000Z') - BUFFER_VACANCY_SAFETY_MARGIN_MS);
  });
});
