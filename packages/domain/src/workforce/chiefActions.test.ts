import { describe, expect, it } from 'vitest';
import { parseChiefActionBlocks } from './chiefActions.js';

describe('parseChiefActionBlocks', () => {
  it('parses reboot_bcc, push_main, and approve_and_merge blocks', () => {
    const reply = [
      'On it.',
      '```chief-action',
      '{"action": "approve_and_merge", "taskId": "MMG-TASK-123", "push": true}',
      '```',
      '```chief-action',
      '{"action": "push_main", "includeUncommitted": true, "commitMessage": "Remote owner checkpoint"}',
      '```',
      '```chief-action',
      '{"action": "reboot_bcc"}',
      '```',
    ].join('\n');

    expect(parseChiefActionBlocks(reply)).toEqual([
      { ok: true, command: { action: 'approve_and_merge', taskId: 'MMG-TASK-123', push: true } },
      { ok: true, command: { action: 'push_main', includeUncommitted: true, commitMessage: 'Remote owner checkpoint' } },
      { ok: true, command: { action: 'reboot_bcc' } },
    ]);
  });

  it('rejects malformed JSON and unknown actions cleanly', () => {
    const reply = [
      '```chief-action',
      '{not json}',
      '```',
      '```chief-action',
      '{"action": "approve_and_merge"}',
      '```',
      '```chief-action',
      '{"action": "nuke_everything"}',
      '```',
    ].join('\n');

    const parsed = parseChiefActionBlocks(reply);
    expect(parsed).toHaveLength(3);
    expect(parsed.every((item) => !item.ok)).toBe(true);
  });
});
