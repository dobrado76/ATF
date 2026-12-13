import type { EntitySummary } from '../../shared/contracts';
import {
  holdCollectionRefresh,
  releaseCollectionRefresh,
  useAppStore,
} from '../state/appStore';
import { flashStatus } from '../state/statusBar';

export function displayOrderUpdates(
  next: EntitySummary[],
): { id: string; displayOrder: number }[] {
  const updates: { id: string; displayOrder: number }[] = [];
  for (let i = 0; i < next.length; i++) {
    const displayOrder = i * 10;
    const row = next[i]!;
    if (row.displayOrder !== displayOrder) updates.push({ id: row.id, displayOrder });
  }
  return updates;
}

type OrderUpdate = { id: string; displayOrder: number };

let queued: OrderUpdate[] = [];
let draining = false;

/** Move the list immediately, then write only the rows whose order changed. */
export function commitDisplayOrder(next: EntitySummary[]): void {
  const updates = displayOrderUpdates(next);
  if (updates.length === 0) return;
  useAppStore.getState().patchDisplayOrders(updates);
  for (const update of updates) {
    const index = queued.findIndex((item) => item.id === update.id);
    if (index >= 0) queued[index] = update;
    else queued.push(update);
  }
  if (!draining) {
    draining = true;
    void drainDisplayOrder();
  }
}

async function drainDisplayOrder(): Promise<void> {
  holdCollectionRefresh();
  try {
    while (queued.length > 0) {
      const batch = queued;
      queued = [];
      for (const update of batch) {
        const detail = await window.mmg.entities.get(update.id);
        if (!detail) continue;
        if (detail.record.displayOrder === update.displayOrder) continue;
        const res = await window.mmg.entities.save({
          id: detail.summary.id,
          record: { displayOrder: update.displayOrder },
          expectedRevision: detail.revision,
        });
        if (!res.ok) {
          const detailMsg = res.findings?.map((f) => f.message).filter(Boolean).join('; ');
          throw new Error(detailMsg || res.message || `Failed to reorder ${detail.summary.title ?? update.id}`);
        }
      }
    }
  } catch (error) {
    queued = [];
    flashStatus(error instanceof Error ? error.message : 'Reorder failed');
    releaseCollectionRefresh();
    draining = false;
    await useAppStore.getState().refresh();
    return;
  }
  releaseCollectionRefresh();
  draining = false;
  if (queued.length > 0) {
    draining = true;
    void drainDisplayOrder();
    return;
  }
  await useAppStore.getState().refresh();
}
