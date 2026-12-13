#!/usr/bin/env tsx
/**
 * Seeds a fictional sample library. It does not describe a real company.
 *
 * Usage:
 *   tsx scripts/seed-sample-library.ts [--path <library-root>] [--force]
 *
 * Default path: sample-library inside MMG-Libraries, next to this repository.
 */
import fs from 'node:fs';
import path from 'node:path';
import { initLibrary, findProductRoot, libraryInsideProductError, privateLibrary } from '@mmg/domain';
import {
  generateEntityId,
  serializeCanonicalJson,
  SCHEMA_VERSION,
} from '@mmg/schemas';
import { SAMPLE_CATALOG, SAMPLE_SUMMARY, SAMPLE_TAGLINE } from './seed-data/sample-catalog.js';

function getArg(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

const force = process.argv.includes('--force');
const defaultRoot = privateLibrary(
  'sample-library',
  findProductRoot(path.resolve(import.meta.dirname, '..')),
);
const libraryRoot = path.resolve(getArg('--path') ?? defaultRoot);
const blocked = libraryInsideProductError(libraryRoot, findProductRoot(path.resolve(import.meta.dirname, '..')));
if (blocked) {
  console.error(blocked);
  process.exit(1);
}
const manifestPath = path.join(libraryRoot, 'mmg.json');

if (fs.existsSync(manifestPath)) {
  if (!force) {
    console.error(
      `Library already exists at ${libraryRoot}. Pass --force to recreate.`,
    );
    process.exit(1);
  }
  fs.rmSync(libraryRoot, { recursive: true, force: true });
}

initLibrary({
  root: libraryRoot,
  name: 'Sample library',
  timeZone: 'UTC',
});

function writeJson(filePath: string, value: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, serializeCanonicalJson(value), 'utf8');
}

function writeMd(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

const now = new Date().toISOString();
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
const orgId = manifest.organisationId as string;

writeJson(path.join(libraryRoot, 'company', 'company.json'), {
  $schema: 'mmg://schemas/company/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: orgId,
  entityType: 'company',
  name: 'Harborlight Press',
  status: 'active',
  createdAt: now,
});
writeMd(
  path.join(libraryRoot, 'company', 'summary.md'),
  `# Harborlight Press

${SAMPLE_TAGLINE}

${SAMPLE_SUMMARY}
`,
);
writeMd(
  path.join(libraryRoot, 'README.md'),
  `# Sample library

Fictional records for trying the application. Replace them with your own work.

- Generated indexes in \`.generated/\` are disposable. Run \`npm run rebuild-index\` to rebuild.
`,
);

const ipCount = SAMPLE_CATALOG.length;
let assetCount = 0;

for (const [ipIndex, ip] of SAMPLE_CATALOG.entries()) {
  const ipId = generateEntityId('IP');
  const ipRoot = path.join(libraryRoot, 'ip', ip.slug);

  writeJson(path.join(ipRoot, 'ip.json'), {
    $schema: 'mmg://schemas/ip/1.0.0',
    schemaVersion: SCHEMA_VERSION,
    id: ipId,
    entityType: 'ip',
    title: ip.title,
    slug: ip.slug,
    status: ip.status,
    displayOrder: ipIndex * 10,
    ...(ip.classification ? { classification: ip.classification } : {}),
    ...(ip.tags ? { tags: ip.tags } : {}),
    createdAt: now,
    onboarding: { state: 'partial' },
  });
  writeMd(path.join(ipRoot, 'summary.md'), ip.summary);

  const ipAssetIds: string[] = [];
  for (const [assetIndex, asset] of ip.assets.entries()) {
    const assetId = generateEntityId('ASSET');
    ipAssetIds.push(assetId);
    const assetDir = path.join(ipRoot, 'assets', asset.slug);
    const tags = [...(asset.tags ?? [])];
    if (asset.seriesSlug && !tags.some((tag) => tag.startsWith('series:'))) {
      tags.push(`series:${asset.seriesSlug}`);
    }

    writeJson(path.join(assetDir, 'asset.json'), {
      $schema: 'mmg://schemas/asset/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      id: assetId,
      entityType: 'asset',
      title: asset.title,
      slug: asset.slug,
      assetType: asset.assetType,
      status: asset.status,
      displayOrder: assetIndex * 10,
      ...(asset.catalogCode ? { code: asset.catalogCode } : {}),
      ...(asset.priority ? { priority: asset.priority } : {}),
      ipId,
      ...(tags.length ? { tags } : {}),
      createdAt: now,
      ...(asset.seriesSlug ? { extensions: { series: asset.seriesSlug } } : {}),
    });
    writeMd(path.join(assetDir, 'summary.md'), `# ${asset.title}\n\n${asset.description}\n`);
    assetCount += 1;
  }

  if (ipIndex === 0) {
    writeJson(path.join(ipRoot, 'campaigns', 'sample-launch', 'campaign.json'), {
      $schema: 'mmg://schemas/campaign/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      id: generateEntityId('CAMP'),
      entityType: 'campaign',
      title: 'Sample launch',
      slug: 'sample-launch',
      status: 'active',
      ipId,
      ...(ipAssetIds.length ? { assetIds: ipAssetIds } : {}),
    });
    writeMd(path.join(ipRoot, 'campaigns', 'sample-launch', 'brief.md'), '# Sample launch\n\nExample campaign. Replace it with your own.\n');
  }
}

manifest.onboarding = { state: 'partial' };
writeJson(manifestPath, manifest);

console.log(`Seeded library at ${libraryRoot}`);
console.log(`  IPs: ${ipCount}`);
console.log(`  Assets: ${assetCount}`);
console.log('Run: npm run validate-library -- --path <library-root>');
console.log('Run: npm run rebuild-index -- --path <library-root>');
