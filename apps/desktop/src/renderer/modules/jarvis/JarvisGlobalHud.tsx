import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Camera, GripHorizontal, Lock, MessageCircle, Mic, MicOff, Square, VolumeX } from 'lucide-react';
import { JARVIS_CAPS_LOCK_PAUSE_STATUS, stripMarkdownForSpeech } from '@mmg/domain/jarvis';
import { useOptionalJarvisGlobal } from './JarvisGlobalContext';
import type { JarvisVoicePhase, JarvisVoiceSnapshot } from './jarvisVoiceController';

function isLiveHandsFreeFallback(snapshot: JarvisVoiceSnapshot): boolean {
  return snapshot.mode === 'live' && snapshot.handsFreeActive && !snapshot.liveConnected;
}

function hudPhaseLabel(snapshot: JarvisVoiceSnapshot, previewSpeaking: boolean): string {
  if (snapshot.capsLockPaused) return JARVIS_CAPS_LOCK_PAUSE_STATUS;
  if (snapshot.liveConnected && snapshot.liveMicMuted) return 'Muted';
  if (previewSpeaking && snapshot.phase === 'idle') return 'Speaking';
  if (isLiveHandsFreeFallback(snapshot)) {
    if (snapshot.phase === 'transcribing') return 'Transcribing';
    if (snapshot.phase === 'thinking') return 'Thinking';
    if (snapshot.phase === 'speaking') return 'Speaking';
    if (snapshot.phase === 'error') return 'Attention';
    return 'Hands-Free';
  }
  switch (snapshot.phase) {
    case 'connecting':
      return 'Connecting';
    case 'live':
      return 'Live';
    case 'listening':
      return snapshot.mode === 'handsfree' ? 'Hands-Free' : 'Listening';
    case 'transcribing':
      return 'Transcribing';
    case 'thinking':
      return 'Thinking';
    case 'speaking':
      return 'Speaking';
    case 'error':
      return 'Attention';
    default:
      return snapshot.handsFreeActive ? 'Hands-Free' : 'Active';
  }
}

function hudIndicatorClass(
  phase: JarvisVoicePhase,
  muted: boolean,
  previewSpeaking: boolean,
  capsLockPaused = false,
): string {
  if (capsLockPaused) return 'is-muted';
  if (muted) return 'is-muted';
  if (phase === 'listening' || phase === 'live') return 'is-listening';
  if (phase === 'speaking' || previewSpeaking) return 'is-speaking';
  if (phase === 'connecting' || phase === 'transcribing' || phase === 'thinking') return 'is-busy';
  if (phase === 'error') return 'is-error';
  return 'is-listening';
}

/**
 * Floating global Jarvis HUD rendered whenever the owner is off `/jarvis`
 * and Jarvis voice is active (listening, connecting, transcribing, thinking,
 * speaking, Hands-Free, or Live). Anchored bottom-right and draggable;
 * z-index sits below modals and command palettes.
 */
