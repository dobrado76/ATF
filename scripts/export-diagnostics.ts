/**
 * Write an operational diagnostics snapshot (app/schema/fixture health).
 * Does not include API keys or full library contents.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA_VERSION } from '@mmg/schemas';
import { findProductRoot, privateLibrary, readIndex, validateLibrary } from '@mmg/domain';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
  version: string;
  name: string;
};
const fixture = privateLibrary('lsm-studio-complete', findProductRoot(root));
const outArg = process.argv.indexOf('--out');
const outPath =
  outArg >= 0 && process.argv[outArg + 1]
    ? path.resolve(process.argv[outArg + 1])
    : path.join(root, 'logs', `diagnostics-${new Date().toISOString().replaceAll(/[:.]/g, '-')}.json`);

const validation = fs.existsSync(path.join(fixture, 'mmg.json'))
  ? validateLibrary(fixture)
  : { ok: false, findings: [{ code: 'missing_fixture', message: 'Fixture not found', severity: 'error' }] };
const index = fs.existsSync(fixture) ? readIndex(fixture) : null;

const snapshot = {
  exportedAt: new Date().toISOString(),
  app: { name: pkg.name, version: pkg.version },
  schemaVersion: SCHEMA_VERSION,
  platform: { os: process.platform, arch: process.arch, node: process.version },
  fixture: {
    path: fixture,
    present: fs.existsSync(path.join(fixture, 'mmg.json')),
    entityCount: index?.entities.length ?? null,
    validationOk: validation.ok,
    findingCount: 'findings' in validation ? validation.findings.length : 0,
  },
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ wrote: outPath, snapshot }, null, 2));
