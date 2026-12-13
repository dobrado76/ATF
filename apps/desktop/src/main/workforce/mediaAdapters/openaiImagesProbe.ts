import type { MediaAdapterProbe } from '@mmg/domain/workforce';
import { resolveImageProviderConfig } from '../mediaServicesService.js';

/** Honest probe: image generation is ready only when AI is enabled and an OpenAI or Gemini provider is configured. */
export function probeOpenAiImages(): MediaAdapterProbe {
  const resolved = resolveImageProviderConfig();
  if (!resolved.ok) {
    return {
      adapterId: 'openai_images',
      readyCapabilities: [],
      unavailable: [
        { capabilityId: 'text_to_image', reason: resolved.message },
        { capabilityId: 'image_to_image', reason: resolved.message },
      ],
      localPreferred: false,
    };
  }
  const adapterId = resolved.provider === 'gemini' ? 'gemini_images' : 'openai_images';
  return {
    adapterId,
    readyCapabilities: ['text_to_image'],
    unavailable: [
      { capabilityId: 'image_to_image', reason: `Image-to-image edit is not wired on the ${resolved.provider} adapter yet.` },
      { capabilityId: 'inpainting', reason: `Inpainting is not wired on the ${resolved.provider} adapter yet.` },
      { capabilityId: 'image_upscaling', reason: `Upscaling is not wired on the ${resolved.provider} adapter yet.` },
    ],
    localPreferred: /localhost|127\.0\.0\.1/i.test(resolved.baseUrl),
  };
}
