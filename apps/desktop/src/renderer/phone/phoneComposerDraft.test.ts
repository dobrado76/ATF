import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  JARVIS_COMPOSER_SCOPE,
  chatComposerScope,
  chatDraftsAfterDurableClear,
  clearPhoneComposerDraftIfUnchanged,
  composerDraftWriteForEdit,
  jarvisDraftAfterDurableClear,
  readChatComposerDrafts,
  readPhoneComposerDraft,
  shouldKeepChatDeskWhenSnapshotHasNoStaff,
  writePhoneComposerDraft,
} from './phoneComposerDraft';
import {
  clearPhoneChatOutbox,
  enqueuePhoneChatOutbox,
  flushPhoneChatOutbox,
  resetPhoneChatOutboxFlushLock,
} from './phoneChatOutbox';
import {
  clearPhoneJarvisOutbox,
  enqueuePhoneJarvisOutbox,
  flushPhoneJarvisOutbox,
  resetPhoneJarvisOutboxFlushLock,
} from './phoneJarvisOutbox';

function installLocalStorage(): void {
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
}

describe('phone composer draft', () => {
  beforeAll(() => {
    installLocalStorage();
  });

  afterEach(() => {
    localStorage.clear();
    delete (globalThis as { BccPhoneShell?: unknown }).BccPhoneShell;
    clearPhoneChatOutbox();
    clearPhoneJarvisOutbox();
    resetPhoneChatOutboxFlushLock();
    resetPhoneJarvisOutboxFlushLock();
  });

  it('mirrors writes and clears to native BccPhoneShell and falls back when localStorage is empty', () => {
    const nativePrefs = new Map<string, string>();
    (globalThis as {
      BccPhoneShell?: {
        saveComposerDraft: (scope: string, text: string) => void;
        loadComposerDraft: (scope: string) => string;
        loadAllComposerDraftsJson: () => string;
      };
    }).BccPhoneShell = {
      saveComposerDraft(scope: string, text: string) {
        if (!text) nativePrefs.delete(scope);
        else nativePrefs.set(scope, text);
      },
      loadComposerDraft(scope: string) {
        return nativePrefs.get(scope) ?? '';
      },
      loadAllComposerDraftsJson() {
        return JSON.stringify(Object.fromEntries(nativePrefs.entries()));
      },
    };

    const scope = chatComposerScope('cos-1');
    writePhoneComposerDraft(scope, 'Draft before loopback port change');
    writePhoneComposerDraft(JARVIS_COMPOSER_SCOPE, 'Jarvis draft before restart');
    expect(nativePrefs.get(scope)).toBe('Draft before loopback port change');
    expect(nativePrefs.get(JARVIS_COMPOSER_SCOPE)).toBe('Jarvis draft before restart');

    // Simulate origin/port change or process kill wiping WebView localStorage.
    localStorage.clear();

    expect(readPhoneComposerDraft(JARVIS_COMPOSER_SCOPE)).toBe('Jarvis draft before restart');
    expect(readChatComposerDrafts()).toEqual({ 'cos-1': 'Draft before loopback port change' });

    // Clearing after send removes both localStorage and native SharedPreferences.
    clearPhoneComposerDraftIfUnchanged(scope, 'Draft before loopback port change');
    expect(nativePrefs.has(scope)).toBe(false);
    expect(readPhoneComposerDraft(scope)).toBe('');

    // Clearing when only native holds the draft still removes it from native.
    nativePrefs.set(chatComposerScope('eng-2'), 'stale native');
    writePhoneComposerDraft(chatComposerScope('eng-2'), '');
    expect(nativePrefs.has(chatComposerScope('eng-2'))).toBe(false);
  });

  it('prefers newer localStorage draft over native fallback and ignores bridge errors', () => {
    (globalThis as {
      BccPhoneShell?: {
        saveComposerDraft: (scope: string, text: string) => void;
        loadComposerDraft: (scope: string) => string;
        loadAllComposerDraftsJson: () => string;
      };
    }).BccPhoneShell = {
      saveComposerDraft() {
        throw new Error('bridge unavailable');
      },
      loadComposerDraft() {
        return 'older native';
      },
      loadAllComposerDraftsJson() {
        return JSON.stringify({ 'chat:e1': 'older native', 'chat:e2': 'recovered native' });
      },
    };

    writePhoneComposerDraft(chatComposerScope('e1'), 'newer local');
    expect(readPhoneComposerDraft(chatComposerScope('e1'))).toBe('newer local');
    expect(readChatComposerDrafts()).toEqual({
      e1: 'newer local',
      e2: 'recovered native',
    });
  });

  it('survives a recreate and clears only after the matching send', () => {
    const scope = chatComposerScope('cos-1');
    const prompt = 'A long prompt that must still be here after Back.';
    writePhoneComposerDraft(scope, prompt);
    // New reader, same localStorage — stands in for Activity / WebView recreate.
    expect(readPhoneComposerDraft(scope)).toBe(prompt);
    expect(readChatComposerDrafts()).toEqual({ 'cos-1': prompt });

    writePhoneComposerDraft(scope, `${prompt} more`);
    clearPhoneComposerDraftIfUnchanged(scope, prompt);
    expect(readPhoneComposerDraft(scope)).toBe(`${prompt} more`);

    clearPhoneComposerDraftIfUnchanged(scope, `${prompt} more`);
    expect(readPhoneComposerDraft(scope)).toBe('');
    expect(readChatComposerDrafts()).toEqual({});
  });

  it('writes each keystroke synchronously, including an emptied box', () => {
    const scope = chatComposerScope('eng');
    writePhoneComposerDraft(scope, 'a');
    writePhoneComposerDraft(scope, 'ab');
    expect(readPhoneComposerDraft(scope)).toBe('ab');
    writePhoneComposerDraft(scope, '');
    expect(readPhoneComposerDraft(scope)).toBe('');
  });

  it('keeps Jarvis text on its own scope across a reload', () => {
    writePhoneComposerDraft(JARVIS_COMPOSER_SCOPE, 'Ask Jarvis this');
    writePhoneComposerDraft(chatComposerScope('cos-1'), 'Ask Cosner this');
    expect(readPhoneComposerDraft(JARVIS_COMPOSER_SCOPE)).toBe('Ask Jarvis this');
    expect(readChatComposerDrafts()).toEqual({ 'cos-1': 'Ask Cosner this' });
  });

  it('does not delete the stored draft when a failed probe sets an already empty box', () => {
    const scope = chatComposerScope('cos-1');
    writePhoneComposerDraft(scope, 'still typing');
    const skipped = composerDraftWriteForEdit('', '', false);
    expect(skipped.persist).toBe(false);
    if (skipped.persist) writePhoneComposerDraft(scope, '');
    expect(readPhoneComposerDraft(scope)).toBe('still typing');

    const optimistic = composerDraftWriteForEdit('still typing', '', true);
    expect(optimistic.persist).toBe(false);
    expect(optimistic.keepDurableEmpty).toBe(false);

    const userCleared = composerDraftWriteForEdit('still typing', '', false);
    expect(userCleared.persist).toBe(true);
  });

  it('drops the restored draft once the joined outbox flush sends that same text', async () => {
    const scope = chatComposerScope('e1');
    writePhoneComposerDraft(scope, 'Crafted owner prompt');
    enqueuePhoneChatOutbox({
      employeeId: 'e1',
      text: 'Crafted owner prompt',
      attachmentIds: [],
    });
    let joinedCallbackRan = false;
    const winner = flushPhoneChatOutbox(async () => true);
    const joined = flushPhoneChatOutbox(async () => {
      joinedCallbackRan = true;
      return true;
    });
    await Promise.all([winner, joined]);
    expect(joinedCallbackRan).toBe(false);
    expect(readPhoneComposerDraft(scope)).toBe('');
    expect(chatDraftsAfterDurableClear({ e1: 'Crafted owner prompt' })).toEqual({ e1: '' });
    expect(chatDraftsAfterDurableClear({ e1: '' })).toEqual({ e1: '' });
  });

  it('keeps a newer keystroke when an older outbox row is delivered', async () => {
    const scope = chatComposerScope('e1');
    writePhoneComposerDraft(scope, 'newer keystroke');
    enqueuePhoneChatOutbox({
      employeeId: 'e1',
      text: 'Crafted owner prompt',
      attachmentIds: [],
    });
    await flushPhoneChatOutbox(async () => true);
    expect(readPhoneComposerDraft(scope)).toBe('newer keystroke');
    expect(chatDraftsAfterDurableClear({ e1: 'newer keystroke' }).e1).toBe('newer keystroke');
  });

  it('clears the Jarvis draft when its outbox sends, even if Jarvis is not mounted', async () => {
    writePhoneComposerDraft(JARVIS_COMPOSER_SCOPE, 'Ask Jarvis this');
    enqueuePhoneJarvisOutbox({ text: 'Ask Jarvis this', mode: 'agent' });
    await flushPhoneJarvisOutbox(async () => true);
    expect(readPhoneComposerDraft(JARVIS_COMPOSER_SCOPE)).toBe('');
    expect(jarvisDraftAfterDurableClear('Ask Jarvis this')).toBe('');
    expect(jarvisDraftAfterDurableClear('')).toBe('');
  });

  it('keeps a staffed chat desk when a poll returns nobody', () => {
    expect(shouldKeepChatDeskWhenSnapshotHasNoStaff(true, 0)).toBe(true);
    expect(shouldKeepChatDeskWhenSnapshotHasNoStaff(true, 2)).toBe(false);
    expect(shouldKeepChatDeskWhenSnapshotHasNoStaff(false, 0)).toBe(false);
  });

  it('does not remount the phone composer on a routine poll', () => {
    const root = path.dirname(fileURLToPath(import.meta.url));
    const conversation = readFileSync(path.resolve(root, 'PhoneConversation.tsx'), 'utf8');
    const workbench = readFileSync(path.resolve(root, '../modules/workforce/AgentWorkbench.tsx'), 'utf8');
    const jarvis = readFileSync(path.resolve(root, 'PhoneJarvis.tsx'), 'utf8');

    expect(conversation).toMatch(/shouldKeepChatDeskWhenSnapshotHasNoStaff/);
    expect(conversation).toMatch(/readChatComposerDrafts/);
    expect(conversation).toMatch(/keepDurableDraftRef\.current = true;\s*\n\s*setDraft\(''\)/);
    expect(conversation).toMatch(/composerDraftWriteForEdit/);
    expect(conversation).toMatch(/chatDraftsAfterDurableClear/);
    const globalOutbox = readFileSync(path.resolve(root, 'phoneGlobalOutbox.ts'), 'utf8');
    expect(globalOutbox).toMatch(/clearPhoneComposerDraftIfUnchanged\(chatComposerScope/);
    expect(globalOutbox).toMatch(/clearPhoneComposerDraftIfUnchanged\(JARVIS_COMPOSER_SCOPE/);
    const sendAt = conversation.indexOf('const send = async');
    const send = conversation.slice(sendAt, conversation.indexOf('\n  return (', sendAt));
    expect(send).toMatch(/clearPhoneComposerDraftIfUnchanged/);
    const workbenchTag = conversation.slice(
      conversation.indexOf('<AgentWorkbench'),
      conversation.indexOf('/>', conversation.indexOf('<AgentWorkbench')),
    );
    expect(workbenchTag).not.toMatch(/\bkey=/);

    expect(workbench).toMatch(/data-testid="workforce-composer-attach-slot"/);
    const form = workbench.slice(workbench.indexOf('className="workforce-composer"'), workbench.indexOf('workforce-composer-send'));
    const slotAt = form.indexOf('workforce-composer-attach-slot');
    const textareaAt = form.indexOf('<textarea');
    expect(slotAt).toBeGreaterThan(-1);
    expect(textareaAt).toBeGreaterThan(slotAt);

    expect(jarvis).toMatch(/JARVIS_COMPOSER_SCOPE/);
    expect(jarvis).toMatch(/readPhoneComposerDraft\(JARVIS_COMPOSER_SCOPE\)/);
    expect(jarvis).toMatch(/clearPhoneComposerDraftIfUnchanged\(JARVIS_COMPOSER_SCOPE/);
    expect(jarvis).toMatch(/jarvisDraftAfterDurableClear/);
  });
});
