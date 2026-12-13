import { detectChangesFromFeed, detectPriceChange, type StructuredFeedItem } from './detect.js';
import { mergeIntoDevelopments } from './dedupe.js';
import { evaluateRelevance, type RelevanceContext } from './relevance.js';
import { defaultMonitoringPolicy } from './policy.js';
import type { ExternalSource, WatchInterest } from './types.js';

const NOW = '2026-11-14T20:00:00.000Z';

/** Recorded external fixtures — no live network. */
export function externalWorldFixtures() {
  const interestModels: WatchInterest = {
    id: 'watch-models',
    title: 'AI models and providers',
    kind: 'ai_models_providers',
    keywords: ['gpt-x', 'provider-z', 'pricing'],
    suggested: true,
    enabled: true,
    semanticMonitoringEnabled: false,
    relatedObjectiveIds: [],
    relatedCapabilityIds: ['cap-llm'],
    createdAt: NOW,
    updatedAt: NOW,
  };
  const interestSecurity: WatchInterest = {
    id: 'watch-sec',
    title: 'Security advisories',
    kind: 'security_advisories',
    keywords: ['CVE', 'openssl'],
    suggested: true,
    enabled: true,
    semanticMonitoringEnabled: false,
    relatedObjectiveIds: [],
    relatedCapabilityIds: [],
    createdAt: NOW,
    updatedAt: NOW,
  };

  const sourceReleases: ExternalSource = {
    id: 'src-github',
    title: 'ProviderZ releases (fixture)',
    kind: 'recorded_fixture',
    authority: 'official',
    url: 'https://example.test/providerz/releases',
    structuredKey: 'providerz',
    watchInterestIds: [interestModels.id],
    frequencyMinutes: 1440,
    rateLimitPerHour: 10,
    enabled: true,
    requiresAuth: false,
  };
  const sourceRss: ExternalSource = {
    id: 'src-rss',
    title: 'Hype feed (fixture)',
    kind: 'recorded_fixture',
    authority: 'aggregator',
    url: 'https://example.test/hype.rss',
    watchInterestIds: [],
    frequencyMinutes: 60,
    rateLimitPerHour: 20,
    enabled: true,
    requiresAuth: false,
  };
  const sourceSecurity: ExternalSource = {
    id: 'src-cve',
    title: 'CVE fixture feed',
    kind: 'recorded_fixture',
    authority: 'primary',
    url: 'https://example.test/cve',
    structuredKey: 'openssl',
    watchInterestIds: [interestSecurity.id],
    frequencyMinutes: 360,
    rateLimitPerHour: 30,
    enabled: true,
    requiresAuth: false,
  };

  const releaseItems: StructuredFeedItem[] = [
    {
      id: 'rel-1',
      title: 'ProviderZ gpt-x 2.1 released',
      summary: 'New gpt-x 2.1 with API change; deprecates 1.x endpoints.',
      url: 'https://example.test/providerz/releases/2.1',
      publishedAt: '2026-11-10T00:00:00.000Z',
      changeKind: 'new_release',
      structuredKey: 'providerz/gpt-x',
      structured: { productKey: 'gpt-x', version: '2.1', apiChange: true },
    },
    {
      id: 'rel-1-dup',
      title: 'ProviderZ announces gpt-x 2.1',
      summary: 'Duplicate article about gpt-x 2.1 release.',
      url: 'https://example.test/mirror/gpt-x-2.1',
      publishedAt: '2026-11-11T00:00:00.000Z',
      changeKind: 'new_release',
      structuredKey: 'providerz/gpt-x',
      structured: { productKey: 'gpt-x', version: '2.1', apiChange: true },
    },
    {
      id: 'rel-old',
      title: 'Ancient release',
      summary: 'Very old',
      publishedAt: '2020-01-01T00:00:00.000Z',
      changeKind: 'new_release',
      structured: { productKey: 'old', version: '0.1' },
    },
  ];

  const hypeItems: StructuredFeedItem[] = [
    {
      id: 'hype-1',
      title: 'Viral meme framework everyone is using',
      summary: 'Trending hype with no organisational relevance.',
      publishedAt: '2026-11-13T00:00:00.000Z',
      changeKind: 'new_capability',
      structured: { productKey: 'meme-fw', version: '1.0' },
    },
  ];

  const cveItems: StructuredFeedItem[] = [
    {
      id: 'cve-1',
      title: 'CVE-2026-9999 in openssl',
      summary: 'High severity advisory affecting openssl used in toolchain.',
      url: 'https://example.test/cve/2026-9999',
      publishedAt: '2026-11-12T00:00:00.000Z',
      changeKind: 'security_vulnerability',
      structuredKey: 'openssl',
      structured: { cve: 'CVE-2026-9999', productKey: 'openssl', severity: 'high' },
    },
  ];

  const context: RelevanceContext = {
    projectTitles: ['Publish platform'],
    installedSoftware: ['openssl', 'git'],
    modelIds: ['gpt-x'],
    skillIds: ['work-execution'],
    objectiveTitles: ['Reliable publishing'],
    capabilityGaps: [],
    technicalDebt: ['legacy 1.x API'],
    preferenceKeywords: [],
    interests: [interestModels, interestSecurity],
  };

  const policy = defaultMonitoringPolicy();

  return {
    now: NOW,
    policy,
    interestModels,
    interestSecurity,
    sourceReleases,
    sourceRss,
    sourceSecurity,
    releaseItems,
    hypeItems,
    cveItems,
    context,
    pricePrevious: 0.02,
    priceNext: 0.035,
  };
}

