import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, ClipboardList, RefreshCw, RotateCcw, Settings2, ShieldAlert, Users } from 'lucide-react';
import { employeeLabel } from '@mmg/domain/workforce/labels';
import { selectChiefOfStaff } from '@mmg/domain/workforce/chiefOfStaff';
import { workbenchForEmployee } from '@mmg/domain/workforce/workbench';
import { AgentWorkbench } from '../modules/workforce/AgentWorkbench';
import {
  softengOwnerReviewStatus,
  softengQaInProgressStatus,
} from '../modules/workforce/pendingEngineeringReviews';
import { getQaLoopStatus } from '@mmg/domain/workforce/qaAutoApproval';
import {
  presencePillModifier,
  presenceWord,
  resolvePresencePhase,
} from '../modules/workforce/workforceLabels';
import { flashStatus } from '../state/statusBar';
import { PhoneEmployeeSheet } from './PhoneEmployeeSheet';
import { PhoneEmployeePickerSheet } from './PhoneEmployeePickerSheet';
import {
  PhoneAssignmentsSheet,
  collectPhoneAssignments,
  collectPhoneQueuedIntents,
  type QueuedEngineeringJob,
} from './PhoneAssignmentsSheet';
import {
  extractPendingEngineeringReviews,
  PhoneReviewSheet,
  type PhoneReviewTask,
} from './PhoneEngineeringReview';
import { resolveOpenPhoneReview } from './phoneEngineeringReviewPath';
import { abortStalePhoneReads } from './phoneBridge';
import { PhoneTeamOverview } from './PhoneTeamOverview';
import {
  PHONE_CACHE_WORKFORCE,
  writePhoneCache,
} from './phoneCache';
import {
  phoneWorkforceCacheAgeLabel,
  phoneWorkforceDeskFromCache,
} from './phoneChatCachePath';
import {
  phonePresenceBusy,
  phonePresencePollMs,
  phonePresenceStrip,
} from './phoneChatPresence';
import {
  PHONE_CHAT_POLL_MS,
  phoneChatSendFailureMessage,
  shouldClearPendingAfterHomeAccepted,
  shouldPreservePhoneThreadOnSnapshotFailure,
  shouldRemovePhoneChatOutboxAfterSay,
} from './phoneChatReplyPath';
import { draftPromptAfterSendFailure } from '../modules/workforce/composerAfterSend';
import {
  createPerEmployeeQueueDrainer,
  waitingQueuedMessagesForEmployee,
} from '../modules/workforce/employeeChatQueue';
import {
  chatComposerScope,
  chatDraftsAfterDurableClear,
  clearPhoneComposerDraftIfUnchanged,
  composerDraftWriteForEdit,
  readChatComposerDrafts,
  shouldKeepChatDeskWhenSnapshotHasNoStaff,
  writePhoneComposerDraft,
} from './phoneComposerDraft';
import {
  PHONE_OUTBOX_CHANGED_EVENT,
  clearPhoneChatOutboxInFlight,
  enqueuePhoneChatOutbox,
  flushPhoneChatOutbox,
  isPhoneChatOutboxEmployeeInFlight,
  isPhoneChatOutboxInFlight,
  listPhoneChatOutbox,
  markPhoneChatOutboxInFlight,
  newPhoneChatOutboxId,
  removePhoneChatOutbox,
  reorderPhoneChatOutbox,
  updatePhoneChatOutboxText,
  type PhoneChatOutboxItem,
} from './phoneChatOutbox';
import { PHONE_OUTBOX_DELIVERED_EVENT } from './phoneGlobalOutbox';
import {
  looksLikeHomeUnreachable,
  subscribePhoneHomeLink,
} from './phoneHomeLink';
import { emitPhoneWorkforceDeskUpdated } from './phoneApprovalsBadge';
import { PHONE_HOME_RECOVERED_EVENT } from './phoneHomeRestartPopup';
import { resolvePersistedSelection, useModuleMemory } from '../hooks/useModuleMemory';

function presenceTitle(presenceKey: string, note?: string, phaseLabel?: string): string {
  const word = presenceWord(presenceKey, phaseLabel);
  return note ? `${word}. ${note}` : word;
}

type Employee = {
  id: string;
  title?: string;
  name?: string;
  status?: string;
  actorKind?: string;
  positionId?: string;
  preferredProviderId?: string;
  preferredModelId?: string;
  modelSelection?: 'fixed' | 'router';
  standingAuthority?: string[];
};

type Desk = {
  snapshot: {
    units?: Array<{ id: string; title: string; status?: string; sortOrder?: number }>;
    employees: Employee[];
    positions: Array<{ id: string; title?: string; unitId?: string; status?: string }>;
    events: Array<{ id: string; title: string; category: string; at: string; actorEmployeeId?: string; correlationId?: string; detail?: string }>;
    intents?: Array<{ id: string; employeeId: string; kind: string; state: string; sortOrder: number; text: string }>;
    tasks: Array<{
      id: string;
      title: string;
      assignment?: {
        assigneeEmployeeId?: string;
        lifecycle?: string;
        workKind?: string;
        acceptanceCriteria?: string;
        outputRefs?: string[];
        evidence?: Array<{ kind: string; ref: string; note?: string; independent?: boolean }>;
      };
    }>;
    executions: Array<{ employeeId?: string; assignmentTaskId?: string }>;
  };
  engineering?: {
    running?: string[];
    queued?: string[];
    qaReviewing?: string[];
    phases?: Record<string, { phase: string; label: string; qaName?: string }>;
    queuedJobs?: QueuedEngineeringJob[];
    blockedBy?: {
      taskId: string;
      title: string;
      lifecycle: string;
      reason: string;
    };
    branches?: Record<string, string>;
    previews?: string[];
    previewPhoneReady?: string[];
    previewPhone?: Record<string, { ready: boolean; path: string }>;
  };
  workload?: Array<{
    employeeId: string;
    openAssignments: Array<{ id: string; title: string }>;
  }>;
  ctoConversations?: Array<{ id: string; employeeId: string; title: string; origin?: string }>;
  presence?: Array<{
    employeeId: string;
    presence: string;
    title: string;
    note?: string;
    assignmentTaskId?: string;
    /** Active engineering pipeline phase (e.g. coding, checking, qa_reviewing, auto_merging). */
    phase?: string;
    /** Human-readable live phase label for status pills. */
    phaseLabel?: string;
    /** Latest GitHub Copilot session activity line while this person is working. */
    sessionLine?: string;
  }>;
  copilot?: {
    cliOnPath: boolean;
    version?: string;
    authStatus: 'verified' | 'unknown' | 'configured-via-environment';
    authenticated: boolean;
    blockedReason?: string;
    loginCommand: 'copilot login';
  };
  providers?: Array<{ id: string; billing?: string }>;
};

