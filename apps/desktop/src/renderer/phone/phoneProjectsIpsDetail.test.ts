import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { EntityDetail } from '../../shared/contracts';
import { EntityFacts } from '../components/EntityFacts';
import { ProgressiveMarkdownView } from '../components/ProgressiveMarkdownView';
import {
  buildEntityEditForm,
  companionMarkdownPath,
  extractCustomExtensionFields,
  extractRecordExternalLinks,
  loadFullEntityDetail,
  resolveClickableHref,
  saveFullEntityDetail,
} from '../lib/entityDetailLinks';

const root = path.dirname(fileURLToPath(import.meta.url));
function read(rel: string): string {
  return readFileSync(path.resolve(root, rel), 'utf8');
}

function makeAssetDetail(): EntityDetail {
  return {
    summary: {
      id: 'ASSET-001',
      entityType: 'asset',
      path: 'ip/echoes-of-aether/assets/lore-bible/asset.json',
      title: 'Aether Lore Bible',
      status: 'active_development',
      assetType: 'documentation',
      priority: 'high',
      ipId: 'IP-001',
      code: 'AET-01',
    },
    record: {
      $schema: 'mmg://schemas/asset/1.0.0',
      schemaVersion: '1.0.0',
      id: 'ASSET-001',
      entityType: 'asset',
      title: 'Aether Lore Bible',
      slug: 'lore-bible',
      code: 'AET-01',
      assetType: 'documentation',
      status: 'active_development',
      priority: 'high',
      ipId: 'IP-001',
      tags: ['canon', 'narrative'],
      links: [
        { id: 'l1', kind: 'url', label: 'Live Portal', value: 'https://emberforge.example.com/lore' },
        { id: 'l2', kind: 'github_repo', label: 'Lore Repo', value: 'emberforge/aether-lore' },
        { id: 'l3', kind: 'external_folder', value: 'C:\\Projects\\Aether\\Lore' },
        { id: 'l4', kind: 'document', value: 'mmg://documents/lore/bible' },
      ],
      externalIds: [
        { system: 'doi', value: '10.1234/aether.2026' },
        { system: 'zenodo', value: '9876543' },
      ],
      extensions: {
        catalogCode: 'AET-01',
        edition: 'Second Draft',
        publicationUrl: 'https://papers.example.com/aether',
      },
    },
    absolutePath: 'C:\\Library\\ip\\echoes-of-aether\\assets\\lore-bible\\asset.json',
    revision: 'rev-1',
  };
}

