import { AudioLines, Headphones, Lock, Mic, MicOff, Square } from 'lucide-react';
import {
  JARVIS_CAPS_LOCK_PAUSE_STATUS,
  JARVIS_VOICE_INTERACTION_MODE_OPTIONS,
  type JarvisVoiceInteractionMode,
} from '@mmg/domain/jarvis/voice';
import type { JarvisVoicePhase, JarvisVoiceSnapshot } from './jarvisVoiceController';

type JarvisVoiceControlsProps = {
  snapshot: JarvisVoiceSnapshot;
  disabled?: boolean;
  disabledReason?: string | null;
  externalError?: string | null;
  compact?: boolean;
  /** When true, omit Hands-Free / Live icon toggles (Phone head hosts them instead). */
  hideModeSelector?: boolean;
  onSelectMode: (mode: JarvisVoiceInteractionMode) => void;
  onPrimaryClick: () => void;
  /** @deprecated Click/Push removed — kept optional for callers still wiring no-ops. */
  onPushStart?: () => void;
  /** @deprecated Click/Push removed — kept optional for callers still wiring no-ops. */
  onPushEnd?: () => void;
  onCancel: () => void;
  onInterrupt: () => void;
  onToggleLiveMicMute: () => void;
};

type JarvisVoiceModeTogglesProps = {
  snapshot: JarvisVoiceSnapshot;
  disabled?: boolean;
  onSelectMode: (mode: JarvisVoiceInteractionMode) => void;
};

/** Live settings selected but Whisper Hands-Free loop is what is actually running. */
export function isLiveHandsFreeFallback(snapshot: JarvisVoiceSnapshot): boolean {
  return snapshot.mode === 'live' && snapshot.handsFreeActive && !snapshot.liveConnected;
}

/** Mode chip / aria label — never leave Live chrome on while fallback Whisper is active. */
export function voiceModeButtonLabel(
  modeId: JarvisVoiceInteractionMode,
  optionLabel: string,
  snapshot: JarvisVoiceSnapshot,
): string {
  if (modeId === 'live' && snapshot.mode === 'live' && isLiveHandsFreeFallback(snapshot)) {
    return 'Live unavailable — Hands-Free';
  }
  return optionLabel;
}

/** Active mode label for aria / fallback honesty (icon toggles use title + aria only). */
export function activeVoiceModeBadgeLabel(snapshot: JarvisVoiceSnapshot): string {
  if (snapshot.mode === 'live' && isLiveHandsFreeFallback(snapshot)) {
    return 'Live unavailable — Hands-Free';
  }
  if (snapshot.mode === 'live') return 'Live';
  return 'Hands-Free';
}

export function phaseLabel(snapshot: JarvisVoiceSnapshot, disabled: boolean): string {
  if (disabled) return 'Not ready';
  if (snapshot.capsLockPaused) return JARVIS_CAPS_LOCK_PAUSE_STATUS;
  if (snapshot.liveConnected && snapshot.liveMicMuted) return 'Muted';
  if (isLiveHandsFreeFallback(snapshot)) {
    switch (snapshot.phase) {
      case 'transcribing':
        return 'Transcribing';
      case 'thinking':
        return 'Thinking';
      case 'speaking':
        return 'Speaking';
      case 'error':
        return 'Attention';
      default:
        return 'Hands-Free';
    }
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
      return 'Ready';
  }
}

/** Exported for unit tests — keep label in sync with title/active state. */
export function primaryButtonLabel(snapshot: JarvisVoiceSnapshot): string {
  const { mode, phase, handsFreeActive, liveConnected } = snapshot;
  if (mode === 'live') {
    // True Live WebRTC session
    if (phase === 'connecting' || liveConnected) return 'Stop voice input';
    // Phone HTTP fallback: Hands-Free loop under Live mode
    if (
      handsFreeActive ||
      phase === 'listening' ||
      phase === 'transcribing' ||
      phase === 'thinking' ||
      phase === 'speaking'
    ) {
      return 'Stop voice input';
    }
    return 'Start voice input';
  }
  // Hands-Free
  if (handsFreeActive || phase !== 'idle') return 'Stop voice input';
  return 'Start voice input';
}

