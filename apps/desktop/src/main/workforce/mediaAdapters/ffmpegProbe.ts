import { execFileSync } from 'node:child_process';
import type { MediaAdapterProbe } from '@mmg/domain/workforce';

/** Probe FFmpeg on PATH (or MMG_FFMPEG). Never claims generative capabilities. */
export function probeFfmpeg(): MediaAdapterProbe {
  const binary = process.env.MMG_FFMPEG?.trim() || 'ffmpeg';
  try {
    const out = execFileSync(binary, ['-version'], {
      encoding: 'utf8',
      timeout: 5_000,
      windowsHide: true,
    });
    const first = out.split(/\r?\n/)[0] ?? 'ffmpeg';
    if (!/ffmpeg/i.test(first)) {
      return {
        adapterId: 'ffmpeg',
        readyCapabilities: [],
        unavailable: [
          { capabilityId: 'ffmpeg_processing', reason: 'Binary did not identify as ffmpeg' },
          { capabilityId: 'video_compositing', reason: 'FFmpeg unavailable' },
        ],
        localPreferred: true,
      };
    }
    return {
      adapterId: 'ffmpeg',
      readyCapabilities: ['ffmpeg_processing', 'video_compositing', 'audio_mixing'],
      unavailable: [
        { capabilityId: 'text_to_video', reason: 'FFmpeg is deterministic processing only' },
      ],
      localPreferred: true,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'FFmpeg not found';
    return {
      adapterId: 'ffmpeg',
      readyCapabilities: [],
      unavailable: [
        { capabilityId: 'ffmpeg_processing', reason },
        { capabilityId: 'video_compositing', reason },
        { capabilityId: 'audio_mixing', reason },
      ],
      localPreferred: true,
    };
  }
}