describe('Mobile & Desktop IP Explorer full detail, clickable links, and editing', () => {
  it('loads full entity detail via entities.get and companion summary.md via entities.readMarkdown', async () => {
    const assetDetail = makeAssetDetail();
    const get = vi.fn(async () => assetDetail);
    const readMarkdown = vi.fn(async () => '# Lore Bible\n\nSee https://emberforge.example.com/docs for details.');

    const loaded = await loadFullEntityDetail('ASSET-001', { get, readMarkdown });

    expect(get).toHaveBeenCalledWith('ASSET-001');
    expect(readMarkdown).toHaveBeenCalledWith('ip/echoes-of-aether/assets/lore-bible/summary.md');
    expect(loaded.detail?.summary.id).toBe('ASSET-001');
    expect(loaded.markdown).toContain('https://emberforge.example.com/docs');
    expect(loaded.markdownPath).toBe('ip/echoes-of-aether/assets/lore-bible/summary.md');
  });

  it('derives companion markdown paths for ip, asset, and project manifests', () => {
    expect(companionMarkdownPath('ip', 'ip/echoes/ip.json')).toBe('ip/echoes/summary.md');
    expect(companionMarkdownPath('asset', 'ip/echoes/assets/game/asset.json')).toBe('ip/echoes/assets/game/summary.md');
    expect(companionMarkdownPath('project', 'ip/echoes/projects/PRJ-1.json')).toBe('ip/echoes/projects/PRJ-1.md');
    expect(companionMarkdownPath('project', 'ip/echoes/projects/alpha/project.json')).toBe('ip/echoes/projects/alpha/summary.md');
  });

  it('extracts and resolves clickable URLs, GitHub repos, DOIs, Zenodo IDs, and extension links', () => {
    const detail = makeAssetDetail();
    const links = extractRecordExternalLinks(detail.record);

    expect(links.find((l) => l.kind === 'url' && l.label === 'Live Portal')?.href).toBe('https://emberforge.example.com/lore');
    expect(links.find((l) => l.kind === 'github_repo')?.href).toBe('https://github.com/emberforge/aether-lore');
    expect(links.find((l) => l.kind === 'doi')?.href).toBe('https://doi.org/10.1234/aether.2026');
    expect(links.find((l) => l.kind === 'zenodo')?.href).toBe('https://zenodo.org/records/9876543');
    expect(links.find((l) => l.id === 'ext-url-publicationUrl')?.href).toBe('https://papers.example.com/aether');
    expect(links.find((l) => l.kind === 'external_folder')?.href).toBeNull();

    const custom = extractCustomExtensionFields(detail.record);
    expect(custom.find((f) => f.key === 'edition')?.value).toBe('Second Draft');
    expect(resolveClickableHref('url', 'https://example.org/test')).toBe('https://example.org/test');
    expect(resolveClickableHref('external_file', 'C:\\temp\\notes.txt')).toBeNull();
  });

  it('saves edited fields, external links, and summary.md via entities.save and entities.writeMarkdown', async () => {
    const detail = makeAssetDetail();
    const form = buildEntityEditForm(detail, '# Old summary');
    form.title = 'Aether Lore Bible v2';
    form.code = 'AET-02';
    form.status = 'review';
    form.tagsText = 'canon, reviewed';
    form.links = [
      ...form.links,
      { id: 'l-new', kind: 'url', label: 'Release Notes', value: 'https://emberforge.example.com/releases' },
    ];
    form.markdown = '# Updated summary\n\nLink: https://emberforge.example.com/releases';

    const save = vi.fn(async (input: { id: string; record: Record<string, unknown>; expectedRevision?: string }) => ({
      ok: true as const,
      detail: {
        ...detail,
        revision: 'rev-2',
        summary: { ...detail.summary, title: String(input.record.title), status: String(input.record.status) },
        record: input.record,
      },
    }));
    const writeMarkdown = vi.fn(async () => ({ ok: true }));

    const result = await saveFullEntityDetail({
      detail,
      form,
      markdownPath: 'ip/echoes-of-aether/assets/lore-bible/summary.md',
      markdownDirty: true,
      api: { save, writeMarkdown },
    });

    expect(result.ok).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
    const savedPayload = save.mock.calls[0]?.[0]?.record as Record<string, unknown>;
    expect(savedPayload.title).toBe('Aether Lore Bible v2');
    expect(savedPayload.code).toBe('AET-02');
    expect(savedPayload.status).toBe('review');
    expect(savedPayload.tags).toEqual(['canon', 'reviewed']);
    // Non-external document link is preserved alongside the edited external links
    const savedLinks = savedPayload.links as Array<{ kind: string; value: string }>;
    expect(savedLinks.some((l) => l.kind === 'document' && l.value === 'mmg://documents/lore/bible')).toBe(true);
    expect(savedLinks.some((l) => l.kind === 'url' && l.value === 'https://emberforge.example.com/releases')).toBe(true);

    expect(writeMarkdown).toHaveBeenCalledWith(
      'ip/echoes-of-aether/assets/lore-bible/summary.md',
      '# Updated summary\n\nLink: https://emberforge.example.com/releases',
    );
    if (result.ok) {
      expect(result.detail.revision).toBe('rev-2');
      expect(result.markdown).toContain('https://emberforge.example.com/releases');
    }
  });

  it('Desktop EntityFacts renders clickable external links with target="_blank" and rel="noopener noreferrer"', () => {
    const detail = makeAssetDetail();
    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(EntityFacts, { detail, onEdit: () => {} }),
      ),
    );

    expect(html).toContain('href="https://emberforge.example.com/lore"');
    expect(html).toContain('href="https://github.com/emberforge/aether-lore"');
    expect(html).toContain('href="https://doi.org/10.1234/aether.2026"');
    expect(html).toContain('href="https://zenodo.org/records/9876543"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('Live Portal');
    expect(html).toContain('Lore Repo');
    expect(html).toContain('Second Draft');
  });

  it('ProgressiveMarkdownView renders both markdown links and bare https:// URLs as clickable external anchors', () => {
    const html = renderToStaticMarkup(
      React.createElement(ProgressiveMarkdownView, {
        markdown: 'Read [Docs](https://emberforge.example.com/docs) or visit https://emberforge.example.com/bare.',
      }),
    );

    expect(html).toContain('href="https://emberforge.example.com/docs"');
    expect(html).toContain('href="https://emberforge.example.com/bare"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('PhoneProjectsIps wires full detail loading, edit sheet with ModalBackdrop, create flow, and IP hierarchy', () => {
    const src = read('PhoneProjectsIps.tsx');
    expect(src).toContain('loadFullEntityDetail');
    expect(src).toContain('saveFullEntityDetail');
    expect(src).toContain('ProgressiveMarkdownView');
    expect(src).toContain('ModalBackdrop');
    expect(src).toContain('allowBackdropDismiss={!editDirty && !editSaving}');
    expect(src).toContain('data-testid="phone-entity-edit-btn"');
    expect(src).toContain('data-testid="phone-entity-facts"');
    expect(src).toContain('data-testid="phone-ip-hierarchy"');
    expect(src).toContain('/phone/sprints?projectId=');
    expect(src).toContain('/phone/gantt?projectId=');
    expect(src).toContain('phoneBoardDeepLink');
    expect(src).toContain('window.mmg.entities.create');
  });
});