export function JarvisGlobalHud() {
  const jarvis = useOptionalJarvisGlobal();
  const location = useLocation();
  const navigate = useNavigate();

  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  if (!jarvis) return null;
  if (location.pathname === '/jarvis') return null;
  if (!jarvis.isVoiceActive) return null;

  const {
    voiceSnap,
    previewSpeaking,
    toolActivity,
    latestReplySnippet,
    pendingSnapshot,
    captureScreenSnapshot,
    interrupt,
    toggleLiveMicMute,
    stopAll,
  } = jarvis;

  const isLive = voiceSnap.liveConnected;
  const isSpeaking = voiceSnap.phase === 'speaking' || previewSpeaking;
  const isThinking = voiceSnap.phase === 'thinking';
  const showMeter =
    !voiceSnap.capsLockPaused &&
    (voiceSnap.phase === 'listening' ||
      voiceSnap.phase === 'live' ||
      voiceSnap.phase === 'speaking');
  const phaseClass = hudIndicatorClass(
    voiceSnap.phase,
    isLive && voiceSnap.liveMicMuted,
    previewSpeaking,
    voiceSnap.capsLockPaused,
  );
  const label = hudPhaseLabel(voiceSnap, previewSpeaking);
  const transcriptText = voiceSnap.interimTranscript.trim()
    ? `“${voiceSnap.interimTranscript.trim()}”`
    : toolActivity.trim()
      ? toolActivity.trim()
      : stripMarkdownForSpeech(latestReplySnippet).slice(0, 140);

  const handleDragStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handleDragMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const maxShiftX = typeof window !== 'undefined' ? Math.max(0, window.innerWidth - 340) : 800;
    const maxShiftY = typeof window !== 'undefined' ? Math.max(0, window.innerHeight - 140) : 600;
    const nextX = Math.max(-maxShiftX, Math.min(0, drag.originX + dx));
    const nextY = Math.max(-maxShiftY, Math.min(0, drag.originY + dy));
    setOffset({ x: nextX, y: nextY });
  };

  const handleDragEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
    }
  };

  return (
    <aside
      className="jarvis-global-hud"
      role="region"
      aria-label="Jarvis global voice HUD"
      data-testid="jarvis-global-hud"
      data-voice-phase={voiceSnap.phase}
      style={
        offset.x !== 0 || offset.y !== 0
          ? { transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }
          : undefined
      }
    >
      <div className="jarvis-global-hud-top">
        <div
          className="jarvis-global-hud-drag"
          title="Drag Jarvis HUD"
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
        >
          <GripHorizontal size={13} aria-hidden />
          <div
            className={`jarvis-voice-indicator ${phaseClass}`}
            role="status"
            aria-live="polite"
            data-voice-phase={voiceSnap.capsLockPaused ? 'paused' : voiceSnap.phase}
            title={voiceSnap.capsLockPaused ? JARVIS_CAPS_LOCK_PAUSE_STATUS : undefined}
          >
            {voiceSnap.capsLockPaused ? (
              <Lock size={12} aria-hidden className="jarvis-caps-lock-icon" />
            ) : (
              <span className="jarvis-voice-dot" aria-hidden />
            )}
            <span className="jarvis-voice-phase">
              {voiceSnap.capsLockPaused ? label : `Jarvis · ${label}`}
            </span>
            {showMeter ? (
              <span className="jarvis-voice-meter" aria-hidden>
                <span
                  className="jarvis-voice-meter-fill"
                  style={{
                    width: `${Math.round(Math.min(1, Math.max(0, voiceSnap.audioLevel)) * 100)}%`,
                  }}
                />
              </span>
            ) : null}
          </div>
        </div>

        <div className="jarvis-global-hud-actions">
          <button
            type="button"
            className={`kf-icon-btn${pendingSnapshot ? ' is-accent' : ''}`}
            title={
              pendingSnapshot
                ? `Screenshot attached (${pendingSnapshot.screenLabel}) — click to retake (copies to clipboard, saves to Screenshots, and attaches to Jarvis)`
                : 'Capture BCC screenshot (copies to clipboard, saves to Screenshots, and attaches to Jarvis)'
            }
            aria-label="Capture BCC screenshot (copies to clipboard, saves to Screenshots, and attaches to Jarvis)"
            data-testid="jarvis-hud-snapshot"
            onClick={() => void captureScreenSnapshot()}
          >
            <Camera size={14} />
          </button>

          {isLive ? (
            <button
              type="button"
              className={`kf-icon-btn${voiceSnap.liveMicMuted ? ' is-danger' : ''}`}
              title={voiceSnap.liveMicMuted ? 'Unmute microphone' : 'Mute microphone'}
              aria-label={voiceSnap.liveMicMuted ? 'Unmute microphone' : 'Mute microphone'}
              aria-pressed={voiceSnap.liveMicMuted}
              data-testid="jarvis-hud-mute"
              onClick={toggleLiveMicMute}
            >
              {voiceSnap.liveMicMuted ? <MicOff size={14} /> : <Mic size={14} />}
            </button>
          ) : null}

          {isSpeaking || (isLive && isThinking) ? (
            <button
              type="button"
              className="kf-icon-btn is-accent"
              title="Interrupt Jarvis"
              aria-label="Interrupt Jarvis"
              data-testid="jarvis-hud-interrupt"
              onClick={interrupt}
            >
              <VolumeX size={14} />
            </button>
          ) : null}

          <button
            type="button"
            className="kf-icon-btn is-danger"
            title="Stop voice"
            aria-label="Stop voice"
            data-testid="jarvis-hud-stop"
            onClick={stopAll}
          >
            <Square size={13} />
          </button>

          <button
            type="button"
            className="kf-icon-btn is-accent"
            title="Open Jarvis"
            aria-label="Open Jarvis"
            data-testid="jarvis-hud-open"
            onClick={() => navigate('/jarvis')}
          >
            <MessageCircle size={14} />
          </button>
        </div>
      </div>

      {transcriptText ? (
        <div
          className="jarvis-global-hud-snippet"
          title={transcriptText}
          data-testid="jarvis-hud-snippet"
        >
          {transcriptText}
        </div>
      ) : null}
    </aside>
  );
}
