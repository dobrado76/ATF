import path from 'node:path';
import { backupLibrary, migrateLibrarySchema, restoreLibrary } from '@mmg/domain';

function arg(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  if (idx < 0) return undefined;
  return process.argv[idx + 1];
}

const command = process.argv[2];

if (command === 'backup') {
  const library = arg('--library');
  const out = arg('--out');
  if (!library || !out) {
    console.error('Usage: backup --library <path> --out <parentDir>');
    process.exit(1);
  }
  const result = backupLibrary({ libraryRoot: library, backupParent: out });
  console.log(JSON.stringify(result, null, 2));
} else if (command === 'restore') {
  const backup = arg('--backup');
  const target = arg('--target');
  const force = process.argv.includes('--force');
  if (!backup || !target) {
    console.error('Usage: restore --backup <path> --target <path> [--force]');
    process.exit(1);
  }
  const result = restoreLibrary({ backupRoot: backup, targetRoot: target, force });
  console.log(JSON.stringify(result, null, 2));
} else if (command === 'migrate') {
  const library = arg('--library');
  if (!library) {
    console.error('Usage: migrate --library <path>');
    process.exit(1);
  }
  const report = migrateLibrarySchema(path.resolve(library));
  console.log(JSON.stringify(report, null, 2));
} else {
  console.error('Commands: backup | restore | migrate');
  process.exit(1);
}
