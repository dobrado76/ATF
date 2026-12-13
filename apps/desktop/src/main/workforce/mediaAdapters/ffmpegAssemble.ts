import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '@mmg/domain/wiki';
import { probeFfmpeg } from './ffmpegProbe.js';

export type FfmpegClipInput = {
  absolutePath: string;
  /** Source in-point seconds. */
  sourceInSec: number;
  /** Duration seconds on the timeline. */
  durationSec: number;
  kind: 'video' | 'audio';
};

function ffmpegBinary(): string {
  return process.env.MMG_FFMPEG?.trim() || 'ffmpeg';
}

export function ffmpegAvailable(): boolean {
  return probeFfmpeg().readyCapabilities.includes('ffmpeg_processing');
}

/**
 * Simple sequential assembly: concatenate trimmed clips on a single video (± audio) chain.
 * Milestone 1 — not a full NLE compositor. Multi-track overlays come later.
 */
export async function assembleTimelineWithFfmpeg(input: {
  workDir: string;
  outputPath: string;
  clips: FfmpegClipInput[];
  width?: number;
  height?: number;
  fps?: number;
}): Promise<{ ok: true; outputPath: string } | { ok: false; message: string }> {
  if (!ffmpegAvailable()) {
    return { ok: false, message: 'FFmpeg is not installed or not on PATH (set MMG_FFMPEG).' };
  }
  if (!input.clips.length) {
    return { ok: false, message: 'Timeline has no clips to render.' };
  }

  fs.mkdirSync(input.workDir, { recursive: true });
  const binary = ffmpegBinary();
  const segmentPaths: string[] = [];

  try {
    for (let i = 0; i < input.clips.length; i += 1) {
      const clip = input.clips[i]!;
      if (!fs.existsSync(clip.absolutePath)) {
        return { ok: false, message: `Missing media file: ${clip.absolutePath}` };
      }
      const segment = path.join(input.workDir, `seg_${String(i).padStart(3, '0')}.mp4`);
      const args = [
        '-y',
        '-ss', String(Math.max(0, clip.sourceInSec)),
        '-t', String(Math.max(0.05, clip.durationSec)),
        '-i', clip.absolutePath,
        '-vf', `scale=${input.width ?? 1280}:${input.height ?? 720}:force_original_aspect_ratio=decrease,pad=${input.width ?? 1280}:${input.height ?? 720}:(ow-iw)/2:(oh-ih)/2`,
        '-r', String(input.fps ?? 30),
        '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-shortest',
        segment,
      ];
      await runFfmpeg(binary, args);
      segmentPaths.push(segment);
    }

    const listFile = path.join(input.workDir, 'concat.txt');
    writeAtomic(
      listFile,
      Buffer.from(segmentPaths.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'), 'utf8'),
    );

    fs.mkdirSync(path.dirname(input.outputPath), { recursive: true });
    await runFfmpeg(binary, [
      '-y',
      '-f', 'concat',
      '-safe', '0',
      '-i', listFile,
      '-c', 'copy',
      input.outputPath,
    ]);

    if (!fs.existsSync(input.outputPath) || fs.statSync(input.outputPath).size < 32) {
      return { ok: false, message: 'FFmpeg finished but output file is missing or empty.' };
    }
    return { ok: true, outputPath: input.outputPath };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'FFmpeg render failed.' };
  }
}

function runFfmpeg(binary: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { windowsHide: true });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', (error) => reject(error));
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr.trim().split(/\r?\n/).slice(-8).join(' ') || `ffmpeg exited ${code}`));
    });
  });
}

/** Probe media duration in seconds via ffprobe if available, else ffmpeg -i parse. */
export function probeMediaDurationSec(absolutePath: string): number | undefined {
  const ffprobe = process.env.MMG_FFPROBE?.trim() || 'ffprobe';
  try {
    const out = execFileSync(ffprobe, [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      absolutePath,
    ], { encoding: 'utf8', timeout: 8_000, windowsHide: true });
    const n = Number(out.trim());
    return Number.isFinite(n) && n > 0 ? n : undefined;
  } catch {
    return undefined;
  }
}
