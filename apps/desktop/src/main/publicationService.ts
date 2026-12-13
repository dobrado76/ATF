import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  buildContextPackage,
  buildScientificPaperPlatformRows,
  buildShoutoutChannelRows,
  buildVideoChannelRows,
  calculateCoverage,
  loadLibrary,
  readIndex,
  rebuildIndex,
  runBoundedAiTask,
  verifyPublicationLink,
  type LinkVerificationResult,
  type PromotionChannelRow,
  type PublicationAppealScore,
  type ScientificPlatformRow,
} from '@mmg/domain';
import { serializeCanonicalJson } from '@mmg/schemas';
import type { AiRunTaskResultDto } from '../shared/contracts.js';
import { libraryService } from './libraryService.js';
import { loadSettings } from './settingsStore.js';

type VerificationCache = Record<string, LinkVerificationResult>;
type AppealCache = Record<string, PublicationAppealScore>;

function verificationCachePath(): string {
  return path.join(app.getPath('userData'), 'publication-verifications.json');
}

function appealCachePath(): string {
  return path.join(app.getPath('userData'), 'publication-appeal-scores.json');
}

export function readVerificationCache(): VerificationCache {
  return readJsonFile<VerificationCache>(verificationCachePath());
}

function readJsonFile<T>(file: string): T {
  if (!fs.existsSync(file)) return {} as T;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return {} as T;
  }
}

function writeJsonFile(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, serializeCanonicalJson(data), 'utf8');
}

function aiConfig() {
  const s = loadSettings();
  return {
    enabled: s.aiEnabled,
    kind: s.aiProvider,
    baseUrl: s.aiBaseUrl,
    model: s.aiModel,
    apiKey: s.aiApiKey || undefined,
  };
}

function loadPublicationRecord(publicationId: string): {
  record: Record<string, unknown>;
  assetTitle: string;
  assetId: string;
} | null {
  const detail = libraryService.get(publicationId);
  if (!detail || detail.summary.entityType !== 'publication') return null;
  const assetId = String(detail.record.assetId ?? '');
  const asset = libraryService.get(assetId);
  return {
    record: detail.record,
    assetTitle: asset?.summary.title ?? assetId,
    assetId,
  };
}

function loadScientificPaperAsset(assetId: string) {
  const root = libraryService.assertOpen();
  const snapshot = loadLibrary(root);
  const asset = (snapshot.byType.get('asset') ?? []).find((a) => a.id === assetId);
  if (!asset) throw new Error(`Asset not found: ${assetId}`);
  if (String(asset.record.assetType ?? '') !== 'scientific_paper') {
    throw new Error('Asset is not a scientific paper');
  }
  return { root, snapshot, asset };
}

function mapPromotions(snapshot: ReturnType<typeof loadLibrary>, assetId: string) {
  return (snapshot.byType.get('promotion') ?? [])
    .filter((p) => p.record.assetId === assetId)
    .map((p) => ({
      id: p.id,
      channel: String(p.record.channel ?? ''),
      url: typeof p.record.url === 'string' ? p.record.url : undefined,
      title: typeof p.record.title === 'string' ? p.record.title : undefined,
      status: typeof p.record.status === 'string' ? p.record.status : undefined,
    }));
}

export function listScientificPaperPlatforms(assetId: string): ScientificPlatformRow[] {
  const { snapshot } = loadScientificPaperAsset(assetId);

  const publications = (snapshot.byType.get('publication') ?? [])
    .filter((p) => p.record.assetId === assetId)
    .map((p) => ({
      id: p.id,
      platform: String(p.record.platform ?? ''),
      url: typeof p.record.url === 'string' ? p.record.url : undefined,
      doi: typeof p.record.doi === 'string' ? p.record.doi : undefined,
      title: typeof p.record.title === 'string' ? p.record.title : undefined,
      status: typeof p.record.status === 'string' ? p.record.status : undefined,
    }));

  const coverage = calculateCoverage(snapshot).filter((c) => c.assetId === assetId);
  const verifications = readVerificationCache();
  const appealScores = readJsonFile<AppealCache>(appealCachePath());

  return buildScientificPaperPlatformRows({
    assetId,
    publications,
    coverage,
    verifications,
    appealScores,
  });
}

export function listScientificPaperShoutouts(assetId: string): PromotionChannelRow[] {
  const { snapshot } = loadScientificPaperAsset(assetId);
  const coverage = calculateCoverage(snapshot).filter((c) => c.assetId === assetId);
  const verifications = readVerificationCache();
  return buildShoutoutChannelRows({
    assetId,
    promotions: mapPromotions(snapshot, assetId),
    coverage,
    verifications,
  });
}

export function listScientificPaperVideos(assetId: string): PromotionChannelRow[] {
  const { snapshot } = loadScientificPaperAsset(assetId);
  const coverage = calculateCoverage(snapshot).filter((c) => c.assetId === assetId);
  const verifications = readVerificationCache();
  return buildVideoChannelRows({
    assetId,
    promotions: mapPromotions(snapshot, assetId),
    coverage,
    verifications,
  });
}

