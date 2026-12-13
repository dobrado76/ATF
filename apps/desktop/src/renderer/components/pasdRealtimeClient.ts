/**
 * Renderer-side OpenAI Realtime WebSocket for PASD Live Help.
 * Uses an ephemeral client secret from main; tool calls go back through PASD IPC.
 */

export type PasdRealtimeHandlers = {
  onTranscript: (role: 'user' | 'assistant', text: string) => void;
  onStatus: (message: string) => void;
  onError: (message: string) => void;
  onHighlightIds: (ids: string[]) => void;
  consultPasd: (question: string) => Promise<string>;
};

type Offer = {
  clientSecret: string;
  model: string;
};

export type PasdRealtimeHandle = {
  stop: () => void;
  sendText: (text: string) => void;
  sendFrameDataUrl: (dataUrl: string) => void;
};

function pcm16Base64FromFloat32(input: Float32Array): string {
  const buf = new ArrayBuffer(input.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < input.length; i += 1) {
    const s = Math.max(-1, Math.min(1, input[i]!));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

function downsampleTo24k(input: Float32Array, sampleRate: number): Float32Array {
  if (sampleRate === 24000) return input;
  const ratio = sampleRate / 24000;
  const outLen = Math.floor(input.length / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i += 1) {
    out[i] = input[Math.floor(i * ratio)] ?? 0;
  }
  return out;
}

export async function startPasdRealtimeSession(
  offer: Offer,
  handlers: PasdRealtimeHandlers,
): Promise<PasdRealtimeHandle> {
  const url = `wss://api.openai.com/v1/realtime?model=${encodeURIComponent(offer.model)}`;
  const ws = new WebSocket(url, [
    'realtime',
    `openai-insecure-api-key.${offer.clientSecret}`,
    'openai-beta.realtime-v1',
  ]);

  let audioCtx: AudioContext | null = null;
  let mediaStream: MediaStream | null = null;
  let processor: ScriptProcessorNode | null = null;
  let closed = false;
  const playQueue: Int16Array[] = [];
  let playing = false;

  const stopMic = () => {
    processor?.disconnect();
    processor = null;
    mediaStream?.getTracks().forEach((t) => t.stop());
    mediaStream = null;
  };

  const playNext = async () => {
    if (playing || !audioCtx || playQueue.length === 0) return;
    playing = true;
    const chunk = playQueue.shift()!;
    const float = new Float32Array(chunk.length);
    for (let i = 0; i < chunk.length; i += 1) float[i] = chunk[i]! / 32768;
    const buffer = audioCtx.createBuffer(1, float.length, 24000);
    buffer.copyToChannel(float, 0);
    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(audioCtx.destination);
    src.onended = () => {
      playing = false;
      void playNext();
    };
    src.start();
  };

  const enqueuePcm16Base64 = (b64: string) => {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const view = new DataView(bytes.buffer);
    const samples = new Int16Array(bytes.length / 2);
    for (let i = 0; i < samples.length; i += 1) samples[i] = view.getInt16(i * 2, true);
    playQueue.push(samples);
    void playNext();
  };

  const handleToolCall = async (callId: string, name: string, argsJson: string) => {
    try {
      const args = JSON.parse(argsJson || '{}') as { question?: string; targetIds?: string[] };
      let output = '';
      if (name === 'consult_pasd') {
        output = await handlers.consultPasd(String(args.question ?? ''));
      } else if (name === 'highlight_targets') {
        const ids = Array.isArray(args.targetIds) ? args.targetIds.map(String) : [];
        handlers.onHighlightIds(ids);
        output = ids.length
          ? `Highlighting ${ids.join(', ')} (highlight only — never clicked).`
          : 'No target ids provided.';
      } else {
        output = `Unknown tool: ${name}`;
      }
      ws.send(
        JSON.stringify({
          type: 'conversation.item.create',
          item: {
            type: 'function_call_output',
            call_id: callId,
            output,
          },
        }),
      );
      ws.send(JSON.stringify({ type: 'response.create' }));
    } catch (error) {
      handlers.onError(error instanceof Error ? error.message : 'Tool call failed.');
    }
  };

  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Realtime WebSocket timed out.')), 20_000);
    ws.onopen = () => {
      window.clearTimeout(timer);
      resolve();
    };
    ws.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('Realtime WebSocket failed to connect.'));
    };
  });

  handlers.onStatus('Realtime connected — microphone starting…');

  ws.onmessage = (event) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(String(event.data)) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = String(msg.type ?? '');
    if (type === 'error') {
      const err = msg.error as { message?: string } | undefined;
      handlers.onError(err?.message || 'Realtime error');
      return;
    }
    if (type === 'response.audio.delta' && typeof msg.delta === 'string') {
      enqueuePcm16Base64(msg.delta);
      return;
    }
    if (type === 'response.audio_transcript.delta' && typeof msg.delta === 'string') {
      handlers.onTranscript('assistant', msg.delta);
      return;
    }
    if (type === 'conversation.item.input_audio_transcription.completed' && typeof msg.transcript === 'string') {
      handlers.onTranscript('user', msg.transcript);
      return;
    }
    if (type === 'response.function_call_arguments.done') {
      const callId = String(msg.call_id ?? '');
      const name = String(msg.name ?? '');
      const args = String(msg.arguments ?? '{}');
      if (callId && name) void handleToolCall(callId, name, args);
      return;
    }
    if (type === 'session.created' || type === 'session.updated') {
      handlers.onStatus('Live Realtime session ready. Speak or type a question.');
    }
  };

  ws.onclose = () => {
    closed = true;
    stopMic();
    void audioCtx?.close();
    handlers.onStatus('Realtime connection closed.');
  };

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });
    audioCtx = new AudioContext();
    const source = audioCtx.createMediaStreamSource(mediaStream);
    processor = audioCtx.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = (ev) => {
      if (closed || ws.readyState !== WebSocket.OPEN) return;
      const input = ev.inputBuffer.getChannelData(0);
      const down = downsampleTo24k(input, audioCtx!.sampleRate);
      const audio = pcm16Base64FromFloat32(down);
      ws.send(JSON.stringify({ type: 'input_audio_buffer.append', audio }));
    };
    source.connect(processor);
    processor.connect(audioCtx.destination);
  } catch (error) {
    handlers.onError(
      error instanceof Error
        ? `Microphone unavailable: ${error.message}. You can still type questions.`
        : 'Microphone unavailable.',
    );
  }

  return {
    stop: () => {
      closed = true;
      stopMic();
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      void audioCtx?.close();
    },
    sendText: (text: string) => {
      if (ws.readyState !== WebSocket.OPEN || !text.trim()) return;
      ws.send(
        JSON.stringify({
          type: 'conversation.item.create',
          item: {
            type: 'message',
            role: 'user',
            content: [{ type: 'input_text', text: text.trim() }],
          },
        }),
      );
      ws.send(JSON.stringify({ type: 'response.create' }));
    },
    sendFrameDataUrl: (dataUrl: string) => {
      if (ws.readyState !== WebSocket.OPEN || !dataUrl.startsWith('data:image')) return;
      const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
      ws.send(
        JSON.stringify({
          type: 'conversation.item.create',
          item: {
            type: 'message',
            role: 'user',
            content: [{ type: 'input_image', image_url: `data:image/png;base64,${base64}` }],
          },
        }),
      );
      ws.send(JSON.stringify({ type: 'response.create' }));
    },
  };
}
