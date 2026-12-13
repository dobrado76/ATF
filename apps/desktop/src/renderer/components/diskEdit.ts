import {
  DEFAULT_EDITOR_SAVE_DELAY_MS,
  normalizeEditorSaveDelayMs,
} from '../../shared/contracts';

/**
 * What to do when the file on disk is not the copy this editor last observed.
 * A conflict is only an overlapping edit: the same lines changed on screen and on disk.
 */
export type DiskDecision =
  | { action: 'unchanged' | 'echo' | 'ack' | 'load' }
  | { action: 'merge'; text: string }
  | { action: 'conflict'; conflict: MergeConflict };

export type MergeChoice = 'ours' | 'theirs' | 'both';

export type MergePiece =
  | { kind: 'text'; lines: string[] }
  | { kind: 'conflict'; ours: string[]; theirs: string[] };

export type MergeConflict = {
  token: number;
  pieces: MergePiece[];
  newline: '\n' | '\r\n';
  trailingNewline: boolean;
};

let conflictToken = 1;

export function decideDiskEdit(state: {
  known: string | null;
  external: string;
  current: string;
  saved: string | null;
  writing: string | null;
}): DiskDecision {
  if (state.known != null && state.external === state.known) return { action: 'unchanged' };
  if (state.external === state.current) return { action: 'echo' };
  if (state.external === state.writing || (state.saved != null && state.external === state.saved)) return { action: 'ack' };
  const dirty = state.saved != null && state.current !== state.saved && state.current !== state.writing;
  if (!dirty) return { action: 'load' };
  const merged = mergeDocuments(state.saved as string, state.current, state.external);
  if (merged.clean) return { action: 'merge', text: merged.text };
  return { action: 'conflict', conflict: merged.conflict };
}

/**
 * Combine two edits of the same saved text.
 * Different lines join on their own. The same lines come back as a conflict, with both versions kept.
 */
export function mergeDocuments(base: string, ours: string, theirs: string):
  | { clean: true; text: string }
  | { clean: false; conflict: MergeConflict } {
  const baseLines = splitLines(base);
  const ourLines = splitLines(ours);
  const theirLines = splitLines(theirs);
  const newline = base.includes('\r\n') || ours.includes('\r\n') || theirs.includes('\r\n') ? '\r\n' : '\n';
  const trailingNewline = base.endsWith('\n') || ours.endsWith('\n') || theirs.endsWith('\n');
  const ourChanges = splitLineChanges(baseLines, lineChanges(baseLines, ourLines));
  const theirChanges = splitLineChanges(baseLines, lineChanges(baseLines, theirLines));
  if (!ourChanges || !theirChanges) {
    return {
      clean: false,
      conflict: makeConflict([{ kind: 'conflict', ours: ourLines, theirs: theirLines }], newline, trailingNewline),
    };
  }
  const pieces = mergeChanges(baseLines, ourChanges, theirChanges);
  if (pieces.some((piece) => piece.kind === 'conflict')) {
    return { clean: false, conflict: makeConflict(pieces, newline, trailingNewline) };
  }
  const lines = pieces.flatMap((piece) => (piece.kind === 'text' ? piece.lines : []));
  return { clean: true, text: joinLines(lines, newline, lines.length > 0 && trailingNewline) };
}

export function resolveMerge(conflict: MergeConflict, choices: readonly MergeChoice[]): string {
  const lines: string[] = [];
  let index = 0;
  for (const piece of conflict.pieces) {
    if (piece.kind === 'text') {
      lines.push(...piece.lines);
      continue;
    }
    const choice = choices[index] ?? 'both';
    index += 1;
    if (choice === 'ours') lines.push(...piece.ours);
    else if (choice === 'theirs') lines.push(...piece.theirs);
    else lines.push(...piece.ours, ...piece.theirs);
  }
  return joinLines(lines, conflict.newline, lines.length > 0 && conflict.trailingNewline);
}

function makeConflict(pieces: MergePiece[], newline: '\n' | '\r\n', trailingNewline: boolean): MergeConflict {
  conflictToken += 1;
  return { token: conflictToken, pieces, newline, trailingNewline };
}

function splitLines(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n');
  const body = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized;
  if (body === '') return [];
  return body.split('\n');
}

function joinLines(lines: string[], newline: '\n' | '\r\n', trailingNewline: boolean): string {
  if (lines.length === 0) return '';
  const body = lines.join(newline);
  return trailingNewline ? body + newline : body;
}

type Change = { baseLo: number; baseHi: number; lines: string[] };

type LineEdit =
  | { op: 'eq'; line: string }
  | { op: 'del'; line: string }
  | { op: 'ins'; line: string };

