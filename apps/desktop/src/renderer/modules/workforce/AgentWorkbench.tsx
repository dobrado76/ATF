import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ClipboardPaste,
  FileCode2,
  FileDiff,
  FilePlus2,
  Flag,
  ListPlus,
  MessageSquareText,
  Mic,
  MicOff,
  MoreHorizontal,
  Paperclip,
  PenLine,
  Settings2,
  Terminal,
  Trash2,
  Wrench,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  appendDictationFinals,
  createPhoneDictation,
  openPhoneAppSettings,
  phoneDictationSupported,
  PHONE_DICTATION_MIC_DENIED,
  phoneDictationStartingHint,
} from '../../phone/phoneDictation';
import {
  createDesktopDictationSession,
  desktopDictationSupported,
} from '../../lib/desktopDictation';
import { Link } from 'react-router-dom';
import { ChatMarkdown } from '../../components/ChatMarkdown';
import { ModalBackdrop } from '../../components/ModalBackdrop';
import { SyntaxHighlightBlock } from '../../components/SyntaxHighlightBlock';
import {
  PHONE_ATTACH_PASTE_EMPTY_HINT,
  phoneAttachProgressHint,
  phoneAttachResultHint,
} from '../../phone/phoneAttachAllPath';
import { ATTACH_DESKTOP_RESTART_HINT } from '../../phone/phoneAttachAfterHomeRestart';
import { preparePhoneUpload, readFileAsDataUrl } from '../../phone/phoneImageUpload';
import { isPhoneLocation, isPlainBrowserDocument, isPhoneSurfaceDocument } from '../../phone/phoneLocation';
import { looksLikeHomeRestartNeeded, signalPhoneHomeDown } from '../../phone/phoneHomeLink';
import { flashStatus } from '../../state/statusBar';
import { shouldShowOptimisticYouBubble, shouldShowThinkingStatus } from './chatPendingUi';
import { pendingIntentsForQueue } from './chatQueueIntents';
import { type QueuedChatMessage } from './employeeChatQueue';
import { attachmentsAfterSendFailure, shouldApplyComposerHydration, shouldHydrateDraftPrompt } from './composerAfterSend';
import { isFileDataTransfer, partitionDroppedFiles, resolveDroppedFilePath } from './droppedFiles';
import { ChatAttachmentTray, MessageAttachmentChips, isImageAttachmentChip, type ChatAttachmentChip } from './ChatAttachmentTray';
import { ChatAttachmentLightbox, type LightboxAttachmentItem } from './ChatAttachmentLightbox';
import { InlineMediaAssetGallery } from '../../components/InlineMediaAssetGallery';
import { trackPendingPromise } from '../../lib/pendingPromiseSet';
import { filterClaimedComposerAttachments } from './composerClaimedAttachments';
import { sendWorkforceComposerMessageAfterPendingStaging } from './workforceComposerSendGuard';
import {
  aggregateConsecutiveStatusMessages,
  flattenStatusTitles,
  type ChatDisplayItem,
} from '@mmg/domain/workforce/statusBubbleAggregation';
import {
  workforceBubbleClassName,
  workforceBubbleHeader,
} from '@mmg/domain/workforce/systemBubblePresentation';
import { SkillSlashPicker } from '../skills/SkillSlashPicker';
import { activeSlashSkillQuery } from '@mmg/domain/workforce/workbench';

function friendlyAttachMessage(message: string): string {
  // Do not treat generic "not available on the phone" refusals as a home restart.
  if (looksLikeHomeRestartNeeded(message) || /stale home main process|orange Restart/i.test(message)) {
    // Soft banner points at desktop restart — phone Restart cannot reload main until that happens once.
    signalPhoneHomeDown('restart-needed', ATTACH_DESKTOP_RESTART_HINT);
    return ATTACH_DESKTOP_RESTART_HINT;
  }
  return message;
}

type Intent = {
  id: string;
  employeeId: string;
  kind: string;
  state: string;
  sortOrder: number;
  text: string;
  mode?: string;
  note?: string;
  providerReceivedAt?: string;
};

type Activity = {
  kind: string;
  source?: string;
  callId?: string;
  name?: string;
  status?: string;
  text?: string;
  path?: string;
  command?: string;
  output?: string;
  exitCode?: number;
  patch?: string;
  inputTokens?: number;
  outputTokens?: number;
};

type ThreadEvent = {
  id: string;
  title: string;
  category: string;
  at: string;
  detail?: string;
  artifactRefs?: string[];
};

type CopilotReport = {
  cliOnPath: boolean;
  version?: string;
  authStatus: 'verified' | 'unknown' | 'configured-via-environment';
  authenticated: boolean;
  blockedReason?: string;
  loginCommand: 'copilot login';
};

type Props = {
  employeeTitle: string;
  employeeId: string;
  conversationId?: string;
  modelId?: string;
  modelSelection?: 'fixed' | 'router';
  events: ThreadEvent[];
  intents: Intent[];
  openTask?: { id: string; title: string; assignment?: { lifecycle?: string } };
  peers: Array<{ id: string; title: string; presence: string }>;
  copilot?: CopilotReport;
  sending: boolean;
  /** True while an employee turn is in flight (thinking/pending). Never locks Send. */
  thinking?: boolean;
  /** Sent text still waiting for its reply. */
  pendingMessage?: string;
  /** Waiting FIFO send queue for this employee (excludes the active in-flight turn). */
  queuedMessages?: QueuedChatMessage[];
  onEditQueuedMessage?: (id: string, nextText: string) => void;
  onReorderQueuedMessage?: (id: string, direction: 'up' | 'down') => void;
  onRemoveQueuedMessage?: (id: string) => void;
  liveRun?: boolean;
  /** Live presence / assignment line shown in the chat, not the title bar. */
  currentStatus?: string;
  draft: string;
  onDraft: (value: string) => void;
  onSend: (attachmentIds: string[], mode?: 'agent' | 'plan' | 'ask') => void | Promise<boolean | void>;
  onReport: () => void;
  onSelectPeer: (employeeId: string) => void;
  onCommand: (input: Record<string, unknown>) => Promise<boolean>;
  /** Pending assignment being amended in place via the composer. */
  editingAssignment?: { id: string; title: string } | null;
  onCancelEditAssignment?: () => void;
  /** Shown when an amend attempt is refused because the task is running. */
  stopAndAmendOffer?: { taskId: string; nextText: string; message: string } | null;
  onStopAndAmend?: () => void;
  onDismissStopAndAmend?: () => void;
  /** Wiki embeds the same thread without the execution inspector. */
  variant?: 'full' | 'embedded';
};

function readChatAttachments(detail?: string): ChatAttachmentChip[] {
  if (!detail) return [];
  try {
    const parsed = JSON.parse(detail) as { kind?: string; attachments?: ChatAttachmentChip[] };
    if (parsed?.kind !== 'chat_attachments' || !Array.isArray(parsed.attachments)) return [];
    return parsed.attachments;
  } catch {
    return [];
  }
}

const KIND_LABEL: Record<string, string> = {
  intervene: 'Intervene now',
  follow_up: 'Queued follow-up',
  future_assignment: 'Separate assignment',
  amendment: 'Assignment amendment',
};

const MODE_TIP = 'Sent with the next message. Telegram and a remote desktop use the mode saved for this conversation. Agent can carry out the request. Plan and Ask do not change files.';

function ActionTip({ title, children }: { title: string; children: ReactNode }) {
  return <span className="workforce-tip" title={title}>{children}</span>;
}

