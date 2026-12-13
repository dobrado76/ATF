import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CircleHelp, Loader2, Search } from 'lucide-react';
import { ModalBackdrop } from './ModalBackdrop';
import { PasdGuidanceLayer, type PasdHighlightTarget } from './PasdGuidanceLayer';
import { hasMmg } from '../mmg/api';
import { startPasdRealtimeSession, type PasdRealtimeHandle } from './pasdRealtimeClient';

type HelpMode = 'text' | 'visual' | 'live';

type ChatTurn = {
  role: 'user' | 'assistant' | 'system';
  text: string;
  epistemicHint?: string;
  citations?: Array<{ filename?: string; quote?: string }>;
};

type StatusDto = {
  ok?: boolean;
  indexedReady?: boolean;
  stale?: boolean;
  hasApiKey?: boolean;
  documentVersionHint?: string;
  documentPath?: string | null;
  configuredModel?: string;
  honesty?: string;
  liveProviders?: Array<{ providerId: string; readiness: string; notes: string }>;
  privileges?: {
    canReportIssue?: boolean;
    canEscalateOrg?: boolean;
    canProposeImprovement?: boolean;
    reasons?: string[];
    honesty?: string;
  } | null;
};

export function PasdSupportOverlay({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const location = useLocation();
  const [mode, setMode] = useState<HelpMode>('text');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<StatusDto | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [offlineHits, setOfflineHits] = useState<Array<{ heading: string; excerpt: string }>>([]);
  const [appVersion, setAppVersion] = useState<string | undefined>();
  const [imageUrl, setImageUrl] = useState<string | undefined>();
  const [highlights, setHighlights] = useState<PasdHighlightTarget[]>([]);
  const [liveNote, setLiveNote] = useState('');
  const [sharingConsent, setSharingConsent] = useState(false);
  const [micConsent, setMicConsent] = useState(false);
  const [docked, setDocked] = useState(false);
  const [realtimeActive, setRealtimeActive] = useState(false);
  const [escalationDraft, setEscalationDraft] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const realtimeRef = useRef<PasdRealtimeHandle | null>(null);
  const assistantBufRef = useRef('');

  useEffect(() => {
    if (!open || !hasMmg()) return;
    void window.mmg.pasdSupport.status().then((row) => setStatus(row as StatusDto)).catch(() => undefined);
    void window.mmg.app.getInfo().then((info) => setAppVersion(info.version)).catch(() => undefined);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [open, turns, offlineHits]);

  useEffect(() => () => {
    realtimeRef.current?.stop();
    realtimeRef.current = null;
  }, []);

  if (!open) return null;

  const baseContext = {
    appVersion,
    route: location.pathname,
    moduleId: location.pathname.split('/').filter(Boolean)[0] ?? 'dashboard',
    helpMode: mode,
  };

  const applyGuidance = async (answer: string) => {
    const got = await window.mmg.pasdSupport.resolveGuidance({ answer });
    if ((got as { ok?: boolean }).ok === false) return;
    const steps = Array.isArray((got as { steps?: unknown }).steps)
      ? (got as { steps: Array<{ targetId?: string; target?: { id: string; label: string; selector?: string }; resolved?: boolean }> }).steps
      : [];
    const next: PasdHighlightTarget[] = [];
    for (const step of steps) {
      if (step.target?.id) {
        next.push({ id: step.target.id, label: step.target.label, selector: step.target.selector });
      } else if (step.targetId && step.resolved) {
        next.push({ id: step.targetId, label: step.targetId });
      }
    }
    if (next.length) setHighlights(next);
  };

  const captureThisWindow = async (): Promise<string | undefined> => {
    if (!hasMmg() || !window.mmg.pasdSupport.captureWindow) return undefined;
    const got = await window.mmg.pasdSupport.captureWindow();
    if ((got as { ok?: boolean }).ok === false) {
      setTurns((prev) => [
        ...prev,
        { role: 'system', text: String((got as { message?: string }).message ?? 'Capture failed.') },
      ]);
      return undefined;
    }
    const url = typeof (got as { imageUrl?: string }).imageUrl === 'string'
      ? (got as { imageUrl: string }).imageUrl
      : undefined;
    if (url) setImageUrl(url);
    return url;
  };

  const ask = async (question: string, helpWithScreen = false) => {
    const q = question.trim();
    if (!q || busy) return;
    if (realtimeActive && realtimeRef.current) {
      setDraft('');
      setTurns((prev) => [...prev, { role: 'user', text: q }]);
      realtimeRef.current.sendText(q);
      return;
    }
    setBusy(true);
    setDraft('');
    setOfflineHits([]);
    setTurns((prev) => [...prev, { role: 'user', text: q }]);
    try {
      let visualImage = mode === 'visual' ? imageUrl : undefined;
      if (helpWithScreen || (mode === 'visual' && !visualImage)) {
        visualImage = (await captureThisWindow()) ?? visualImage;
      }
      if (hasMmg()) {
        await window.mmg.pasdSupport.uiContext({
          route: location.pathname,
          appVersion,
          tab: helpWithScreen ? 'current-screen' : undefined,
        }).catch(() => undefined);
      }
      const context = {
        ...baseContext,
        ...(helpWithScreen ? { tab: 'current-screen' } : {}),
      };
      const got = mode === 'live'
        ? await window.mmg.pasdSupport.consult({ question: q, context })
        : await window.mmg.pasdSupport.ask({
          question: q,
          context,
          imageUrl: mode === 'visual' ? visualImage : undefined,
        });
      if ((got as { ok?: boolean }).ok === false) {
        setTurns((prev) => [
          ...prev,
          { role: 'system', text: String((got as { message?: string }).message ?? 'Support ask failed.') },
        ]);
        return;
      }
      const answer = String((got as { answer?: string }).answer ?? '');
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: answer,
          epistemicHint: typeof (got as { epistemicHint?: string }).epistemicHint === 'string'
            ? (got as { epistemicHint: string }).epistemicHint
            : undefined,
          citations: Array.isArray((got as { citations?: unknown }).citations)
            ? (got as { citations: Array<{ filename?: string; quote?: string }> }).citations
            : undefined,
        },
      ]);
      await applyGuidance(answer);
      if (mode === 'live' && hasMmg()) {
        await window.mmg.pasdSupport.liveAction({
          type: 'append_transcript',
          turn: { role: 'user', text: q, source: 'typed' },
        });
        await window.mmg.pasdSupport.liveAction({
          type: 'append_transcript',
          turn: { role: 'assistant', text: answer, source: 'mock' },
        });
      }
      void window.mmg.pasdSupport.status().then((row) => setStatus(row as StatusDto)).catch(() => undefined);
    } catch (error) {
      setTurns((prev) => [
        ...prev,
        { role: 'system', text: error instanceof Error ? error.message : 'Support ask failed.' },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const syncDocs = async (force = false) => {
    setBusy(true);
    try {
      const got = await window.mmg.pasdSupport.sync({ force });
      setTurns((prev) => [
        ...prev,
        {
          role: 'system',
          text: (got as { ok?: boolean }).ok === false
            ? String((got as { message?: string }).message ?? 'Sync failed.')
            : (got as { uploaded?: boolean }).uploaded
              ? 'PASD documentation uploaded and indexed (BYOK File Search).'
              : 'PASD unchanged — reused existing vector store.',
        },
      ]);
      setStatus((await window.mmg.pasdSupport.status()) as StatusDto);
    } finally {
      setBusy(false);
    }
  };

  const searchOffline = async () => {
    const q = draft.trim() || 'getting started';
    setBusy(true);
    try {
      const got = await window.mmg.pasdSupport.searchOffline(q);
      if ((got as { ok?: boolean }).ok === false) {
        setTurns((prev) => [...prev, { role: 'system', text: String((got as { message?: string }).message) }]);
        return;
      }
      const hits = Array.isArray((got as { hits?: unknown }).hits)
        ? (got as { hits: Array<{ heading: string; excerpt: string }> }).hits
        : [];
      setOfflineHits(hits);
      if (!hits.length) setTurns((prev) => [...prev, { role: 'system', text: 'No offline PASD sections matched.' }]);
    } finally {
      setBusy(false);
    }
  };

  const startMockLive = async () => {
    setBusy(true);
    try {
      if (!sharingConsent) {
        setLiveNote('Confirm that screen/context may be sent to your configured OpenAI account (BYOK) before Live Help.');
        setBusy(false);
        return;
      }
      const got = await window.mmg.pasdSupport.startLive({ providerId: 'mock', appVersion });
      if ((got as { ok?: boolean }).ok === false) {
        setLiveNote(String((got as { message?: string }).message ?? 'Live start failed'));
        return;
      }
      await window.mmg.pasdSupport.liveAction({ type: 'consent_sharing' });
      await window.mmg.pasdSupport.liveAction({ type: 'start_sharing', captureSource: 'screenshot' });
      setMode('live');
      setRealtimeActive(false);
      setLiveNote('Mock Live active — typed questions use the same PASD File Search consult. Prefer Start OpenAI Realtime for voice.');
    } finally {
      setBusy(false);
    }
  };

  const startRealtimeLive = async () => {
    setBusy(true);
    try {
      if (!sharingConsent || !micConsent) {
        setLiveNote('Confirm sharing and microphone consent before OpenAI Realtime Live.');
        return;
      }
      if (!status?.hasApiKey) {
        setLiveNote('Configure an OpenAI API key (BYOK) in Settings → AI providers first.');
        return;
      }
      const started = await window.mmg.pasdSupport.startLive({ providerId: 'openai_realtime', appVersion });
      if ((started as { ok?: boolean }).ok === false) {
        setLiveNote(String((started as { message?: string }).message ?? 'Live start failed'));
        return;
      }
      await window.mmg.pasdSupport.liveAction({ type: 'consent_sharing' });
      await window.mmg.pasdSupport.liveAction({ type: 'consent_mic' });
      await window.mmg.pasdSupport.liveAction({ type: 'start_sharing', captureSource: 'mcc_window' });
      await window.mmg.pasdSupport.liveAction({ type: 'unmute_mic' });

      const offer = await window.mmg.pasdSupport.createRealtimeOffer();
      if ((offer as { ok?: boolean }).ok === false) {
        setLiveNote(String((offer as { message?: string }).message ?? 'Realtime offer failed'));
        await window.mmg.pasdSupport.liveAction({ type: 'end' });
        return;
      }
      const clientSecret = String((offer as { clientSecret?: string }).clientSecret ?? '');
      const model = String((offer as { model?: string }).model ?? 'gpt-4o-realtime-preview');
      if (!clientSecret) {
        setLiveNote('No Realtime client secret returned.');
        return;
      }

      realtimeRef.current?.stop();
      assistantBufRef.current = '';
      const handle = await startPasdRealtimeSession(
        { clientSecret, model },
        {
          onTranscript: (role, text) => {
            if (role === 'user') {
              setTurns((prev) => [...prev, { role: 'user', text }]);
              return;
            }
            assistantBufRef.current += text;
            const snapshot = assistantBufRef.current;
            setTurns((prev) => {
              const last = prev[prev.length - 1];
              if (last?.role === 'assistant' && last.text.startsWith(snapshot.slice(0, Math.min(12, snapshot.length)))) {
                return [...prev.slice(0, -1), { ...last, text: snapshot }];
              }
              return [...prev, { role: 'assistant', text: snapshot }];
            });
          },
          onStatus: (message) => setLiveNote(message),
          onError: (message) => setTurns((prev) => [...prev, { role: 'system', text: message }]),
          onHighlightIds: (ids) => {
            if (!ids.length) return;
            void (async () => {
              const steps: PasdHighlightTarget[] = [];
              for (const id of ids) {
                const got = await window.mmg.pasdSupport.resolveGuidance({ targetId: id });
                const target = (got as { target?: { id: string; label: string; selector?: string } }).target;
                if (target?.id) steps.push({ id: target.id, label: target.label, selector: target.selector });
                else steps.push({ id, label: id });
              }
              setHighlights(steps);
              setDocked(true);
            })();
          },
          consultPasd: async (question) => {
            const got = await window.mmg.pasdSupport.consult({
              question,
              context: { ...baseContext, helpMode: 'live' },
            });
            if ((got as { ok?: boolean }).ok === false) {
              return String((got as { message?: string }).message ?? 'PASD consult failed.');
            }
            const answer = String((got as { answer?: string }).answer ?? '');
            await applyGuidance(answer);
            setDocked(true);
            return answer;
          },
        },
      );
      realtimeRef.current = handle;
      setRealtimeActive(true);
      setMode('live');
      setLiveNote('OpenAI Realtime Live active — speak or type. PASD File Search grounds answers. Gemini Live still planned.');

      const frame = await captureThisWindow();
      if (frame) handle.sendFrameDataUrl(frame);
    } catch (error) {
      setLiveNote(error instanceof Error ? error.message : 'Realtime Live failed to start.');
      realtimeRef.current?.stop();
      realtimeRef.current = null;
      setRealtimeActive(false);
    } finally {
      setBusy(false);
    }
  };

  const endLive = async () => {
    realtimeRef.current?.stop();
    realtimeRef.current = null;
    setRealtimeActive(false);
    await window.mmg.pasdSupport.liveAction({ type: 'stop_sharing' });
    await window.mmg.pasdSupport.liveAction({ type: 'end' });
    setLiveNote('Live session ended. Capture and mic stopped.');
    setDocked(false);
    setMode('text');
  };

  return (
    <>
      <PasdGuidanceLayer targets={highlights} onDismiss={() => setHighlights([])} />
      <ModalBackdrop onClose={onClose} className="palette-backdrop" allowBackdropDismiss={!busy && !realtimeActive}>
        <div
          className={`modal-dialog pasd-support-dialog${docked ? ' pasd-support-dialog-docked' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="pasd-support-title"
          onClick={(e) => e.stopPropagation()}
          data-testid="pasd-support-overlay"
        >
          <div className="modal-header">
            <h2 id="pasd-support-title">
              <CircleHelp size={18} strokeWidth={1.75} aria-hidden style={{ marginRight: 8, verticalAlign: -3 }} />
              MCC Support Assistant
            </h2>
            <div className="toolbar" style={{ marginBottom: 0, gap: 6 }}>
              {highlights.length ? (
                <button type="button" className="btn" onClick={() => setDocked((v) => !v)}>
                  {docked ? 'Expand help' : 'Peek behind'}
                </button>
              ) : null}
              <button
                type="button"
                className="btn icon"
                onClick={() => {
                  if (realtimeActive) void endLive();
                  onClose();
                }}
                aria-label="Close support"
              >
                ×
              </button>
            </div>
          </div>

          <div className="pasd-support-modes" role="tablist" aria-label="Help mode">
            {(['text', 'visual', 'live'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                className={`btn${mode === m ? ' primary' : ''}`}
                onClick={() => setMode(m)}
              >
                {m === 'text' ? 'Text Help' : m === 'visual' ? 'Visual Help' : 'Live Help'}
              </button>
            ))}
          </div>

          <div className="pasd-support-meta page-sub">
            {status?.documentVersionHint ? <>PASD {status.documentVersionHint} · </> : null}
            {status?.indexedReady ? 'Indexed' : status?.stale ? 'Index stale' : 'Not indexed'}
            {status?.hasApiKey === false ? ' · Configure OpenAI API key (BYOK)' : null}
            {' · '}
            Screen: {location.pathname}
          </div>

          {mode === 'visual' ? (
            <div className="pasd-support-visual">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') setImageUrl(reader.result);
                  };
                  reader.readAsDataURL(file);
                }}
              />
              <button
                type="button"
                className="btn primary"
                disabled={busy}
                onClick={() => {
                  void (async () => {
                    setBusy(true);
                    try {
                      const url = await captureThisWindow();
                      if (url) {
                        setTurns((prev) => [...prev, { role: 'system', text: 'Captured this MCC window for Visual Help.' }]);
                      }
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
              >
                Capture this window
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => fileRef.current?.click()}>
                Attach file…
              </button>
              {imageUrl ? <span className="page-sub">Image ready — PASD File Search remains authoritative.</span> : (
                <span className="page-sub">Capture or attach an image for Visual Help.</span>
              )}
            </div>
          ) : null}

          {mode === 'live' ? (
            <div className="pasd-support-live">
              <label className="pasd-support-consent">
                <input
                  type="checkbox"
                  checked={sharingConsent}
                  onChange={(e) => setSharingConsent(e.target.checked)}
                />
                I consent to sending help context / window frames to my configured OpenAI account (BYOK). No publisher key is embedded.
              </label>
              <label className="pasd-support-consent">
                <input
                  type="checkbox"
                  checked={micConsent}
                  onChange={(e) => setMicConsent(e.target.checked)}
                />
                I consent to microphone capture for OpenAI Realtime (BYOK). Audio is not retained by MCC.
              </label>
              <div className="pasd-support-toolbar">
                <button type="button" className="btn primary" disabled={busy || realtimeActive} onClick={() => void startRealtimeLive()}>
                  Start OpenAI Realtime
                </button>
                <button type="button" className="btn" disabled={busy || realtimeActive} onClick={() => void startMockLive()}>
                  Start mock Live
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy || !realtimeActive}
                  onClick={() => {
                    void (async () => {
                      const frame = await captureThisWindow();
                      if (frame && realtimeRef.current) {
                        realtimeRef.current.sendFrameDataUrl(frame);
                        setLiveNote('Sent a fresh MCC window frame to Realtime.');
                      }
                    })();
                  }}
                >
                  Send window frame
                </button>
                <button type="button" className="btn" disabled={busy} onClick={() => void endLive()}>
                  End Live
                </button>
              </div>
              <p className="page-sub">
                {liveNote || 'OpenAI Realtime uses your key for voice + optional frames; every how-to still goes through PASD File Search. Gemini Live remains planned.'}
              </p>
              {status?.liveProviders?.length ? (
                <ul className="pasd-support-providers">
                  {status.liveProviders.map((p) => (
                    <li key={p.providerId}>
                      <strong>{p.providerId}</strong> — {p.readiness}: {p.notes}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <div className="pasd-support-toolbar">
            <button type="button" className="btn" disabled={busy || !hasMmg()} onClick={() => void syncDocs(false)}>
              Sync PASD
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy || !hasMmg()}
              onClick={() => void ask('Help with this screen — what can I do here?', true)}
            >
              Help with this screen
            </button>
            <button type="button" className="btn" disabled={busy || !hasMmg()} onClick={() => void searchOffline()}>
              <Search size={14} strokeWidth={1.75} aria-hidden /> Offline search
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => { setTurns([]); setHighlights([]); }}>
              Clear
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy || !hasMmg() || status?.privileges?.canReportIssue === false}
              onClick={() => {
                const summary = escalationDraft.trim() || draft.trim() || 'Feedback from PASD Help';
                void (async () => {
                  setBusy(true);
                  try {
                    const got = await window.mmg.pasdSupport.reportIssue({
                      summary,
                      conversationExcerpt: turns.map((t) => `${t.role}: ${t.text}`).join('\n').slice(0, 3500),
                      route: location.pathname,
                      appVersion,
                      originalQuestion: turns.find((t) => t.role === 'user')?.text,
                    });
                    setTurns((prev) => [
                      ...prev,
                      {
                        role: 'system',
                        text: (got as { ok?: boolean }).ok === false
                          ? String((got as { message?: string }).message ?? 'Report failed')
                          : `Feedback queued (${String((got as { item?: { id?: string } }).item?.id ?? 'saved')}). Ordinary feedback does not command an organisational agent.`,
                      },
                    ]);
                    setEscalationDraft('');
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            >
              Report issue
            </button>
            {status?.privileges?.canEscalateOrg ? (
              <button
                type="button"
                className="btn primary"
                disabled={busy || !hasMmg()}
                onClick={() => {
                  const summary = escalationDraft.trim() || draft.trim();
                  if (!summary) {
                    setTurns((prev) => [...prev, { role: 'system', text: 'Describe the improvement or defect before escalating.' }]);
                    return;
                  }
                  void (async () => {
                    setBusy(true);
                    try {
                      const got = await window.mmg.pasdSupport.escalate({
                        summary,
                        proposedImprovement: summary,
                        conversationExcerpt: turns.map((t) => `${t.role}: ${t.text}`).join('\n').slice(0, 3500),
                        route: location.pathname,
                        appVersion,
                        originalQuestion: turns.find((t) => t.role === 'user')?.text,
                        epistemicStatus: turns.filter((t) => t.role === 'assistant').at(-1)?.epistemicHint,
                        documentationGap: true,
                      });
                      if ((got as { ok?: boolean }).ok === false) {
                        setTurns((prev) => [...prev, { role: 'system', text: String((got as { message?: string }).message ?? 'Escalation denied') }]);
                        return;
                      }
                      const item = (got as { item?: { id?: string; assignedEmployeeId?: string; recipient?: { employeeName?: string; resolution?: string; honesty?: string } } }).item;
                      setTurns((prev) => [
                        ...prev,
                        {
                          role: 'system',
                          text: item?.recipient?.resolution === 'role'
                            ? `Escalated ${item.id} to organisational recipient ${item.recipient.employeeName ?? item.assignedEmployeeId} (role-resolved — not a hardcoded Cosner).`
                            : `Escalated ${item?.id ?? ''} to administrator review queue — no matching escalation role in this library.`,
                        },
                      ]);
                      setEscalationDraft('');
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
              >
                Escalate to org agent
              </button>
            ) : (
              <span className="page-sub" title={status?.privileges?.reasons?.join(' ') ?? ''}>
                Org escalation unavailable for this instance/actor
              </span>
            )}
          </div>
          <input
            className="pasd-support-escalation-draft"
            value={escalationDraft}
            onChange={(e) => setEscalationDraft(e.target.value)}
            placeholder="Optional: describe feedback or improvement for Report / Escalate…"
            aria-label="Escalation or feedback summary"
          />

          <div className="pasd-support-thread" ref={listRef}>
            {turns.length === 0 && offlineHits.length === 0 ? (
              <p className="page-sub">
                Text, Visual (window capture), and Live (OpenAI Realtime or mock) share one PASD File Search index — not a second knowledge base.
              </p>
            ) : null}
            {turns.map((turn, index) => (
              <div key={`${turn.role}-${index}`} className={`pasd-support-turn pasd-support-turn-${turn.role}`}>
                {turn.epistemicHint ? <div className="pasd-support-epist">{turn.epistemicHint}</div> : null}
                <pre className="pasd-support-text">{turn.text}</pre>
                {turn.citations?.length ? (
                  <ul className="pasd-support-cites">
                    {turn.citations.slice(0, 6).map((cite, i) => (
                      <li key={i}>{cite.filename ?? 'PASD'}{cite.quote ? `: ${cite.quote.slice(0, 160)}` : ''}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
            {offlineHits.map((hit, index) => (
              <div key={`off-${index}`} className="pasd-support-turn pasd-support-turn-system">
                <strong>{hit.heading}</strong>
                <pre className="pasd-support-text">{hit.excerpt}</pre>
              </div>
            ))}
            {busy ? (
              <div className="pasd-support-busy" role="status">
                <Loader2 size={16} className="spin" aria-hidden /> Working…
              </div>
            ) : null}
          </div>

          <form
            className="pasd-support-compose"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(draft);
            }}
          >
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={3}
              placeholder={
                realtimeActive
                  ? 'Type while Realtime listens — or just speak…'
                  : mode === 'live'
                    ? 'Type for mock Live / PASD consult…'
                    : 'Ask about MCC…'
              }
              disabled={busy && !realtimeActive}
              aria-label="Support question"
            />
            <button type="submit" className="btn primary" disabled={(busy && !realtimeActive) || !draft.trim()}>
              Ask
            </button>
          </form>
          {status?.honesty ? <p className="page-sub pasd-support-honesty">{status.honesty}</p> : null}
        </div>
      </ModalBackdrop>
    </>
  );
}
