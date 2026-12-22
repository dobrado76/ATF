#!/usr/bin/env node
// Generates TypeScript interfaces from the canonical JSON Schemas.
// Deterministic output so it can be committed and diffed. Run: npm run generate:types -w @mmg/schemas
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const schemasRoot = path.resolve(here, '..');
const entitiesDir = path.resolve(schemasRoot, 'entities');
const outFile = path.resolve(schemasRoot, 'src', 'generated.ts');

function tsType(schema, schemasRoot) {
  if (!schema || typeof schema !== 'object') return 'unknown';
  if (schema.$ref) {
    if (typeof schema.$ref === 'string' && schema.$ref.includes('asset-link')) {
      const link = JSON.parse(
        fs.readFileSync(path.join(schemasRoot, 'common/asset-link.schema.json'), 'utf8'),
      );
      return tsType(link, schemasRoot);
    }
    return 'string'; // entity-id refs resolve to branded strings
  }
  if (Array.isArray(schema.enum)) {
    return schema.enum.map((v) => JSON.stringify(v)).join(' | ');
  }
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  switch (schema.type) {
    case 'string':
      return 'string';
    case 'number':
    case 'integer':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      return `Array<${tsType(schema.items, schemasRoot)}>`;
    case 'object':
      if (schema.properties) {
        const required = new Set(schema.required ?? []);
        const inner = Object.entries(schema.properties)
          .map(([k, v]) => {
            const opt = required.has(k) ? '' : '?';
            return `${JSON.stringify(k)}${opt}: ${tsType(v, schemasRoot)}`;
          })
          .join('; ');
        return `{ ${inner} }`;
      }
      return 'Record<string, unknown>';
    default:
      return 'unknown';
  }
}

function interfaceName(title, id) {
  const base = (title ?? id ?? 'Entity').replace(/^MMG\s*/i, '').replace(/[^A-Za-z0-9]/g, ' ');
  const pascal = base
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');
  return `${pascal}Generated`;
}

const files = fs.readdirSync(entitiesDir).filter((f) => f.endsWith('.schema.json')).sort();
const blocks = [
  '// AUTO-GENERATED from packages/schemas/entities/*.schema.json — do not edit by hand.',
  '// Run `npm run generate:types -w @mmg/schemas` to regenerate.',
  '',
];

for (const file of files) {
  const schema = JSON.parse(fs.readFileSync(path.join(entitiesDir, file), 'utf8'));
  const name = interfaceName(schema.title, schema.$id);
  const required = new Set(schema.required ?? []);
  const props = Object.entries(schema.properties ?? {});
  blocks.push(`export interface ${name} {`);
  for (const [key, value] of props) {
    const optional = required.has(key) ? '' : '?';
    blocks.push(`  ${JSON.stringify(key)}${optional}: ${tsType(value, schemasRoot)};`);
  }
  blocks.push('}', '');
}

const output = blocks.join('\n');
const relativeOutFile = path.relative(process.cwd(), outFile);

if (process.argv.includes('--check')) {
  const current = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
  // Compare content, not line endings: Windows checkouts may convert LF to CRLF.
  if (current.replace(/\r\n/g, '\n') !== output) {
    console.error(
      `Generated schema types are stale: ${relativeOutFile}. Run npm run generate:types -w @mmg/schemas.`,
    );
    process.exitCode = 1;
  } else {
    console.log(`Generated schema types are current: ${relativeOutFile}`);
  }
} else {
  fs.writeFileSync(outFile, output, 'utf8');
  console.log(`Generated ${files.length} interfaces → ${relativeOutFile}`);
}
