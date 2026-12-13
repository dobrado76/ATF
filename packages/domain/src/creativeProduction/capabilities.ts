import type { MediaCapabilityId, MediaCapabilityReadiness } from './types.js';

/** Canonical media capability ids for routing (Capability Graph / adapters). */
export const MEDIA_CAPABILITY_IDS: readonly MediaCapabilityId[] = [
  'text_to_image',
  'image_to_image',
  'inpainting',
  'image_upscaling',
  'text_to_video',
  'image_to_video',
  'video_to_video',
  'text_to_3d',
  'image_to_3d',
  'mesh_processing',
  'animation_rendering',
  'text_to_speech',
  'speech_to_text',
  'speaker_diarization',
  'audio_translation',
  'text_translation',
  'subtitle_generation',
  'audio_mixing',
  'video_compositing',
  'presentation_generation',
  'media_analysis',
  'ffmpeg_processing',
] as const;

export type MediaAdapterProbe = {
  adapterId: string;
  /** Capabilities this adapter claims after a real probe. */
  readyCapabilities: MediaCapabilityId[];
  /** Capabilities known to the adapter but not ready (with reason). */
  unavailable: Array<{ capabilityId: MediaCapabilityId; reason: string }>;
  localPreferred: boolean;
};

/** Merge adapter probes into per-capability readiness. Never invent ready=true. */
export function resolveMediaCapabilityReadiness(
  probes: readonly MediaAdapterProbe[],
): MediaCapabilityReadiness[] {
  return MEDIA_CAPABILITY_IDS.map((capabilityId) => {
    const readyProbe = probes.find((probe) => probe.readyCapabilities.includes(capabilityId));
    if (readyProbe) {
      return {
        capabilityId,
        ready: true,
        adapterId: readyProbe.adapterId,
        reason: `Ready via ${readyProbe.adapterId}`,
        localPreferred: readyProbe.localPreferred,
      };
    }
    const unavailable = probes
      .flatMap((probe) => probe.unavailable.filter((item) => item.capabilityId === capabilityId)
        .map((item) => `${probe.adapterId}: ${item.reason}`));
    return {
      capabilityId,
      ready: false,
      reason: unavailable[0] ?? 'No configured adapter reports this capability as ready',
      localPreferred: true,
    };
  });
}

/** Empty probe set → everything unavailable (honest default for domain tests). */
export function unavailableMediaCapabilities(reason = 'No media adapters probed'): MediaCapabilityReadiness[] {
  return MEDIA_CAPABILITY_IDS.map((capabilityId) => ({
    capabilityId,
    ready: false,
    reason,
    localPreferred: true,
  }));
}
