import { useEffect, useRef, useState, type CSSProperties, type DragEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Check, Compass, Eye, FileText, Globe, Keyboard, Mic, MicOff, Paperclip, PenLine, Plus, Send, SlidersHorizontal, Square, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import {
  JARVIS_CAPS_LOCK_GATE_MODE_OPTIONS,
  JARVIS_VOICE_OPTIONS,
  JARVIS_VOICE_PRESETS,
  applyJarvisVoicePreset,
  detectJarvisVoicePreset,
  type JarvisCapsLockGateMode,
  type JarvisRealtimeModel,
  type JarvisVoicePresetId,
  type JarvisVoiceSettings,
} from '@mmg/domain/jarvis/voice';
import { ChatMarkdown } from '../../components/ChatMarkdown';
import { flashStatus } from '../../state/statusBar';
import { SkillSlashPicker } from '../skills/SkillSlashPicker';
import { activeSlashSkillQuery } from '@mmg/domain/workforce/workbench';
import {
  decodeJarvisChatModelValue,
  encodeJarvisChatModelValue,
  formatJarvisChatModelOptionLabel,
  formatJarvisRealtimeOptionLabel,
} from './jarvisModelCatalog';
import {
  JARVIS_FILE_INPUT_ACCEPT,
  JARVIS_MAX_ATTACHMENTS,
  extractFilesFromClipboardData,
  formatAttachmentSize,
  prepareJarvisAttachmentsFromFiles,
  type JarvisPendingAttachment,
} from './jarvisAttachments';
import { awaitPendingPromises, trackPendingPromise } from '../../lib/pendingPromiseSet';
import { useJarvisGlobal } from './JarvisGlobalContext';
import { JarvisMessageAttachments } from './JarvisMessageAttachments';
import { JarvisVoiceControls } from './JarvisVoiceControls';
import { JarvisPersonaModal } from './JarvisPersonaModal';
import {
  JarvisWebBrowserPane,
  clampJarvisBrowserWidth,
  readPersistedJarvisBrowserWidth,
  writePersistedJarvisBrowserWidth,
} from './JarvisWebBrowserPane';

function isTextInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/**
 * Owner dialog with AgentWorkbench-like composer.
 * Session is principalId=owner — not a hired employee.
 * Consumes root-level JarvisGlobalProvider so navigating away from /jarvis
 * never disposes the voice controller or interrupts speaking/listening.
 */
export function JarvisPage() {
  const navigate = useNavigate();
  const {
    threads,
    threadId,
    messages,
    sending,
    streamText,
    toolActivity,
    statusLine,
    modelLabel,
    jarvisConnectionId,
    jarvisModel,
    jarvisDefaultModel,
    jarvisModelOptions,
    jarvisConnections,
    jarvisRealtimeModels,
    setJarvisModel,
    selectJarvisChatModel,
    voice,
    voiceSnap,
    isVoiceActive,
    previewSpeaking,
    playbackError,
    setPlaybackError,
    systemVoices,
    personas,
    activePersonaId,
    pendingSnapshot,
    captureScreenSnapshot,
    clearScreenSnapshot,
    refresh,
    createThread,
    renameThread,
    deleteThread,
    switchPersona,
    updatePersonaState,
    sendText,
    cancelTurn,
    patchVoice,
    selectInteractionMode,
    previewVoice,
    primaryClick,
    cancelCapture,
    interrupt,
    toggleLiveMicMute,
    stopAll,
    browserOpen,
    browserUrl,
    openBrowserUrl,
    toggleBrowser,
    closeBrowser,
  } = useJarvisGlobal();

  const [draft, setDraft] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<JarvisPendingAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const pendingAttachmentPrepPromisesRef = useRef<Set<Promise<unknown>>>(new Set());
  const [waitingToSend, setWaitingToSend] = useState(false);
  const waitingToSendRef = useRef(false);
  const [dragOver, setDragOver] = useState(false);
  const dragDepthRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [personaModalOpen, setPersonaModalOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const threadRef = useRef<HTMLDivElement>(null);
  const layoutRef = useRef<HTMLDivElement>(null);
  const [browserWidth, setBrowserWidth] = useState<number>(() => readPersistedJarvisBrowserWidth());
  const [resizingBrowser, setResizingBrowser] = useState(false);

  const startBrowserResize = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = browserWidth;
    const containerWidth = layoutRef.current?.getBoundingClientRect().width ?? 0;
    setResizingBrowser(true);

    const onMove = (moveEvent: MouseEvent) => {
      const delta = startX - moveEvent.clientX;
      const next = clampJarvisBrowserWidth(startWidth + delta, containerWidth);
      setBrowserWidth(next);
    };
    const onUp = (upEvent: MouseEvent) => {
      const delta = startX - upEvent.clientX;
      const finalWidth = clampJarvisBrowserWidth(startWidth + delta, containerWidth);
      setBrowserWidth(finalWidth);
      writePersistedJarvisBrowserWidth(finalWidth);
      setResizingBrowser(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const pendingAttachmentsRef = useRef(pendingAttachments);
  pendingAttachmentsRef.current = pendingAttachments;
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const voiceSnapRef = useRef(voiceSnap);
  voiceSnapRef.current = voiceSnap;
  const threadIdRef = useRef(threadId);
  threadIdRef.current = threadId;

  const addAttachmentFiles = (
    files: FileList | readonly File[] | null | undefined,
    source: 'picker' | 'paste' | 'drop',
  ) => trackPendingPromise(
    pendingAttachmentPrepPromisesRef.current,
    (async () => {
      const result = await prepareJarvisAttachmentsFromFiles(
        files,
        pendingAttachmentsRef.current.length,
      );
      if (result.attachments.length > 0) {
        setPendingAttachments((prev) => [...prev, ...result.attachments]);
        setAttachmentError(result.errors[0] ?? null);
        if (source === 'paste') {
          const label =
            result.attachments.length === 1
              ? result.attachments[0]!.name
              : `${result.attachments.length} files`;
          flashStatus(`Attached ${label} from clipboard.`, 'info');
        } else if (source === 'drop') {
          const label =
            result.attachments.length === 1
              ? result.attachments[0]!.name
              : `${result.attachments.length} files`;
          flashStatus(`Attached ${label}.`, 'info');
        }
      } else if (result.errors.length > 0) {
        setAttachmentError(result.errors[0]!);
      }
    })(),
  );

  const removeAttachment = (id: string) => {
    setPendingAttachments((prev) => prev.filter((item) => item.id !== id));
    setAttachmentError(null);
  };

  const onDragEnter = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragOver(true);
  };

  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const onDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragOver(false);
  };

  const onDrop = (event: DragEvent<HTMLElement>) => {
    dragDepthRef.current = 0;
    setDragOver(false);
    if (!event.dataTransfer?.files?.length) return;
    event.preventDefault();
    if (!threadIdRef.current || sending) return;
    void addAttachmentFiles(event.dataTransfer.files, 'drop');
  };

  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, streamText, toolActivity, sending]);

  // Keyboard shortcuts when Jarvis page is focused outside text inputs: Space (talk) + Escape (stop)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!threadIdRef.current) return;

      if (event.key === 'Escape') {
        const snap = voiceSnapRef.current;
        if (snap.phase !== 'idle' || snap.handsFreeActive || snap.liveConnected) {
          event.preventDefault();
          stopAll();
        }
        return;
      }

      if (event.code !== 'Space' || event.repeat || isTextInputTarget(event.target)) return;
      if (event.target instanceof HTMLButtonElement) return;

      event.preventDefault();
      primaryClick();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [primaryClick, stopAll]);

  const canSend = Boolean(draft.trim() || pendingAttachments.length > 0 || pendingSnapshot);

  const send = async () => {
    if (sending || waitingToSendRef.current) return;
    if (pendingAttachmentPrepPromisesRef.current.size > 0) {
      waitingToSendRef.current = true;
      setWaitingToSend(true);
      try {
        await awaitPendingPromises(pendingAttachmentPrepPromisesRef.current);
      } finally {
        waitingToSendRef.current = false;
        setWaitingToSend(false);
      }
    }
    const text = draft;
    const attachments = pendingAttachmentsRef.current;
    if (!text.trim() && attachments.length === 0 && !pendingSnapshot) return;
    setDraft('');
    setPendingAttachments([]);
    setAttachmentError(null);
    await sendText(text, attachments.length > 0 ? { attachments } : undefined);
  };

  const isLiveMode = voice.interactionMode === 'live';
  const activePreset = detectJarvisVoicePreset(voice);
  const handsFreePresets = JARVIS_VOICE_PRESETS.filter((preset) => preset.id !== 'openai-live');
  const usingOpenAiVoice = voice.duplex === 'full' || voice.ttsProvider !== 'browser';
  const voiceActive = isVoiceActive;
  const speaking = previewSpeaking || voiceSnap.phase === 'speaking';

  return (
    <div className="kf-root jarvis-page" data-testid="jarvis-page">
      <div className="jarvis-voice-bar" data-testid="jarvis-voice-settings">
        <JarvisVoiceControls
          snapshot={voiceSnap}
          disabled={!threadId}
          disabledReason={!threadId ? statusLine || 'Loading Jarvis thread…' : null}
          externalError={playbackError}
          onSelectMode={(nextMode) => {
            setPlaybackError(null);
            selectInteractionMode(nextMode);
          }}
          onPrimaryClick={() => {
            setPlaybackError(null);
            primaryClick();
          }}
          onCancel={() => {
            setPlaybackError(null);
            cancelCapture();
          }}
          onInterrupt={() => {
            setPlaybackError(null);
            interrupt();
          }}
          onToggleLiveMicMute={toggleLiveMicMute}
        />

        <div className="jarvis-voice-settings-row">
          <div className="jarvis-persona-bar" data-testid="jarvis-persona-bar">
            <select
              className="jarvis-voice-select"
              aria-label="Active Jarvis persona"
              title="Active Jarvis persona (applies to both Hands-Free and Live)"
              value={activePersonaId}
              disabled={!threadId || personas.length === 0}
              onChange={(event) => void switchPersona(event.target.value)}
            >
              {personas.length === 0 ? (
                <option value={activePersonaId}>Default Jarvis</option>
              ) : (
                personas.map((persona) => (
                  <option key={persona.id} value={persona.id}>
                    {persona.name}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              className="kf-icon-btn"
              title="Manage Jarvis personas & system prompt"
              aria-label="Manage Jarvis personas & system prompt"
              disabled={!threadId}
              onClick={() => setPersonaModalOpen(true)}
            >
              <SlidersHorizontal size={15} />
            </button>
          </div>

          {isLiveMode ? (
            <select
              className="jarvis-voice-select"
              title="Live realtime model"
              aria-label="Live realtime model"
              value={voice.realtimeModel}
              onChange={(event) =>
                patchVoice({ realtimeModel: event.target.value as JarvisRealtimeModel })
              }
            >
              {jarvisRealtimeModels.map((item) => (
                <option key={item.id} value={item.id} title={item.hint}>
                  {formatJarvisRealtimeOptionLabel(item, { available: item.available })}
                </option>
              ))}
            </select>
          ) : (
            <>
              <select
                className="jarvis-voice-select"
                title="Jarvis chat & Hands-Free model"
                aria-label="Jarvis chat model"
                value={
                  jarvisConnections.length > 0
                    ? encodeJarvisChatModelValue(jarvisConnectionId, jarvisModel || jarvisDefaultModel)
                    : jarvisModel
                }
                onChange={(event) => {
                  if (jarvisConnections.length > 0) {
                    const { connectionId, model } = decodeJarvisChatModelValue(event.target.value);
                    selectJarvisChatModel(connectionId, model);
                  } else {
                    setJarvisModel(event.target.value);
                  }
                }}
              >
                {jarvisConnections.length > 0 ? (
                  jarvisConnections.map((conn) => (
                    <optgroup
                      key={conn.id}
                      label={`${conn.name} (${conn.isLocal ? 'Local · Free' : conn.providerLabel}${conn.hasKey ? '' : ' · no key'})`}
                    >
                      {conn.models.map((id) => (
                        <option
                          key={`${conn.id}::${id}`}
                          value={encodeJarvisChatModelValue(conn.id, id)}
                        >
                          {formatJarvisChatModelOptionLabel(id, {
                            isLocal: conn.isLocal,
                            isDefault: id === conn.defaultModel,
                          })}
                        </option>
                      ))}
                    </optgroup>
                  ))
                ) : (
                  <>
                    <option value="">
                      {jarvisDefaultModel
                        ? formatJarvisChatModelOptionLabel(jarvisDefaultModel, { isDefault: true })
                        : modelLabel || 'Default model'}
                    </option>
                    {jarvisModelOptions
                      .filter((id) => id && id !== jarvisDefaultModel)
                      .map((id) => (
                        <option key={id} value={id}>
                          {formatJarvisChatModelOptionLabel(id)}
                        </option>
                      ))}
                  </>
                )}
              </select>
              <select
                className="jarvis-voice-select"
                title="Hands-Free voice provider"
                aria-label="Voice preset"
                value={activePreset === 'offline-os' ? 'offline-os' : 'openai-full'}
                onChange={(event) => {
                  const presetId = event.target.value as JarvisVoicePresetId;
                  const next = applyJarvisVoicePreset(voiceRef.current, presetId);
                  patchVoice(next);
                }}
              >
                {handsFreePresets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </>
          )}
          {!isLiveMode ? (
            usingOpenAiVoice ? (
              <select
                className="jarvis-voice-select jarvis-voice-select-voice"
                title="Voice (OpenAI)"
                aria-label="Jarvis voice"
                value={voice.voice}
                onChange={(event) =>
                  patchVoice({ voice: event.target.value as JarvisVoiceSettings['voice'] })
                }
              >
                {JARVIS_VOICE_OPTIONS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label} — {item.gender}, {item.vibe}
                  </option>
                ))}
              </select>
            ) : (
              <select
                className="jarvis-voice-select jarvis-voice-select-voice"
                title="OS Voice (Offline)"
                aria-label="OS voice"
                value={voice.browserVoiceName}
                onChange={(event) => patchVoice({ browserVoiceName: event.target.value })}
              >
                <option value="">System default</option>
                {systemVoices.map((item) => (
                  <option key={`${item.name}-${item.lang}`} value={item.name}>
                    {item.name} ({item.lang})
                  </option>
                ))}
              </select>
            )
          ) : null}
          {!isLiveMode ? (
            <label className="jarvis-voice-speak" title="Speak Jarvis replies">
              <input
                type="checkbox"
                checked={voice.autoSpeak}
                aria-label="Speak replies"
                onChange={(event) => patchVoice({ autoSpeak: event.target.checked })}
              />
              <span>Speak replies</span>
            </label>
          ) : null}
          <button
            type="button"
            className={`kf-icon-btn${voice.autoScreenCapture !== false ? ' is-accent' : ''}`}
            title={
              voice.autoScreenCapture !== false
                ? 'Auto-capture screen when referenced — on'
                : 'Auto-capture screen when referenced — off'
            }
            aria-label="Auto-capture screen when referenced"
            aria-pressed={voice.autoScreenCapture !== false}
            data-testid="jarvis-auto-screen-capture-toggle"
            onClick={() => patchVoice({ autoScreenCapture: voice.autoScreenCapture === false })}
          >
            <Eye size={16} />
          </button>
          <button
            type="button"
            className={`kf-icon-btn${voice.autoNavigate !== false ? ' is-accent' : ''}`}
            title={
              voice.autoNavigate !== false
                ? 'Auto-switch BCC views for Jarvis — on'
                : 'Auto-switch BCC views for Jarvis — off'
            }
            aria-label="Auto-switch BCC views for Jarvis"
            aria-pressed={voice.autoNavigate !== false}
            data-testid="jarvis-auto-navigate-toggle"
            onClick={() => patchVoice({ autoNavigate: voice.autoNavigate === false })}
          >
            <Compass size={16} />
          </button>
          <button
            type="button"
            className={`kf-icon-btn${voice.pauseWhileCapsLock !== false ? ' is-accent' : ''}`}
            title={
              voice.pauseWhileCapsLock !== false
                ? 'Pause Jarvis on Caps Lock / WhisperFlow — on'
                : 'Pause Jarvis on Caps Lock / WhisperFlow — off'
            }
            aria-label="Pause Jarvis on Caps Lock for WhisperFlow"
            aria-pressed={voice.pauseWhileCapsLock !== false}
            data-testid="jarvis-caps-lock-pause-toggle"
            onClick={() => patchVoice({ pauseWhileCapsLock: voice.pauseWhileCapsLock === false })}
          >
            <Keyboard size={16} />
          </button>
          {voice.pauseWhileCapsLock !== false ? (
            <select
              className="jarvis-voice-select jarvis-voice-select-caps-gate"
              aria-label="Caps Lock / WhisperFlow gate mode"
              title="When Caps Lock pauses Jarvis for WhisperFlow"
              data-testid="jarvis-caps-lock-gate-mode"
              value={voice.capsLockGateMode ?? 'hold_or_toggle'}
              onChange={(event) =>
                patchVoice({
                  capsLockGateMode: event.target.value as JarvisCapsLockGateMode,
                })
              }
            >
              {JARVIS_CAPS_LOCK_GATE_MODE_OPTIONS.map((item) => (
                <option key={item.id} value={item.id} title={item.hint}>
                  {item.label}
                </option>
              ))}
            </select>
          ) : null}
          <button
            type="button"
            className={`kf-icon-btn${browserOpen ? ' is-accent' : ''}`}
            title={browserOpen ? 'Hide web browser pane' : 'Open web browser pane'}
            aria-label="Toggle Jarvis web browser pane"
            aria-pressed={browserOpen}
            data-testid="jarvis-browser-toggle"
            onClick={toggleBrowser}
          >
            <Globe size={16} />
          </button>
          <button
            type="button"
            className="kf-icon-btn"
            title="Preview the selected voice"
            aria-label="Preview voice"
            onClick={previewVoice}
          >
            <Volume2 size={16} />
          </button>
          {speaking ? (
            <button
              type="button"
              className="kf-icon-btn is-danger"
              title="Stop speaking"
              aria-label="Stop speaking"
              onClick={stopAll}
            >
              <VolumeX size={16} />
            </button>
          ) : null}
        </div>
      </div>

      <div
        ref={layoutRef}
        className={`jarvis-layout${browserOpen ? ' has-browser' : ''}${resizingBrowser ? ' is-resizing' : ''}`}
        style={
          browserOpen
            ? ({ '--jarvis-browser-width': `${browserWidth}px` } as CSSProperties)
            : undefined
        }
      >
        <aside className="jarvis-rail" aria-label="Jarvis conversations">
          <div className="jarvis-rail-head">
            <span className="jarvis-rail-title">
              Conversations <span className="jarvis-rail-count">{threads.length}</span>
            </span>
            <button
              type="button"
              className="kf-icon-btn"
              title="New conversation"
              aria-label="New conversation"
              onClick={() => void createThread()}
            >
              <Plus size={15} />
            </button>
          </div>
          <ul className="jarvis-thread-list">
            {threads.map((thread) => {
              const isRenaming = renamingId === thread.id;
              return (
                <li
                  key={thread.id}
                  className={`jarvis-thread-item${thread.id === threadId ? ' is-active' : ''}`}
                >
                  {isRenaming ? (
                    <form
                      className="jarvis-thread-rename"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const next = renameDraft.trim();
                        setRenamingId(null);
                        if (next && next !== thread.title) {
                          void renameThread(thread.id, next);
                        }
                      }}
                    >
                      <input
                        className="jarvis-thread-rename-input"
                        type="text"
                        value={renameDraft}
                        autoFocus
                        aria-label="Rename conversation"
                        onChange={(event) => setRenameDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            setRenamingId(null);
                          }
                        }}
                      />
                      <button
                        type="submit"
                        className="kf-icon-btn is-ok"
                        title="Save name"
                        aria-label="Save conversation name"
                      >
                        <Check size={12} />
                      </button>
                      <button
                        type="button"
                        className="kf-icon-btn"
                        title="Cancel rename"
                        aria-label="Cancel rename"
                        onClick={() => setRenamingId(null)}
                      >
                        <X size={12} />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="jarvis-thread-select"
                        title={thread.title}
                        onClick={() => void refresh(thread.id)}
                      >
                        <span className="jarvis-thread-label">{thread.title}</span>
                      </button>
                      <div className="jarvis-thread-actions">
                        <button
                          type="button"
                          className="kf-icon-btn"
                          title="Rename conversation"
                          aria-label={`Rename ${thread.title}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            setRenamingId(thread.id);
                            setRenameDraft(thread.title);
                          }}
                        >
                          <PenLine size={12} />
                        </button>
                        <button
                          type="button"
                          className="kf-icon-btn is-danger"
                          title="Delete conversation"
                          aria-label={`Delete ${thread.title}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            if (!window.confirm(`Delete conversation “${thread.title}”?`)) return;
                            void deleteThread(thread.id);
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className="btn ghost jarvis-rail-footer-btn"
            title="Open Workforce staff desk"
            onClick={() => navigate('/workforce')}
          >
            Workforce staff →
          </button>
        </aside>

        <section
          className={`agent-workbench jarvis-workbench${dragOver ? ' is-file-drag' : ''}`}
          onDragEnter={onDragEnter}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        >
          {dragOver ? (
            <div className="workforce-drop-overlay" role="status">
              <strong>Drop files to attach</strong>
              <span>Images and text/code files are attached to your next Jarvis message.</span>
            </div>
          ) : null}
          <div className="agent-workbench-main">
            <div className="agent-thread" ref={threadRef}>
              <div className="workforce-log">
                {messages.length === 0 && !sending ? (
                  <p className="muted">
                    Ask for Board, Tasks, or Calendar lookups, Attention summary, Mission Control, Documents,
                    news folio, or wiki search. In Agent mode you can also create/update calendar events or
                    hand work to Cosner (never Softeng/staff directly). Nothing publishes from here.
                  </p>
                ) : null}
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`workforce-bubble ${msg.role === 'user' ? 'is-you' : 'is-them'}`}
                  >
                    <strong>{msg.role === 'user' ? 'You' : 'Jarvis'}</strong>
                    {msg.role === 'assistant' ? (
                      <ChatMarkdown text={msg.content} onOpenLink={(url) => void openBrowserUrl(url)} />
                    ) : (
                      <>
                        <p>{msg.content}</p>
                        {msg.attachments && msg.attachments.length > 0 ? (
                          <JarvisMessageAttachments
                            messageId={msg.id}
                            attachments={msg.attachments}
                          />
                        ) : null}
                      </>
                    )}
                  </div>
                ))}
                {(sending || voiceActive) && (streamText || toolActivity) ? (
                  <div className="workforce-bubble is-them is-streaming">
                    <strong>Jarvis</strong>
                    {toolActivity ? (
                      <p className="muted" role="status" aria-live="polite">
                        {toolActivity}
                      </p>
                    ) : null}
                    {streamText ? (
                      <ChatMarkdown text={streamText} onOpenLink={(url) => void openBrowserUrl(url)} />
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="workforce-composer jarvis-composer">
              {pendingSnapshot ? (
                <div className="jarvis-snapshot-chip" data-testid="jarvis-snapshot-chip">
                  <img
                    src={pendingSnapshot.dataUrl}
                    alt={`Snapshot of ${pendingSnapshot.screenLabel}`}
                    className="jarvis-snapshot-thumb"
                  />
                  <span className="jarvis-snapshot-label">
                    Screen snapshot attached ({pendingSnapshot.screenLabel})
                  </span>
                  <button
                    type="button"
                    className="kf-icon-btn"
                    title="Remove attached snapshot"
                    aria-label="Remove attached snapshot"
                    onClick={clearScreenSnapshot}
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : null}
              {pendingAttachments.length > 0 ? (
                <div className="jarvis-attachment-strip" data-testid="jarvis-attachment-strip">
                  {pendingAttachments.map((att) => (
                    <div key={att.id} className="jarvis-attachment-chip">
                      {att.kind === 'image' && att.dataUrl ? (
                        <img
                          src={att.dataUrl}
                          alt={att.name}
                          className="jarvis-attachment-thumb"
                        />
                      ) : (
                        <span className="jarvis-attachment-file-icon" aria-hidden>
                          <FileText size={14} />
                        </span>
                      )}
                      <span className="jarvis-attachment-meta">
                        <span className="jarvis-attachment-name" title={att.name}>
                          {att.name}
                        </span>
                        <span className="jarvis-attachment-size">
                          {formatAttachmentSize(att.sizeBytes)}
                        </span>
                      </span>
                      <button
                        type="button"
                        className="kf-icon-btn"
                        title={`Remove ${att.name}`}
                        aria-label={`Remove ${att.name}`}
                        onClick={() => removeAttachment(att.id)}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
              {attachmentError ? (
                <div className="jarvis-attachment-error" role="alert" data-testid="jarvis-attachment-error">
                  <span>{attachmentError}</span>
                  <button
                    type="button"
                    className="kf-icon-btn"
                    title="Dismiss attachment error"
                    aria-label="Dismiss attachment error"
                    onClick={() => setAttachmentError(null)}
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : null}
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={JARVIS_FILE_INPUT_ACCEPT}
                style={{ display: 'none' }}
                aria-hidden="true"
                tabIndex={-1}
                onChange={(event) => {
                  const files = event.target.files;
                  if (files && files.length > 0) {
                    void addAttachmentFiles(files, 'picker');
                  }
                  event.target.value = '';
                }}
              />
              <div className="workforce-composer-head">
                <label htmlFor="jarvis-composer">Message Jarvis</label>
                <div className="workforce-composer-head-actions">
                  <button
                    type="button"
                    className={`kf-icon-btn${pendingAttachments.length > 0 ? ' is-accent' : ''}`}
                    title={
                      pendingAttachments.length >= JARVIS_MAX_ATTACHMENTS
                        ? `Attachment limit reached (${JARVIS_MAX_ATTACHMENTS})`
                        : 'Attach image or file'
                    }
                    aria-label="Attach image or file"
                    data-testid="jarvis-attach-btn"
                    disabled={sending || !threadId || pendingAttachments.length >= JARVIS_MAX_ATTACHMENTS}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Paperclip size={14} />
                  </button>
                  <button
                    type="button"
                    className={`kf-icon-btn${pendingSnapshot ? ' is-accent' : ''}`}
                    title={
                      pendingSnapshot
                        ? `Screenshot attached (${pendingSnapshot.screenLabel}) — click to retake (copies to clipboard, saves to Screenshots, and attaches to Jarvis)`
                        : 'Capture BCC screenshot (copies to clipboard, saves to Screenshots, and attaches to Jarvis)'
                    }
                    aria-label="Capture BCC screenshot (copies to clipboard, saves to Screenshots, and attaches to Jarvis)"
                    disabled={sending}
                    onClick={() => void captureScreenSnapshot()}
                  >
                    <Camera size={14} />
                  </button>
                  <button
                    type="button"
                    className={`kf-icon-btn${voiceActive ? ' is-danger' : ''}`}
                    title={voiceActive ? 'Stop voice input' : 'Start voice input'}
                    aria-label={voiceActive ? 'Stop voice input' : 'Start voice input'}
                    aria-pressed={voiceActive}
                    disabled={!threadId}
                    onClick={() => primaryClick()}
                  >
                    {voiceActive ? <MicOff size={16} /> : <Mic size={16} />}
                  </button>
                  {sending ? (
                    <button
                      type="button"
                      className="kf-icon-btn"
                      title="Cancel"
                      aria-label="Cancel"
                      onClick={() => void cancelTurn()}
                    >
                      <Square size={16} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="kf-icon-btn is-accent"
                      title={waitingToSend ? 'Attaching…' : 'Send'}
                      aria-label={waitingToSend ? 'Attaching' : 'Send'}
                      disabled={!canSend || !threadId || waitingToSend}
                      onClick={() => void send()}
                    >
                      <Send size={16} />
                    </button>
                  )}
                </div>
              </div>
              <div className="workforce-composer-input">
                <SkillSlashPicker
                  draft={draft}
                  onDraft={setDraft}
                  markAssignments={false}
                />
                <textarea
                  id="jarvis-composer"
                  rows={3}
                  value={draft}
                  placeholder="Ask about Board, Tasks, Calendar, drop/paste images or files, or type / for skills…"
                  aria-label="Message Jarvis"
                  disabled={sending || !threadId}
                  onChange={(e) => setDraft(e.target.value)}
                  onPaste={(e) => {
                    const files = extractFilesFromClipboardData(e.clipboardData);
                    if (files.length === 0) return;
                    e.preventDefault();
                    void addAttachmentFiles(files, 'paste');
                  }}
                  onKeyDown={(e) => {
                    if (activeSlashSkillQuery(draft) && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                      const picker = e.currentTarget.parentElement?.querySelector('.skill-slash-picker') as HTMLElement | null;
                      if (picker) {
                        picker.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, bubbles: true }));
                        e.preventDefault();
                        return;
                      }
                    }
                    if (e.key === 'Enter' && !e.shiftKey) {
                      if (activeSlashSkillQuery(draft)) {
                        const row = e.currentTarget.parentElement?.querySelector('.skill-slash-picker-row.is-active') as HTMLButtonElement | null;
                        if (row) {
                          e.preventDefault();
                          row.click();
                          return;
                        }
                      }
                      e.preventDefault();
                      void send();
                    }
                  }}
                />
              </div>
            </div>
          </div>
        </section>
        {browserOpen ? (
          <>
            <div
              className="jarvis-browser-resizer"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize web browser pane"
              aria-valuenow={browserWidth}
              tabIndex={0}
              data-testid="jarvis-browser-resizer"
              onMouseDown={startBrowserResize}
              onKeyDown={(event) => {
                if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                  event.preventDefault();
                  const delta = event.key === 'ArrowLeft' ? 24 : -24;
                  const containerWidth = layoutRef.current?.getBoundingClientRect().width ?? 0;
                  const next = clampJarvisBrowserWidth(browserWidth + delta, containerWidth);
                  setBrowserWidth(next);
                  writePersistedJarvisBrowserWidth(next);
                }
              }}
            />
            <aside className="jarvis-browser-pane" aria-label="Jarvis web browser">
              <JarvisWebBrowserPane
                url={browserUrl}
                onNavigateUrl={(nextUrl) => void openBrowserUrl(nextUrl)}
                onClose={closeBrowser}
              />
            </aside>
          </>
        ) : null}
      </div>
      <JarvisPersonaModal
        open={personaModalOpen}
        personas={personas}
        activePersonaId={activePersonaId}
        onClose={() => setPersonaModalOpen(false)}
        onUpdated={updatePersonaState}
      />
    </div>
  );
}
