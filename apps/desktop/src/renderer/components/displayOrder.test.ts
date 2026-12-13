import { describe, expect, it } from 'vitest';
import type { EntitySummary } from '../../shared/contracts';
import { displayOrderUpdates } from './displayOrder';

function row(id: string, displayOrder?: number): EntitySummary {
  return { id, entityType: 'ip', path: id, title: id, displayOrder };
}

describe('displayOrderUpdates', () => {
  it('writes only the two rows that swapped', () => {
    const next = [row('a', 0), row('c', 20), row('b', 10), row('d', 30)];
    expect(displayOrderUpdates(next)).toEqual([
      { id: 'c', displayOrder: 10 },
      { id: 'b', displayOrder: 20 },
    ]);
  });

  it('numbers a list that has no order yet', () => {
    const next = [row('a'), row('b')];
    expect(displayOrderUpdates(next)).toEqual([
      { id: 'a', displayOrder: 0 },
      { id: 'b', displayOrder: 10 },
    ]);
  });
});