function when(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function readActivity(detail?: string): Activity | null {
  if (!detail) return null;
  try {
    const parsed = JSON.parse(detail) as Activity;
    if (!parsed || typeof parsed.kind !== 'string' || typeof parsed.source !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Copilot sometimes glues sentence chunks: "working.Checking" → "working. Checking". */
function ensureSentenceSpacing(text: string): string {
  return text.replace(/([.!?])(?=["'”’)]*[A-Za-z])/g, '$1 ');
}

function StatusBody({ titles }: { titles: string[] }) {
  const items = flattenStatusTitles(titles);
  if (items.length <= 1) return <p>{items[0] ?? ''}</p>;
  return (
    <ul className="workforce-status-list" data-testid="workforce-status-list">
      {items.map((item, index) => (
        <li key={`${index}:${item.slice(0, 48)}`}>{item}</li>
      ))}
    </ul>
  );
}

function MessageBody({ category, text }: { category: string; text: string }) {
  const body = category === 'reply' || category === 'assistant_message' ? ensureSentenceSpacing(text) : text;
  if (category === 'status') return <StatusBody titles={[body]} />;
  if (category !== 'reply' && category !== 'assistant_message') return <p>{body}</p>;
  return <ChatMarkdown text={body} />;
}

function diffRows(patch: string): Array<{ left: string; right: string; kind: 'meta' | 'change' | 'ctx' }> {
  const lines = patch.split('\n');
  const rows: Array<{ left: string; right: string; kind: 'meta' | 'change' | 'ctx' }> = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    if (line.startsWith('@@') || line.startsWith('+++') || line.startsWith('---')) {
      rows.push({ left: line, right: line, kind: 'meta' });
      index += 1;
      continue;
    }
    if (line.startsWith('-') || line.startsWith('+')) {
      const removed: string[] = [];
      const added: string[] = [];
      while (index < lines.length && (lines[index] ?? '').startsWith('-')) {
        removed.push((lines[index] ?? '').slice(1));
        index += 1;
      }
      while (index < lines.length && (lines[index] ?? '').startsWith('+')) {
        added.push((lines[index] ?? '').slice(1));
        index += 1;
      }
      const count = Math.max(removed.length, added.length);
      for (let row = 0; row < count; row += 1) rows.push({ left: removed[row] ?? '', right: added[row] ?? '', kind: 'change' });
      continue;
    }
    const text = line.startsWith(' ') ? line.slice(1) : line;
    rows.push({ left: text, right: text, kind: 'ctx' });
    index += 1;
  }
  return rows;
}

export function DiffView({ patch }: { patch: string }) {
  const [sideBySide, setSideBySide] = useState(false);
  return (
    <div className="agent-diff">
      <button type="button" className="btn" title={sideBySide ? 'Show the patch as one column.' : 'Show removed and added lines in two columns.'} onClick={() => setSideBySide((value) => !value)}>
        {sideBySide ? 'Inline diff' : 'Side by side'}
      </button>
      {sideBySide ? (
        <div className="agent-diff-grid">
          {diffRows(patch).map((row, index) => (
            <div key={index} className={`agent-diff-row is-${row.kind}`}>
              <pre>{row.left}</pre>
              <pre>{row.right}</pre>
            </div>
          ))}
        </div>
      ) : (
        <SyntaxHighlightBlock code={patch} language="diff" />
      )}
    </div>
  );
}

// eslint-disable-next-line no-control-regex
const ANSI_ESCAPE_RE = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;

function stripAnsi(value: string): string {
  return value.replace(ANSI_ESCAPE_RE, '').replace(/\r\n/g, '\n');
}

function compactWorktreePath(raw: string): string {
  const norm = raw.replace(/\\/g, '/');
  const wtMatch = norm.match(/\/worktrees\/[^/]+\/(.+)$/i);
  if (wtMatch?.[1]) return wtMatch[1];
  const repoMatch = norm.match(/\/Business-Control-Centre\/(.+)$/i);
  if (repoMatch?.[1]) return repoMatch[1];
  const parts = norm.split('/').filter(Boolean);
  if (parts.length > 4) return `…/${parts.slice(-4).join('/')}`;
  return norm;
}

function formatSessionTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
}

export type SessionFilterKey = 'file' | 'diff' | 'shell' | 'check' | 'note' | 'tool';

export const SESSION_FILTERS: Array<{
  key: SessionFilterKey;
  label: string;
  title: string;
  tone: 'file' | 'diff' | 'terminal' | 'check-pass' | 'note' | 'tool';
}> = [
  { key: 'file', label: 'Files', title: 'Read / write file', tone: 'file' },
  { key: 'diff', label: 'Edits', title: 'File edits / diffs', tone: 'diff' },
  { key: 'shell', label: 'Shell', title: 'Shell commands', tone: 'terminal' },
  { key: 'check', label: 'Checks', title: 'Typecheck, build, and test checks', tone: 'check-pass' },
  { key: 'note', label: 'Notes', title: 'Agent notes', tone: 'note' },
  { key: 'tool', label: 'Tools', title: 'Tool calls (grep, search, …)', tone: 'tool' },
];

/** Maps a Session activity to one of the compact filter buckets. */
export function sessionFilterKey(activity: NonNullable<ReturnType<typeof readActivity>>): SessionFilterKey {
  if (activity.kind === 'assistant_delta') return 'note';
  if (activity.kind === 'file') return 'file';
  if (activity.kind === 'diff') return 'diff';
  if (activity.kind === 'terminal' && !activity.command && Boolean(activity.name)) return 'check';
  if (activity.kind === 'terminal') return 'shell';
  return 'tool';
}

function activityMeta(activity: NonNullable<ReturnType<typeof readActivity>>): {
  tone: 'file' | 'diff' | 'terminal' | 'check-pass' | 'check-fail' | 'tool' | 'note';
  label: string;
  subtitle: string;
  statusBadge?: { text: string; tone: 'ok' | 'danger' | 'warn' };
} {
  const isCheck = activity.kind === 'terminal' && !activity.command && Boolean(activity.name);
  if (isCheck) {
    const failed = activity.status === 'error' || (activity.exitCode !== undefined && activity.exitCode !== 0);
    return {
      tone: failed ? 'check-fail' : 'check-pass',
      label: activity.name || 'Check',
      subtitle: '',
      statusBadge: { text: failed ? 'Failed' : 'Passed', tone: failed ? 'danger' : 'ok' },
    };
  }
  if (activity.kind === 'assistant_delta') {
    return { tone: 'note', label: 'Agent note', subtitle: '' };
  }
  if (activity.kind === 'file') {
    const verb = activity.name === 'read' ? 'Read file' : activity.name === 'write' ? 'Write file' : activity.name ? `File · ${activity.name}` : 'File';
    return { tone: 'file', label: verb, subtitle: '' };
  }
  if (activity.kind === 'diff') {
    return { tone: 'diff', label: 'Edit', subtitle: activity.name ?? '' };
  }
  if (activity.kind === 'terminal') {
    const failed = activity.status === 'error' || (activity.exitCode !== undefined && activity.exitCode !== 0);
    return {
      tone: failed ? 'check-fail' : 'terminal',
      label: 'Shell',
      subtitle: activity.name && activity.name !== 'shell' ? activity.name : '',
      ...(failed
        ? { statusBadge: { text: activity.exitCode !== undefined ? `Exit ${activity.exitCode}` : 'Failed', tone: 'danger' as const } }
        : activity.exitCode === 0
          ? { statusBadge: { text: 'OK', tone: 'ok' as const } }
          : {}),
    };
  }
  return {
    tone: 'tool',
    label: activity.name || activity.kind,
    subtitle: activity.status && activity.status !== 'completed' ? activity.status : '',
  };
}

function ActivityIcon({ tone }: { tone: ReturnType<typeof activityMeta>['tone'] }) {
  switch (tone) {
    case 'check-pass':
      return <CheckCircle2 size={13} className="agent-card-icon is-ok" aria-hidden="true" />;
    case 'check-fail':
      return <XCircle size={13} className="agent-card-icon is-danger" aria-hidden="true" />;
    case 'terminal':
      return <Terminal size={13} className="agent-card-icon is-warn" aria-hidden="true" />;
    case 'file':
      return <FileCode2 size={13} className="agent-card-icon is-info" aria-hidden="true" />;
    case 'diff':
      return <FileDiff size={13} className="agent-card-icon is-accent" aria-hidden="true" />;
    case 'note':
      return <MessageSquareText size={13} className="agent-card-icon is-ok" aria-hidden="true" />;
    default:
      return <Wrench size={13} className="agent-card-icon is-muted" aria-hidden="true" />;
  }
}

const ActivityCard = memo(function ActivityCard({
  activity,
  at,
  tail = false,
}: {
  activity: NonNullable<ReturnType<typeof readActivity>>;
  at?: string;
  /** Last few cards stay fully laid out so auto-tail can measure true height. */
  tail?: boolean;
}) {
  const meta = activityMeta(activity);
  const cleanOutput = useMemo(() => (activity.output ? stripAnsi(activity.output).trim() : ''), [activity.output]);
  const cleanCommand = useMemo(() => (activity.command ? stripAnsi(activity.command).trim() : ''), [activity.command]);
  const outputLines = cleanOutput ? cleanOutput.split('\n').length : 0;
  const isError = meta.tone === 'check-fail';
  const collapseOutput = Boolean(cleanOutput && !isError && (cleanOutput.length > 360 || outputLines > 6));
  const collapseCommand = Boolean(cleanCommand && (cleanCommand.length > 140 || cleanCommand.includes('\n')));
  const time = formatSessionTime(at);

  return (
    <article className={`agent-card is-${meta.tone}${tail ? ' is-tail' : ''}`}>
      <header className="agent-card-head">
        <ActivityIcon tone={meta.tone} />
        <strong className="agent-card-label">{meta.label}</strong>
        {meta.subtitle ? <span className="agent-card-sub">{meta.subtitle}</span> : null}
        {meta.statusBadge ? (
          <span className={`kf-badge is-${meta.statusBadge.tone} agent-card-badge`}>{meta.statusBadge.text}</span>
        ) : null}
        {time ? <time className="agent-card-time">{time}</time> : null}
      </header>

      {activity.path ? (
        <div className="agent-card-path" title={activity.path}>
          <code>{compactWorktreePath(activity.path)}</code>
        </div>
      ) : null}

      {cleanCommand ? (
        collapseCommand ? (
          <details className="agent-cmd-details">
            <summary className="agent-cmd-preview">
              <code>{cleanCommand.split('\n')[0]?.slice(0, 120)}…</code>
            </summary>
            <pre className="agent-card-pre">{cleanCommand}</pre>
          </details>
        ) : (
          <pre className="agent-card-pre agent-card-cmd">{cleanCommand}</pre>
        )
      ) : null}

      {activity.text ? (
        <ChatMarkdown
          className="agent-card-note"
          text={meta.tone === 'note' ? ensureSentenceSpacing(activity.text) : activity.text}
        />
      ) : null}

      {activity.patch ? <DiffView patch={activity.patch} /> : null}

      {cleanOutput ? (
        collapseOutput ? (
          <details className="agent-output-details">
            <summary>Output ({outputLines} line{outputLines === 1 ? '' : 's'})</summary>
            <pre className="agent-card-pre agent-card-output">{cleanOutput}</pre>
          </details>
        ) : (
          <pre className="agent-card-pre agent-card-output">{cleanOutput}</pre>
        )
      ) : null}

      {activity.inputTokens !== undefined || activity.outputTokens !== undefined ? (
        <p className="agent-card-tokens">
          Tokens in {activity.inputTokens ?? '—'} · out {activity.outputTokens ?? '—'}
        </p>
      ) : null}
    </article>
  );
});

const SESSION_BOTTOM_THRESHOLD_PX = 40;
const SESSION_TAIL_CARDS = 3;

function sessionScroller(root: HTMLElement | null): HTMLElement | null {
  if (!root) return null;
  return (root.closest('.workforce-side-body') as HTMLElement | null) ?? root;
}

const AgentSessionPanelInner = memo(function AgentSessionPanelInner({
  employeeId,
  modelId,
  modelSelection,
  events,
  copilot,
  liveRun = false,
  hiddenTypes = [],
}: {
  employeeId?: string;
  modelId?: string;
  modelSelection?: 'fixed' | 'router';
  events: ThreadEvent[];
  copilot?: CopilotReport;
  liveRun?: boolean;
  hiddenTypes?: SessionFilterKey[];
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);
  const pinnedRef = useRef(true);
  const programmaticScrollRef = useRef(false);
  const clearProgrammaticTimerRef = useRef<number | null>(null);
  const hiddenSet = useMemo(() => new Set(hiddenTypes), [hiddenTypes]);

  const activities = useMemo(() => {
    const out: Array<{ event: ThreadEvent; activity: NonNullable<ReturnType<typeof readActivity>> }> = [];
    for (let i = events.length - 1; i >= 0 && out.length < 80; i -= 1) {
      const event = events[i]!;
      if (!event.detail) continue;
      const activity = readActivity(event.detail);
      if (!activity) continue;
      if (hiddenSet.has(sessionFilterKey(activity))) continue;
      out.push({ event, activity });
    }
    out.reverse();
    return out;
  }, [events, hiddenSet]);

  const lastActivityId = activities.length > 0 ? activities[activities.length - 1]!.event.id : '';
  // Height can grow after mount (Markdown tables, long typecheck output) without a new id.
  const lastContentSig = useMemo(() => {
    const last = activities[activities.length - 1];
    if (!last) return '';
    const a = last.activity;
    return [
      last.event.id,
      a.kind,
      a.text?.length ?? 0,
      a.output?.length ?? 0,
      a.command?.length ?? 0,
      a.patch?.length ?? 0,
      a.status ?? '',
    ].join(':');
  }, [activities]);

  const snapToBottom = () => {
    if (!pinnedRef.current) return;
    const scroller = sessionScroller(rootRef.current);
    if (!scroller) return;
    programmaticScrollRef.current = true;
    scroller.scrollTop = scroller.scrollHeight;
    if (clearProgrammaticTimerRef.current !== null) {
      window.clearTimeout(clearProgrammaticTimerRef.current);
    }
    // Keep ignoring scroll events until late layout (Markdown / content-visibility) settles.
    clearProgrammaticTimerRef.current = window.setTimeout(() => {
      programmaticScrollRef.current = false;
      clearProgrammaticTimerRef.current = null;
    }, 120);
  };

  // Re-pin to bottom when switching to a different employee's session log.
  useEffect(() => {
    pinnedRef.current = true;
  }, [employeeId]);

  // Track whether the user is at the bottom of the scrollable log container.
  useEffect(() => {
    const scroller = sessionScroller(rootRef.current);
    if (!scroller) return;
    const onScroll = () => {
      if (programmaticScrollRef.current) return;
      const distance = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      pinnedRef.current = distance <= SESSION_BOTTOM_THRESHOLD_PX;
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  }, []);

  // Auto-tail to the newest entry whenever pinned at the bottom; stay put when scrolled up.
  useLayoutEffect(() => {
    if (!pinnedRef.current) return;
    snapToBottom();
    const raf = requestAnimationFrame(() => {
      snapToBottom();
      requestAnimationFrame(snapToBottom);
    });
    const late = window.setTimeout(snapToBottom, 80);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(late);
    };
  }, [employeeId, activities.length, lastActivityId, lastContentSig]);

  // Notes / typechecks often grow after the first paint — re-tail while still pinned.
  useEffect(() => {
    const feed = feedRef.current;
    if (!feed || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (!pinnedRef.current) return;
      snapToBottom();
    });
    ro.observe(feed);
    return () => ro.disconnect();
  }, [activities.length > 0]);

  useEffect(() => () => {
    if (clearProgrammaticTimerRef.current !== null) {
      window.clearTimeout(clearProgrammaticTimerRef.current);
    }
  }, []);

  return (
    <div ref={rootRef} className="agent-inspect" aria-label="Session">
      <div className="agent-session-meta">
        <span className={`agent-session-dot${liveRun ? ' is-live' : ''}`} aria-hidden="true" />
        <span className="agent-session-status">
          {liveRun ? 'Live run' : activities.length ? `${activities.length} recent step${activities.length === 1 ? '' : 's'}` : 'Idle'}
        </span>
        <span className="agent-session-pill" title={copilot?.blockedReason ?? (copilot?.cliOnPath ? 'GitHub Copilot CLI installed. Login is validated at dispatch.' : 'GitHub Copilot CLI not found.')}>
          {copilot?.cliOnPath
            ? `GitHub Copilot CLI${copilot.version ? ` ${copilot.version}` : ''} · ${copilot.authenticated ? 'logged in' : 'login unverified'}`
            : 'Copilot CLI missing'}
        </span>
        <span
          className="agent-session-pill"
          title={modelSelection === 'router'
            ? 'Model Router resolves a catalog model per dispatch via Model Intelligence. Change mode in Organization.'
            : modelId
              ? `This employee’s preferred model (${modelId}). Change it in Organization.`
              : 'No preferred model set — GitHub Copilot uses the account default (auto). Set one in Organization.'}
        >
          {modelSelection === 'router'
            ? (modelId ? `Model Router · ${modelId}` : 'Model Router')
            : (modelId ? modelId : 'GitHub Copilot default (auto)')}
        </span>
      </div>
      {activities.length === 0 ? (
        <p className="page-sub" style={{ padding: '12px 4px' }}>
          {hiddenSet.size > 0
            ? 'No steps match the current type filters. Turn a filter back on in the toolbar.'
            : 'No tool calls, diffs, or terminal output yet. Steps appear here while the agent works.'}
        </p>
      ) : (
        <div ref={feedRef} className="agent-session-feed">
          {activities.map(({ event, activity }, index) => (
            <ActivityCard
              key={event.id}
              activity={activity}
              at={event.at}
              tail={index >= activities.length - SESSION_TAIL_CARDS}
            />
          ))}
        </div>
      )}
    </div>
  );
});

export function AgentSessionPanel(props: {
  employeeId?: string;
  modelId?: string;
  modelSelection?: 'fixed' | 'router';
  events: ThreadEvent[];
  copilot?: CopilotReport;
  liveRun?: boolean;
  hiddenTypes?: SessionFilterKey[];
}) {
  return <AgentSessionPanelInner {...props} />;
}

export function SessionTypeFilterBar({
  hiddenTypes,
  onToggle,
}: {
  hiddenTypes: SessionFilterKey[];
  onToggle: (key: SessionFilterKey) => void;
}) {
  const hidden = useMemo(() => new Set(hiddenTypes), [hiddenTypes]);
  return (
    <div className="agent-session-filters" role="group" aria-label="Session activity types">
      {SESSION_FILTERS.map((filter) => {
        const on = !hidden.has(filter.key);
        const Icon = filter.key === 'file'
          ? FileCode2
          : filter.key === 'diff'
            ? FileDiff
            : filter.key === 'shell'
              ? Terminal
              : filter.key === 'check'
                ? CheckCircle2
                : filter.key === 'note'
                  ? MessageSquareText
                  : Wrench;
        return (
          <button
            key={filter.key}
            type="button"
            className={`agent-session-filter is-${filter.tone}${on ? ' is-on' : ' is-off'}`}
            title={on ? `Hide ${filter.title}` : `Show ${filter.title}`}
            aria-label={on ? `Hide ${filter.title}` : `Show ${filter.title}`}
            aria-pressed={on}
            onClick={() => onToggle(filter.key)}
          >
            <Icon size={13} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}

const StatusGroupBubble = memo(function StatusGroupBubble({
  item,
}: {
  item: Extract<ChatDisplayItem<ThreadEvent>, { kind: 'status_group' }>;
}) {
  return (
    <article className="workforce-bubble is-status" data-testid="workforce-status-group">
      <span>Status</span>
      <StatusBody titles={item.events.map((event) => event.title)} />
      <time dateTime={item.at}>{when(item.at)}</time>
    </article>
  );
}, (prev, next) =>
  prev.item.id === next.item.id
  && prev.item.at === next.item.at
  && prev.item.events.length === next.item.events.length
  && prev.item.events.every((event, index) => {
    const other = next.item.events[index];
    return Boolean(other)
      && event.id === other!.id
      && event.title === other!.title
      && event.at === other!.at;
  }));

const EventMessageBubble = memo(function EventMessageBubble({
  event,
  employeeTitle,
  onOpenAttachment,
}: {
  event: ThreadEvent;
  employeeTitle: string;
  onOpenAttachment: (item: ChatAttachmentChip, at?: string) => void;
}) {
  const attached = useMemo(() => readChatAttachments(event.detail), [event.detail]);
  let reviewCaseId: string | undefined;
  let deleteReviewCaseId: string | undefined;
  if (event.category === 'reply' && event.detail) {
    try {
      const detail = JSON.parse(event.detail) as { testCaseReviewId?: unknown; testCaseDeleteReviewId?: unknown };
      if (typeof detail.testCaseReviewId === 'string' && /^TC-[A-Z0-9_-]+$/.test(detail.testCaseReviewId)) reviewCaseId = detail.testCaseReviewId;
      if (typeof detail.testCaseDeleteReviewId === 'string' && /^TC-[A-Z0-9_-]+$/.test(detail.testCaseDeleteReviewId)) deleteReviewCaseId = detail.testCaseDeleteReviewId;
    } catch {
      // Older events may contain non-JSON detail.
    }
  }
  if (event.category === 'context_reset') {
    return (
      <div
        className="workforce-context-divider"
        role="separator"
        aria-label="Fresh context"
        data-testid="workforce-context-divider"
        title={event.title}
      >
        <span>Fresh context</span>
      </div>
    );
  }
  return (
    <article className={`workforce-bubble ${workforceBubbleClassName(event.category)}`}>
      <span>{workforceBubbleHeader(event.category, employeeTitle)}</span>
      <MessageBody category={event.category} text={event.title} />
      {reviewCaseId && <Link to={`/tests?case=${encodeURIComponent(reviewCaseId)}`}>Review test case in Tests</Link>}
      {deleteReviewCaseId && <Link to={`/tests?case=${encodeURIComponent(deleteReviewCaseId)}&intent=delete`}>Review case deletion in Tests</Link>}
      <MessageAttachmentChips
        attachments={attached}
        onOpenAttachment={(chip) => onOpenAttachment(chip, event.at)}
      />
      {event.category !== 'instruction' ? (
        <InlineMediaAssetGallery
          text={event.title}
          detail={event.detail}
          compact
          testId="chat-inline-media-gallery"
        />
      ) : null}
      <time dateTime={event.at}>{when(event.at)}</time>
    </article>
  );
}, (prev, next) =>
  prev.event.id === next.event.id
  && prev.event.title === next.event.title
  && prev.event.category === next.event.category
  && prev.event.at === next.event.at
  && prev.event.detail === next.event.detail
  && prev.employeeTitle === next.employeeTitle
  && prev.onOpenAttachment === next.onOpenAttachment);

function MessageBubble({
  item,
  employeeTitle,
  onOpenAttachment,
}: {
  item: ChatDisplayItem<ThreadEvent>;
  employeeTitle: string;
  onOpenAttachment: (item: ChatAttachmentChip, at?: string) => void;
}) {
  if (item.kind === 'status_group') {
    return <StatusGroupBubble item={item} />;
  }
  return (
    <EventMessageBubble
      event={item.event}
      employeeTitle={employeeTitle}
      onOpenAttachment={onOpenAttachment}
    />
  );
}

export function AgentWorkbench({
  employeeTitle,
  employeeId,
  conversationId,
  events,
  intents,
  openTask,
  peers,
  sending,
  thinking,
  pendingMessage,
  queuedMessages,
  onEditQueuedMessage,
  onReorderQueuedMessage,
  onRemoveQueuedMessage,
  currentStatus,
  draft,
  onDraft,
  onSend,
  onReport,
  onSelectPeer,
  onCommand,
  editingAssignment,
  onCancelEditAssignment,
  stopAndAmendOffer,
  onStopAndAmend,
  onDismissStopAndAmend,
  variant = 'full',
}: Props) {
  const embedded = variant === 'embedded';
  const [mode, setMode] = useState<'agent' | 'plan' | 'ask'>('agent');
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const [editingId, setEditingId] = useState('');
  const [editingQueuedId, setEditingQueuedId] = useState('');
  const [editingQueuedText, setEditingQueuedText] = useState('');
  const isEditing = Boolean(editingId || editingAssignment);
  const [attachments, setAttachments] = useState<ChatAttachmentChip[]>([]);
  const attachmentsRef = useRef<ChatAttachmentChip[]>([]);
  const pendingStagingPromisesRef = useRef<Set<Promise<unknown>>>(new Set());
  const [waitingToSend, setWaitingToSend] = useState(false);
  const waitingToSendRef = useRef(false);
  const [composerSending, setComposerSending] = useState(false);
  const composerSendingRef = useRef(false);
  const [summaryLabel, setSummaryLabel] = useState('');
  const [trayCollapsed, setTrayCollapsed] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<LightboxAttachmentItem | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(80);
  const [composerMoreOpen, setComposerMoreOpen] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stickToBottomRef = useRef(true);
  const programmaticScrollRef = useRef(false);
  const prevThreadKeyRef = useRef(`${employeeId}::${conversationId ?? ''}`);
  const dragDepth = useRef(0);
  const browserSurface = isPlainBrowserDocument() || isPhoneSurfaceDocument();
  const phoneAttach = embedded || browserSurface;
  /** Phone Chat only — Desktop Workforce and Wiki curator keep permanent icons + Ask/Message label. */
  const phoneLeanComposer = embedded && (isPhoneLocation() || isPhoneSurfaceDocument());

  useEffect(() => {
    if (!composerMoreOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setComposerMoreOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [composerMoreOpen]);

  useEffect(() => {
    if (isEditing) setComposerMoreOpen(false);
  }, [isEditing]);

  const handleOpenExternalAttachment = useCallback((attachmentId: string) => {
    void window.mmg.workforce.chatAttachmentsOpenPreview({
      attachmentId,
      ...(employeeId ? { employeeId } : {}),
      ...(conversationId ? { conversationId } : {}),
    }).then((result) => {
      if (!result.ok) flashStatus(String(result.message ?? 'Could not open attachment.'), 'warning');
    });
  }, [employeeId, conversationId]);

  const handleOpenMessageAttachment = useCallback((item: ChatAttachmentChip, at?: string) => {
    if (isImageAttachmentChip(item)) {
      setLightboxItem({
        id: item.id,
        name: item.name,
        kind: item.kind,
        at,
        byteSize: item.byteSize,
      });
      return;
    }
    if (!phoneAttach) {
      handleOpenExternalAttachment(item.id);
      return;
    }
    setLightboxItem({
      id: item.id,
      name: item.name,
      kind: item.kind,
      at,
      byteSize: item.byteSize,
    });
  }, [phoneAttach, handleOpenExternalAttachment]);
  const [attaching, setAttaching] = useState(false);
  /** Live in-composer status while an operation is running (dictation / attach). Cleared when it ends. */
  const [liveHint, setLiveHint] = useState('');
  /** Short-lived in-composer toast; auto-clears — never a permanent fixture. */
  const [composerToast, setComposerToast] = useState('');
  const composerToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dictating, setDictating] = useState(false);
  /** True only after SpeechRecognition reports capture/start — never during mic warmup. */
  const [dictationReady, setDictationReady] = useState(false);
  const [dictationInterim, setDictationInterim] = useState('');
  const [micDenied, setMicDenied] = useState(false);
  const dictationRef = useRef<{ start: () => Promise<void>; stop: () => void } | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const dictationSupported = phoneAttach
    ? phoneDictationSupported()
    : (desktopDictationSupported() || phoneDictationSupported());

  const clearComposerToastTimer = () => {
    if (composerToastTimer.current) {
      clearTimeout(composerToastTimer.current);
      composerToastTimer.current = null;
    }
  };

  const showComposerToast = (message: string, ttlMs = 5000) => {
    const text = message.trim();
    if (!text) return;
    clearComposerToastTimer();
    setComposerToast(text);
    if (ttlMs > 0) {
      composerToastTimer.current = setTimeout(() => {
        setComposerToast((current) => (current === text ? '' : current));
        composerToastTimer.current = null;
      }, ttlMs);
    }
  };

  /**
   * Composer-adjacent yellow toast. On phone/embedded chat, skip flashStatus so the same
   * text is not also shown as a second yellow banner (or the old black StatusBar pill).
   * Desktop Workforce still flashes the StatusBar.
   */
  const notifyComposerResult = (
    message: string,
    tone: 'info' | 'success' | 'warning' | 'error' = 'info',
    flashTtlMs = 5000,
    toastTtlMs = 5000,
  ) => {
    showComposerToast(message, toastTtlMs);
    if (!phoneAttach) flashStatus(message, tone, flashTtlMs);
  };

  useEffect(() => () => clearComposerToastTimer(), []);

  const handleDictationMicDenied = (_message: string) => {
    setMicDenied(true);
    openPhoneAppSettings();
    showComposerToast(
      'Microphone: Settings → Apps → BCC Phone → Permissions → Microphone → Allow. If Microphone is missing, rebuild the BCC Phone shell APK.',
      12_000,
    );
  };
  /** Serialise draft IPC so a late updatePrompt cannot resurrect text/files after clearDraft. */
  const draftWriteChain = useRef(Promise.resolve() as Promise<void>);
  const draftEpochRef = useRef(0);
  /** Attachment IDs already claimed by a sent/queued turn in this session; never re-show in composer tray. */
  const claimedAttachmentIdsRef = useRef<Set<string>>(new Set());
  /** Only persist prompt edits for the currently hydrated thread — prevents cross-thread draft leakage. */
  const hydratedThreadKeyRef = useRef<string | null>(null);

  const setComposerAttachments = (next: ChatAttachmentChip[]) => {
    attachmentsRef.current = next;
    setAttachments(next);
  };

  const enqueueDraftWrite = (work: () => Promise<unknown>) => {
    draftWriteChain.current = draftWriteChain.current
      .then(async () => { await work(); })
      .catch(() => undefined);
    return draftWriteChain.current;
  };
  const messages = useMemo(
    () => events.filter((event) => !readActivity(event.detail)),
    [events],
  );
  const displayMessages = useMemo(
    () => aggregateConsecutiveStatusMessages(messages),
    [messages],
  );
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const lastDisplay = displayMessages.at(-1);
  const lastEventId = lastDisplay
    ? (lastDisplay.kind === 'status_group' ? lastDisplay.id : lastDisplay.event.id)
    : undefined;

  const threadKey = `${employeeId}::${conversationId ?? ''}`;

  const pinThreadToBottom = () => {
    const thread = threadRef.current;
    if (!thread) return;
    programmaticScrollRef.current = true;
    thread.scrollTop = thread.scrollHeight;
  };

  useEffect(() => {
    setVisibleLimit(80);
    stickToBottomRef.current = true;
  }, [threadKey]);

  useLayoutEffect(() => {
    const thread = threadRef.current;
    if (!thread) return;
    const switchedThread = prevThreadKeyRef.current !== threadKey;
    prevThreadKeyRef.current = threadKey;
    if (switchedThread) stickToBottomRef.current = true;
    if (switchedThread || pendingMessage || stickToBottomRef.current) {
      pinThreadToBottom();
      // Re-pin after paint/content-visibility settles so long replies & tables land at true bottom.
      const raf1 = requestAnimationFrame(() => {
        if (stickToBottomRef.current) pinThreadToBottom();
      });
      return () => cancelAnimationFrame(raf1);
    }
    return undefined;
  }, [threadKey, lastEventId, displayMessages.length, pendingMessage]);

  useEffect(() => {
    const log = logRef.current;
    if (!log || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (stickToBottomRef.current) pinThreadToBottom();
    });
    observer.observe(log);
    return () => observer.disconnect();
  }, [threadKey]);

  useEffect(() => {
    hydratedThreadKeyRef.current = null;
    if (!conversationId) {
      setComposerAttachments([]);
      setSummaryLabel('');
      return;
    }
    let cancelled = false;
    const hydrationEpoch = draftEpochRef.current;
    const targetThreadKey = `${employeeId}::${conversationId}`;
    void window.mmg.workforce.chatAttachmentsGetDraft({ employeeId, conversationId }).then((result) => {
      if (cancelled || !result.ok) return;
      // Send bumps the epoch — do not resurrect prompt/chips from a pre-send getDraft.
      if (!shouldApplyComposerHydration(hydrationEpoch, draftEpochRef.current)) return;
      hydratedThreadKeyRef.current = targetThreadKey;
      const draftRow = result.draft as { prompt?: string; mode?: 'agent' | 'plan' | 'ask'; attachments?: ChatAttachmentChip[] } | undefined;
      const summary = result.summary as { label?: string } | undefined;
      const savedPrompt = typeof draftRow?.prompt === 'string' ? draftRow.prompt : '';
      if (savedPrompt.trim()) {
        const sentInstructions = messagesRef.current
          .filter((item) => item.category === 'instruction')
          .map((item) => item.title);
        if (shouldHydrateDraftPrompt(savedPrompt, sentInstructions)) {
          if (!draftRef.current.trim()) onDraft(savedPrompt);
        } else {
          // Stale draft matches an already-sent message in this thread — purge it on disk.
          void enqueueDraftWrite(() => window.mmg.workforce.chatAttachmentsUpdatePrompt({
            employeeId,
            conversationId,
            prompt: '',
          }));
        }
      }
      if (draftRow?.mode) setMode(draftRow.mode);
      const visible = filterClaimedComposerAttachments(draftRow?.attachments, claimedAttachmentIdsRef.current);
      setComposerAttachments(visible);
      setSummaryLabel(visible.length ? (summary?.label ?? '') : '');
      setTrayCollapsed(visible.length > 3);
    });
    return () => {
      cancelled = true;
    };
  }, [employeeId, conversationId]);

  useEffect(() => {
    if (!conversationId) return;
    if (hydratedThreadKeyRef.current !== threadKey) return;
    const epoch = draftEpochRef.current;
    const promptSnapshot = draft;
    const modeSnapshot = mode;
    const timer = setTimeout(() => {
      void enqueueDraftWrite(async () => {
        // Send bumps epoch — skip stale non-empty writes that would undo clearDraft.
        if (epoch !== draftEpochRef.current && promptSnapshot.trim()) return;
        await window.mmg.workforce.chatAttachmentsUpdatePrompt({
          employeeId,
          conversationId,
          prompt: promptSnapshot,
          mode: modeSnapshot,
        });
        // Write was already in flight when Send bumped the epoch — undo it.
        if (epoch !== draftEpochRef.current && promptSnapshot.trim()) {
          await window.mmg.workforce.chatAttachmentsClear({ employeeId, conversationId });
        }
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [draft, mode, employeeId, conversationId, threadKey]);

  const reloadAttachmentsFromServer = async () => {
    if (!conversationId) {
      setComposerAttachments([]);
      setSummaryLabel('');
      return;
    }
    await draftWriteChain.current;
    const result = await window.mmg.workforce.chatAttachmentsGetDraft({ employeeId, conversationId });
    if (!result.ok) {
      setComposerAttachments([]);
      setSummaryLabel('');
      return;
    }
    const draftRow = result.draft as { attachments?: ChatAttachmentChip[] } | undefined;
    const summary = result.summary as { label?: string } | undefined;
    const repaired = attachmentsAfterSendFailure(draftRow?.attachments) as ChatAttachmentChip[];
    const visible = filterClaimedComposerAttachments(repaired, claimedAttachmentIdsRef.current);
    setComposerAttachments(visible);
    setSummaryLabel(visible.length ? (summary?.label ?? '') : '');
  };

  const clearComposerAttachments = (opts?: { persist?: boolean }) => {
    setComposerAttachments([]);
    setSummaryLabel('');
    setTrayCollapsed(false);
    if (opts?.persist && conversationId) {
      void enqueueDraftWrite(() => window.mmg.workforce.chatAttachmentsClear({
        employeeId,
        conversationId,
      }));
    }
  };

  const stopDictation = () => {
    dictationRef.current?.stop();
    dictationRef.current = null;
    setDictating(false);
    setDictationReady(false);
    setDictationInterim('');
    setLiveHint('');
  };

  useEffect(() => () => {
    stopDictation();
  }, [employeeId, conversationId]);

  const toggleDictation = () => {
    if (dictating) {
      stopDictation();
      return;
    }
    if (!phoneAttach && desktopDictationSupported()) {
      const session = createDesktopDictationSession({
        onRecording: () => {
          setDictationReady(true);
          setLiveHint('Recording… click mic to transcribe');
        },
        onTranscribing: () => {
          setDictationReady(false);
          setLiveHint('Transcribing…');
        },
        onFinal: (text) => {
          const next = appendDictationFinals(draftRef.current, [text]);
          draftRef.current = next;
          onDraft(next);
        },
        onError: (message) => {
          notifyComposerResult(message, 'warning', 12_000, 8_000);
        },
        onEnd: () => {
          dictationRef.current = null;
          setDictating(false);
          setDictationReady(false);
          setDictationInterim('');
          setLiveHint('');
        },
      });
      dictationRef.current = session;
      setMicDenied(false);
      setDictationReady(false);
      setDictating(true);
      setLiveHint('Opening microphone…');
      void session.start();
      return;
    }
    if (!phoneDictationSupported()) {
      flashStatus('Dictation is not available in this browser. Keep typing.', 'warning');
      return;
    }
    const session = createPhoneDictation({
      onPhase: (phase, secondsLeft) => {
        setLiveHint(phoneDictationStartingHint(phase, secondsLeft));
        if (phase === 'listening') setDictationReady(true);
        else setDictationReady(false);
      },
      onReady: () => {
        setDictationReady(true);
        setLiveHint(phoneDictationStartingHint('listening'));
      },
      onUpdate: ({ interim, finals }) => {
        if (finals.length) {
          const next = appendDictationFinals(draftRef.current, finals);
          draftRef.current = next;
          onDraft(next);
        }
        setDictationInterim(interim);
      },
      onError: (message) => {
        if (message === PHONE_DICTATION_MIC_DENIED || /Microphone/i.test(message)) {
          handleDictationMicDenied(message);
        } else {
          notifyComposerResult(message, 'warning', 12_000, 8_000);
        }
        stopDictation();
      },
      onEnd: () => {
        dictationRef.current = null;
        setDictating(false);
        setDictationReady(false);
        setDictationInterim('');
        setLiveHint('');
      },
    });
    if (!session) {
      flashStatus('Dictation is not available in this browser. Keep typing.', 'warning');
      return;
    }
    dictationRef.current = session;
    setMicDenied(false);
    setDictationReady(false);
    setDictating(true);
    setLiveHint(phoneDictationStartingHint('arming'));
    void session.start();
  };

  const isTurnActive = Boolean(thinking || pendingMessage);
  const waitingQueue = queuedMessages ?? [];

  const sendWithComposerClear = (attachmentIds: string[], sendMode?: 'agent' | 'plan' | 'ask') => {
    stopDictation();
    // Invalidate in-flight prompt saves; clear chips immediately (ids already captured).
    draftEpochRef.current += 1;
    const sendEpoch = draftEpochRef.current;
    for (const id of attachmentIds) claimedAttachmentIdsRef.current.add(id);
    clearComposerAttachments();
    return Promise.resolve(onSend(attachmentIds, sendMode)).then(async (ok) => {
      if (ok === false) {
        for (const id of attachmentIds) claimedAttachmentIdsRef.current.delete(id);
        if (draftEpochRef.current === sendEpoch) {
          await reloadAttachmentsFromServer();
        }
        return false;
      }
      // Do NOT call clearDraft on the server here: onSend returns immediately on enqueue,
      // so the server's say handler clears only the consumed attachmentIds when each turn persists.
      return true;
    }).catch(async () => {
      // Transport throw after optimistic clear — reconcile chips from server (empty if clearDraft ran).
      for (const id of attachmentIds) claimedAttachmentIdsRef.current.delete(id);
      if (draftEpochRef.current === sendEpoch) {
        await reloadAttachmentsFromServer();
      }
      return false;
    });
  };

  const pending = pendingIntentsForQueue(intents, employeeId);
  const hiddenCount = Math.max(0, displayMessages.length - visibleLimit);
  const visibleMessages = useMemo(
    () => (hiddenCount > 0 ? displayMessages.slice(hiddenCount) : displayMessages),
    [displayMessages, hiddenCount],
  );
  const showOptimisticYou = shouldShowOptimisticYouBubble(pendingMessage, messages);
  const showThinking = shouldShowThinkingStatus(pendingMessage);
  const canSend = Boolean(draft.trim() || attachments.length);
  const suggestion = attachments[0]?.suggestions?.[0] ?? null;
  const phoneFileInputId = `workforce-attach-input-${employeeId}`;

  const sendFromComposer = async () => {
    await sendWorkforceComposerMessageAfterPendingStaging({
      pendingStagingPromises: pendingStagingPromisesRef.current,
      attachmentsRef,
      draftRef,
      modeRef,
      waitingToSendRef,
      setWaitingToSend,
      sendingRef: composerSendingRef,
      setSending: setComposerSending,
      sendWithComposerClear: (attachmentIds, sendMode) => sendWithComposerClear(attachmentIds, sendMode),
    });
  };

  const amendTip = openTask
    ? 'Change the open assignment. An idle assignment updates now. A running one keeps its current text until that run finishes.'
    : 'There is no open assignment to change.';
  const composerLabel = editingAssignment
    ? 'Amend assignment'
    : editingId
      ? 'Edit queued instruction'
      : embedded
        ? `Ask ${employeeTitle}`
        : 'Message';
  const hideIdleAskLabel = phoneLeanComposer && !editingAssignment && !editingId;

  const applyDraftResult = (result: Record<string, unknown>) => {
    if (!result.ok) {
      // Phone attach/paste surfaces via composer toast / live hint — avoid a second yellow banner.
      if (!phoneAttach) flashStatus(String(result.message ?? 'Attachment update failed.'), 'warning');
      return;
    }
    const draftRow = result.draft as { attachments?: ChatAttachmentChip[] } | undefined;
    const summary = result.summary as { label?: string } | undefined;
    const visibleAttachments = filterClaimedComposerAttachments(draftRow?.attachments, claimedAttachmentIdsRef.current);
    setComposerAttachments(visibleAttachments);
    setSummaryLabel(visibleAttachments.length ? (summary?.label ?? '') : '');
    if (typeof result.message === 'string' && result.message && !phoneAttach) {
      flashStatus(result.message, 'warning');
    }
  };

  const stagePaths = (paths: string[]) => trackPendingPromise(
    pendingStagingPromisesRef.current,
    (async () => {
      if (!conversationId || !paths.length) return;
      const result = await window.mmg.workforce.chatAttachmentsStagePaths({
        employeeId,
        conversationId,
        paths,
      });
      applyDraftResult(result);
      setTrayCollapsed(false);
    })(),
  );

  const stageDataUrl = (dataUrl: string, name?: string): Promise<boolean> => trackPendingPromise(
    pendingStagingPromisesRef.current,
    (async () => {
      if (!conversationId || !dataUrl) return false;
      try {
        const result = await window.mmg.workforce.chatAttachmentsStageClipboard({
          employeeId,
          conversationId,
          dataUrl,
          ...(name ? { name } : {}),
        });
        applyDraftResult(result);
        setTrayCollapsed(false);
        if (!result.ok) {
          const message = String(result.message ?? 'Could not attach that file.');
          throw new Error(friendlyAttachMessage(message));
        }
        return true;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not attach that file.';
        throw new Error(friendlyAttachMessage(message));
      }
    })(),
  );

  const stageBrowserFiles = (files: FileList | File[]) => trackPendingPromise(
    pendingStagingPromisesRef.current,
    (async () => {
      const list = Array.from(files);
      if (!conversationId || !list.length) return;
      setAttaching(true);
      const progress = phoneAttachProgressHint(list.length);
      setLiveHint(progress);
      // Progress stays in the live composer hint — do not also flashStatus (covers Send on phone).
      let okCount = 0;
      let lastError = '';
      try {
        for (const file of list) {
          try {
            const prepared = await preparePhoneUpload(file);
            await stageDataUrl(prepared.dataUrl, prepared.name);
            okCount += 1;
          } catch (error) {
            lastError = error instanceof Error ? error.message : 'Could not attach that file.';
            setLiveHint(lastError);
          }
        }
        const done = phoneAttachResultHint({
          okCount,
          total: list.length,
          lastError,
          singleName: list[0]?.name,
        });
        setLiveHint('');
        const tone = okCount === list.length ? 'success' : 'warning';
        notifyComposerResult(done, tone, okCount === list.length ? 8_000 : 12_000, okCount === list.length ? 5_000 : 8_000);
      } finally {
        setAttaching(false);
        setLiveHint('');
      }
    })(),
  );

  const pasteClipboardImage = () => trackPendingPromise(
    pendingStagingPromisesRef.current,
    (async () => {
      if (!conversationId) {
        notifyComposerResult('Select a conversation first.', 'warning', 5_000, 5_000);
        return;
      }
      setAttaching(true);
      setLiveHint('Attaching…');
      try {
        if (navigator.clipboard && 'read' in navigator.clipboard) {
          const items = await navigator.clipboard.read();
          for (const item of items) {
            const type = item.types.find((entry) => entry.startsWith('image/'));
            if (!type) continue;
            const blob = await item.getType(type);
            const file = new File([blob], `screenshot.${type.split('/')[1] || 'png'}`, { type });
            const prepared = await preparePhoneUpload(file);
            await stageDataUrl(prepared.dataUrl, prepared.name);
            const done = `Attached ${prepared.name}.`;
            setLiveHint('');
            notifyComposerResult(done, 'success', 8_000, 5_000);
            return;
          }
        }
        setLiveHint('');
        notifyComposerResult(PHONE_ATTACH_PASTE_EMPTY_HINT, 'warning', 12_000, 8_000);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Clipboard access was refused.';
        const friendly = /denied|permission|secure/i.test(message)
          ? 'Allow clipboard access, or long-press in the message box and paste the screenshot.'
          : message;
        setLiveHint('');
        notifyComposerResult(friendly, 'warning', 12_000, 8_000);
      } finally {
        setAttaching(false);
        setLiveHint('');
      }
    })(),
  );

  const onDragEnter = (event: DragEvent) => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDragOver(true);
  };
  const onDragLeave = (event: DragEvent) => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragOver(false);
  };
  const onDragOver = (event: DragEvent) => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };
  const onDrop = (event: DragEvent) => {
    dragDepth.current = 0;
    setDragOver(false);
    if (!isFileDataTransfer(event.dataTransfer)) return;
    event.preventDefault();
    if (!conversationId) {
      notifyComposerResult('Start or select a thread first, then drop files to attach.', 'warning', 12_000, 5_000);
      return;
    }
    const resolvePath = phoneAttach
      ? () => ''
      : (file: File) => resolveDroppedFilePath(file, window.mmg?.shell?.getPathForFile);
    const { paths, browserFiles } = partitionDroppedFiles(event.dataTransfer, resolvePath);
    if (!paths.length && !browserFiles.length) {
      notifyComposerResult('Could not read the dropped file. Try Attach instead.', 'warning', 8_000, 5_000);
      return;
    }
    if (paths.length) void stagePaths(paths);
    if (browserFiles.length) void stageBrowserFiles(browserFiles);
  };

  const attachFiles = async () => {
    if (!conversationId) {
      notifyComposerResult('Start or select a thread first, then Attach.', 'warning', 12_000, 5_000);
      return;
    }
    if (phoneAttach) {
      if (!fileInputRef.current) {
        notifyComposerResult('File picker is not ready. Hard-refresh the phone page and try again.', 'warning', 12_000, 8_000);
        return;
      }
      fileInputRef.current.click();
      return;
    }
    const paths = await window.mmg.shell.pickFiles({
      title: 'Attach to conversation',
    }).catch((error: unknown) => {
      flashStatus(error instanceof Error ? error.message : 'Files cannot be attached from here.', 'warning');
      return [];
    });
    if (Array.isArray(paths) && paths.length) await stagePaths(paths.map(String));
  };

  const submit = async (kind: 'intervene' | 'follow_up' | 'future_assignment' | 'amendment') => {
    const text = draft.trim();
    if (!text) return;
    const ok = await onCommand(editingAssignment
      ? { action: 'amendAssignment', taskId: editingAssignment.id, title: text }
      : editingId
      ? { action: 'editIntent', intentId: editingId, text }
      : {
        action: 'queueIntent',
        kind,
        employeeId,
        text,
        mode,
        ...(openTask ? { taskId: openTask.id } : {}),
      });
    if (!ok) return;
    setEditingId('');
    onCancelEditAssignment?.();
    onDraft('');
  };

  return (
    <div
      className={`agent-workbench${dragOver ? ' is-file-drag' : ''}`}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {dragOver ? (
        <div className="workforce-drop-overlay" role="status">
          <strong>Drop files to attach</strong>
          <span>They stay in the draft until you send. Nothing is dispatched yet.</span>
        </div>
      ) : null}
      <div className="agent-workbench-main">
        {!embedded && peers.length ? (
          <div className="agent-peers">
            <span>Also working</span>
            {peers.map((peer) => (
              <button key={peer.id} type="button" className="btn" title={`Open ${peer.title}. They are ${peer.presence}.`} onClick={() => onSelectPeer(peer.id)}>
                {peer.title}
              </button>
            ))}
          </div>
        ) : null}
        <div
          className="agent-thread"
          ref={threadRef}
          onScroll={(e) => {
            if (programmaticScrollRef.current) {
              programmaticScrollRef.current = false;
              return;
            }
            const el = e.currentTarget;
            const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
            stickToBottomRef.current = distanceFromBottom <= 40;
          }}
        >
        <div className="workforce-log" ref={logRef}>
          {hiddenCount > 0 ? (
            <button
              type="button"
              className="btn"
              style={{ alignSelf: 'center', marginBottom: 8 }}
              onClick={() => setVisibleLimit((prev) => prev + 80)}
            >
              Show earlier messages ({hiddenCount} more)
            </button>
          ) : null}
          {messages.length === 0 ? <p className="page-sub">{embedded ? 'No messages yet.' : 'No messages yet. Write below. Status updates from real work will appear here.'}</p> : null}
          {visibleMessages.map((item) => (
            <MessageBubble
              key={item.kind === 'status_group' ? item.id : item.event.id}
              item={item}
              employeeTitle={employeeTitle}
              onOpenAttachment={handleOpenMessageAttachment}
            />
          ))}
          {showThinking ? (
            <>
              {showOptimisticYou ? (
                <article className="workforce-bubble is-you" data-testid="chat-optimistic-you">
                  <span>You</span>
                  <p>{pendingMessage}</p>
                </article>
              ) : null}
              <article className="workforce-bubble is-status" aria-live="polite" data-testid="chat-thinking">
                <span>{employeeTitle}</span>
                <p>Thinking…</p>
              </article>
            </>
          ) : currentStatus ? (
            <article className="workforce-bubble is-status" aria-live="polite">
              <span>Now</span>
              <p>{currentStatus}</p>
            </article>
          ) : null}
        </div>
        {waitingQueue.length > 0 ? (
        <section className="agent-queue workforce-send-queue" aria-label="Queued messages" data-testid="workforce-send-queue">
          <div className="workforce-send-queue-head">
            <h3>Queued ({waitingQueue.length})</h3>
            <span className="page-sub">Sends automatically in order as each turn finishes.</span>
          </div>
          <ol className="workforce-send-queue-list">
            {waitingQueue.map((item, index) => {
              const isRowEditing = editingQueuedId === item.id;
              return (
                <li key={item.id} className="workforce-send-queue-item" data-testid={`workforce-send-queue-item-${index + 1}`}>
                  <div className="workforce-send-queue-meta">
                    <span className="kf-badge is-warn">Queued (#{index + 1})</span>
                    {item.mode ? <span className="kf-badge">{item.mode}</span> : null}
                    {item.attachmentIds.length > 0 ? (
                      <span className="kf-badge">{item.attachmentIds.length} attachment{item.attachmentIds.length === 1 ? '' : 's'}</span>
                    ) : null}
                  </div>
                  {isRowEditing ? (
                    <div className="workforce-send-queue-edit">
                      <input
                        type="text"
                        className="workforce-queue-edit-input"
                        aria-label="Edit queued message"
                        value={editingQueuedText}
                        onChange={(event) => setEditingQueuedText(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            const trimmed = editingQueuedText.trim();
                            if (trimmed) {
                              onEditQueuedMessage?.(item.id, trimmed);
                              setEditingQueuedId('');
                              setEditingQueuedText('');
                            }
                          } else if (event.key === 'Escape') {
                            event.preventDefault();
                            setEditingQueuedId('');
                            setEditingQueuedText('');
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="kf-icon-btn is-ok"
                        title="Save queued message"
                        aria-label="Save queued message"
                        data-testid={`workforce-queue-save-${item.id}`}
                        disabled={!editingQueuedText.trim()}
                        onClick={() => {
                          const trimmed = editingQueuedText.trim();
                          if (!trimmed) return;
                          onEditQueuedMessage?.(item.id, trimmed);
                          setEditingQueuedId('');
                          setEditingQueuedText('');
                        }}
                      >
                        <Check size={14} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="kf-icon-btn"
                        title="Cancel edit"
                        aria-label="Cancel edit"
                        onClick={() => {
                          setEditingQueuedId('');
                          setEditingQueuedText('');
                        }}
                      >
                        <X size={14} aria-hidden />
                      </button>
                    </div>
                  ) : (
                    <div className="workforce-send-queue-row">
                      <p className="workforce-send-queue-text">{item.text}</p>
                      <div className="workforce-send-queue-actions">
                        <button
                          type="button"
                          className="kf-icon-btn"
                          title="Edit queued message"
                          aria-label="Edit queued message"
                          data-testid={`workforce-queue-edit-${item.id}`}
                          onClick={() => {
                            setEditingQueuedId(item.id);
                            setEditingQueuedText(item.text);
                          }}
                        >
                          <PenLine size={14} aria-hidden />
                        </button>
                        <button
                          type="button"
                          className="kf-icon-btn"
                          title={index === 0 ? 'Already next in queue' : 'Move up in queue'}
                          aria-label="Move up in queue"
                          data-testid={`workforce-queue-up-${item.id}`}
                          disabled={index === 0}
                          onClick={() => onReorderQueuedMessage?.(item.id, 'up')}
                        >
                          <ArrowUp size={14} aria-hidden />
                        </button>
                        <button
                          type="button"
                          className="kf-icon-btn"
                          title={index === waitingQueue.length - 1 ? 'Already last in queue' : 'Move down in queue'}
                          aria-label="Move down in queue"
                          data-testid={`workforce-queue-down-${item.id}`}
                          disabled={index === waitingQueue.length - 1}
                          onClick={() => onReorderQueuedMessage?.(item.id, 'down')}
                        >
                          <ArrowDown size={14} aria-hidden />
                        </button>
                        <button
                          type="button"
                          className="kf-icon-btn is-danger"
                          title="Remove from queue"
                          aria-label="Remove from queue"
                          data-testid={`workforce-queue-remove-${item.id}`}
                          onClick={() => onRemoveQueuedMessage?.(item.id)}
                        >
                          <Trash2 size={14} aria-hidden />
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
        ) : null}
        {pending.length ? (
        <section className="agent-queue" aria-label="Queued instructions" data-testid="workforce-chat-queue">
          <h3>Queue</h3>
          <ol>
            {pending.map((intent, index) => (
              <li key={intent.id}>
                <strong>{index + 1}. {KIND_LABEL[intent.kind] ?? intent.kind}</strong>
                {intent.mode ? <span> · {intent.mode}</span> : null}
                <p>{intent.text}</p>
                <p className="page-sub">{intent.providerReceivedAt ? `Provider received this ${intent.providerReceivedAt}.` : intent.note ?? 'Provider has not received this.'}</p>
                <div className="workforce-templates">
                  <ActionTip title="Load this instruction into the message box.">
                    <button type="button" className="btn" onClick={() => { onCancelEditAssignment?.(); setEditingId(intent.id); onDraft(intent.text); }}>Edit</button>
                  </ActionTip>
                  <ActionTip title={index === 0 ? 'This is already first in the queue.' : 'Move this instruction earlier in the queue.'}>
                    <button type="button" className="btn" disabled={index === 0} onClick={() => onCommand({ action: 'reorderIntent', intentId: intent.id, direction: 'up' })}>Up</button>
                  </ActionTip>
                  <ActionTip title={index === pending.length - 1 ? 'This is already last in the queue.' : 'Move this instruction later in the queue.'}>
                    <button type="button" className="btn" disabled={index === pending.length - 1} onClick={() => onCommand({ action: 'reorderIntent', intentId: intent.id, direction: 'down' })}>Down</button>
                  </ActionTip>
                  <ActionTip title="Remove this instruction. A provider never receives it.">
                    <button type="button" className="btn" onClick={() => onCommand({ action: 'withdrawIntent', intentId: intent.id })}>Withdraw</button>
                  </ActionTip>
                </div>
              </li>
            ))}
          </ol>
        </section>
        ) : null}
        {embedded && openTask ? (
          <p className="page-sub">
            Open assignment: <Link to={`/tasks/${openTask.id}`}>{openTask.title}</Link> · {openTask.assignment?.lifecycle}
          </p>
        ) : null}
        {stopAndAmendOffer ? (
          <div className="agent-queue" role="alert" data-testid="workforce-stop-and-amend-banner">
            <p>{stopAndAmendOffer.message}</p>
            <div className="workforce-templates">
              <button
                type="button"
                className="btn primary"
                data-testid="workforce-stop-and-amend"
                disabled={sending}
                onClick={onStopAndAmend}
              >
                Stop and amend
              </button>
              <button
                type="button"
                className="btn"
                disabled={sending}
                onClick={onDismissStopAndAmend}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}
        </div>
        <form
          className="workforce-composer"
          onSubmit={(event) => {
            event.preventDefault();
            if (isEditing) {
              void submit('follow_up');
              return;
            }
            void sendFromComposer();
          }}
        >
          {/* Stable slot: polls that add or drop the attachment row must not shift the textarea and drop focus. */}
          <div className="workforce-composer-attach-slot" data-testid="workforce-composer-attach-slot">
          {/* Attachments sit above the toolbar row so Attach·Paste·Mic stay next to the text box when the phone keyboard is open. */}
          {!isEditing && conversationId ? (
            <>
              {phoneAttach ? (
                <input
                  id={phoneFileInputId}
                  ref={fileInputRef}
                  type="file"
                  className="phone-file-input"
                  accept="image/jpeg,image/png,image/webp,image/*,.jpg,.jpeg,.png,.webp,.gif,application/pdf,text/*,.json,.md,.txt"
                  multiple
                  data-testid="workforce-attach-file-input"
                  onChange={(event) => {
                    const files = event.target.files;
                    if (files?.length) void stageBrowserFiles(files);
                    event.target.value = '';
                  }}
                />
              ) : null}
              {(dictating || (phoneAttach && attaching)) ? (
                <p className="phone-attach-hint is-live" role="status" data-testid="workforce-attach-hint">
                  {dictating
                    ? (dictationReady
                      ? (dictationInterim ? `Listening… ${dictationInterim}` : (liveHint || phoneDictationStartingHint('listening')))
                      : (liveHint || phoneDictationStartingHint('arming')))
                    : (liveHint || 'Attaching…')}
                </p>
              ) : composerToast ? (
                <p className="phone-attach-hint is-toast" role="status" data-testid="workforce-attach-hint">
                  {composerToast}
                </p>
              ) : null}
              <ChatAttachmentTray
                attachments={attachments}
                summaryLabel={summaryLabel}
                collapsed={trayCollapsed}
                onToggleCollapsed={() => setTrayCollapsed((value) => !value)}
                onAttachFiles={() => void attachFiles()}
                onPasteImage={() => void pasteClipboardImage()}
                actionsExternal
                onRemove={(id) => {
                  void window.mmg.workforce.chatAttachmentsRemove({
                    employeeId,
                    conversationId,
                    attachmentId: id,
                  }).then(applyDraftResult);
                }}
                onPreview={(id) => {
                  void window.mmg.workforce.chatAttachmentsOpenPreview({
                    attachmentId: id,
                    employeeId,
                    conversationId,
                  }).then((result) => {
                    if (!result.ok) flashStatus(String(result.message ?? 'Preview failed.'), 'warning');
                  });
                }}
                suggestion={suggestion}
              />
            </>
          ) : null}
          </div>
          <div className={`workforce-composer-head${phoneLeanComposer && !isEditing ? ' is-lean' : ''}`}>
            {hideIdleAskLabel ? null : (
              <label htmlFor={`composer-${employeeId}`}>{composerLabel}</label>
            )}
            {!isEditing ? (
              phoneLeanComposer ? (
                <div className="workforce-action-row workforce-composer-actions" role="toolbar" aria-label="Message actions">
                  <button
                    className="kf-icon-btn"
                    type="button"
                    title="More message actions"
                    aria-label="More message actions"
                    aria-haspopup="dialog"
                    aria-expanded={composerMoreOpen}
                    data-testid="workforce-composer-more"
                    onClick={() => setComposerMoreOpen(true)}
                  >
                    <MoreHorizontal size={15} aria-hidden />
                  </button>
                </div>
              ) : (
                <div className="workforce-action-row workforce-composer-actions" role="toolbar" aria-label="Message actions">
                  <ActionTip title="Interrupt a session that is working now. If nothing is executing, this is refused. The note stays here until a connected session can take it.">
                    <button className="kf-icon-btn is-accent" type="button" disabled={sending || !draft.trim()} aria-label="Intervene now" onClick={() => void submit('intervene')}>
                      <Zap size={15} aria-hidden />
                    </button>
                  </ActionTip>
                  <ActionTip title="Hold this instruction in the queue. You can edit, reorder, or withdraw it before a provider receives it.">
                    <button className="kf-icon-btn" type="button" disabled={sending || !draft.trim()} aria-label="Queue follow-up" onClick={() => void submit('follow_up')}>
                      <ListPlus size={15} aria-hidden />
                    </button>
                  </ActionTip>
                  <ActionTip title="Create a separate task for this person. A running session is left alone. Nothing is sent to a provider.">
                    <button className="kf-icon-btn" type="button" data-testid="workforce-new-assignment" disabled={sending || !draft.trim()} aria-label="New assignment" onClick={() => void submit('future_assignment')}>
                      <FilePlus2 size={15} aria-hidden />
                    </button>
                  </ActionTip>
                  <ActionTip title={amendTip}>
                    <button className="kf-icon-btn" type="button" disabled={sending || !draft.trim() || !openTask} aria-label="Amend assignment" onClick={() => void submit('amendment')}>
                      <PenLine size={15} aria-hidden />
                    </button>
                  </ActionTip>
                  <ActionTip title="Record that this person cannot do the work in the message. If that capability already exists, this does not open a development proposal.">
                    <button className="kf-icon-btn is-warn" type="button" disabled={sending || !draft.trim()} aria-label="Report limitation" onClick={onReport}>
                      <Flag size={15} aria-hidden />
                    </button>
                  </ActionTip>
                </div>
              )
            ) : (
              <span className="workforce-composer-actions-spacer" aria-hidden />
            )}
            <div className="workforce-composer-head-actions">
              {!isEditing ? (
                <>
                  {/* Phone: native <label> opens the picker; desktop uses pickFiles via attachFiles(). */}
                  {phoneAttach ? (
                    <label
                      htmlFor={conversationId && !attaching ? phoneFileInputId : undefined}
                      className={`kf-icon-btn${(!conversationId || attaching) ? ' is-disabled' : ''}`}
                      title={conversationId ? 'Attach files' : 'Start a thread first, then Attach'}
                      aria-label="Attach files"
                      data-testid="workforce-attach-files"
                      onClick={(event) => {
                        if (!conversationId || attaching) {
                          event.preventDefault();
                          if (!conversationId) {
                            notifyComposerResult('Start or select a thread first, then Attach.', 'warning', 12_000, 5_000);
                          }
                        }
                      }}
                    >
                      <Paperclip size={15} aria-hidden />
                    </label>
                  ) : (
                    <button
                      type="button"
                      className="kf-icon-btn"
                      title={conversationId ? 'Attach files' : 'Start a thread first, then Attach'}
                      aria-label="Attach files"
                      data-testid="workforce-attach-files"
                      disabled={attaching || !conversationId}
                      onClick={() => void attachFiles()}
                    >
                      <Paperclip size={15} aria-hidden />
                    </button>
                  )}
                  <button
                    type="button"
                    className="kf-icon-btn"
                    title={conversationId ? 'Paste screenshot from clipboard' : 'Start a thread first, then Paste'}
                    aria-label="Paste screenshot"
                    data-testid="workforce-attach-paste"
                    disabled={attaching || !conversationId}
                    onClick={() => void pasteClipboardImage()}
                  >
                    <ClipboardPaste size={15} aria-hidden />
                  </button>
                  {dictationSupported ? (
                    <button
                      type="button"
                      className={`kf-icon-btn${dictating && dictationReady ? ' is-listening' : ''}${dictating && !dictationReady ? ' is-warn' : ''}${micDenied ? ' is-warn' : ''}`}
                      title={
                        dictating
                          ? (dictationReady ? 'Stop dictation' : 'Starting microphone — wait before speaking')
                          : micDenied ? 'Dictate (mic blocked — tap settings icon)' : 'Dictate'
                      }
                      aria-label={dictating ? (dictationReady ? 'Stop dictation' : 'Starting dictation') : 'Dictate'}
                      aria-pressed={dictating && dictationReady}
                      aria-busy={dictating && !dictationReady}
                      data-testid="workforce-dictate"
                      onClick={() => toggleDictation()}
                    >
                      {dictating ? <MicOff size={15} aria-hidden /> : <Mic size={15} aria-hidden />}
                    </button>
                  ) : null}
                  {dictationSupported && micDenied && phoneAttach ? (
                    <button
                      type="button"
                      className="kf-icon-btn is-warn"
                      title="Open BCC Phone microphone settings"
                      aria-label="Open microphone settings"
                      data-testid="workforce-dictate-settings"
                      onClick={() => {
                        openPhoneAppSettings();
                        showComposerToast('In App permissions tap Permissions → Microphone → Allow. Missing Microphone? Rebuild/sideload apps/phone-shell APK.', 12_000);
                      }}
                    >
                      <Settings2 size={15} aria-hidden />
                    </button>
                  ) : null}
                </>
              ) : null}
              <label className="workforce-mode" title={MODE_TIP}>
                <span className="workforce-mode-label">Mode</span>
                <select aria-label="Instruction mode" value={mode} onChange={(event) => setMode(event.target.value as 'agent' | 'plan' | 'ask')}>
                  <option value="agent">Agent</option>
                  <option value="plan">Plan</option>
                  <option value="ask">Ask</option>
                </select>
              </label>
            </div>
          </div>
          <div className="workforce-composer-input">
            <SkillSlashPicker
              draft={draft}
              onDraft={(next) => {
                hydratedThreadKeyRef.current = threadKey;
                onDraft(next);
              }}
              employeeId={employeeId}
              markAssignments
            />
            <textarea
              id={`composer-${employeeId}`}
              value={draft}
              rows={2}
              aria-label={hideIdleAskLabel ? `Ask ${employeeTitle}` : undefined}
              placeholder={editingAssignment ? 'Rewrite the pending assignment.' : editingId ? 'Rewrite the queued instruction.' : conversationId ? 'Write a message, type / for skills, drop files, or paste an image.' : 'Write a message, type / for skills, or an instruction to queue.'}
              onChange={(event) => {
                hydratedThreadKeyRef.current = threadKey;
                onDraft(event.target.value);
              }}
              onPaste={(event) => {
                if (!conversationId) return;
                const items = event.clipboardData?.items;
                if (!items) return;
                for (let i = 0; i < items.length; i += 1) {
                  const item = items[i];
                  if (!item || item.kind !== 'file' || !item.type.startsWith('image/')) continue;
                  event.preventDefault();
                  const blob = item.getAsFile();
                  if (!blob) return;
                  const file = blob instanceof File
                    ? blob
                    : new File([blob], `paste.${item.type.split('/')[1] || 'png'}`, { type: item.type });
                  void trackPendingPromise(pendingStagingPromisesRef.current, (async () => {
                    try {
                      const prepared = phoneAttach
                        ? await preparePhoneUpload(file)
                        : { dataUrl: await readFileAsDataUrl(file), name: file.name };
                      await stageDataUrl(prepared.dataUrl, prepared.name);
                      if (phoneAttach) {
                        notifyComposerResult(`Attached ${prepared.name}.`, 'success', 8_000, 5_000);
                      }
                    } catch (error) {
                      const msg = error instanceof Error ? error.message : 'Could not paste that image.';
                      if (phoneAttach) notifyComposerResult(msg, 'warning', 12_000, 8_000);
                      else flashStatus(msg, 'warning');
                    }
                  })());
                  return;
                }
              }}
              onKeyDown={(event) => {
                if (activeSlashSkillQuery(draft) && (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Escape')) {
                  // Let the slash picker list handle navigation when open.
                  const picker = event.currentTarget.parentElement?.querySelector('.skill-slash-picker') as HTMLElement | null;
                  if (picker) {
                    picker.dispatchEvent(new KeyboardEvent('keydown', { key: event.key, bubbles: true }));
                    event.preventDefault();
                    return;
                  }
                }
                if (event.key === 'Enter' && !event.shiftKey) {
                  if (activeSlashSkillQuery(draft)) {
                    const picker = event.currentTarget.parentElement?.querySelector('.skill-slash-picker-row.is-active') as HTMLButtonElement | null;
                    if (picker) {
                      event.preventDefault();
                      picker.click();
                      return;
                    }
                  }
                  event.preventDefault();
                  if (isEditing) void submit('follow_up');
                  else if (canSend && !waitingToSendRef.current && !composerSendingRef.current) {
                    void sendFromComposer();
                  }
                }
              }}
            />
            <div className="workforce-composer-send">
              {isEditing ? (
                <>
                  <ActionTip title={editingAssignment ? 'Leave the assignment unchanged.' : 'Leave the queued instruction unchanged.'}>
                    <button className="btn" type="button" onClick={() => { setEditingId(''); onCancelEditAssignment?.(); onDraft(''); }}>Cancel</button>
                  </ActionTip>
                  <ActionTip title={editingAssignment ? 'Amend this pending assignment in place without creating a new task.' : 'Replace the queued text. The provider has not received it.'}>
                    <button className="btn primary" type="submit" disabled={sending || !draft.trim()}>Save</button>
                  </ActionTip>
                </>
              ) : (
                <ActionTip
                  title={isTurnActive
                    ? 'Queue this message to run automatically as soon as the current turn finishes.'
                    : 'Send this message and any attachments. Dropping files never sends by itself. Cloud providers are not called until an authorised turn runs.'}
                >
                  <button
                    className="btn primary"
                    type="submit"
                    disabled={!canSend || waitingToSend || composerSending}
                    data-testid="workforce-send"
                  >
                    {waitingToSend ? 'Attaching…' : (isTurnActive ? 'Queue' : 'Send')}
                  </button>
                </ActionTip>
              )}
            </div>
          </div>
        </form>
      </div>
      {phoneLeanComposer && composerMoreOpen ? (
        <ModalBackdrop onClose={() => setComposerMoreOpen(false)} ignoreDismissMs={220}>
          <div
            className="phone-sheet workforce-composer-more-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="More message actions"
            data-testid="workforce-composer-more-sheet"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="phone-sheet-head">
              <h2 className="phone-sheet-title">
                <MoreHorizontal size={15} aria-hidden />
                <span>Message actions</span>
              </h2>
              <button
                type="button"
                className="kf-icon-btn"
                title="Close"
                aria-label="Close"
                onClick={() => setComposerMoreOpen(false)}
              >
                <X size={15} aria-hidden />
              </button>
            </header>
            <div className="phone-sheet-body workforce-composer-more-body" role="menu" aria-label="Message actions">
              <button
                type="button"
                role="menuitem"
                className="workforce-composer-more-item is-accent"
                title="Interrupt a session that is working now. If nothing is executing, this is refused. The note stays here until a connected session can take it."
                disabled={sending || !draft.trim()}
                onClick={() => {
                  setComposerMoreOpen(false);
                  void submit('intervene');
                }}
              >
                <Zap size={15} aria-hidden />
                <span>Intervene now</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="workforce-composer-more-item"
                title="Hold this instruction in the queue. You can edit, reorder, or withdraw it before a provider receives it."
                disabled={sending || !draft.trim()}
                onClick={() => {
                  setComposerMoreOpen(false);
                  void submit('follow_up');
                }}
              >
                <ListPlus size={15} aria-hidden />
                <span>Queue follow-up</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="workforce-composer-more-item"
                data-testid="workforce-new-assignment"
                title="Create a separate task for this person. A running session is left alone. Nothing is sent to a provider."
                disabled={sending || !draft.trim()}
                onClick={() => {
                  setComposerMoreOpen(false);
                  void submit('future_assignment');
                }}
              >
                <FilePlus2 size={15} aria-hidden />
                <span>New assignment</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="workforce-composer-more-item"
                title={amendTip}
                disabled={sending || !draft.trim() || !openTask}
                onClick={() => {
                  setComposerMoreOpen(false);
                  void submit('amendment');
                }}
              >
                <PenLine size={15} aria-hidden />
                <span>Amend assignment</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="workforce-composer-more-item is-warn"
                title="Record that this person cannot do the work in the message. If that capability already exists, this does not open a development proposal."
                disabled={sending || !draft.trim()}
                onClick={() => {
                  setComposerMoreOpen(false);
                  onReport();
                }}
              >
                <Flag size={15} aria-hidden />
                <span>Report limitation</span>
              </button>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}
      <ChatAttachmentLightbox
        item={lightboxItem}
        onClose={() => setLightboxItem(null)}
        isPhone={phoneAttach}
        onOpenExternal={phoneAttach ? undefined : handleOpenExternalAttachment}
      />
    </div>
  );
}
