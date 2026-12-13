import { describe, expect, it } from 'vitest';
import { generateEntityId, isValidEntityId, serializeCanonicalJson } from './index.js';

describe('ids', () => {
  it('generates valid prefixed ULIDs', () => {
    const id = generateEntityId('ASSET');
    expect(isValidEntityId(id, 'ASSET')).toBe(true);
  });

  it('rejects wrong prefix', () => {
    const id = generateEntityId('TASK');
    expect(isValidEntityId(id, 'ASSET')).toBe(false);
  });
});

describe('serializeCanonicalJson', () => {
  it('sorts keys and adds trailing newline', () => {
    const out = serializeCanonicalJson({ b: 1, a: { d: 2, c: 3 } });
    expect(out).toBe('{\n  "a": {\n    "c": 3,\n    "d": 2\n  },\n  "b": 1\n}\n');
  });
});
