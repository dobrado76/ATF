import type { MediaCapabilityId, MediaCapabilityReadiness } from '../creativeProduction/types.js';
import type { MediaManagerAction, MediaManagerActionId, MediaManagerCategory, UniversalMediaAsset } from './types.js';

export const MEDIA_MANAGER_ACTIONS: readonly MediaManagerAction[] = [
  { id: 'generate_similar', label: 'Generate similar', capabilityId: 'text_to_image', categories: ['image', 'screenshot'], showWhenUnavailable: true },
  { id: 'edit', label: 'Edit', capabilityId: 'image_to_image', categories: ['image', 'screenshot'], showWhenUnavailable: true },
  { id: 'inpaint', label: 'Inpaint', capabilityId: 'inpainting', categories: ['image'], showWhenUnavailable: true },
  { id: 'upscale', label: 'Upscale', capabilityId: 'image_upscaling', categories: ['image', 'screenshot'], showWhenUnavailable: true },
  { id: 'remove_background', label: 'Remove background', capabilityId: 'image_to_image', categories: ['image'], showWhenUnavailable: true },
  { id: 'analyse', label: 'Analyse', capabilityId: 'media_analysis', categories: ['image', 'screenshot', 'video', 'audio', 'voice'], showWhenUnavailable: true },
  { id: 'animate', label: 'Animate', capabilityId: 'image_to_video', categories: ['image'], showWhenUnavailable: true },
  { id: 'convert_format', label: 'Convert format', capabilityId: 'ffmpeg_processing', categories: ['image', 'video', 'audio', 'soundtrack', 'sound_effect', 'voice'], showWhenUnavailable: true },
  { id: 'use_as_reference', label: 'Use as reference', categories: ['image', 'screenshot'] },
  { id: 'transcribe', label: 'Transcribe', capabilityId: 'speech_to_text', categories: ['video', 'audio', 'voice', 'soundtrack'], showWhenUnavailable: true },
  { id: 'summarise', label: 'Summarise', capabilityId: 'media_analysis', categories: ['video', 'audio', 'voice', 'transcript'], showWhenUnavailable: true },
  { id: 'extract_frames', label: 'Extract frames', capabilityId: 'ffmpeg_processing', categories: ['video', 'animation'], showWhenUnavailable: true },
  { id: 'generate_subtitles', label: 'Generate subtitles', capabilityId: 'subtitle_generation', categories: ['video', 'audio', 'voice'], showWhenUnavailable: true },
  { id: 'translate', label: 'Translate', capabilityId: 'text_translation', categories: ['transcript', 'subtitle', 'voice'], showWhenUnavailable: true },
  { id: 'create_voiceover', label: 'Generate voiceover', capabilityId: 'text_to_speech', categories: ['transcript', 'video'], showWhenUnavailable: true },
  { id: 'trim', label: 'Trim', capabilityId: 'ffmpeg_processing', categories: ['video', 'audio', 'voice', 'soundtrack'], showWhenUnavailable: true },
  { id: 'create_short', label: 'Create shorter version', capabilityId: 'video_compositing', categories: ['video'], showWhenUnavailable: true },
  { id: 'analyse_scenes', label: 'Analyse scenes', capabilityId: 'media_analysis', categories: ['video'], showWhenUnavailable: true },
  { id: 'clean_up', label: 'Clean up', capabilityId: 'audio_mixing', categories: ['audio', 'voice', 'soundtrack', 'sound_effect'], showWhenUnavailable: true },
  { id: 'normalise', label: 'Normalise', capabilityId: 'audio_mixing', categories: ['audio', 'voice', 'soundtrack'], showWhenUnavailable: true },
  { id: 'mix', label: 'Mix', capabilityId: 'audio_mixing', categories: ['audio', 'soundtrack', 'sound_effect'], showWhenUnavailable: true },
  { id: 'use_as_narration', label: 'Use as narration', categories: ['voice', 'audio'] },
  { id: 'preview_3d', label: 'Preview', categories: ['model_3d'] },
  { id: 'render', label: 'Render', capabilityId: 'animation_rendering', categories: ['model_3d'], showWhenUnavailable: true },
  { id: 'generate_turntable', label: 'Generate turntable', capabilityId: 'animation_rendering', categories: ['model_3d'], showWhenUnavailable: true },
  { id: 'extract_preview', label: 'Extract preview', capabilityId: 'media_analysis', categories: ['model_3d'], showWhenUnavailable: true },
  { id: 'attach_to_work', label: 'Attach to work', categories: ['image', 'screenshot', 'video', 'audio', 'voice', 'model_3d', 'presentation', 'transcript'] },
  { id: 'send_to_cosner', label: 'Send to Cosner', categories: ['screenshot', 'image'] },
  { id: 'open_in_creative', label: 'Open in Creative Studio', categories: ['image', 'video', 'audio', 'presentation', 'animation'] },
  { id: 'recreate', label: 'Reuse settings', categories: ['image', 'video', 'audio', 'voice'] },
  { id: 'export', label: 'Export', categories: ['image', 'screenshot', 'video', 'audio', 'voice', 'soundtrack', 'sound_effect', 'model_3d', 'presentation'] },
  { id: 'copy_clipboard', label: 'Copy image', categories: ['image', 'screenshot'] },
] as const;

export type ResolvedMediaAction = MediaManagerAction & {
  available: boolean;
  reason?: string;
  adapterId?: string;
};

export function actionsForAsset(
  asset: Pick<UniversalMediaAsset, 'category' | 'generatorTool' | 'prompt'>,
  readiness: readonly MediaCapabilityReadiness[],
): ResolvedMediaAction[] {
  const byCap = new Map(readiness.map((item) => [item.capabilityId, item]));
  return MEDIA_MANAGER_ACTIONS
    .filter((action) => action.categories.includes(asset.category))
    .map((action) => {
      if (!action.capabilityId) {
        if (action.id === 'recreate' && !asset.prompt && !asset.generatorTool) {
          return { ...action, available: false, reason: 'No generation settings stored on this asset.' };
        }
        return { ...action, available: true };
      }
      const cap = byCap.get(action.capabilityId as MediaCapabilityId);
      if (cap?.ready) {
        return { ...action, available: true, adapterId: cap.adapterId, reason: cap.reason };
      }
      return {
        ...action,
        available: false,
        reason: cap?.reason ?? 'Capability not ready',
        adapterId: cap?.adapterId,
      };
    })
    .filter((action) => action.available || action.showWhenUnavailable);
}

export function actionById(id: MediaManagerActionId): MediaManagerAction | undefined {
  return MEDIA_MANAGER_ACTIONS.find((item) => item.id === id);
}

export function categoryFromMime(mimeType: string, hint?: MediaManagerCategory): MediaManagerCategory {
  if (hint) return hint;
  const mime = mimeType.toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.includes('model') || mime.includes('gltf') || mime.includes('obj')) return 'model_3d';
  return 'other';
}
