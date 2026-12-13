/**
 * Unsent Phone Chat / Jarvis composer text.
 * Written synchronously on each keystroke so a WebView recreate, loopback port
 * change, or Android process kill can restore it. Cleared only after a successful
 * send, and only when the stored text is still that send (a newer keystroke wins).
 *
 * When running inside the Android phone shell (`window.BccPhoneShell`), drafts are
 * mirrored to origin-independent `SharedPreferences` and automatically restored
 * whenever `localStorage` is empty.
 */
const KEY = 'mmg.phone.composerDraft';

export const JARVIS_COMPOSER_SCOPE = 'jarvis';

export function chatComposerScope(employeeId: string): string {
  return `chat:${employeeId}`;
}

type DraftStore = Record<string, string>;

type BccPhoneShellDraftBridge = {
  saveComposerDraft?: (scope: string, text: string) => void;
  loadComposerDraft?: (scope: string) => string;
  loadAllComposerDraftsJson?: () => string;
};

type DraftBridgeHost = {
  BccPhoneShell?: BccPhoneShellDraftBridge;
};

function nativeDraftBridge(): BccPhoneShellDraftBridge | undefined {
  if (typeof window !== 'undefined') {
    const winShell = (window as unknown as DraftBridgeHost).BccPhoneShell;
    if (winShell) return winShell;
  }
  return (globalThis as unknown as DraftBridgeHost).BccPhoneShell;
}

function readNativeDraft(scope: string): string {
  try {
    const raw = nativeDraftBridge()?.loadComposerDraft?.(scope);
    return typeof raw === 'string' ? raw : '';
  } catch {
    return '';
  }
}

function readAllNativeDrafts(): DraftStore {
  try {
    const raw = nativeDraftBridge()?.loadAllComposerDraftsJson?.();
    if (typeof raw !== 'string' || !raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: DraftStore = {};
    for (const [scope, value] of Object.entries(parsed)) {
      if (typeof value === 'string' && value) out[scope] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function writeNativeDraft(scope: string, text: string): void {
  try {
    nativeDraftBridge()?.saveComposerDraft?.(scope, text);
  } catch {
    /* best-effort native mirror */
  }
}

function readStore(): DraftStore {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: DraftStore = {};
    for (const [scope, value] of Object.entries(parsed)) {
      if (typeof value === 'string') out[scope] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function writeStore(store: DraftStore): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* quota */
  }
}

export function readPhoneComposerDraft(scope: string): string {
  const id = scope.trim();
  if (!id) return '';
  const store = readStore();
  const local = store[id];
  if (local) return local;
  const native = readNativeDraft(id);
  if (native) {
    store[id] = native;
    writeStore(store);
    return native;
  }
  return '';
}

/** Chat drafts keyed by employee id (the `chat:` prefix is stripped). */
export function readChatComposerDrafts(): Record<string, string> {
  const store = readStore();
  const out: Record<string, string> = {};
  for (const [scope, value] of Object.entries(store)) {
    if (!scope.startsWith('chat:') || !value) continue;
    out[scope.slice('chat:'.length)] = value;
  }
  let hydrated = false;
  for (const [scope, value] of Object.entries(readAllNativeDrafts())) {
    if (!scope.startsWith('chat:') || !value) continue;
    const empId = scope.slice('chat:'.length);
    if (!out[empId]) {
      out[empId] = value;
      store[scope] = value;
      hydrated = true;
    }
  }
  if (hydrated) {
    writeStore(store);
  }
  return out;
}

/** Synchronous. Empty text removes the scope so a cleared box stays cleared. */
export function writePhoneComposerDraft(scope: string, text: string): void {
  const id = scope.trim();
  if (!id) return;
  const store = readStore();
  if (!text) {
    if (id in store) {
      delete store[id];
      writeStore(store);
    }
    writeNativeDraft(id, '');
    return;
  }
  if (store[id] !== text) {
    store[id] = text;
    writeStore(store);
  }
  writeNativeDraft(id, text);
}

/**
 * Drop the stored draft only when it is still the text that just sent.
 * A keystroke during the in-flight send replaces storage and must survive.
 */
export function clearPhoneComposerDraftIfUnchanged(scope: string, sentText: string): void {
  const current = readPhoneComposerDraft(scope);
  if (!current.trim()) return;
  if (current.trim() !== sentText.trim()) return;
  writePhoneComposerDraft(scope, '');
}

/**
 * Whether a composer edit should touch localStorage.
 * An unchanged value — including the empty box after a failed draft probe —
 * must not write. An empty write deletes the scope, which would drop the
 * keystroke draft before Send succeeds. The optimistic Send clear passes
 * `keepDurableEmpty` so that one empty edit also skips the write.
 */
export function composerDraftWriteForEdit(
  current: string,
  next: string,
  keepDurableEmpty: boolean,
): { persist: boolean; keepDurableEmpty: boolean } {
  if (keepDurableEmpty && next === '') {
    return { persist: false, keepDurableEmpty: false };
  }
  if (current === next) {
    return { persist: false, keepDurableEmpty };
  }
  return { persist: true, keepDurableEmpty };
}

/**
 * After a successful outbox delivery, drop in-memory text that storage no longer
 * holds. An empty box is left empty so an in-flight Send is not resurrected.
 */
export function chatDraftsAfterDurableClear(
  current: Record<string, string>,
  stored: Record<string, string> = readChatComposerDrafts(),
): Record<string, string> {
  let changed = false;
  const next: Record<string, string> = { ...current };
  for (const [id, text] of Object.entries(current)) {
    if (!text) continue;
    const kept = stored[id] ?? '';
    if (kept === text) continue;
    next[id] = kept;
    changed = true;
  }
  return changed ? next : current;
}

export function jarvisDraftAfterDurableClear(
  current: string,
  stored: string = readPhoneComposerDraft(JARVIS_COMPOSER_SCOPE),
): string {
  if (!current) return current;
  return stored === current ? current : stored;
}

/**
 * A routine desk poll with nobody staffed must not swap out a live chat
 * (that unmounts the composer and drops focus).
 */
export function shouldKeepChatDeskWhenSnapshotHasNoStaff(hadStaff: boolean, nextStaffCount: number): boolean {
  return hadStaff && nextStaffCount === 0;
}