function lineChanges(base: string[], edited: string[]): Change[] | null {
  const edits = diffLines(base, edited);
  if (!edits) return null;
  const changes: Change[] = [];
  let baseIndex = 0;
  let open: Change | null = null;
  const flush = () => {
    if (!open) return;
    changes.push(open);
    open = null;
  };
  for (const edit of edits) {
    if (edit.op === 'eq') {
      flush();
      baseIndex += 1;
      continue;
    }
    if (!open) open = { baseLo: baseIndex, baseHi: baseIndex, lines: [] };
    if (edit.op === 'del') {
      baseIndex += 1;
      open.baseHi = baseIndex;
    } else {
      open.lines.push(edit.line);
    }
  }
  flush();
  return changes;
}

function diffLines(before: string[], after: string[]): LineEdit[] | null {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  const prefix: LineEdit[] = before.slice(0, start).map((line) => ({ op: 'eq', line }));
  const suffix: LineEdit[] = before.slice(endBefore).map((line) => ({ op: 'eq', line }));
  const middleBefore = before.slice(start, endBefore);
  const middleAfter = after.slice(start, endAfter);
  if (middleBefore.length === 0 && middleAfter.length === 0) return [...prefix, ...suffix];
  const middle = myersDiff(middleBefore, middleAfter);
  if (!middle) return null;
  return [...prefix, ...middle, ...suffix];
}

/** Line diff capped so a huge rewrite cannot stall the window. Past the cap the whole texts stay as one conflict. */
function myersDiff(a: string[], b: string[]): LineEdit[] | null {
  const n = a.length;
  const m = b.length;
  const bound = n + m;
  const maxD = Math.min(bound, 400);
  const offset = bound;
  const width = 2 * bound + 1;
  let frontier = new Int32Array(width);
  frontier.fill(-1);
  frontier[offset + 1] = 0;
  const trace: Int32Array[] = [];
  let reached = false;
  for (let d = 0; d <= maxD && !reached; d += 1) {
    trace.push(frontier.slice());
    for (let k = -d; k <= d; k += 2) {
      const index = offset + k;
      const down = k === -d || (k !== d && frontier[index - 1] < frontier[index + 1]);
      let x = down ? frontier[index + 1] : frontier[index - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x += 1;
        y += 1;
      }
      frontier[index] = x;
      if (x >= n && y >= m) {
        reached = true;
        break;
      }
    }
  }
  if (!reached) return null;
  return replayDiff(trace, a, b, offset);
}

function replayDiff(trace: Int32Array[], a: string[], b: string[], offset: number): LineEdit[] {
  let x = a.length;
  let y = b.length;
  const edits: LineEdit[] = [];
  for (let d = trace.length - 1; d >= 0; d -= 1) {
    const frontier = trace[d];
    const k = x - y;
    const prevK = (k === -d || (k !== d && frontier[offset + k - 1] < frontier[offset + k + 1])) ? k + 1 : k - 1;
    const prevX = frontier[offset + prevK];
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      edits.push({ op: 'eq', line: a[x - 1] });
      x -= 1;
      y -= 1;
    }
    if (d > 0) {
      if (x === prevX) {
        edits.push({ op: 'ins', line: b[y - 1] });
        y -= 1;
      } else {
        edits.push({ op: 'del', line: a[x - 1] });
        x -= 1;
      }
    }
  }
  edits.reverse();
  return edits;
}

/** A block that replaces N lines with N lines is N separate line edits, so a neighbor stays out of the conflict. */
function splitLineChanges(base: string[], changes: Change[] | null): Change[] | null {
  if (!changes) return null;
  const split: Change[] = [];
  for (const change of changes) {
    const span = change.baseHi - change.baseLo;
    if (span > 1 && span === change.lines.length) {
      for (let offset = 0; offset < span; offset += 1) {
        if (change.lines[offset] === base[change.baseLo + offset]) continue;
        split.push({
          baseLo: change.baseLo + offset,
          baseHi: change.baseLo + offset + 1,
          lines: [change.lines[offset]],
        });
      }
      continue;
    }
    split.push(change);
  }
  return split;
}

