import {
  getIllustration,
  ILLUSTRATION_SURFACES,
  ILLUSTRATION_SURFACE_LABELS,
  listIllustrationSummaries,
  type IllustrationSurface,
} from '@mmg/domain/illustrations';

const isSurface = (value: unknown): value is IllustrationSurface =>
  typeof value === 'string' && (ILLUSTRATION_SURFACES as readonly string[]).includes(value);

/**
 * Application-resource illustrations. No library root required; never writes.
 */
export const illustrationsService = {
  list(input: { surface?: string } = {}) {
    const surface = isSurface(input.surface) ? input.surface : undefined;
    return {
      ok: true as const,
      surfaces: ILLUSTRATION_SURFACES.map((id) => ({ id, label: ILLUSTRATION_SURFACE_LABELS[id] })),
      illustrations: listIllustrationSummaries(surface),
    };
  },

  get(id: string) {
    const illustration = getIllustration(id);
    if (!illustration) return { ok: false as const, message: 'Demonstration not found.', code: 'not_found' };
    return { ok: true as const, illustration };
  },
};
