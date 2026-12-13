#!/usr/bin/env tsx
import path from 'node:path';
import { initLibrary } from '@mmg/domain';

function getArg(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

const root = getArg('--path');
if (!root) {
  console.error('Usage: npm run init-library -- --path <library-root>');
  process.exit(1);
}

const result = initLibrary({
  root: path.resolve(root),
  name: getArg('--name'),
  timeZone: getArg('--timezone'),
});

console.log(`Initialized library ${result.libraryId} at ${result.root}`);
