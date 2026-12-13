#!/usr/bin/env tsx
/**
 * Seeds representative pilot IP collections into an existing library root.
 * Usage: tsx scripts/seed-pilots.ts --path <library-root>
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  generateEntityId,
  serializeCanonicalJson,
  SCHEMA_VERSION,
} from '@mmg/schemas';

function getArg(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

const root = getArg('--path');
if (!root) {
  console.error('Usage: tsx scripts/seed-pilots.ts --path <library-root>');
  process.exit(1);
}

const libraryRoot = path.resolve(root);
if (!fs.existsSync(path.join(libraryRoot, 'mmg.json'))) {
  console.error('mmg.json missing — run init-library first');
  process.exit(1);
}

function writeJson(filePath: string, value: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, serializeCanonicalJson(value), 'utf8');
}

function writeMd(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

const now = new Date().toISOString();

// --- Harborlight ---
const lsmIpId = generateEntityId('IP');
const lsmAppId = generateEntityId('ASSET');
const lsmWebId = generateEntityId('ASSET');
const lsmDocsId = generateEntityId('ASSET');
const lsmShotsId = generateEntityId('ASSET');
const lsmSourceId = generateEntityId('SOURCE');
const lsmPubId = generateEntityId('PUB');
const lsmPromo1 = generateEntityId('PROMO');
const lsmPromo2 = generateEntityId('PROMO');
const lsmProjectId = generateEntityId('PROJECT');
const lsmTask1 = generateEntityId('TASK');
const lsmTask2 = generateEntityId('TASK');
const lsmCampId = generateEntityId('CAMP');
const lsmRelMedia = generateEntityId('REL');

const lsmRoot = path.join(libraryRoot, 'ip', 'harborlight');
writeJson(path.join(lsmRoot, 'ip.json'), {
  $schema: 'mmg://schemas/ip/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: lsmIpId,
  entityType: 'ip',
  title: 'Harborlight',
  slug: 'harborlight',
  status: 'active',
  createdAt: now,
  onboarding: { state: 'partial' },
});
writeMd(
  path.join(lsmRoot, 'summary.md'),
  '# Harborlight\n\nSample software collection.\n',
);

const appDir = path.join(lsmRoot, 'assets', 'harborlight-application');
writeJson(path.join(appDir, 'asset.json'), {
  $schema: 'mmg://schemas/asset/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: lsmAppId,
  entityType: 'asset',
  title: 'Harborlight Application',
  slug: 'harborlight-application',
  assetType: 'software',
  status: 'published',
  priority: 'high',
  ipId: lsmIpId,
  createdAt: now,
});
writeMd(path.join(appDir, 'summary.md'), '# Harborlight Application\n\nDesktop/local software product.\n');
writeJson(path.join(appDir, 'sources', `${lsmSourceId}.json`), {
  $schema: 'mmg://schemas/source/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: lsmSourceId,
  entityType: 'source',
  title: 'Harborlight source repository',
  sourceType: 'git_repository',
  managementMode: 'external_reference',
  authority: 'authoritative',
  assetId: lsmAppId,
  location: { pathAlias: 'development-repositories', relativePath: 'harborlight' },
  remote: { url: 'https://example.invalid/harborlight' },
});
writeJson(path.join(appDir, 'publications', `${lsmPubId}.json`), {
  $schema: 'mmg://schemas/publication/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: lsmPubId,
  entityType: 'publication',
  title: 'Harborlight GitHub release listing',
  assetId: lsmAppId,
  platform: 'github',
  status: 'published',
  publishedAt: now,
  url: 'https://example.invalid/harborlight/releases',
});
writeJson(path.join(appDir, 'promotions', `${lsmPromo1}.json`), {
  $schema: 'mmg://schemas/promotion/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: lsmPromo1,
  entityType: 'promotion',
  title: 'Launch announcement on X',
  assetId: lsmAppId,
  channel: 'x',
  status: 'published',
  publishedAt: now,
  campaignId: lsmCampId,
});
writeJson(path.join(appDir, 'promotions', `${lsmPromo2}.json`), {
  $schema: 'mmg://schemas/promotion/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: lsmPromo2,
  entityType: 'promotion',
  title: 'LinkedIn launch post (planned)',
  assetId: lsmAppId,
  channel: 'linkedin',
  status: 'planned',
  campaignId: lsmCampId,
});
writeJson(path.join(appDir, 'relationships', `${lsmRelMedia}.json`), {
  $schema: 'mmg://schemas/relationship/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: lsmRelMedia,
  entityType: 'relationship',
  relationshipType: 'related_media',
  from: { entityId: lsmAppId },
  to: { entityId: lsmShotsId },
});

writeJson(path.join(lsmRoot, 'assets', 'harborlight-website', 'asset.json'), {
  $schema: 'mmg://schemas/asset/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: lsmWebId,
  entityType: 'asset',
  title: 'Harborlight Website',
  slug: 'harborlight-website',
  assetType: 'website',
  status: 'published',
  priority: 'medium',
  ipId: lsmIpId,
  createdAt: now,
});
writeJson(path.join(lsmRoot, 'assets', 'harborlight-documentation', 'asset.json'), {
  $schema: 'mmg://schemas/asset/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: lsmDocsId,
  entityType: 'asset',
  title: 'Harborlight Documentation',
  slug: 'harborlight-documentation',
  assetType: 'documentation',
  status: 'maintained',
  priority: 'medium',
  ipId: lsmIpId,
  createdAt: now,
});
writeJson(path.join(lsmRoot, 'assets', 'harborlight-screenshot-set', 'asset.json'), {
  $schema: 'mmg://schemas/asset/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: lsmShotsId,
  entityType: 'asset',
  title: 'Harborlight Screenshot Set',
  slug: 'harborlight-screenshot-set',
  assetType: 'media_collection',
  status: 'ready',
  priority: 'low',
  ipId: lsmIpId,
  createdAt: now,
});

writeJson(path.join(lsmRoot, 'projects', `${lsmProjectId}.json`), {
  $schema: 'mmg://schemas/project/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: lsmProjectId,
  entityType: 'project',
  title: 'Harborlight launch readiness',
  status: 'active',
  phase: 'promotion',
  priority: 'high',
  health: 'attention',
  ipId: lsmIpId,
  nextAction: 'Complete LinkedIn promotion',
});
writeJson(path.join(lsmRoot, 'tasks', `${lsmTask1}.json`), {
  $schema: 'mmg://schemas/task/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: lsmTask1,
  entityType: 'task',
  title: 'Publish LinkedIn launch post',
  status: 'planned',
  priority: 'high',
  urgency: 'urgent',
  projectId: lsmProjectId,
  assetId: lsmAppId,
  ipId: lsmIpId,
});
writeJson(path.join(lsmRoot, 'tasks', `${lsmTask2}.json`), {
  $schema: 'mmg://schemas/task/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: lsmTask2,
  entityType: 'task',
  title: 'Review release notes wording',
  status: 'founder_review',
  priority: 'medium',
  reviewState: 'requires_review',
  projectId: lsmProjectId,
  assetId: lsmAppId,
  ipId: lsmIpId,
});
writeJson(path.join(lsmRoot, 'campaigns', 'harborlight-launch', 'campaign.json'), {
  $schema: 'mmg://schemas/campaign/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: lsmCampId,
  entityType: 'campaign',
  title: 'Harborlight Launch',
  slug: 'harborlight-launch',
  status: 'active',
  ipId: lsmIpId,
  assetIds: [lsmAppId, lsmWebId],
});
writeMd(path.join(lsmRoot, 'campaigns', 'harborlight-launch', 'brief.md'), '# Launch brief\n\nPilot campaign.\n');

// --- Field Survey paper case ---
const fieldSurveyIpId = generateEntityId('IP');
const paperId = generateEntityId('ASSET');
const explainerId = generateEntityId('ASSET');
const diagramId = generateEntityId('ASSET');
const paperSourceId = generateEntityId('SOURCE');
const zenodoPubId = generateEntityId('PUB');
const relExplains = generateEntityId('REL');
const relDiagram = generateEntityId('REL');

const fieldSurveyRoot = path.join(libraryRoot, 'ip', 'field-survey');
writeJson(path.join(fieldSurveyRoot, 'ip.json'), {
  $schema: 'mmg://schemas/ip/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: fieldSurveyIpId,
  entityType: 'ip',
  title: 'Field Survey',
  slug: 'field-survey',
  status: 'active',
  createdAt: now,
  onboarding: { state: 'partial' },
});
writeMd(path.join(fieldSurveyRoot, 'summary.md'), '# Field Survey\n\nScientific research programme pilot.\n');

const paperDir = path.join(fieldSurveyRoot, 'assets', 'sample-field-note');
writeJson(path.join(paperDir, 'asset.json'), {
  $schema: 'mmg://schemas/asset/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: paperId,
  entityType: 'asset',
  title: 'Sample field note',
  slug: 'sample-field-note',
  assetType: 'scientific_paper',
  status: 'published',
  priority: 'high',
  ipId: fieldSurveyIpId,
  createdAt: now,
});
writeMd(path.join(paperDir, 'summary.md'), '# Sample field note\n\nSample paper asset.\n');
writeJson(path.join(paperDir, 'sources', `${paperSourceId}.json`), {
  $schema: 'mmg://schemas/source/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: paperSourceId,
  entityType: 'source',
  title: 'Paper PDF (managed placeholder)',
  sourceType: 'managed_file',
  managementMode: 'managed',
  assetId: paperId,
  location: { relativePath: 'managed/sample-field-note.pdf' },
});
writeJson(path.join(paperDir, 'publications', `${zenodoPubId}.json`), {
  $schema: 'mmg://schemas/publication/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: zenodoPubId,
  entityType: 'publication',
  title: 'Zenodo deposit',
  assetId: paperId,
  platform: 'zenodo',
  status: 'published',
  publishedAt: now,
  doi: '10.5281/zenodo.example',
  url: 'https://example.invalid/zenodo/example',
});
writeJson(path.join(paperDir, 'relationships', `${relExplains}.json`), {
  $schema: 'mmg://schemas/relationship/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: relExplains,
  entityType: 'relationship',
  relationshipType: 'explained_by',
  from: { entityId: paperId },
  to: { entityId: explainerId },
});
writeJson(path.join(paperDir, 'relationships', `${relDiagram}.json`), {
  $schema: 'mmg://schemas/relationship/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: relDiagram,
  entityType: 'relationship',
  relationshipType: 'related_media',
  from: { entityId: paperId },
  to: { entityId: diagramId },
});

writeJson(path.join(fieldSurveyRoot, 'assets', 'sample-explainer', 'asset.json'), {
  $schema: 'mmg://schemas/asset/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: explainerId,
  entityType: 'asset',
  title: 'Sample explainer',
  slug: 'sample-explainer',
  assetType: 'article',
  status: 'published',
  priority: 'high',
  ipId: fieldSurveyIpId,
  createdAt: now,
});
writeJson(path.join(fieldSurveyRoot, 'assets', 'sample-diagrams', 'asset.json'), {
  $schema: 'mmg://schemas/asset/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: diagramId,
  entityType: 'asset',
  title: 'Sample diagrams',
  slug: 'sample-diagrams',
  assetType: 'diagram',
  status: 'ready',
  priority: 'medium',
  ipId: fieldSurveyIpId,
  createdAt: now,
});

// --- Book series ---
const bookIpId = generateEntityId('IP');
const seriesAssetId = generateEntityId('ASSET');
const bookAssetId = generateEntityId('ASSET');
const manuscriptSourceId = generateEntityId('SOURCE');
const seriesRel = generateEntityId('REL');
const bookPubId = generateEntityId('PUB');

const bookRoot = path.join(libraryRoot, 'ip', 'northwind-tales');
writeJson(path.join(bookRoot, 'ip.json'), {
  $schema: 'mmg://schemas/ip/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: bookIpId,
  entityType: 'ip',
  title: 'Northwind Tales',
  slug: 'northwind-tales',
  status: 'active',
  createdAt: now,
  onboarding: { state: 'partial' },
});
writeMd(path.join(bookRoot, 'summary.md'), '# Northwind Tales\n\nBook-series pilot.\n');

writeJson(path.join(bookRoot, 'assets', 'northwind-tales-series', 'asset.json'), {
  $schema: 'mmg://schemas/asset/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: seriesAssetId,
  entityType: 'asset',
  title: 'Northwind Tales (Series)',
  slug: 'northwind-tales-series',
  assetType: 'book_series',
  status: 'active_development',
  priority: 'high',
  ipId: bookIpId,
  createdAt: now,
});

const bookDir = path.join(bookRoot, 'assets', 'the-first-lantern');
writeJson(path.join(bookDir, 'asset.json'), {
  $schema: 'mmg://schemas/asset/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: bookAssetId,
  entityType: 'asset',
  title: 'The First Lantern',
  slug: 'the-first-lantern',
  assetType: 'book',
  status: 'drafting',
  priority: 'high',
  ipId: bookIpId,
  createdAt: now,
});
writeMd(path.join(bookDir, 'summary.md'), '# The First Lantern\n\nBook pilot asset. Manuscript remains external.\n');
writeJson(path.join(bookDir, 'sources', `${manuscriptSourceId}.json`), {
  $schema: 'mmg://schemas/source/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: manuscriptSourceId,
  entityType: 'source',
  title: 'Manuscript workspace (external)',
  sourceType: 'local_file',
  managementMode: 'external_reference',
  assetId: bookAssetId,
  location: { pathAlias: 'manuscripts', relativePath: 'northwind/the-first-lantern' },
});
writeJson(path.join(bookDir, 'publications', `${bookPubId}.json`), {
  $schema: 'mmg://schemas/publication/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: bookPubId,
  entityType: 'publication',
  title: 'Retailer listing (planned)',
  assetId: bookAssetId,
  platform: 'book_retailer',
  status: 'draft',
});
writeJson(path.join(bookDir, 'relationships', `${seriesRel}.json`), {
  $schema: 'mmg://schemas/relationship/1.0.0',
  schemaVersion: SCHEMA_VERSION,
  id: seriesRel,
  entityType: 'relationship',
  relationshipType: 'belongs_to_series',
  from: { entityId: bookAssetId },
  to: { entityId: seriesAssetId },
});

// Update library onboarding
const manifestPath = path.join(libraryRoot, 'mmg.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
manifest.onboarding = { state: 'partial' };
writeJson(manifestPath, manifest);

console.log('Seeded pilots: harborlight, field-survey, northwind-tales');
