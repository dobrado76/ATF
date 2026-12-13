import { describe, expect, it } from 'vitest';
import { bindPayload, bindingsMatch } from './binding.js';
import { assertPublicationAllowed } from './gateway.js';
import { createHitlDraft, invalidateOnMaterialChange, transitionHitl } from './lifecycle.js';

const human = { kind: 'human' as const, id: 'owner', label: 'Owner' };
const employee = { kind: 'employee' as const, id: 'EMP-1', label: 'Marketer' };

function draft(material: unknown = { body: 'Hello', channel: 'bluesky' }) {
  return createHitlDraft({
    id: 'HITL-1',
    now: '2026-11-14T00:00:00.000Z',
    by: employee,
    actionType: 'public_post',
    targetSystem: 'bluesky',
    material,
    preview: { title: 'Post', body: 'Hello' },
  });
}

describe('HITL binding', () => {
  it('is stable under key reordering', () => {
    const a = bindPayload({ b: 1, a: 2 });
    const b = bindPayload({ a: 2, b: 1 });
    expect(bindingsMatch(a, b)).toBe(true);
  });
});

describe('HITL lifecycle', () => {
  it('allows human approve then publish gate', () => {
    const material = { body: 'Exact post', channel: 'bluesky', account: 'mmg' };
    const submitted = transitionHitl(draft(material), 'submit', { now: '2026-11-14T01:00:00.000Z', by: employee });
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    const approved = transitionHitl(submitted.action, 'approve', {
      now: '2026-11-14T02:00:00.000Z',
      by: human,
      material,
    });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;
    const gate = assertPublicationAllowed({
      action: approved.action,
      material,
      now: '2026-11-14T03:00:00.000Z',
      requesterIsAutomated: true,
    });
    expect(gate.ok).toBe(true);
  });

  it('rejects employee self-approval', () => {
    const submitted = transitionHitl(draft(), 'submit', { now: '2026-11-14T01:00:00.000Z', by: employee });
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    const approved = transitionHitl(submitted.action, 'approve', {
      now: '2026-11-14T02:00:00.000Z',
      by: employee,
    });
    expect(approved.ok).toBe(false);
  });

  it('invalidates approval when material changes', () => {
    const material = { body: 'v1' };
    const submitted = transitionHitl(draft(material), 'submit', { now: 't1', by: employee });
    if (!submitted.ok) throw new Error('submit');
    const approved = transitionHitl(submitted.action, 'approve', { now: 't2', by: human, material });
    if (!approved.ok) throw new Error('approve');
    const changed = invalidateOnMaterialChange(approved.action, { body: 'v2' }, 't3', employee);
    expect(changed.state).toBe('revision_requested');
    const gate = assertPublicationAllowed({
      action: changed,
      material: { body: 'v2' },
      now: 't4',
      requesterIsAutomated: true,
    });
    expect(gate.ok).toBe(false);
  });

  it('checks a scheduled window against delivery time with bounded lateness', () => {
    const at = '2026-12-01T09:00:00.000Z';
    const material = { body: 'Scheduled', scheduledAt: at };
    const scheduled = createHitlDraft({
      id: 'HITL-2',
      now: '2026-11-14T00:00:00.000Z',
      by: employee,
      actionType: 'scheduled_publication',
      targetSystem: 'mastodon',
      material,
      preview: { title: 'Post', body: 'Scheduled' },
      requestedWindow: { notBefore: at, notAfter: at },
    });
    const submitted = transitionHitl(scheduled, 'submit', { now: '2026-11-14T01:00:00.000Z', by: employee });
    if (!submitted.ok) throw new Error('submit');
    const approved = transitionHitl(submitted.action, 'approve', { now: '2026-11-14T02:00:00.000Z', by: human, material });
    if (!approved.ok) throw new Error('approve');
    const check = (now: string, deliveryAt?: string) =>
      assertPublicationAllowed({ action: approved.action, material, now, deliveryAt, requesterIsAutomated: true });

    expect(check('2026-11-20T00:00:00.000Z', at).ok).toBe(true);
    expect(check('2026-11-20T00:00:00.000Z')).toMatchObject({ ok: false, code: 'too_early' });
    expect(check('2026-12-01T10:00:00.000Z').ok).toBe(true);
    expect(check('2026-12-01T12:00:00.000Z')).toMatchObject({ ok: false, code: 'expired_window' });
    expect(check('2026-12-01T12:00:00.000Z', at)).toMatchObject({ ok: false, code: 'expired_window' });
  });

  it('blocks publish without approval', () => {
    const material = { body: 'x' };
    const gate = assertPublicationAllowed({
      action: draft(material),
      material,
      now: 't1',
      requesterIsAutomated: true,
    });
    expect(gate.ok).toBe(false);
    if (!gate.ok) expect(gate.code).toBe('not_approved');
  });

  it('approving one item leaves every other item blocked', () => {
    const firstMaterial = { body: 'First post', channel: 'bluesky' };
    const secondMaterial = { body: 'Second post', channel: 'mastodon' };
    const first = createHitlDraft({
      id: 'HITL-A',
      now: 't0',
      by: employee,
      actionType: 'public_post',
      targetSystem: 'bluesky',
      material: firstMaterial,
      preview: { title: 'First', body: 'First post' },
    });
    const second = createHitlDraft({
      id: 'HITL-B',
      now: 't0',
      by: employee,
      actionType: 'public_post',
      targetSystem: 'mastodon',
      material: secondMaterial,
      preview: { title: 'Second', body: 'Second post' },
    });
    const submittedA = transitionHitl(first, 'submit', { now: 't1', by: employee });
    const submittedB = transitionHitl(second, 'submit', { now: 't1', by: employee });
    if (!submittedA.ok || !submittedB.ok) throw new Error('submit');
    const approvedA = transitionHitl(submittedA.action, 'approve', { now: 't2', by: human, material: firstMaterial });
    if (!approvedA.ok) throw new Error('approve');
    expect(assertPublicationAllowed({
      action: approvedA.action,
      material: firstMaterial,
      now: 't3',
      requesterIsAutomated: true,
    }).ok).toBe(true);
    expect(assertPublicationAllowed({
      action: submittedB.action,
      material: secondMaterial,
      now: 't3',
      requesterIsAutomated: true,
    }).ok).toBe(false);
    expect(submittedB.action.state).not.toBe('approved');
  });
});
