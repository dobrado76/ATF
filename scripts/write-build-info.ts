import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeBuildInfo } from '../apps/desktop/src/main/remoteUpdate/stamp.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const info = writeBuildInfo(repoRoot);
console.log(`Wrote build info ${info.version} ${info.sourceStamp.slice(0, 12)}`);