function isPrimaryActive(snapshot: JarvisVoiceSnapshot): boolean {
  const { phase, handsFreeActive, liveConnected } = snapshot;
  return (
    handsFreeActive ||
    liveConnected ||
    phase === 'listening' ||
    phase === 'connecting' ||
    phase === 'transcribing' ||
    phase === 'thinking' ||
    phase === 'speaking'
  );
}

function indicatorClass(
  phase: JarvisVoicePhase,
  muted: boolean,
  disabled: boolean,
  capsLockPaused = false,
): string {
  if (disabled) return 'is-not-ready';
  if (capsLockPaused) return 'is-muted';
  if (muted) return 'is-muted';
  if (phase === 'listening' || phase === 'live') return 'is-listening';
  if (phase === 'speaking') return 'is-speaking';
  if (phase === 'connecting' || phase === 'transcribing' || phase === 'thinking') return 'is-busy';
  if (phase === 'error') return 'is-error';
  return 'is-idle';
}

function modeToggleTitle(
  modeId: JarvisVoiceInteractionMode,
  hint: string,
  snapshot: JarvisVoiceSnapshot,
): string {
  if (modeId === 'live' && snapshot.mode === 'live' && isLiveHandsFreeFallback(snapshot)) {
    return (
      snapshot.statusText ||
      'Live full-duplex is unavailable here — running Hands-Free (turn-by-turn Whisper) instead.'
    );
  }
  return hint;
}

/**
 * Icon-only Hands-Free / Live toggles (title + aria-label; no text chips or overflow menu).
 * Shared by Desktop JarvisVoiceControls and Phone Jarvis card head.
 */
export function JarvisVoiceModeToggles({
  snapshot,
  disabled = false,
  onSelectMode,
}: JarvisVoiceModeTogglesProps) {
  const fallback = isLiveHandsFreeFallback(snapshot);

  return (
    <div
      className="jarvis-voice-mode-chrome"
      data-testid="jarvis-voice-mode-selector"
      role="group"
      aria-label="Voice interaction mode"
    >
      {JARVIS_VOICE_INTERACTION_MODE_OPTIONS.map((item) => {
        const selected = snapshot.mode === item.id;
        const liveFallbackSelected = selected && item.id === 'live' && fallback;
        const label = voiceModeButtonLabel(item.id, item.label, snapshot);
        const title = modeToggleTitle(item.id, item.hint, snapshot);
        const activeClass = liveFallbackSelected
          ? ' is-warn is-active'
          : selected
            ? ' is-accent is-active'
            : '';
        return (
          <button
            key={item.id}
            type="button"
            className={`kf-icon-btn${activeClass}`}
            title={title}
            aria-label={label}
            aria-pressed={selected}
            disabled={disabled}
            data-voice-mode={item.id}
            data-live-fallback={liveFallbackSelected ? 'handsfree' : undefined}
            data-testid={`jarvis-voice-mode-${item.id}`}
            onClick={() => onSelectMode(item.id)}
          >
            {item.id === 'live' ? (
              <AudioLines size={15} aria-hidden />
            ) : (
              <Headphones size={15} aria-hidden />
            )}
          </button>
        );
      })}
    </div>
  );
}