function loadPromotionRecord(promotionId: string): {
  record: Record<string, unknown>;
  assetTitle: string;
  assetId: string;
} | null {
  const detail = libraryService.get(promotionId);
  if (!detail || detail.summary.entityType !== 'promotion') return null;
  const assetId = String(detail.record.assetId ?? '');
  const asset = libraryService.get(assetId);
  return {
    record: detail.record,
    assetTitle: asset?.summary.title ?? assetId,
    assetId,
  };
}

export async function verifyPromotionLinkById(
  promotionId: string,
): Promise<LinkVerificationResult> {
  const loaded = loadPromotionRecord(promotionId);
  if (!loaded) throw new Error(`Promotion not found: ${promotionId}`);
  const url = typeof loaded.record.url === 'string' ? loaded.record.url : '';
  if (!url) throw new Error('Promotion has no URL to verify');

  const result = await verifyPublicationLink({
    publicationId: promotionId,
    url,
    platform: String(loaded.record.channel ?? ''),
    expectedTitle: loaded.assetTitle,
  });

  const cache = readJsonFile<VerificationCache>(verificationCachePath());
  cache[promotionId] = result;
  writeJsonFile(verificationCachePath(), cache);
  return result;
}

export async function verifyAllScientificPaperShoutouts(
  assetId: string,
): Promise<LinkVerificationResult[]> {
  const rows = listScientificPaperShoutouts(assetId);
  const results: LinkVerificationResult[] = [];
  for (const row of rows) {
    if (!row.promotionId || !row.url) continue;
    results.push(await verifyPromotionLinkById(row.promotionId));
  }
  return results;
}

export async function verifyAllScientificPaperVideos(
  assetId: string,
): Promise<LinkVerificationResult[]> {
  const rows = listScientificPaperVideos(assetId);
  const results: LinkVerificationResult[] = [];
  for (const row of rows) {
    if (!row.promotionId || !row.url) continue;
    results.push(await verifyPromotionLinkById(row.promotionId));
  }
  return results;
}

export async function verifyPublicationLinkById(
  publicationId: string,
): Promise<LinkVerificationResult> {
  const loaded = loadPublicationRecord(publicationId);
  if (!loaded) throw new Error(`Publication not found: ${publicationId}`);
  const url = typeof loaded.record.url === 'string' ? loaded.record.url : '';
  if (!url) throw new Error('Publication has no URL to verify');

  const result = await verifyPublicationLink({
    publicationId,
    url,
    platform: String(loaded.record.platform ?? ''),
    expectedTitle: loaded.assetTitle,
    expectedDoi: typeof loaded.record.doi === 'string' ? loaded.record.doi : undefined,
  });

  const cache = readJsonFile<VerificationCache>(verificationCachePath());
  cache[publicationId] = result;
  writeJsonFile(verificationCachePath(), cache);
  return result;
}

export async function scorePublicationAppeal(input: {
  publicationId: string;
  disclosureAccepted?: boolean;
}): Promise<AiRunTaskResultDto & { appeal?: PublicationAppealScore }> {
  const root = libraryService.assertOpen();
  const index = readIndex(root) ?? rebuildIndex(root);
  const loaded = loadPublicationRecord(input.publicationId);
  if (!loaded) {
    return { ok: false, code: 'not_found', message: `Publication not found: ${input.publicationId}` };
  }

  const context = buildContextPackage({
    libraryRoot: root,
    index,
    scope: 'asset',
    focusId: loaded.assetId,
    includeRecords: true,
  });

  const result = await runBoundedAiTask({
    config: aiConfig(),
    task: 'score_publication_appeal',
    entityId: input.publicationId,
    entityType: 'publication',
    context,
    disclosureAccepted: input.disclosureAccepted,
  });

  if (!result.ok) return result;

  const payload = result.proposal.payload;
  const appeal: PublicationAppealScore = {
    publicationId: input.publicationId,
    overallScore: Number(payload.overallScore),
    abstractAppeal: Number(payload.abstractAppeal),
    clarity: Number(payload.clarity),
    discoverability: Number(payload.discoverability),
    summary: String(payload.summary),
    suggestions: Array.isArray(payload.suggestions)
      ? payload.suggestions.map((s) => String(s))
      : [],
    scoredAt: new Date().toISOString(),
  };

  const cache = readJsonFile<AppealCache>(appealCachePath());
  cache[input.publicationId] = appeal;
  writeJsonFile(appealCachePath(), cache);

  return { ok: true, proposal: result.proposal, appeal };
}

export async function verifyAllScientificPaperPlatforms(
  assetId: string,
): Promise<LinkVerificationResult[]> {
  const rows = listScientificPaperPlatforms(assetId);
  const results: LinkVerificationResult[] = [];
  for (const row of rows) {
    if (!row.publicationId || !row.url) continue;
    results.push(await verifyPublicationLinkById(row.publicationId));
  }
  return results;
}
