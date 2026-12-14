import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  personStatusLine,
  presencePillModifier,
  presenceWord,
  resolvePresencePhase,
} from './workforceLabels';

describe('workforceLabels live engineering phase formatting', () => {
  it('renders explicit phaseLabel when working or waiting_for_dependency', () => {
    expect(presenceWord('working', 'Coding')).toBe('Coding');
    expect(presenceWord('working', 'Committing')).toBe('Committing');
    expect(presenceWord('working', 'Running checks')).toBe('Running checks');
    expect(presenceWord('waiting_for_dependency', 'QA reviewing · Quade')).toBe('QA reviewing · Quade');
    expect(presenceWord('working', 'Auto-merging')).toBe('Auto-merging');
    expect(presenceWord('working')).toBe('Working');
    expect(presenceWord('waiting_for_dependency')).toBe('Waiting');
  });

  it('never overrides terminal/owner-approval presence with a stale phaseLabel', () => {
    expect(presenceWord('awaiting_your_approval', 'Running checks')).toBe('Awaiting you');
    expect(presenceWord('awaiting_approval', 'Coding')).toBe('Awaiting you');
    expect(presenceWord('idle', 'Coding')).toBe('Idle');
    expect(presenceWord('failed', 'Running checks')).toBe('Failed');
    expect(presenceWord('paused', 'Coding')).toBe('Paused');
  });

  it('resolves phase from presence row first and falls back to desk.engineering.phases', () => {
    expect(
      resolvePresencePhase(
        { presence: 'working', assignmentTaskId: 't1', phase: 'checking', phaseLabel: 'Running checks' },
        { t1: { phase: 'coding', label: 'Coding' } },
      ),
    ).toEqual({ phase: 'checking', phaseLabel: 'Running checks' });

    expect(
      resolvePresencePhase(
        { presence: 'waiting_for_dependency', assignmentTaskId: 't1' },
        { t1: { phase: 'qa_reviewing', label: 'QA reviewing · Quade', qaName: 'Quade' } },
      ),
    ).toEqual({ phase: 'qa_reviewing', phaseLabel: 'QA reviewing · Quade' });

    expect(
      resolvePresencePhase(
        { presence: 'awaiting_your_approval', assignmentTaskId: 't1', phase: 'qa_reviewing', phaseLabel: 'QA reviewing · Quade' },
        { t1: { phase: 'qa_reviewing', label: 'QA reviewing · Quade', qaName: 'Quade' } },
      ),
    ).toEqual({});
  });

  it('produces semantic pill modifier classes for active phases and standard presences', () => {
    expect(presencePillModifier('working', 'coding')).toBe('is-working is-phase-coding');
    expect(presencePillModifier('working', 'committing')).toBe('is-working is-phase-committing');
    expect(presencePillModifier('working', 'checking')).toBe('is-working is-phase-checking');
    expect(presencePillModifier('waiting_for_dependency', 'qa_reviewing')).toBe('is-working is-phase-qa_reviewing');
    expect(presencePillModifier('working', 'auto_merging')).toBe('is-working is-phase-auto_merging');
    expect(presencePillModifier('awaiting_your_approval', 'qa_reviewing')).toBe('is-awaiting_your_approval');
    expect(presencePillModifier('idle')).toBe('is-idle');
  });

  it('includes phaseLabel in personStatusLine', () => {
    expect(personStatusLine('virtual', 'working', 'active', 'Running checks')).toBe(
      'Virtual · Running checks · Active',
    );
    expect(personStatusLine('virtual', 'awaiting_your_approval', 'active')).toBe(
      'Virtual · Awaiting you · Active',
    );
  });

  it('keeps Desktop and Phone renderers and app.css in parity for live phase pills', () => {
    const desktopPage = fs.readFileSync(
      path.resolve('apps/desktop/src/renderer/modules/workforce/WorkforcePage.tsx'),
      'utf8',
    );
    const phoneConv = fs.readFileSync(
      path.resolve('apps/desktop/src/renderer/phone/PhoneConversation.tsx'),
      'utf8',
    );
    const phoneTeam = fs.readFileSync(
      path.resolve('apps/desktop/src/renderer/phone/PhoneTeamOverview.tsx'),
      'utf8',
    );
    const css = fs.readFileSync(
      path.resolve('apps/desktop/src/renderer/styles/app.css'),
      'utf8',
    );

    for (const src of [desktopPage, phoneConv, phoneTeam]) {
      expect(src).toContain('resolvePresencePhase');
      expect(src).toContain('presencePillModifier');
      expect(src).toContain('presenceWord');
    }

    for (const cls of [
      '.workforce-presence-tag.is-phase-coding',
      '.workforce-presence-tag.is-phase-committing',
      '.workforce-presence-tag.is-phase-checking',
      '.workforce-presence-tag.is-phase-qa_reviewing',
      '.workforce-presence-tag.is-phase-auto_merging',
    ]) {
      expect(css).toContain(cls);
    }
  });
});
