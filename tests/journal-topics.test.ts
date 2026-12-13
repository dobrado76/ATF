import { describe, expect, it } from 'vitest';
import { DEFAULT_JOURNAL_REMIX_TARGETS, DEFAULT_JOURNAL_TOPICS, formatJournalTimestamp, joinJournalTimestamp, normalizeJournalRemixTargets, normalizeJournalTimeOffset, normalizeJournalTopics, splitJournalTimestamp } from '../apps/desktop/src/shared/contracts.js';

describe('journal topics', () => {
  it('starts from the starter topic list and keeps a custom list', () => {
    expect(normalizeJournalTopics(undefined)).toEqual([
      'Notes',
      'Guides',
      'Updates',
    ]);
    expect(normalizeJournalTopics(undefined)).toEqual(DEFAULT_JOURNAL_TOPICS);
    expect(normalizeJournalTopics(['  Reading ', 'reading', '', 'Essay'])).toEqual(['Reading', 'Essay']);
    expect(normalizeJournalTopics([])).toEqual([]);
  });

  it('keeps remix targets configurable and excludes the website parent', () => {
    expect(normalizeJournalRemixTargets(undefined).map((target) => target.id)).toEqual(
      DEFAULT_JOURNAL_REMIX_TARGETS.map((target) => target.id),
    );
    expect(normalizeJournalRemixTargets([
      { id: 'medium', label: 'Medium' },
      { id: 'substack', label: 'Substack' },
      { id: 'newsletter', label: 'Newsletter' },
      { id: 'linkedin', label: 'LinkedIn' },
    ]).map((target) => target.id)).toEqual(DEFAULT_JOURNAL_REMIX_TARGETS.map((target) => target.id));
    expect(normalizeJournalRemixTargets([
      { id: 'medium', label: 'Medium magazine' },
      { id: 'mmg_website', label: 'Website' },
      { id: '', label: 'Ghost' },
      { id: 'ghost', label: 'Duplicate' },
    ])).toEqual([
      { id: 'medium', label: 'Medium magazine' },
      { id: 'ghost', label: 'Ghost' },
    ]);
  });

  it('keeps a fixed journal time offset and hides it from the date and time fields', () => {
    expect(normalizeJournalTimeOffset(undefined)).toBe('+00:00');
    expect(normalizeJournalTimeOffset('+11')).toBe('+11:00');
    expect(normalizeJournalTimeOffset('UTC+11')).toBe('+11:00');
    expect(normalizeJournalTimeOffset('-5')).toBe('-05:00');
    expect(normalizeJournalTimeOffset('somewhere')).toBe('+00:00');
    expect(splitJournalTimestamp('2020-05-04T09:30:45+11:00', '+11:00')).toEqual({
      date: '2020-05-04',
      time: '09:30',
      seconds: '45',
    });
    expect(splitJournalTimestamp('2026-11-01T03:05:10.876Z', '+11:00')).toEqual({
      date: '2026-11-01',
      time: '14:05',
      seconds: '10',
    });
    expect(joinJournalTimestamp('2020-05-04', '09:30', '+11', '45')).toBe('2020-05-04T09:30:45+11:00');
    expect(formatJournalTimestamp('2020-05-04T09:30:00+11:00', '+11:00')).toBe('2020-05-04 09:30');
    expect(formatJournalTimestamp('2020-05-04T09:30:00+00:00')).toBe('2020-05-04 09:30');
  });
});
