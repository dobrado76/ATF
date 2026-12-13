#!/usr/bin/env tsx
import path from 'node:path';
import { rebuildIndex, LibraryQuery } from '@mmg/domain';

function getArg(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

const root = getArg('--path');
if (!root) {
  console.error('Usage: npm run rebuild-index -- --path <library-root>');
  process.exit(1);
}

const index = rebuildIndex(path.resolve(root));
const query = new LibraryQuery(index);
console.log(
  JSON.stringify(
    {
      libraryId: index.libraryId,
      entityCount: index.entities.length,
      ipCount: query.listIps().length,
      assetCount: query.listAssets().length,
      missingCoverage: query.missingCoverage().length,
      findings: query.findings().length,
    },
    null,
    2,
  ),
);
