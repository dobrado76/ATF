/**
 * Headless smoke for Phase 3–4 desktop library wiring (no Electron window required).
 * Covers index queries plus atomic save / stale-revision conflict behaviour.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LibraryQuery,
  atomicWriteJson,
  computeRevisionToken,
  findProductRoot,
  privateLibrary,
  rebuildIndex,
} from '@mmg/domain';

const fixture = privateLibrary(
  'lsm-studio-complete',
  findProductRoot(path.dirname(fileURLToPath(import.meta.url))),
);

const index = rebuildIndex(fixture);
const query = new LibraryQuery(index);

assert.equal(query.listIps().length, 3, 'expected 3 pilot IPs');
assert.ok(query.listAssets().length >= 9, 'expected pilot assets');
assert.ok(
  query.listIps().some((ip) => (ip.title ?? '').includes('LSM')),
  'LSM Studio IP missing',
);
assert.ok(query.missingCoverage().length > 0, 'expected some coverage gaps');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-smoke-edit-'));
const pub = query.listByType('publication')[0];
assert.ok(pub, 'expected a publication in fixture');
const sourcePath = path.join(fixture, pub.path);
const targetPath = path.join(tmp, 'publication.json');
fs.copyFileSync(sourcePath, targetPath);
const original = JSON.parse(fs.readFileSync(targetPath, 'utf8')) as Record<string, unknown>;
const rev1 = computeRevisionToken(targetPath);

const saved = atomicWriteJson({
  absolutePath: targetPath,
  record: { ...original, title: `${String(original.title)} (smoke)` },
  expectedRevision: rev1,
  backup: true,
});
assert.equal(saved.ok, true, 'expected successful atomic save');

fs.writeFileSync(
  targetPath,
  JSON.stringify({ ...original, title: 'External conflict' }, null, 2),
  'utf8',
);
const conflict = atomicWriteJson({
  absolutePath: targetPath,
  record: { ...original, title: 'Should not win' },
  expectedRevision: saved.ok ? saved.revision : rev1,
});
assert.equal(conflict.ok, false, 'expected stale revision rejection');
if (!conflict.ok) assert.equal(conflict.code, 'stale_revision');
assert.equal(
  JSON.parse(fs.readFileSync(targetPath, 'utf8')).title,
  'External conflict',
  'external edit must be preserved',
);

fs.rmSync(tmp, { recursive: true, force: true });

console.log(
  JSON.stringify(
    {
      ok: true,
      ips: query.listIps().length,
      assets: query.listAssets().length,
      missingCoverage: query.missingCoverage().length,
      editSmoke: { save: true, conflictRejected: true },
      routes: [
        '/',
        '/ip',
        '/assets',
        '/coverage',
        '/projects',
        '/campaigns',
        '/import',
        '/search',
        '/ai',
        '/integrations',
        '/validation',
        '/settings',
      ],
    },
    null,
    2,
  ),
);
