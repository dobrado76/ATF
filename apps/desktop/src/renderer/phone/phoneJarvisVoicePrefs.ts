import {
  normaliseJarvisVoice,
  type JarvisVoiceSettings,
  type NormaliseJarvisVoiceOptions,
} from '@mmg/domain/jarvis/voice';
import { webRtcLiveAvailable } from '../modules/jarvis/jarvisVoiceSession';

export const PHONE_JARVIS_VOICE_KEY = 'mmg.phone.jarvisVoice';

function phoneNormaliseOptions(): NormaliseJarvisVoiceOptions {
  // Prefer Hands-Free when Live WebRTC cannot run (cleartext HTTP / old shell).
  try {
    return { liveAvailable: webRtcLiveAvailable() };
  } catch {
    return { liveAvailable: false };
  }
}

/**
 * Phone Jarvis voice preferences (mode, voice, rate, autoSpeak).
 * Stored in phone-local storage because general settings IPC is refused on the phone bridge.
 * Legacy click / ptt / live-jarvis values are migrated on read and rewritten.
 */
export function readPhoneJarvisVoice(): JarvisVoiceSettings {
  const options = phoneNormaliseOptions();
  try {
    const raw = localStorage.getItem(PHONE_JARVIS_VOICE_KEY);
    // Empty prefs: Live when WebRTC is available; Hands-Free on cleartext / old shell.
    if (!raw) return normaliseJarvisVoice(undefined, options);
    const normalised = normaliseJarvisVoice(JSON.parse(raw) as unknown, options);
    try {
      localStorage.setItem(PHONE_JARVIS_VOICE_KEY, JSON.stringify(normalised));
    } catch {
      /* quota */
    }
    return normalised;
  } catch {
    return normaliseJarvisVoice(undefined, options);
  }
}

export function writePhoneJarvisVoice(voice: JarvisVoiceSettings): JarvisVoiceSettings {
  const normalised = normaliseJarvisVoice(voice, phoneNormaliseOptions());
  try {
    localStorage.setItem(PHONE_JARVIS_VOICE_KEY, JSON.stringify(normalised));
  } catch {
    /* quota */
  }
  return normalised;
}
