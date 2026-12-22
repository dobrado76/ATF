import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { lastSessionActivityLine } from '@mmg/domain/workforce/sessionLine';
import {
  PHONE_PRESENCE_BUSY_POLL_MS,
  PHONE_PRESENCE_IDLE_POLL_MS,
  phonePresenceBusy,
  phonePresencePollMs,
  phonePresenceStrip,
} from './phoneChatPresence';

describe('phone chat presence strip', () => {
  it('shows Idle / Ready while Cosner is idle', () => {
    const strip = phonePresenceStrip({
      presence: 'idle',
      note: 'No open assignment.',
    });
    expect(strip.presenceKey).toBe('idle');
    expect(strip.isWorking).toBe(false);
    expect(strip.sessionLine).toBeNull();
    expect(strip.displayLine).toBe('Ready');
  });

  it('switches to Working with a session line as soon as a message is sent', () => {
    const strip = phonePresenceStrip(
      { presence: 'idle', note: 'No open assignment.' },
      { sending: true, pending: true },
    );
    expect(strip.presenceKey).toBe('working');
    expect(strip.isWorking).toBe(true);
    expect(strip.displayLine).toBe('Waiting for a reply…');
  });

  it('prefers the desk session line once Cosner is mid-turn', () => {
    const strip = phonePresenceStrip({
      presence: 'working',
      note: 'Working on your message.',
      sessionLine: 'GitHub Copilot agent is working…',
    });
    expect(strip.presenceKey).toBe('working');
    expect(strip.displayLine).toBe('GitHub Copilot agent is working…');
  });

  it('updates the Software Engineer strip from last activity (path / command)', () => {
    const events = [
      {
        title: 'old',
        category: 'agent_activity',
        at: '2026-01-01T00:00:00.000Z',
        actorEmployeeId: 'eng',
        detail: JSON.stringify({ kind: 'file', source: 'copilot_cli', path: 'apps/desktop/src/a.ts' }),
      },
      {
        title: 'cmd',
        category: 'agent_activity',
        at: '2026-01-01T00:02:00.000Z',
        actorEmployeeId: 'eng',
        detail: JSON.stringify({ kind: 'terminal', source: 'copilot_cli', command: 'node node_modules/vitest/vitest.mjs run phone' }),
      },
    ];
    const sessionLine = lastSessionActivityLine(events, 'eng');
    expect(sessionLine).toBe('node node_modules/vitest/vitest.mjs run phone');
    const strip = phonePresenceStrip({
      presence: 'working',
      note: 'Working on “Verify phone”.',
      sessionLine: sessionLine ?? undefined,
    });
    expect(strip.isWorking).toBe(true);
    expect(strip.displayLine).toBe(sessionLine);
  });

  it('polls every 2s while Working or during an active engineering phase so the strip can advance', () => {
    expect(phonePresenceBusy(false, 'working')).toBe(true);
    expect(phonePresenceBusy(false, 'waiting_for_dependency', 'QA reviewing · Quade')).toBe(true);
    expect(phonePresenceBusy(true, 'idle')).toBe(true);
    expect(phonePresenceBusy(false, 'idle')).toBe(false);
    expect(phonePresencePollMs(true)).toBe(PHONE_PRESENCE_BUSY_POLL_MS);
    expect(PHONE_PRESENCE_BUSY_POLL_MS).toBe(2000);
    expect(phonePresencePollMs(false)).toBe(PHONE_PRESENCE_IDLE_POLL_MS);
  });

  it('exposes live engineering phase and phaseLabel on the phone presence strip', () => {
    const strip = phonePresenceStrip({
      presence: 'waiting_for_dependency',
      note: 'Waiting for QA review by Quade on “Fix status pill”.',
      phase: 'qa_reviewing',
      phaseLabel: 'QA reviewing · Quade',
    });
    expect(strip.isWorking).toBe(true);
    expect(strip.phase).toBe('qa_reviewing');
    expect(strip.phaseLabel).toBe('QA reviewing · Quade');
  });

  it('keeps the session line one ellipsised row that cannot grow the composer', () => {
    const cssPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../styles/app.css');
    const css = readFileSync(cssPath, 'utf8');
    expect(css).toMatch(/\.phone-chat-presence\s*\{[^}]*flex-shrink:\s*0/s);
    expect(css).toMatch(
      /\.phone-session-line\s*\{[^}]*white-space:\s*nowrap[^}]*overflow:\s*hidden[^}]*text-overflow:\s*ellipsis/s,
    );
    expect(css).toMatch(/\.phone-session-line\s*\{[^}]*min-width:\s*0/s);
  });
});
