import type { MediaLifecycleLayer } from './types.js';

const LAYER_LABEL: Record<MediaLifecycleLayer, string> = {
  asset: 'Media Asset (Media Manager)',
  production_project: 'Media Production Project (timeline / assembly)',
  rendered_deliverable: 'Rendered Deliverable (Deliverables Registry)',
  publication_record: 'Publication Record (platform distribution)',
};

/** Refuse collapsing layers — ids from one layer must not be treated as another. */
export function assertLifecycleLayer(
  value: { id: string; layer: MediaLifecycleLayer },
  expected: MediaLifecycleLayer,
): { ok: true } | { ok: false; message: string } {
  if (value.layer === expected) return { ok: true };
  return {
    ok: false,
    message:
      `Refusing to treat ${value.id} as ${LAYER_LABEL[expected]}. `
      + `It is a ${LAYER_LABEL[value.layer]}. Assets, projects, deliverables and publications are related but not interchangeable.`,
  };
}

export function describeMultimediaLifecycle(): string {
  return [
    'Research & sources → Media generation (assets)',
    '→ Media production project (timeline / assembly)',
    '→ Rendered deliverable (verified output)',
    '→ Editorial review & HITL approval',
    '→ Publication record (YouTube / Spotify / RSS / …)',
    '→ Analytics & organisational learning',
  ].join(' ');
}

export function layerForPrefix(id: string): MediaLifecycleLayer | undefined {
  if (id.startsWith('MMA') || id.startsWith('MASSET')) return 'asset';
  if (id.startsWith('MPDOC') || id.startsWith('MPROJ')) return 'production_project';
  if (id.startsWith('ODLV') || id.startsWith('DEL')) return 'rendered_deliverable';
  if (id.startsWith('PUBREC') || id.startsWith('PUBPKG')) return 'publication_record';
  return undefined;
}
