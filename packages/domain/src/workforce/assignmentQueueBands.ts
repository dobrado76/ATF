/**
 * Status-priority bands for the Assignments FIFO queue.
 * Band 0 Executing (top) → Band 1 Active → Band 2 Failed (bottom).
 * Within each band, persisted `queueOrder` is ascending FIFO.
 */
export type AssignmentQueueBand = 0 | 1 | 2;

export function assignmentQueueBand(input: {
  id: string;
  status?: string;
  lifecycle?: string;
  runningTaskIds?: readonly string[];
}): AssignmentQueueBand {
  const id = String(input.id ?? '');
  const life = String(input.lifecycle ?? '');
  const status = String(input.status ?? '');
  const running = new Set((input.runningTaskIds ?? []).map(String));
  if (running.has(id) || life === 'executing') return 0;
  if (life === 'failed' || status === 'failed') return 2;
  return 1;
}

/**
 * Rebuild an ordered id list so band priority is never violated while keeping
 * the relative order of ids that share a band (from the drag result).
 */
export function clampOrderedTaskIdsToBands(
  orderedTaskIds: readonly string[],
  bandById: ReadonlyMap<string, AssignmentQueueBand>,
): string[] {
  const bands: [string[], string[], string[]] = [[], [], []];
  for (const raw of orderedTaskIds) {
    const id = String(raw ?? '').trim();
    if (!id) continue;
    const band = bandById.get(id) ?? 1;
    bands[band].push(id);
  }
  return [...bands[0], ...bands[1], ...bands[2]];
}
