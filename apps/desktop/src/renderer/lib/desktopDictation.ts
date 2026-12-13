/**
 * Desktop microphone dictation using MediaRecorder + home Whisper transcription.
 * Electron's built-in webkitSpeechRecognition lacks Google's browser speech key
 * and fails with `network`, so desktop records locally and transcribes cleanly.
 */

export function desktopDictationSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return Boolean(
    typeof MediaRecorder !== 'undefined'
    && navigator.mediaDevices
    && typeof navigator.mediaDevices.getUserMedia === 'function'
    && typeof window.mmg?.workforce?.transcribeAudio === 'function',
  );
}

function pickAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/webm';
  }
  for (const candidate of ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return 'audio/webm';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Could not read audio recording.'));
    reader.readAsDataURL(blob);
  });
}

export function createDesktopDictationSession(callbacks: {
  onRecording: () => void;
  onTranscribing: () => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}): { start: () => Promise<void>; stop: () => void } {
  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let chunks: Blob[] = [];
  let finished = false;

  const release = () => {
    try {
      stream?.getTracks().forEach((track) => track.stop());
    } catch {
      // ignore
    }
    stream = null;
    recorder = null;
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    release();
    callbacks.onEnd();
  };

  const start = async () => {
    if (!desktopDictationSupported()) {
      callbacks.onError('Microphone dictation is not available in this desktop environment.');
      finish();
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      callbacks.onError(
        /denied|permission|notallowed/i.test(msg)
          ? 'Microphone access was denied. Allow microphone access in Windows Privacy settings, then try again.'
          : `Could not open microphone: ${msg}`,
      );
      finish();
      return;
    }

    const mimeType = pickAudioMimeType();
    chunks = [];
    try {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch {
      recorder = new MediaRecorder(stream);
    }
    const activeMime = recorder.mimeType || mimeType || 'audio/webm';

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    };

    recorder.onerror = () => {
      callbacks.onError('Microphone recording stopped unexpectedly.');
      finish();
    };

    recorder.onstop = () => {
      const recorded = chunks;
      chunks = [];
      release();
      if (!recorded.length) {
        callbacks.onError('No audio was captured.');
        finish();
        return;
      }
      callbacks.onTranscribing();
      const blob = new Blob(recorded, { type: activeMime });
      void blobToBase64(blob)
        .then(async (audioBase64) => {
          const transcribe = window.mmg?.workforce?.transcribeAudio;
          if (!transcribe) {
            callbacks.onError('Audio transcription is not available yet — restart BCC.');
            return;
          }
          const result = await transcribe({
            audioBase64,
            mimeType: activeMime,
            language: navigator.language?.slice(0, 2) || undefined,
          });
          if (result.ok && result.text) {
            callbacks.onFinal(result.text);
          } else {
            callbacks.onError(result.message || 'Could not transcribe recording.');
          }
        })
        .catch((err) => {
          callbacks.onError(err instanceof Error ? err.message : 'Could not transcribe recording.');
        })
        .finally(() => {
          finish();
        });
    };

    recorder.start();
    callbacks.onRecording();
  };

  const stop = () => {
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
        return;
      } catch {
        // fall through to finish
      }
    }
    finish();
  };

  return { start, stop };
}
