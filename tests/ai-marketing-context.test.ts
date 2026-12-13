import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary } from '@mmg/domain';
import { libraryService } from '../apps/desktop/src/main/libraryService.js';
import { previewMarketingDisclosure } from '../apps/desktop/src/main/aiService.js';

let root = '';

afterEach(() => {
  libraryService.close();
  delete process.env.MMG_E2E_AI_MOCK;
  delete process.env.MMG_E2E_LIBRARY_ROOT;
  if (root) fs.rmSync(root, { recursive: true, force: true });
  root = '';
});

describe('relationship-driven marketing AI context', () => {
  it('discloses linked records, selected Ideas, and the Campaign profile', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-ai-marketing-context-'));
    initLibrary({ root, name: 'AI marketing context' });
    expect(libraryService.open(root).ok).toBe(true);

    const ip = libraryService.create({
      entityType: 'ip',
      record: { title: 'Harborlight', slug: 'harborlight', status: 'active' },
    });
    expect(ip.ok).toBe(true);
    if (!ip.ok) return;
    const asset = libraryService.create({
      entityType: 'asset',
      ipSlug: 'harborlight',
      record: {
        title: 'Source essay',
        slug: 'source-essay',
        assetType: 'article',
        status: 'drafting',
        ipId: ip.detail.summary.id,
      },
    });
    expect(asset.ok).toBe(true);
    if (!asset.ok) return;
    const project = libraryService.create({
      entityType: 'project',
      ipSlug: 'harborlight',
      record: {
        title: 'Launch work',
        status: 'active',
        ipId: ip.detail.summary.id,
      },
    });
    expect(project.ok).toBe(true);
    if (!project.ok) return;
    const profile = libraryService.create({
      entityType: 'marketing_profile',
      record: {
        title: 'Grounded voice',
        status: 'active',
        voiceRules: ['Use precise language.'],
        exclusions: ['Do not invent outcomes.'],
      },
    });
    expect(profile.ok).toBe(true);
    if (!profile.ok) return;
    const campaign = libraryService.create({
      entityType: 'campaign',
      ipSlug: 'harborlight',
      record: {
        title: 'Essay launch',
        slug: 'essay-launch',
        status: 'active',
        ipId: ip.detail.summary.id,
        projectId: project.detail.summary.id,
        marketingProfileId: profile.detail.summary.id,
        assetIds: [asset.detail.summary.id],
        channels: ['linkedin'],
      },
    });
    expect(campaign.ok).toBe(true);
    if (!campaign.ok) return;
    const publication = libraryService.create({
      entityType: 'publication',
      assetDir: asset.detail.summary.path.replace(/\/asset\.json$/i, ''),
      record: {
        title: 'Published essay',
        assetId: asset.detail.summary.id,
        platform: 'mmg_website',
        status: 'published',
      },
    });
    expect(publication.ok).toBe(true);
    const idea = libraryService.create({
      entityType: 'marketing_idea',
      record: {
        title: 'Practical implication',
        status: 'backlog',
        content: 'Explain one grounded practical implication.',
        campaignId: campaign.detail.summary.id,
        assetId: asset.detail.summary.id,
        channels: ['linkedin'],
      },
    });
    expect(idea.ok).toBe(true);
    if (!idea.ok) return;

    process.env.MMG_E2E_AI_MOCK = '1';
    process.env.MMG_E2E_LIBRARY_ROOT = root;
    const disclosure = previewMarketingDisclosure({
      campaignId: campaign.detail.summary.id,
      assetId: asset.detail.summary.id,
      sourceDocuments: [],
      brandGuidance: [],
      ideaIds: [idea.detail.summary.id],
      channels: ['linkedin'],
    });

    expect(disclosure.contextRecords?.map((record) => record.role)).toEqual(
      expect.arrayContaining(['campaign', 'ip', 'asset', 'project', 'publication', 'idea']),
    );
    expect(disclosure.sourceRecordIds).toContain(profile.detail.summary.id);
    expect(disclosure.marketingProfile).toMatchObject({
      id: profile.detail.summary.id,
      voiceRuleCount: 1,
      exclusionCount: 1,
    });
  });
});
