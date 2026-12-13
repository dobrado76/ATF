/**
 * Packaged-install smoke checklist runner (documentation + local path checks).
 * Full install/uninstall requires a Windows VM and the built NSIS artifact.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const releaseDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../releases',
);

const checklist = [
  'Install NSIS package on Windows x64',
  'Launch without auto-opening fixtures',
  'Open library → rebuild index → edit asset → save',
  'Relaunch restores settings/route',
  'Uninstall preserves library directory',
];

const exists = fs.existsSync(releaseDir);
const installer =
  exists
    ? fs.readdirSync(releaseDir).find((n) => /^Business-Control-Centre-.*-win-x64\.exe$/i.test(n))
    : undefined;
const checksums = exists && fs.existsSync(path.join(releaseDir, 'SHA256SUMS.txt'));

console.log(
  JSON.stringify(
    {
      releaseDir,
      exists,
      installer: installer ?? null,
      checksums,
      checklist,
    },
    null,
    2,
  ),
);

if (!exists || !installer) {
  console.error('Release artifacts not found — run npm run dist before packaged smoke.');
  process.exitCode = 0; // soft: packaging may be deferred in CI without code signing
} else if (!checksums) {
  console.warn('SHA256SUMS.txt missing — run npm run checksum:release');
}
