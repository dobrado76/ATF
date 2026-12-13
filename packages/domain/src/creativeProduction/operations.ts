/** Typed media operations for Universal Media Services (provider-agnostic). */

export const MEDIA_OPERATIONS = [
  'image.generate',
  'image.edit',
  'image.inpaint',
  'image.outpaint',
  'image.upscale',
  'image.analyse',
  'video.generate',
  'video.edit',
  'video.transcribe',
  'video.analyse',
  'video.render',
  'audio.transcribe',
  'audio.synthesise',
  'audio.translate',
  'audio.process',
  'audio.diarise',
  'text.translate',
  'subtitles.generate',
  'subtitles.translate',
  'presentation.create',
  'presentation.render',
  'three_d.generate',
  'three_d.render',
  'meeting.capture',
  'meeting.analyse',
  'notebooklm.audio_overview',
  'notebooklm.video_overview',
  'notebooklm.infographic',
  'notebooklm.package',
] as const;

export type MediaOperation = (typeof MEDIA_OPERATIONS)[number];

export function isMediaOperation(value: string): value is MediaOperation {
  return (MEDIA_OPERATIONS as readonly string[]).includes(value);
}