export function runFixtureScan() {
  const fx = externalWorldFixtures();
  const previous = new Set<string>();
  const release = detectChangesFromFeed({
    source: fx.sourceReleases,
    previousFingerprints: previous,
    items: fx.releaseItems,
    now: fx.now,
  });
  for (const obs of release.observations) previous.add(obs.contentFingerprint);

  // Second pass: duplicates skipped
  const releaseAgain = detectChangesFromFeed({
    source: fx.sourceReleases,
    previousFingerprints: previous,
    items: fx.releaseItems,
    now: fx.now,
  });

  const hype = detectChangesFromFeed({
    source: fx.sourceRss,
    previousFingerprints: previous,
    items: fx.hypeItems,
    now: fx.now,
  });
  const cve = detectChangesFromFeed({
    source: fx.sourceSecurity,
    previousFingerprints: previous,
    items: fx.cveItems,
    now: fx.now,
  });
  const price = detectPriceChange({
    sourceId: fx.sourceReleases.id,
    authority: 'official',
    productKey: 'gpt-x',
    previousPrice: fx.pricePrevious,
    nextPrice: fx.priceNext,
    currency: 'usd',
    now: fx.now,
    url: fx.sourceReleases.url,
  });

  const observations = [
    ...release.observations,
    ...hype.observations,
    ...cve.observations,
    ...(price ? [price] : []),
  ];

  const merged = mergeIntoDevelopments({
    existing: [],
    observations,
    now: fx.now,
    relevanceFor: (obs) => evaluateRelevance({ observation: obs, context: fx.context }),
  });

  // Conflicting reports: same CVE from aggregator with lower authority — merge path
  const conflictObs = detectChangesFromFeed({
    source: { ...fx.sourceRss, id: 'src-cve-mirror', authority: 'aggregator' },
    previousFingerprints: new Set(),
    items: fx.cveItems.map((item) => ({ ...item, id: `${item.id}-mirror`, title: `${item.title} (mirror)` })),
    now: fx.now,
  });
  const afterConflict = mergeIntoDevelopments({
    existing: merged.developments,
    observations: conflictObs.observations,
    now: fx.now,
    relevanceFor: (obs) => evaluateRelevance({ observation: obs, context: fx.context }),
  });

  return {
    fx,
    release,
    releaseAgain,
    hype,
    cve,
    price,
    merged,
    afterConflict,
  };
}
