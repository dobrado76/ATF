import type { QuantityProvenance, ResourceQuantity, ResourceUnit } from './types.js';

export function qty(input: {
  unit: ResourceUnit;
  value?: number;
  low?: number;
  high?: number;
  provenance: QuantityProvenance;
  note?: string;
}): ResourceQuantity {
  return {
    unit: input.unit,
    provenance: input.provenance,
    ...(input.value != null ? { value: input.value } : {}),
    ...(input.low != null ? { low: input.low } : {}),
    ...(input.high != null ? { high: input.high } : {}),
    ...(input.note ? { note: input.note } : {}),
  };
}

export function unknownQty(unit: ResourceUnit, note?: string): ResourceQuantity {
  return qty({ unit, provenance: 'unknown', note: note ?? 'Quantity unknown — not treated as zero.' });
}

export function missingQty(unit: ResourceUnit, note?: string): ResourceQuantity {
  return qty({ unit, provenance: 'missing', note: note ?? 'Not observed on authoritative records.' });
}

/** Planning midpoint when ranges exist; unknown/missing → undefined (never 0). */
export function planningAmount(q: ResourceQuantity): number | undefined {
  if (q.provenance === 'unknown' || q.provenance === 'missing') return undefined;
  if (q.value != null && Number.isFinite(q.value)) return q.value;
  if (q.low != null && q.high != null) return (q.low + q.high) / 2;
  if (q.low != null) return q.low;
  if (q.high != null) return q.high;
  return undefined;
}

export function addConsumed(base: ResourceQuantity, amount: number, provenance: QuantityProvenance = 'observed'): ResourceQuantity {
  const current = base.value ?? 0;
  return {
    ...base,
    value: Number((current + amount).toFixed(6)),
    provenance,
    note: base.note,
  };
}

export function availableCapacity(pool: {
  capacity: ResourceQuantity;
  reserved: ResourceQuantity;
  allocated: ResourceQuantity;
  hardLimit?: number;
}): number | undefined {
  const capacity = planningAmount(pool.capacity);
  if (capacity == null) return undefined;
  const reserved = pool.reserved.value ?? 0;
  const allocated = pool.allocated.value ?? 0;
  const hard = pool.hardLimit != null ? Math.min(capacity, pool.hardLimit) : capacity;
  return Number((hard - reserved - allocated).toFixed(6));
}
