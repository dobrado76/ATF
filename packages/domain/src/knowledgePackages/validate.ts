import {
  KNOWLEDGE_PACKAGE_SCHEMA,
  KNOWLEDGE_PACKAGE_SCHEMA_VERSION,
  type KnowledgePackageManifest,
  type KnowledgePackageValidationFinding,
} from './types.js';

const SCOPES = new Set(['global_shared', 'business', 'repository', 'project', 'owner_private']);
const AUTHORITIES = new Set(['advisory', 'mandatory']);

export function validateKnowledgePackageManifest(value: unknown): {
  ok: boolean;
  manifest?: KnowledgePackageManifest;
  findings: KnowledgePackageValidationFinding[];
} {
  const findings: KnowledgePackageValidationFinding[] = [];
  if (!value || typeof value !== 'object') {
    return {
      ok: false,
      findings: [{ severity: 'error', code: 'invalid-manifest', message: 'Package manifest must be a JSON object.' }],
    };
  }
  const row = value as Record<string, unknown>;

  if (row.schema !== KNOWLEDGE_PACKAGE_SCHEMA) {
    findings.push({
      severity: 'error',
      code: 'invalid-manifest',
      message: `Expected schema ${KNOWLEDGE_PACKAGE_SCHEMA}.`,
    });
  }

  if (typeof row.schemaVersion !== 'number') {
    findings.push({
      severity: 'error',
      code: 'unsupported-schema-version',
      message: 'schemaVersion must be a number.',
    });
  } else if (row.schemaVersion > KNOWLEDGE_PACKAGE_SCHEMA_VERSION) {
    findings.push({
      severity: 'error',
      code: 'unsupported-schema-version',
      message: `Unsupported schemaVersion ${row.schemaVersion}; this ATF supports up to ${KNOWLEDGE_PACKAGE_SCHEMA_VERSION}.`,
    });
  } else if (row.schemaVersion < 1) {
    findings.push({
      severity: 'error',
      code: 'unsupported-schema-version',
      message: `Invalid schemaVersion ${row.schemaVersion}.`,
    });
  }

  const required: Array<[string, string]> = [
    ['id', 'string'],
    ['slug', 'string'],
    ['name', 'string'],
    ['description', 'string'],
    ['version', 'string'],
    ['owner', 'string'],
    ['contentRoot', 'string'],
  ];
  for (const [key, kind] of required) {
    if (typeof row[key] !== kind || (kind === 'string' && !(row[key] as string).trim())) {
      findings.push({
        severity: 'error',
        code: 'missing-required-field',
        message: `Manifest field “${key}” is required.`,
        path: key,
      });
    }
  }

  if (typeof row.scope === 'string' && !SCOPES.has(row.scope)) {
    findings.push({
      severity: 'error',
      code: 'invalid-manifest',
      message: `Unknown package scope “${row.scope}”.`,
      path: 'scope',
    });
  } else if (typeof row.scope !== 'string') {
    findings.push({ severity: 'error', code: 'missing-required-field', message: 'Manifest field “scope” is required.', path: 'scope' });
  }

  if (typeof row.authority === 'string' && !AUTHORITIES.has(row.authority)) {
    findings.push({
      severity: 'error',
      code: 'invalid-manifest',
      message: `Unknown authority “${row.authority}”.`,
      path: 'authority',
    });
  }

  if (!Array.isArray(row.dependencies)) {
    findings.push({ severity: 'error', code: 'missing-required-field', message: 'dependencies must be an array.', path: 'dependencies' });
  }
  if (!Array.isArray(row.inventory)) {
    findings.push({ severity: 'error', code: 'missing-required-field', message: 'inventory must be an array.', path: 'inventory' });
  } else {
    const seen = new Set<string>();
    for (const item of row.inventory) {
      if (!item || typeof item !== 'object') {
        findings.push({ severity: 'error', code: 'inventory-mismatch', message: 'Inventory item must be an object.' });
        continue;
      }
      const entry = item as { id?: unknown; relativePath?: unknown };
      if (typeof entry.id !== 'string' || !entry.id.trim()) {
        findings.push({ severity: 'error', code: 'inventory-mismatch', message: 'Inventory item needs a stable id.' });
        continue;
      }
      if (seen.has(entry.id)) {
        findings.push({
          severity: 'error',
          code: 'duplicate-entry',
          message: `Inventory lists duplicate id “${entry.id}”.`,
          path: entry.id,
        });
      }
      seen.add(entry.id);
      if (typeof entry.relativePath !== 'string' || !entry.relativePath.trim()) {
        findings.push({
          severity: 'error',
          code: 'inventory-mismatch',
          message: `Inventory item “${entry.id}” needs relativePath.`,
          path: entry.id,
        });
      }
    }
  }

  const ok = !findings.some((item) => item.severity === 'error');
  return {
    ok,
    findings,
    ...(ok ? { manifest: value as KnowledgePackageManifest } : {}),
  };
}