function mergeChanges(base: string[], ours: Change[], theirs: Change[]): MergePiece[] {
  const pieces: MergePiece[] = [];
  let basePos = 0;
  let ourIndex = 0;
  let theirIndex = 0;
  while (ourIndex < ours.length || theirIndex < theirs.length) {
    const ourChange = ours[ourIndex];
    const theirChange = theirs[theirIndex];
    if (ourChange && theirChange && changesOverlap(ourChange, theirChange)) {
      let lo = Math.min(ourChange.baseLo, theirChange.baseLo);
      let hi = Math.max(ourChange.baseHi, theirChange.baseHi);
      let ourEnd = ourIndex + 1;
      let theirEnd = theirIndex + 1;
      let grew = true;
      while (grew) {
        grew = false;
        while (ourEnd < ours.length && changeHits(ours[ourEnd], lo, hi)) {
          lo = Math.min(lo, ours[ourEnd].baseLo);
          hi = Math.max(hi, ours[ourEnd].baseHi);
          ourEnd += 1;
          grew = true;
        }
        while (theirEnd < theirs.length && changeHits(theirs[theirEnd], lo, hi)) {
          lo = Math.min(lo, theirs[theirEnd].baseLo);
          hi = Math.max(hi, theirs[theirEnd].baseHi);
          theirEnd += 1;
          grew = true;
        }
      }
      if (lo > basePos) pushLines(pieces, base.slice(basePos, lo));
      const ourText = linesFor(base, ours, lo, hi, ourIndex, ourEnd);
      const theirText = linesFor(base, theirs, lo, hi, theirIndex, theirEnd);
      if (sameLines(ourText, theirText)) pushLines(pieces, ourText);
      else pieces.push({ kind: 'conflict', ours: ourText, theirs: theirText });
      basePos = hi;
      ourIndex = ourEnd;
      theirIndex = theirEnd;
      continue;
    }
    const takeOurs = theirChange == null || (ourChange != null && changeComesFirst(ourChange, theirChange));
    const change = takeOurs ? ourChange : theirChange;
    if (change.baseLo > basePos) pushLines(pieces, base.slice(basePos, change.baseLo));
    pushLines(pieces, change.lines);
    basePos = Math.max(basePos, change.baseHi);
    if (takeOurs) ourIndex += 1;
    else theirIndex += 1;
  }
  if (basePos < base.length) pushLines(pieces, base.slice(basePos));
  return pieces;
}

function changesOverlap(a: Change, b: Change): boolean {
  if (a.baseLo === a.baseHi && b.baseLo === b.baseHi) return a.baseLo === b.baseLo;
  return changeHits(a, b.baseLo, b.baseHi) || changeHits(b, a.baseLo, a.baseHi);
}

function changeHits(change: Change, lo: number, hi: number): boolean {
  if (change.baseLo === change.baseHi) return change.baseLo > lo && change.baseLo < hi;
  return change.baseLo < hi && change.baseHi > lo;
}

function changeComesFirst(a: Change, b: Change): boolean {
  if (a.baseLo !== b.baseLo) return a.baseLo < b.baseLo;
  return a.baseLo === a.baseHi && b.baseLo !== b.baseHi;
}

function linesFor(base: string[], changes: Change[], from: number, to: number, start: number, end: number): string[] {
  const lines: string[] = [];
  let pos = from;
  for (let index = start; index < end; index += 1) {
    const change = changes[index];
    if (change.baseLo > pos) lines.push(...base.slice(pos, Math.min(change.baseLo, to)));
    lines.push(...change.lines);
    pos = Math.max(pos, change.baseHi);
  }
  if (pos < to) lines.push(...base.slice(pos, to));
  return lines;
}

function pushLines(pieces: MergePiece[], lines: string[]) {
  if (lines.length === 0) return;
  const last = pieces[pieces.length - 1];
  if (last && last.kind === 'text') last.lines.push(...lines);
  else pieces.push({ kind: 'text', lines: [...lines] });
}

function sameLines(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

/** The shortest replacement that turns `before` into `after`, so the caret outside it stays put. */
export function changedSpan(before: string, after: string): { from: number; to: number; insert: string } | null {
  if (before === after) return null;
  let start = 0;
  const beforeLength = before.length;
  const afterLength = after.length;
  while (start < beforeLength && start < afterLength && before.charCodeAt(start) === after.charCodeAt(start)) start += 1;
  let endBefore = beforeLength;
  let endAfter = afterLength;
  while (
    endBefore > start
    && endAfter > start
    && before.charCodeAt(endBefore - 1) === after.charCodeAt(endAfter - 1)
  ) {
    endBefore -= 1;
    endAfter -= 1;
  }
  return { from: start, to: endBefore, insert: after.slice(start, endAfter) };
}

let saveDelayMs = DEFAULT_EDITOR_SAVE_DELAY_MS;
const delayListeners = new Set<() => void>();

export function editorSaveDelayMs(): number {
  return saveDelayMs;
}

export function setEditorSaveDelayMs(value: unknown): void {
  const next = normalizeEditorSaveDelayMs(value);
  if (next === saveDelayMs) return;
  saveDelayMs = next;
  for (const listener of delayListeners) listener();
}

export function subscribeEditorSaveDelay(listener: () => void): () => void {
  delayListeners.add(listener);
  return () => delayListeners.delete(listener);
}
