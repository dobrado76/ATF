import {
  MCC_MFE_FIELD_KEYS,
  MFE_META_FORMAT,
  type MccMfeFieldKey,
  type MfeMetaDocument,
} from './types.js';

export type MfeMetaMergeResult =
  | { ok: true; document: MfeMetaDocument; wroteKeys: MccMfeFieldKey[]; changed: boolean }
  | { ok: false; reason: 'malformed' | 'format_mismatch'; message: string };

const MCC_KEY_SET = new Set<string>(MCC_MFE_FIELD_KEYS);

/**
 * Merge MCC-owned keys into an existing `mfe_meta` document.
 * Preserves every unrelated key. Never replaces the whole stream with MCC-only values.
 */
export function mergeMfeMetaProjection(input: {
  existingText: string | null;
  mccValues: Partial<Record<MccMfeFieldKey, string | number | boolean | string[] | null>>;
  updatedAt?: string;
}): MfeMetaMergeResult {
  let base: MfeMetaDocument;

  if (!input.existingText?.trim()) {
    base = {
      format: MFE_META_FORMAT,
      version: 1,
      updatedAt: input.updatedAt ?? new Date().toISOString(),
      values: {},
    };
  } else {
    let parsed: unknown;
    try {
      parsed = JSON.parse(input.existingText);
    } catch {
      return {
        ok: false,
        reason: 'malformed',
        message: 'Existing mfe_meta is not valid JSON; left unchanged.',
      };
    }
    const validated = softParseMfeMeta(parsed);
    if (!validated) {
      return {
        ok: false,
        reason: 'format_mismatch',
        message: 'Existing mfe_meta is not MyFileExplorer.UserMetadata v1; left unchanged.',
      };
    }
    base = validated;
  }

  const nextValues: MfeMetaDocument['values'] = { ...base.values };
  const wroteKeys: MccMfeFieldKey[] = [];
  let changed = false;

  for (const key of MCC_MFE_FIELD_KEYS) {
    if (!(key in input.mccValues)) continue;
    const next = input.mccValues[key];
    if (next === undefined) continue;
    const prev = nextValues[key];
    if (sameScalarOrList(prev, next)) {
      wroteKeys.push(key);
      continue;
    }
    if (next === null) {
      if (key in nextValues) {
        delete nextValues[key];
        changed = true;
      }
    } else {
      nextValues[key] = next;
      changed = true;
    }
    wroteKeys.push(key);
  }

  // Guard: never drop non-MCC keys that existed before
  for (const [key, value] of Object.entries(base.values)) {
    if (MCC_KEY_SET.has(key)) continue;
    if (!(key in nextValues)) {
      nextValues[key] = value;
      changed = true;
    }
  }

  if (!changed) {
    return { ok: true, document: base, wroteKeys, changed: false };
  }

  return {
    ok: true,
    document: {
      format: MFE_META_FORMAT,
      version: 1,
      updatedAt: input.updatedAt ?? new Date().toISOString(),
      values: nextValues,
    },
    wroteKeys,
    changed: true,
  };
}

export function softParseMfeMeta(raw: unknown): MfeMetaDocument | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.format !== MFE_META_FORMAT) return null;
  if (obj.version !== 1) return null;
  if (!obj.values || typeof obj.values !== 'object' || Array.isArray(obj.values)) return null;
  return {
    format: MFE_META_FORMAT,
    version: 1,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date(0).toISOString(),
    values: { ...(obj.values as MfeMetaDocument['values']) },
  };
}

export function stripMccOwnedMfeKeys(existingText: string | null): MfeMetaMergeResult {
  if (!existingText?.trim()) {
    return {
      ok: true,
      document: {
        format: MFE_META_FORMAT,
        version: 1,
        updatedAt: new Date().toISOString(),
        values: {},
      },
      wroteKeys: [],
      changed: false,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(existingText);
  } catch {
    return { ok: false, reason: 'malformed', message: 'Existing mfe_meta is not valid JSON.' };
  }
  const validated = softParseMfeMeta(parsed);
  if (!validated) {
    return {
      ok: false,
      reason: 'format_mismatch',
      message: 'Existing mfe_meta is not MyFileExplorer.UserMetadata v1.',
    };
  }
  const nextValues: MfeMetaDocument['values'] = {};
  let changed = false;
  for (const [key, value] of Object.entries(validated.values)) {
    if (MCC_KEY_SET.has(key)) {
      changed = true;
      continue;
    }
    nextValues[key] = value;
  }
  return {
    ok: true,
    document: {
      format: MFE_META_FORMAT,
      version: 1,
      updatedAt: new Date().toISOString(),
      values: nextValues,
    },
    wroteKeys: [],
    changed,
  };
}

function sameScalarOrList(
  a: string | number | boolean | string[] | null | undefined,
  b: string | number | boolean | string[] | null | undefined,
): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    if (a.length !== b.length) return false;
    return a.every((v, i) => v === b[i]);
  }
  return a === b;
}
