import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  attachmentsAfterSendFailure,
  draftPromptAfterSendFailure,
  shouldApplyComposerHydration,
  shouldHydrateDraftPrompt,
} from './composerAfterSend';

describe('composerAfterSend', () => {
  it('keeps the box empty when the server draft was already cleared', () => {
    expect(draftPromptAfterSendFailure('')).toBe('');
    expect(draftPromptAfterSendFailure(undefined)).toBe('');
    expect(draftPromptAfterSendFailure(null)).toBe('');
    expect(attachmentsAfterSendFailure([])).toEqual([]);
    expect(attachmentsAfterSendFailure(undefined)).toEqual([]);
  });

  it('restores server prompt and attachments when send never cleared the draft', () => {
    expect(draftPromptAfterSendFailure('Fix the phone composer')).toBe('Fix the phone composer');
    const chips = [{ id: 'a1', name: 'shot.png' }];
    expect(attachmentsAfterSendFailure(chips)).toEqual(chips);
  });

  it('ignores draft hydration that started before Send bumped the epoch', () => {
    expect(shouldApplyComposerHydration(0, 0)).toBe(true);
    expect(shouldApplyComposerHydration(1, 1)).toBe(true);
    expect(shouldApplyComposerHydration(0, 1)).toBe(false);
    expect(shouldApplyComposerHydration(2, 3)).toBe(false);
  });

  it('refuses to resurrect a saved draft prompt that was already sent in this thread', () => {
    const sent = ['Check the merge status', 'Sometimes the text sent is not cleared from the text box.'];
    expect(shouldHydrateDraftPrompt('Sometimes the text sent is not cleared from the text box.', sent)).toBe(false);
    expect(shouldHydrateDraftPrompt('  Sometimes the text sent is not cleared from the text box.  ', sent)).toBe(false);
    expect(shouldHydrateDraftPrompt('A genuinely unsent draft', sent)).toBe(true);
    expect(shouldHydrateDraftPrompt('', sent)).toBe(false);
    expect(shouldHydrateDraftPrompt('   ', sent)).toBe(false);
    expect(shouldHydrateDraftPrompt(undefined, sent)).toBe(false);
  });

  it('does not wipe newly typed text in WorkforcePage when a reply completes or fails', () => {
    const pagePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'WorkforcePage.tsx');
    const source = readFileSync(pagePath, 'utf8');
    const send = source.slice(source.indexOf('const send = async'), source.indexOf('const reviews: ReviewTask[]'));
    const commandAt = send.indexOf('workforce.command');
    expect(send.slice(0, commandAt)).toContain("setDraft('')");
    expect(send.slice(commandAt)).not.toContain("setDraft('')");

    const restore = source.slice(
      source.indexOf('const restoreDraftAfterSendFailure = async'),
      source.indexOf('const send = async'),
    );
    expect(restore).not.toMatch(/setDraft\((?!\(current\))/);
  });

  it('checks live draftRef before applying late draft hydration in AgentWorkbench', () => {
    const workbenchPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'AgentWorkbench.tsx');
    const source = readFileSync(workbenchPath, 'utf8');
    expect(source).toContain('if (!draftRef.current.trim()) onDraft(savedPrompt);');
  });

  it('clears WikiPage and MeetingRoomPage composers at send time rather than after reply', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const wikiSource = readFileSync(path.resolve(dir, '../wiki/WikiPage.tsx'), 'utf8');
    const wikiAsk = wikiSource.slice(wikiSource.indexOf('const ask = async'), wikiSource.indexOf('const pages = state?.pages'));
    expect(wikiAsk.indexOf("setDraft('')")).toBeGreaterThan(-1);
    expect(wikiAsk.indexOf("setDraft('')")).toBeLessThan(wikiAsk.indexOf('window.mmg.wiki.ask'));
    expect(wikiAsk.slice(wikiAsk.indexOf('window.mmg.wiki.ask'))).not.toContain("setDraft('')");

    const meetingSource = readFileSync(path.resolve(dir, '../meetingRoom/MeetingRoomPage.tsx'), 'utf8');
    const meetingSend = meetingSource.slice(
      meetingSource.indexOf('async function sendAndAdvance()'),
      meetingSource.indexOf('async function advanceOnly()'),
    );
    expect(meetingSend.indexOf("setDraft('')")).toBeGreaterThan(-1);
    expect(meetingSend.indexOf("setDraft('')")).toBeLessThan(meetingSend.indexOf('window.mmg.meetingRoom.writeMessage'));
    expect(meetingSend.slice(meetingSend.indexOf('window.mmg.meetingRoom.writeMessage'))).not.toContain("setDraft('')");
  });
});