export function JarvisVoiceControls({
  snapshot,
  disabled = false,
  disabledReason = null,
  externalError = null,
  compact = false,
  hideModeSelector = false,
  onSelectMode,
  onPrimaryClick,
  onInterrupt,
  onToggleLiveMicMute,
}: JarvisVoiceControlsProps) {
  const active = isPrimaryActive(snapshot);
  const label = primaryButtonLabel(snapshot);
  const showLevel =
    !disabled &&
    !snapshot.capsLockPaused &&
    (snapshot.phase === 'listening' ||
      snapshot.phase === 'live' ||
      snapshot.phase === 'speaking');
  const trimmedDisabledReason = disabledReason?.trim() ?? '';
  const trimmedError = snapshot.error?.trim() || externalError?.trim() || '';
  const effectivePhase: JarvisVoicePhase =
    snapshot.phase === 'idle' && trimmedError ? 'error' : snapshot.phase;
  const errorMessage =
    trimmedError || (snapshot.phase === 'error' ? 'Voice input encountered an error.' : '');
  const primaryTitle = disabled
    ? trimmedDisabledReason || 'Voice input is not ready'
    : active
      ? 'Stop voice input'
      : 'Start voice input';

  return (
    <div
      className={`jarvis-voice-controls${compact ? ' is-compact' : ''}`}
      data-testid="jarvis-voice-controls"
    >
      {hideModeSelector ? null : (
        <JarvisVoiceModeToggles
          snapshot={snapshot}
          disabled={disabled}
          onSelectMode={onSelectMode}
        />
      )}

      <div className="jarvis-voice-primary-row">
        <button
          type="button"
          className={`jarvis-voice-primary-btn${active ? ' is-active' : ''}`}
          disabled={disabled}
          aria-pressed={active}
          data-testid="jarvis-voice-primary-btn"
          title={primaryTitle}
          onClick={onPrimaryClick}
        >
          {active ? <Square size={15} aria-hidden /> : <Mic size={15} aria-hidden />}
          <span>{label}</span>
        </button>

        {(snapshot.mode === 'handsfree' || isLiveHandsFreeFallback(snapshot)) &&
        snapshot.handsFreeActive &&
        snapshot.phase === 'speaking' ? (
          <button
            type="button"
            className="kf-icon-btn is-accent"
            title="Interrupt Jarvis and listen now"
            aria-label="Interrupt and listen"
            onClick={onInterrupt}
          >
            <Mic size={15} />
          </button>
        ) : null}

        {snapshot.mode === 'live' && snapshot.liveConnected ? (
          <>
            <button
              type="button"
              className={`kf-icon-btn${snapshot.liveMicMuted ? ' is-danger' : ''}`}
              title={snapshot.liveMicMuted ? 'Unmute microphone' : 'Mute microphone'}
              aria-label={snapshot.liveMicMuted ? 'Unmute microphone' : 'Mute microphone'}
              aria-pressed={snapshot.liveMicMuted}
              onClick={onToggleLiveMicMute}
            >
              {snapshot.liveMicMuted ? <MicOff size={15} /> : <Mic size={15} />}
            </button>
            {snapshot.phase === 'speaking' || snapshot.phase === 'thinking' ? (
              <button
                type="button"
                className="kf-icon-btn"
                title="Interrupt Jarvis"
                aria-label="Interrupt Jarvis"
                onClick={onInterrupt}
              >
                <Square size={14} />
              </button>
            ) : null}
          </>
        ) : null}

        <div
          className={`jarvis-voice-indicator ${indicatorClass(
            effectivePhase,
            snapshot.liveConnected && snapshot.liveMicMuted,
            disabled,
            snapshot.capsLockPaused,
          )}`}
          role="status"
          aria-live="polite"
          data-testid="jarvis-voice-indicator"
          data-voice-phase={
            disabled ? 'not-ready' : snapshot.capsLockPaused ? 'paused' : effectivePhase
          }
          title={snapshot.capsLockPaused ? snapshot.statusText || 'Paused — Caps Lock / WhisperFlow' : undefined}
        >
          {snapshot.capsLockPaused && !disabled ? (
            <Lock size={12} aria-hidden className="jarvis-caps-lock-icon" />
          ) : (
            <span className="jarvis-voice-dot" aria-hidden />
          )}
          <span className="jarvis-voice-phase">
            {phaseLabel({ ...snapshot, phase: effectivePhase }, disabled)}
          </span>
          {showLevel ? (
            <span className="jarvis-voice-meter" aria-hidden>
              <span
                className="jarvis-voice-meter-fill"
                style={{ width: `${Math.round(Math.min(1, Math.max(0, snapshot.audioLevel)) * 100)}%` }}
              />
            </span>
          ) : null}
          {!disabled &&
          !compact &&
          snapshot.statusText &&
          !(snapshot.capsLockPaused && snapshot.statusText === JARVIS_CAPS_LOCK_PAUSE_STATUS) ? (
            <span className="jarvis-voice-status-text">{snapshot.statusText}</span>
          ) : null}
        </div>
      </div>

      {disabled && trimmedDisabledReason ? (
        <div
          className="jarvis-voice-disabled-reason"
          role="status"
          data-testid="jarvis-voice-disabled-reason"
        >
          {trimmedDisabledReason}
        </div>
      ) : null}

      {errorMessage ? (
        <div className="jarvis-voice-error" role="alert" data-testid="jarvis-voice-error">
          {errorMessage}
        </div>
      ) : null}

      {snapshot.interimTranscript ? (
        <div className="jarvis-voice-interim" role="status">
          “{snapshot.interimTranscript}”
        </div>
      ) : null}
    </div>
  );
}
