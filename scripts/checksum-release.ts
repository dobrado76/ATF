import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const releaseDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../releases',
);

if (!fs.existsSync(releaseDir)) {
  console.error(`No release directory at ${releaseDir}. Run npm run dist first.`);
  process.exit(1);
}

const lines: string[] = [];
for (const name of fs.readdirSync(releaseDir).sort()) {
  const full = path.join(releaseDir, name);
  if (!fs.statSync(full).isFile()) continue;
  if (!/\.(exe|yml|yaml|blockmap)$/i.test(name) && !name.endsWith('.exe')) continue;
  const hash = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
  lines.push(`${hash}  ${name}`);
  console.log(`${hash}  ${name}`);
}

fs.writeFileSync(path.join(releaseDir, 'SHA256SUMS.txt'), `${lines.join('\n')}\n`, 'utf8');
console.log(`Wrote ${path.join(releaseDir, 'SHA256SUMS.txt')}`);
