/**
 * Install Emberforge, Meridian and Watershed under F:\Sites-MMG\MMG-Demo-Libraries
 * (or --home). Does not open the Electron app.
 *
 *   npx tsx scripts/install-demo-libraries.ts
 *   npx tsx scripts/install-demo-libraries.ts --home F:\Sites-MMG\MMG-Demo-Libraries
 */
import fs from 'node:fs';
import path from 'node:path';
import { DEMO_PACKAGES, generateDemoLibrary, readDemoMarker, readLibrarySummary } from '@mmg/domain';

function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

const home = path.resolve(argValue('--home') ?? 'F:\\Sites-MMG\\MMG-Demo-Libraries');
fs.mkdirSync(home, { recursive: true });

for (const pkg of DEMO_PACKAGES) {
  const target = path.join(home, pkg.id);
  if (fs.existsSync(path.join(target, 'mmg.json'))) {
    const marker = readDemoMarker(target);
    const summary = readLibrarySummary(target);
    console.log(`skip  ${pkg.name} — already at ${target}${summary ? ` (${summary.name})` : ''}${marker ? ` [${marker.packageId}]` : ''}`);
    continue;
  }
  if (fs.existsSync(target) && fs.readdirSync(target).length > 0) {
    console.error(`fail  ${pkg.name} — ${target} exists and is not empty`);
    process.exitCode = 1;
    continue;
  }
  fs.mkdirSync(target, { recursive: true });
  generateDemoLibrary(pkg, target);
  console.log(`ok    ${pkg.name} → ${target}`);
}

console.log(`\nDemo home: ${home}`);
console.log('In MCC: Select library → Demo libraries → Open (or Refresh if already open).');