type PhoneConversationMemory = {
  activeEmployeeId: string;
  showOrgView: boolean;
  conversationByEmployee: Record<string, string>;
};

const PHONE_CONVERSATION_MEMORY_DEFAULTS: PhoneConversationMemory = {
  activeEmployeeId: '',
  showOrgView: false,
  conversationByEmployee: {},
};

export function PhoneConversation() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [convMemory, updateConvMemory] = useModuleMemory<PhoneConversationMemory>(
    'phone.conversation',
    PHONE_CONVERSATION_MEMORY_DEFAULTS,
  );
  const [desk, setDesk] = useState<Desk | null>(() => {
    const painted = phoneWorkforceDeskFromCache();
    return painted.desk as Desk | null;
  });
  const [staleAge, setStaleAge] = useState(() => phoneWorkforceDeskFromCache().staleAge);
  const [missing, setMissing] = useState('');
  const draftsRef = useRef<Record<string, string> | null>(null);
  if (draftsRef.current === null) draftsRef.current = readChatComposerDrafts();
  const [draftsByEmployee, setDraftsByEmployee] = useState<Record<string, string>>(
    () => draftsRef.current ?? {},
  );
  /** Optimistic Send clears the box without erasing the durable draft. */
  const keepDurableDraftRef = useRef(false);
  const [sending, setSending] = useState(false);
  const [pendingByEmployee, setPendingByEmployee] = useState<Record<string, string>>({});
  const setPendingFor = useCallback((employeeId: string, text: string) => {
    if (!employeeId) return;
    setPendingByEmployee((prev) => {
      if (!text) {
        if (!(employeeId in prev)) return prev;
        const next = { ...prev };
        delete next[employeeId];
        return next;
      }
      if (prev[employeeId] === text) return prev;
      return { ...prev, [employeeId]: text };
    });
  }, []);
  const [queuedItems, setQueuedItems] = useState<PhoneChatOutboxItem[]>(() => listPhoneChatOutbox());
  const [inFlightByEmployee, setInFlightByEmployee] = useState<Record<string, PhoneChatOutboxItem>>({});
  const phoneDrainerRef = useRef<ReturnType<typeof createPerEmployeeQueueDrainer<PhoneChatOutboxItem>> | null>(null);
  const paramEmp = searchParams.get('employee') ?? '';
  const consumedParamEmpRef = useRef<string | null>(null);
  const pendingParamEmp = consumedParamEmpRef.current !== paramEmp ? paramEmp : '';
  const activeEmployeeId = pendingParamEmp || convMemory.activeEmployeeId;
  const setActiveEmployeeId = useCallback((next: string) => {
    consumedParamEmpRef.current = paramEmp;
    updateConvMemory({ activeEmployeeId: next });
    setSearchParams((prev) => {
      const current = prev.get('employee') ?? '';
      if (current === next) return prev;
      const updated = new URLSearchParams(prev);
      if (next) updated.set('employee', next);
      else updated.delete('employee');
      return updated;
    }, { replace: true });
  }, [paramEmp, updateConvMemory, setSearchParams]);
  const [refreshing, setRefreshing] = useState(false);
  const [reviewTaskId, setReviewTaskId] = useState<string>('');
  const [pinnedReview, setPinnedReview] = useState<PhoneReviewTask | null>(null);
  const [assignmentsOpen, setAssignmentsOpen] = useState(false);
  const [employeePickerOpen, setEmployeePickerOpen] = useState(false);
  const showOrgView = Boolean(convMemory.showOrgView);
  const setShowOrgView = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    updateConvMemory((prev) => ({
      showOrgView: typeof next === 'function' ? next(Boolean(prev.showOrgView)) : next,
    }));
  }, [updateConvMemory]);
  const [editEmployeeId, setEditEmployeeId] = useState<string>('');
  const prevEmployeeIdRef = useRef<string | null>(null);

  const closeReview = () => {
    setReviewTaskId('');
    setPinnedReview(null);
  };

  const hasOpenWorkforceSheet =
    assignmentsOpen || employeePickerOpen || Boolean(editEmployeeId) || Boolean(reviewTaskId);
  const pushedSheetHistoryRef = useRef(false);

  const closeAllWorkforceSheets = useCallback(() => {
    setAssignmentsOpen(false);
    setEmployeePickerOpen(false);
    setEditEmployeeId('');
    setReviewTaskId('');
    setPinnedReview(null);
  }, []);

  // Android Back button (popstate) and Escape fallback so no Phone Workforce sheet can trap the user.
  useEffect(() => {
    if (!hasOpenWorkforceSheet) {
      if (pushedSheetHistoryRef.current) {
        pushedSheetHistoryRef.current = false;
        if (typeof window !== 'undefined' && window.history?.state?.phoneWorkforceSheet) {
          window.history.back();
        }
      }
      return;
    }
    if (!pushedSheetHistoryRef.current && typeof window !== 'undefined' && typeof window.history?.pushState === 'function') {
      window.history.pushState({ phoneWorkforceSheet: true }, '');
      pushedSheetHistoryRef.current = true;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      closeAllWorkforceSheets();
    };
    const onPopState = () => {
      pushedSheetHistoryRef.current = false;
      closeAllWorkforceSheets();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('popstate', onPopState);
    };
  }, [hasOpenWorkforceSheet, closeAllWorkforceSheets]);

  const adoptDesk = (next: Desk) => {
    setDesk(next);
    writePhoneCache(PHONE_CACHE_WORKFORCE, next);
    setStaleAge('');
    // Topbar Approvals Shield refreshes without navigating to Approvals.
    emitPhoneWorkforceDeskUpdated();
  };

  const pendingReviews: PhoneReviewTask[] = extractPendingEngineeringReviews(desk);
  const openReviewDeskLifecycle = (() => {
    const id = reviewTaskId.trim();
    if (!id || !desk) return undefined;
    const task = desk.snapshot?.tasks?.find((item) => item.id === id);
    return task?.assignment?.lifecycle ?? null;
  })();
  const activeReviewTask = resolveOpenPhoneReview({
    reviewTaskId,
    pendingReviews,
    pinned: pinnedReview,
    deskLifecycle: openReviewDeskLifecycle,
  });

  // As soon as the open run is no longer To Approve, drop pin + sheet — do not keep Approve UI.
  useEffect(() => {
    if (!reviewTaskId.trim()) return;
    if (activeReviewTask) return;
    closeReview();
  }, [reviewTaskId, activeReviewTask]);

  const load = async (opts?: { preserveThread?: boolean }) => {
    if (!window.mmg?.workforce?.snapshot) {
      if (shouldPreservePhoneThreadOnSnapshotFailure(Boolean(opts?.preserveThread))) {
        setStaleAge(phoneWorkforceCacheAgeLabel());
        flashStatus('Connect to the home computer first.', 'warning');
        return;
      }
      if (!desk) setMissing('Connect to the home computer first.');
      else setStaleAge(phoneWorkforceCacheAgeLabel());
      return;
    }
    setRefreshing(true);
    try {
      const result = await window.mmg.workforce.snapshot() as { ok?: boolean; message?: string; desk?: Desk };
      if (!result.ok || !result.desk) {
        if (shouldPreservePhoneThreadOnSnapshotFailure(Boolean(opts?.preserveThread))) {
          setStaleAge(phoneWorkforceCacheAgeLabel());
          flashStatus(result.message || 'Could not refresh the thread.', 'warning');
          return;
        }
        if (!desk) setMissing(result.message || 'The home library did not return the workforce.');
        else {
          setStaleAge(phoneWorkforceCacheAgeLabel());
          flashStatus(result.message || 'Could not refresh Workforce — showing last view.', 'warning');
        }
        return;
      }
      const employees = result.desk.snapshot?.employees ?? [];
      const hadStaff = (desk?.snapshot?.employees?.length ?? 0) > 0;
      if (shouldKeepChatDeskWhenSnapshotHasNoStaff(hadStaff, employees.length)) {
        setStaleAge(phoneWorkforceCacheAgeLabel());
        flashStatus('Could not refresh the thread.', 'warning');
        return;
      }
      if (employees.length === 0) {
        adoptDesk(result.desk);
        setMissing('This library has no staffed Workforce employees yet.');
        return;
      }
      setMissing('');
      adoptDesk(result.desk);
    } finally {
      setRefreshing(false);
    }
  };

  // Chat open: fetch immediately (do not wait for the presence poll).
  useEffect(() => {
    void load().catch((error: unknown) => {
      setStaleAge(phoneWorkforceCacheAgeLabel());
      setMissing(error instanceof Error ? error.message : 'The home library could not be reached.');
    });
  }, []);

  // Employee switch: revalidate desk so the thread is not a stale commute paint.
  useEffect(() => {
    const prev = prevEmployeeIdRef.current;
    prevEmployeeIdRef.current = activeEmployeeId;
    if (prev === null) return;
    if (!activeEmployeeId || prev === activeEmployeeId) return;
    void load({ preserveThread: true }).catch(() => undefined);
  }, [activeEmployeeId]);

  // Visibility / pageshow resume: abort any stale pre-sleep read sockets, then revalidate cleanly.
  useEffect(() => {
    let wakeTimer: number | null = null;
    const onResume = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      abortStalePhoneReads(1_500);
      if (wakeTimer !== null) window.clearTimeout(wakeTimer);
      wakeTimer = window.setTimeout(() => {
        wakeTimer = null;
        void load({ preserveThread: true }).catch(() => undefined);
      }, 150);
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('pageshow', onResume);
    return () => {
      if (wakeTimer !== null) window.clearTimeout(wakeTimer);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('pageshow', onResume);
    };
  }, []);

  useEffect(() => {
    if (consumedParamEmpRef.current === paramEmp) return;
    consumedParamEmpRef.current = paramEmp;
    if (paramEmp) updateConvMemory({ activeEmployeeId: paramEmp });
  }, [paramEmp, updateConvMemory]);

  const employees = desk?.snapshot?.employees ?? [];
  const chief = selectChiefOfStaff(employees);
  const resolvedEmployeeId = resolvePersistedSelection({
    queryId: pendingParamEmp,
    persistedId: convMemory.activeEmployeeId,
    items: employees,
    fallback: chief?.id ?? employees[0]?.id ?? '',
  });
  useEffect(() => {
    if (!employees.length || !resolvedEmployeeId) return;
    if (resolvedEmployeeId !== convMemory.activeEmployeeId) {
      updateConvMemory({ activeEmployeeId: resolvedEmployeeId });
    }
  }, [employees.length, resolvedEmployeeId, convMemory.activeEmployeeId, updateConvMemory]);
  const activeEmployee = employees.find((e) => e.id === resolvedEmployeeId) ?? chief ?? employees[0] ?? null;
  const activeDraftKey = activeEmployee?.id ?? activeEmployeeId;
  const pending = activeDraftKey ? (pendingByEmployee[activeDraftKey] ?? '') : '';
  const setPending = useCallback((text: string) => {
    setPendingFor(activeDraftKey, text);
  }, [activeDraftKey, setPendingFor]);
  const draft = activeDraftKey ? (draftsByEmployee[activeDraftKey] ?? '') : '';
  const setDraftForEmployee = useCallback((employeeId: string, next: string | ((current: string) => string)) => {
    if (!employeeId) return;
    const prev = draftsRef.current ?? {};
    const current = prev[employeeId] ?? '';
    const value = typeof next === 'function' ? next(current) : next;
    const decision = composerDraftWriteForEdit(current, value, keepDurableDraftRef.current);
    keepDurableDraftRef.current = decision.keepDurableEmpty;
    if (decision.persist) writePhoneComposerDraft(chatComposerScope(employeeId), value);
    if (current === value) return;
    const map = { ...prev, [employeeId]: value };
    draftsRef.current = map;
    setDraftsByEmployee(map);
  }, []);
  const setDraft = useCallback((next: string | ((current: string) => string)) => {
    setDraftForEmployee(activeDraftKey, next);
  }, [activeDraftKey, setDraftForEmployee]);
  const watchedPresenceRow = desk?.presence?.find((row) => row.employeeId === activeEmployee?.id);
  const watchedPresence = watchedPresenceRow?.presence;
  const watchedPhaseLabel = resolvePresencePhase(watchedPresenceRow, desk?.engineering?.phases).phaseLabel;

  // Phone has no desktop event stream — poll faster while this person is working.
  useEffect(() => {
    if (!activeEmployee) return;
    const busy = phonePresenceBusy(sending, watchedPresence, watchedPhaseLabel);
    const timer = window.setInterval(() => {
      void load().catch(() => undefined);
    }, phonePresencePollMs(busy));
    return () => window.clearInterval(timer);
  }, [activeEmployee?.id, sending, watchedPresence, watchedPhaseLabel]);

  // Home already accepted the instruction (poll / Desktop shows it) — clear Thinking.
  useEffect(() => {
    if (!pending || !desk || !activeEmployee) return;
    const bench = workbenchForEmployee({
      events: desk.snapshot.events,
      intents: desk.snapshot.intents ?? [],
      tasks: desk.snapshot.tasks,
      executions: desk.snapshot.executions,
    }, activeEmployee.id);
    if (shouldClearPendingAfterHomeAccepted(pending, bench?.events ?? [])) {
      setPending('');
    }
  }, [desk, pending, activeEmployee?.id]);

  const applyDurableDraftClear = () => {
    const settled = chatDraftsAfterDurableClear(draftsRef.current ?? {});
    if (settled === (draftsRef.current ?? {})) return;
    draftsRef.current = settled;
    setDraftsByEmployee(settled);
  };

  const flushOutbox = async (employeeId: string) => {
    applyDurableDraftClear();
    if (!employeeId.trim()) return;
    if (!listPhoneChatOutbox().length) return;
    const result = await flushPhoneChatOutbox(async (item) => {
      try {
        const res = await window.mmg.workforce.command({
          action: 'say',
          employeeId: item.employeeId,
          text: item.text,
          clientRequestId: item.id,
          ...(item.conversationId ? { conversationId: item.conversationId } : {}),
          attachmentIds: item.attachmentIds,
          ...(item.mode ? { mode: item.mode } : {}),
        }) as { ok?: boolean; desk?: Desk; message?: string };
        if (res.ok && res.desk) adoptDesk(res.desk);
        if (!shouldRemovePhoneChatOutboxAfterSay(res)) return false;
        clearPhoneComposerDraftIfUnchanged(chatComposerScope(item.employeeId), item.text);
        setDraftsByEmployee((prev) => {
          const current = prev[item.employeeId] ?? '';
          if (current.trim() !== item.text.trim()) {
            draftsRef.current = prev;
            return prev;
          }
          const next = { ...prev, [item.employeeId]: '' };
          draftsRef.current = next;
          return next;
        });
        return true;
      } catch {
        return false;
      }
    });
    setQueuedItems(listPhoneChatOutbox());
    applyDurableDraftClear();
    if (result.sent) {
      flashStatus(result.remaining ? `Sent ${result.sent} queued · ${result.remaining} left.` : `Sent ${result.sent} queued message(s).`, 'success');
      void load({ preserveThread: true }).catch(() => undefined);
    }
  };

  // Must stay before the loading early-return so TTL-skip → snapshot adopt does not
  // change hook order, and home-recover still fires while “Opening Workforce…”.
  const flushEmployeeId = activeEmployee?.id ?? activeEmployeeId;
  useEffect(() => {
    const empId = flushEmployeeId;
    const syncQueue = () => setQueuedItems(listPhoneChatOutbox());
    const unsub = subscribePhoneHomeLink((next) => {
      if (next.status === 'ok') void flushOutbox(empId);
    });
    const onRecovered = () => {
      void flushOutbox(empId);
      void load({ preserveThread: true }).catch(() => undefined);
    };
    const onDelivered = () => {
      syncQueue();
      applyDurableDraftClear();
      void load({ preserveThread: true }).catch(() => undefined);
    };
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void flushOutbox(empId);
    };
    window.addEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
    window.addEventListener(PHONE_OUTBOX_CHANGED_EVENT, syncQueue);
    window.addEventListener(PHONE_OUTBOX_DELIVERED_EVENT, onDelivered);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    syncQueue();
    void flushOutbox(empId);
    return () => {
      unsub();
      window.removeEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
      window.removeEventListener(PHONE_OUTBOX_CHANGED_EVENT, syncQueue);
      window.removeEventListener(PHONE_OUTBOX_DELIVERED_EVENT, onDelivered);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- flush on mount + link/recover/visibility only
  }, [flushEmployeeId]);

  const conversations = activeEmployee
    ? (desk?.ctoConversations ?? []).filter((item) => item.employeeId === activeEmployee.id)
    : [];
  const savedConvId = activeEmployee
    ? convMemory.conversationByEmployee?.[activeEmployee.id] ?? ''
    : '';
  const conversation = conversations.find((item) => item.id === savedConvId)
    ?? conversations.find((item) => item.origin === 'desktop')
    ?? conversations[0];
  useEffect(() => {
    if (!activeEmployee?.id || !conversation?.id) return;
    if (convMemory.conversationByEmployee?.[activeEmployee.id] === conversation.id) return;
    updateConvMemory((prev) => ({
      conversationByEmployee: {
        ...(prev.conversationByEmployee ?? {}),
        [activeEmployee.id]: conversation.id,
      },
    }));
  }, [activeEmployee?.id, conversation?.id, convMemory.conversationByEmployee, updateConvMemory]);

  if (!desk || !activeEmployee) {
    return <p className="page-sub" style={{ padding: 12 }} data-testid="phone-cos-missing">{missing || 'Opening Workforce…'}</p>;
  }

  const position = (desk.snapshot?.positions ?? []).find((item) => item.id === activeEmployee.positionId);
  const bench = workbenchForEmployee({
    events: desk.snapshot.events,
    intents: desk.snapshot.intents ?? [],
    tasks: desk.snapshot.tasks,
    executions: desk.snapshot.executions,
  }, activeEmployee.id);
  const thread = [...(bench?.events ?? [])].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  const activeInFlight = inFlightByEmployee[activeEmployee.id] ?? null;
  const presence = desk.presence?.find((row) => row.employeeId === activeEmployee.id);
  const resolvedPhase = resolvePresencePhase(presence, desk.engineering?.phases);
  const strip = phonePresenceStrip(
    presence ? { ...presence, ...resolvedPhase } : undefined,
    { sending: Boolean(activeInFlight), pending: Boolean(pending) },
  );
  const presenceKey = strip.presenceKey;
  const presenceLabel = presenceWord(presenceKey, strip.phaseLabel);
  const presencePillClass = presencePillModifier(presenceKey, strip.phase);
  const sessionLine = strip.sessionLine;
  const reviewBoardCtx = {
    branches: desk.engineering?.branches,
    running: desk.engineering?.running,
    queued: desk.engineering?.queued,
    qaReviewing: desk.engineering?.qaReviewing,
  };
  const openAwaitingReview = (desk.snapshot.tasks ?? []).find(
    (task) => task.assignment?.assigneeEmployeeId === activeEmployee.id
      && task.assignment?.lifecycle === 'awaiting_review',
  );
  const phoneChatStatus = (() => {
    if (openAwaitingReview && (desk.engineering?.qaReviewing ?? []).includes(openAwaitingReview.id)) {
      const qa = getQaLoopStatus(openAwaitingReview.assignment?.evidence);
      return softengQaInProgressStatus(openAwaitingReview.title, qa?.label);
    }
    if (openAwaitingReview) {
      const claim = softengOwnerReviewStatus(openAwaitingReview, reviewBoardCtx);
      if (claim) return claim;
    }
    // Empty Owner board ⇒ never echo a false “Waiting for your review” claim.
    const note = presence?.note ?? '';
    if (/Waiting for your review/i.test(note) && !openAwaitingReview) {
      return position?.title || 'Workforce';
    }
    if (
      openAwaitingReview
      && /Waiting for your review/i.test(note)
      && !softengOwnerReviewStatus(openAwaitingReview, reviewBoardCtx)
    ) {
      return `Open assignment: “${openAwaitingReview.title}”.`;
    }
    return presenceKey === 'working'
      ? (sessionLine || note || 'Working…')
      : (note || (position?.title || 'Workforce'));
  })();

  const openReview = (taskId: string, task?: PhoneReviewTask) => {
    const next = task ?? pendingReviews.find((item) => item.id === taskId) ?? null;
    if (next) setPinnedReview(next);
    setReviewTaskId(taskId);
  };

  const finishReview = async (nextDesk?: unknown, opts?: { keepOpen?: boolean }) => {
    if (nextDesk) {
      adoptDesk(nextDesk as Desk);
      // Preview / Stop keep the Verify sheet open so Open on this phone stays available.
      if (!opts?.keepOpen) closeReview();
      return;
    }
    if (!opts?.keepOpen) closeReview();
    await load();
  };

  const openAssignmentsCount = collectPhoneAssignments(desk).length;
  const queuedIntentsCount = collectPhoneQueuedIntents(desk).length;
  const assignmentsBadgeCount = openAssignmentsCount + queuedIntentsCount;
  const activePos = desk.snapshot.positions.find((p) => p.id === activeEmployee.positionId);
  const activeEmployeeLabel = employeeLabel(activeEmployee, activePos?.title);
  const activeTeamCount = (desk.presence ?? []).filter((p) => p.presence === 'working' || p.presence === 'awaiting_your_approval' || p.presence === 'awaiting_approval').length;

  const runPhoneCommand = async (cmd: Record<string, unknown>): Promise<boolean> => {
    try {
      const res = await window.mmg.workforce.command(cmd) as { ok?: boolean; desk?: Desk; message?: string };
      if (res?.ok && res.desk) adoptDesk(res.desk);
      if (res?.message) flashStatus(res.message, res.ok ? 'success' : 'warning');
      else if (!res?.ok) flashStatus('Action unavailable on phone.', 'warning');
      return Boolean(res?.ok);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'That action is not available on the phone.', 'warning');
      return false;
    }
  };

  const restoreDraftFromServer = async (
    fallbackText: string,
    targetEmployeeId = activeEmployee.id,
    targetConversationId = conversation?.id,
  ) => {
    if (!targetConversationId) {
      setDraftForEmployee(targetEmployeeId, (current) => (current.trim() ? current : fallbackText));
      return;
    }
    try {
      const result = await window.mmg.workforce.chatAttachmentsGetDraft({
        employeeId: targetEmployeeId,
        conversationId: targetConversationId,
      }) as { ok?: boolean; draft?: { prompt?: string } };
      if (result.ok) {
        // Server empty ⇒ say already clearDraft'd (timeout after success). Keep box empty.
        // Do not fall back to the local pre-send text — that caused sticky composers.
        const nextText = draftPromptAfterSendFailure(result.draft?.prompt);
        setDraftForEmployee(targetEmployeeId, (current) => (current.trim() ? current : nextText));
        return;
      }
    } catch {
      /* fall through */
    }
    // Unknown server state after a transport error: prefer empty over resurrecting a sent message.
    setDraftForEmployee(targetEmployeeId, (current) => (current.trim() ? current : ''));
  };

  const send = async (attachmentIds: string[], mode?: 'agent' | 'plan' | 'ask') => {
    const text = draft.trim();
    if (!text && !attachmentIds.length) return false;
    const messageText = text || '(See attached files.)';
    // Durable in-flight send BEFORE clearing the composer. Screen-off / WebView kill
    // mid-say must not void the owner prompt; reopen flushes with the same clientRequestId.
    const queued = enqueuePhoneChatOutbox({
      id: newPhoneChatOutboxId(),
      employeeId: activeEmployee.id,
      conversationId: conversation?.id,
      text: messageText,
      attachmentIds,
      mode,
    });
    const clientRequestId = queued.id;
    if (!getPhoneDrainer().getInFlight(activeEmployee.id)) {
      setPending(messageText);
    }
    keepDurableDraftRef.current = true;
    setDraft('');
    setQueuedItems(listPhoneChatOutbox());
    void drainPhoneEmployeeQueue(activeEmployee.id, clientRequestId);
    return true;
  };

  const getPhoneDrainer = () => {
    if (!phoneDrainerRef.current) {
      phoneDrainerRef.current = createPerEmployeeQueueDrainer<PhoneChatOutboxItem>({
        listForEmployee: (employeeId) => listPhoneChatOutbox(employeeId),
        remove: (id) => {
          removePhoneChatOutbox(id);
          setQueuedItems(listPhoneChatOutbox());
        },
        onInFlightChange: (employeeId, item) => {
          setInFlightByEmployee((prev) => {
            if (!item) {
              if (!(employeeId in prev)) return prev;
              const next = { ...prev };
              delete next[employeeId];
              return next;
            }
            return { ...prev, [employeeId]: item };
          });
        },
        dispatch: async (item) => {
          if (isPhoneChatOutboxEmployeeInFlight(item.employeeId) || isPhoneChatOutboxInFlight(item.id)) {
            // Reconnect / global outbox flush is already dispatching for this employee.
            return 'pause';
          }
          markPhoneChatOutboxInFlight(item.id);
          setSending(true);
          setPendingFor(item.employeeId, item.text);
          // Converse persists the instruction before the live GitHub Copilot turn finishes.
          // Phone has no desktop broadcast — poll so the bubble appears while Cosner works
          // (and so a queued turn behind another Cosner session is still visible).
          const refreshThread = () => {
            // Keep the optimistic You / Thinking bubbles if a poll fails mid-turn.
            void load({ preserveThread: true }).catch(() => undefined);
          };
          refreshThread();
          const poll = window.setInterval(refreshThread, PHONE_CHAT_POLL_MS);
          // NEVER delete the durable outbox item on transport/timeout/unreachable errors.
          // Home deduplicates permanently by clientRequestId, so keeping it queued guarantees
          // zero lost prompts and zero duplicates even if the phone locks immediately after Send.
          const handleUnreachable = async () => {
            setQueuedItems(listPhoneChatOutbox());
            flashStatus('Saved locally — will deliver automatically when home responds.', 'info', 5_000);
            return 'pause' as const;
          };
          try {
            const result = await window.mmg.workforce.command({
              action: 'say',
              employeeId: item.employeeId,
              text: item.text,
              clientRequestId: item.id,
              ...(item.conversationId ? { conversationId: item.conversationId } : {}),
              attachmentIds: item.attachmentIds,
              ...(item.mode ? { mode: item.mode } : {}),
            }) as { ok?: boolean; message?: string; desk?: Desk };
            if (result.ok && result.desk) adoptDesk(result.desk);
            else if (result.ok) await load({ preserveThread: true });
            if (!result.ok) {
              if (looksLikeHomeUnreachable(String(result.message ?? ''))) {
                return await handleUnreachable();
              }
              if (!shouldRemovePhoneChatOutboxAfterSay(result)) {
                // Incomplete Cosner turn — keep durable row so Softeng fences can still land.
                setQueuedItems(listPhoneChatOutbox());
                flashStatus(result.message ?? 'Saved locally — waiting for Cosner to finish.', 'info', 5_000);
                return 'pause';
              }
              removePhoneChatOutbox(item.id);
              setQueuedItems(listPhoneChatOutbox());
              flashStatus(result.message ?? 'The message was not sent.', 'warning');
              if (listPhoneChatOutbox(item.employeeId).length === 0) {
                await restoreDraftFromServer(item.text, item.employeeId, item.conversationId);
              }
              return 'drop';
            }
            if (!shouldRemovePhoneChatOutboxAfterSay(result)) {
              setQueuedItems(listPhoneChatOutbox());
              flashStatus(result.message ?? 'Sent — waiting for Cosner to finish Softeng handoff.', 'info', 5_000);
              return 'pause';
            }
            removePhoneChatOutbox(item.id);
            setQueuedItems(listPhoneChatOutbox());
            clearPhoneComposerDraftIfUnchanged(chatComposerScope(item.employeeId), item.text);
            flashStatus(result.message ?? 'Sent.', 'success');
            return 'delivered';
          } catch (error) {
            const msg = phoneChatSendFailureMessage(error);
            if (looksLikeHomeUnreachable(msg) || /abort|timeout|network|fetch|offline|reach/i.test(msg)) {
              return await handleUnreachable();
            }
            // Keep durable outbox row for idempotent retry rather than risking a lost prompt.
            setQueuedItems(listPhoneChatOutbox());
            flashStatus('Saved locally — will retry delivery automatically.', 'info', 5_000);
            return 'pause';
          } finally {
            window.clearInterval(poll);
            clearPhoneChatOutboxInFlight(item.id);
            setPendingFor(item.employeeId, '');
            setQueuedItems(listPhoneChatOutbox());
            void load({ preserveThread: true }).catch(() => undefined);
          }
        },
      });
    }
    return phoneDrainerRef.current;
  };

  const drainPhoneEmployeeQueue = async (employeeId: string, _requestId?: string) => {
    try {
      await getPhoneDrainer().drain(employeeId);
    } finally {
      setPendingFor(employeeId, '');
      if (!getPhoneDrainer().hasActiveDrain()) {
        setSending(false);
      }
    }
  };

  const waitingQueuedItems = waitingQueuedMessagesForEmployee(queuedItems, activeEmployee.id, activeInFlight?.id);

  return (
    <div className="phone-chat-wrap" data-testid="phone-conversation">
      <div className="phone-chat-bar">
        <button
          type="button"
          className="phone-input phone-chat-select phone-emp-trigger"
          aria-label="Choose Workforce employee"
          aria-haspopup="dialog"
          aria-expanded={employeePickerOpen}
          data-testid="phone-employee-picker-trigger"
          onClick={() => setEmployeePickerOpen(true)}
        >
          <span className="phone-emp-trigger-label">{activeEmployeeLabel}</span>
          <ChevronDown size={14} className="phone-emp-trigger-chevron" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`kf-icon-btn phone-badge-btn${showOrgView ? ' is-accent' : activeTeamCount > 0 ? ' is-ok' : ''}`}
          title={showOrgView ? 'Back to chat' : 'Organization & team status'}
          aria-label="Organization & team status"
          onClick={() => setShowOrgView((prev) => !prev)}
        >
          <Users size={15} />
          {activeTeamCount > 0 ? <span className="phone-mini-badge">{activeTeamCount}</span> : null}
        </button>
        <button
          type="button"
          className={`kf-icon-btn phone-badge-btn${assignmentsOpen ? ' is-accent' : assignmentsBadgeCount > 0 ? ' is-warn' : ''}`}
          title={assignmentsBadgeCount > 0
            ? `${openAssignmentsCount} open assignment(s)${queuedIntentsCount > 0 ? ` · ${queuedIntentsCount} queued follow-up(s)` : ''} — reorder, edit, complete, or discard`
            : 'Open assignments'}
          aria-label="Open assignments"
          onClick={() => setAssignmentsOpen(true)}
        >
          <ClipboardList size={15} />
          {assignmentsBadgeCount > 0 ? <span className="phone-mini-badge">{assignmentsBadgeCount}</span> : null}
        </button>
        <button
          type="button"
          className="kf-icon-btn"
          title="Employee settings — provider, GitHub Copilot model, status, assign work"
          aria-label="Employee settings"
          onClick={() => setEditEmployeeId(activeEmployee.id)}
        >
          <Settings2 size={15} />
        </button>
        <button
          type="button"
          className="kf-icon-btn"
          title="Fresh context — start a clean AI session while keeping message history above"
          aria-label="Fresh context"
          data-testid="phone-fresh-context"
          disabled={sending}
          onClick={() => void runPhoneCommand({ action: 'resetContext', employeeId: activeEmployee.id })}
        >
          <RotateCcw size={15} />
        </button>
        <button type="button" className="kf-icon-btn" title="Refresh thread" aria-label="Refresh thread" onClick={() => void load()}>
          <RefreshCw size={14} className={refreshing ? 'spin' : undefined} />
        </button>
      </div>

      {staleAge ? (
        <p className="phone-chat-stale" role="status" data-testid="phone-chat-cache-age">
          {staleAge} · refreshing…
        </p>
      ) : null}
      {missing ? <p className="phone-chat-stale" role="status">{missing}</p> : null}

      <PhoneEmployeePickerSheet
        open={employeePickerOpen}
        desk={desk}
        activeEmployeeId={activeEmployee.id}
        onSelect={(id) => {
          setActiveEmployeeId(id);
          setSearchParams({ employee: id }, { replace: true });
        }}
        onClose={() => setEmployeePickerOpen(false)}
      />

      <PhoneAssignmentsSheet
        open={assignmentsOpen}
        desk={desk}
        activeEmployeeId={activeEmployee.id}
        activeEmployeeLabel={activeEmployeeLabel}
        onClose={() => setAssignmentsOpen(false)}
        onCommand={runPhoneCommand}
        onOpenReview={(taskId) => openReview(taskId)}
      />

      <PhoneEmployeeSheet
        open={Boolean(editEmployeeId)}
        employee={employees.find((e) => e.id === editEmployeeId) ?? null}
        positionTitle={(desk.snapshot.positions ?? []).find((p) => p.id === (employees.find((e) => e.id === editEmployeeId)?.positionId))?.title}
        providers={desk.providers ?? []}
        onClose={() => setEditEmployeeId('')}
        onSaved={async () => { await load(); }}
      />

      {showOrgView ? (
        <>
          <PhoneTeamOverview
            desk={desk}
            activeEmployeeId={activeEmployee.id}
            pendingReviews={pendingReviews}
            totalQueued={assignmentsBadgeCount}
            onSelectEmployee={(id) => {
            setActiveEmployeeId(id);
              setSearchParams({ employee: id }, { replace: true });
              setShowOrgView(false);
            }}
            onOpenReview={(taskId) => openReview(taskId)}
            onOpenQueue={() => setAssignmentsOpen(true)}
            onEditEmployee={(id) => setEditEmployeeId(id)}
          />
          {activeReviewTask ? (
            <PhoneReviewSheet
              task={activeReviewTask}
              onClose={closeReview}
              onDone={finishReview}
            />
          ) : null}
        </>
      ) : (
        <>
          <div
            className={`phone-chat-presence${strip.isWorking ? ' is-working' : ''}${strip.phase ? ` is-phase-${strip.phase}` : ''}`}
            data-testid="phone-presence"
            aria-live="polite"
          >
            <span
              className={`workforce-presence-tag${presencePillClass ? ` ${presencePillClass}` : ''}`}
              title={presenceTitle(presenceKey, phoneChatStatus, strip.phaseLabel)}
              data-testid="phone-presence-pill"
            >
              {presenceLabel}
            </span>
            <button
              type="button"
              className="phone-model-pill"
              onClick={() => setEditEmployeeId(activeEmployee.id)}
              title="Tap to change provider or model for this employee"
              style={{ cursor: 'pointer' }}
            >
              {activeEmployee.modelSelection === 'router'
                ? (activeEmployee.preferredModelId ? `Model Router · ${activeEmployee.preferredModelId}` : 'Model Router')
                : activeEmployee.preferredProviderId === 'copilot'
                  ? (activeEmployee.preferredModelId || 'GitHub Copilot · auto')
                  : (activeEmployee.preferredModelId || activeEmployee.preferredProviderId || 'Default model')}
            </button>
            <span className={`phone-session-line${sessionLine ? '' : ' is-muted'}`} title={strip.displayLine}>
              {strip.displayLine}
            </span>
          </div>

          {desk.engineering?.blockedBy ? (
            <div className="queue-blocker-banner" data-testid="phone-presence-blocker-banner" role="status">
              <ShieldAlert size={14} aria-hidden="true" />
              <span className="queue-blocker-reason">{desk.engineering.blockedBy.reason}</span>
              <button
                type="button"
                className="kf-icon-btn is-warn"
                title={`Open Verify for ${desk.engineering.blockedBy.title}`}
                aria-label={`Open Verify for ${desk.engineering.blockedBy.title}`}
                onClick={() => openReview(desk.engineering!.blockedBy!.taskId)}
              >
                <ShieldAlert size={13} aria-hidden="true" />
              </button>
            </div>
          ) : null}

          {pendingReviews.length > 0 ? (
            <div className="phone-verify-banner" data-testid="phone-verify-banner" role="region" aria-label="Waiting for your verification">
              <div className="phone-verify-banner-head">
                <ShieldAlert size={14} aria-hidden="true" />
                <span>Verify ({pendingReviews.length}) — blocking continuation</span>
              </div>
              <div className="phone-verify-banner-list">
                {pendingReviews.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="phone-verify-chip"
                    onClick={() => openReview(item.id, item)}
                  >
                    <span className="phone-verify-chip-title">{item.title}</span>
                    <span className={`kf-badge ${item.lifecycle === 'failed' ? 'is-danger' : 'is-warn'}`}>
                      {item.lifecycle === 'failed' ? 'Failed' : 'Verify'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {activeReviewTask ? (
            <PhoneReviewSheet
              task={activeReviewTask}
              onClose={closeReview}
              onDone={finishReview}
            />
          ) : null}

          {!activeInFlight && queuedItems.filter((item) => item.employeeId === activeEmployee.id).length > 0 ? (
            <div className="queue-blocker-banner" data-testid="phone-chat-queued-banner" role="status">
              <span>
                {queuedItems.filter((item) => item.employeeId === activeEmployee.id).length} queued prompt(s) saved locally — delivering automatically…
              </span>
            </div>
          ) : null}

          <div className="phone-chat-body">
            <AgentWorkbench
              variant="embedded"
              employeeTitle={employeeLabel(activeEmployee, position?.title)}
              employeeId={activeEmployee.id}
              conversationId={conversation?.id}
              modelId={activeEmployee.preferredModelId}
              modelSelection={activeEmployee.modelSelection}
              events={thread}
              intents={bench?.intents ?? []}
              peers={(desk.presence ?? [])
                .filter((row) => row.presence === 'working' && row.employeeId !== activeEmployee.id)
                .map((row) => ({ id: row.employeeId, title: row.title, presence: row.presence }))}
              copilot={desk.copilot}
              sending={false}
              thinking={Boolean(activeInFlight)}
              pendingMessage={activeInFlight?.text}
              queuedMessages={waitingQueuedItems}
              onEditQueuedMessage={(id, nextText) => {
                updatePhoneChatOutboxText(id, nextText, getPhoneDrainer().getInFlightIds());
                setQueuedItems(listPhoneChatOutbox());
              }}
              onReorderQueuedMessage={(id, direction) => {
                reorderPhoneChatOutbox(id, direction, getPhoneDrainer().getInFlightIds());
                setQueuedItems(listPhoneChatOutbox());
              }}
              onRemoveQueuedMessage={(id) => {
                if (getPhoneDrainer().isInFlight(id) || isPhoneChatOutboxInFlight(id)) return;
                removePhoneChatOutbox(id);
                setQueuedItems(listPhoneChatOutbox());
              }}
              currentStatus={phoneChatStatus}
              draft={draft}
              onDraft={setDraft}
              onSend={send}
              onReport={() => flashStatus('Report a limitation from the home computer.', 'warning')}
              onSelectPeer={(id) => {
            setActiveEmployeeId(id);
              }}
              onCommand={runPhoneCommand}
            />
          </div>
        </>
      )}
    </div>
  );
}
