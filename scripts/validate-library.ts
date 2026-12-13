#!/usr/bin/env tsx
import path from 'node:path';
import { validateLibrary } from '@mmg/domain';

function getArg(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

const root = getArg('--path');
if (!root) {
  console.error('Usage: npm run validate-library -- --path <library-root>');
  process.exit(1);
}

const result = validateLibrary(path.resolve(root));
for (const finding of result.findings) {
  const loc = finding.path ?? '';
  console.log(`[${finding.severity}] ${finding.code}: ${finding.message} ${loc}`);
}

if (!result.ok) {
  console.error(`Validation failed with ${result.findings.length} finding(s).`);
  process.exit(1);
}

console.log('Library validation passed.');
