/**
 * Cross-system deterministic scenario test for Memory Explorer: Unified Business & IP Knowledge Map.
 * Verifies read-only federation across IPs, Assets, Tasks, Wiki (+ [[wikilinks]] & broken links),
 * Context Seeds, Decisions, Assumptions, and Knowledge Foundations (business vs engineering reference),
 * built-in lenses, gap diagnostics, rich Markdown inspection, canonical decision recording, and demo library coverage.
 * Zero paid inference, zero external publishing.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  inspectOrganisationalMemoryNode,
  queryOrganisationalMemory,
  recordMemoryDecision,
} from '../../packages/domain/src/memoryExplorer/index.js';
import { DEMO_PACKAGES, generateDemoLibrary } from '../../packages/domain/src/demoLibraries/index.js';
import { rebuildIndex } from '../../packages/domain/src/indexBuilder.js';
import { initVault, resolveVault } from '../../packages/domain/src/wiki/vault.js';
import { writeSeedConfig } from '../../packages/domain/src/contextSeeds/config.js';
import { installBundledKnowledgePackagesForLibrary } from '../../packages/domain/src/knowledgePackages/demoInstall.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Memory Explorer — Unified Business & IP Knowledge Map', () => {
  it('federates IPs, Assets, Wiki wikilinks, Context Seeds, and separates Business from Engineering Reference lenses', () => {
    const root = makeTempDir('bcc-mem-map-');

    // 1. Minimal library index with 2 IPs (one documented, one orphan), 2 Assets (one with task, one unlinked), 1 Task
    const indexDir = path.join(root, '.generated');
    fs.mkdirSync(indexDir, { recursive: true });
    fs.mkdirSync(path.join(root, 'ip', 'chronicles'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'ip', 'chronicles', 'ip.json'),
      JSON.stringify({
        id: 'ip-chronicles',
        entityType: 'ip',
        title: 'Chronicles of Sol',
        summary: 'Flagship transmedia sci-fi universe.',
        status: 'active',
        tags: ['flagship', 'sci-fi'],
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(indexDir, 'index.json'),
      JSON.stringify({
        schemaVersion: '1.0.0',
        generatedAt: '2026-11-24T00:00:00.000Z',
        entities: [
          {
            id: 'ip-chronicles',
            entityType: 'ip',
            title: 'Chronicles of Sol',
            path: 'ip/chronicles/ip.json',
            status: 'active',
            tags: ['flagship', 'sci-fi'],
            updatedAt: '2026-11-20T00:00:00.000Z',
          },
          {
            id: 'ip-orphan',
            entityType: 'ip',
            title: 'Uncharted Atlas',
            path: 'ip/uncharted/ip.json',
            status: 'active',
            tags: ['draft'],
            updatedAt: '2026-11-18T00:00:00.000Z',
          },
          {
            id: 'asset-book1',
            entityType: 'asset',
            title: 'Book 1: Solar Drift',
            path: 'ip/chronicles/assets/book1.json',
            status: 'in_progress',
            ipId: 'ip-chronicles',
            updatedAt: '2026-11-21T00:00:00.000Z',
          },
          {
            id: 'asset-ost',
            entityType: 'asset',
            title: 'Original Soundtrack',
            path: 'ip/chronicles/assets/ost.json',
            status: 'planned',
            ipId: 'ip-chronicles',
            updatedAt: '2026-11-19T00:00:00.000Z',
          },
          {
            id: 'task-edit-b1',
            entityType: 'task',
            title: 'Finalize Book 1 cover brief',
            path: 'tasks/task-edit-b1.json',
            status: 'todo',
            ipId: 'ip-chronicles',
            assetId: 'asset-book1',
            updatedAt: '2026-11-22T00:00:00.000Z',
          },
        ],
        relationships: [],
      }),
      'utf8',
    );

    // 2. Real Wiki vault with two linked notes + one broken [[wikilink]]
    initVault(root);
    const vaultRoot = resolveVault(root);
    fs.mkdirSync(path.join(vaultRoot, 'wiki', 'ips'), { recursive: true });
    fs.writeFileSync(
      path.join(vaultRoot, 'wiki', 'ips', 'chronicles-bible.md'),
      `---\ntitle: Chronicles of Sol World Bible\n---\n\n# Chronicles of Sol\n\nCore lore linking to [[Character Roster]] and [[Missing Timeline]].\n`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(vaultRoot, 'wiki', 'ips', 'character-roster.md'),
      `---\ntitle: Character Roster\n---\n\n# Character Roster\n\nMain cast for Chronicles of Sol.\n`,
      'utf8',
    );

    // 3. Real bundled Knowledge Foundations (installs shared engineering packs + business domain glossary)
    const installed = installBundledKnowledgePackagesForLibrary({
      libraryRoot: root,
      seedConfig: { schemaVersion: '1.0.0', seeds: [] },
      now: '2026-11-24T00:00:00.000Z',
      libraryBusinessId: 'sol-studio',
    });

    // 4. Add a business Context Seed alongside the installed engineering pack seeds
    writeSeedConfig(root, {
      schemaVersion: '1.0.0',
      seeds: [
        ...installed.seedConfig.seeds,
        {
          id: 'seed-brand',
          title: 'Chronicles of Sol Style Guide',
          sourceType: 'library_dir',
          sourcePath: 'knowledge/wiki/ips',
          scope: 'global',
          enabled: true,
        },
        {
          id: 'kpkg-software-engineering-core',
          title: 'Software Engineering Core Pack',
          sourceType: 'library_dir',
          sourcePath: 'knowledge-foundations/software-engineering-core',
          scope: 'global',
          enabled: true,
        },
      ],
    });

    // 5. Record a canonical decision via Memory Explorer's helper
    const decisionRes = recordMemoryDecision(root, {
      problem: 'Prioritize Book 1 paperback launch',
      recommendation: 'Ship the paperback edition ahead of audio to anchor Chronicles of Sol retail.',
      sourceNodeId: 'ip:ip-chronicles',
      sourceNodeTitle: 'Chronicles of Sol',
    });
    expect(decisionRes.ok).toBe(true);

    // Verify Business lens includes real business records & excludes shared software-engineering reference packs
    const biz = queryOrganisationalMemory(root, { lens: 'business', limit: 300 });
    const bizIds = new Set(biz.graph.nodes.map((n) => n.id));
    expect(bizIds.has('ip:ip-chronicles')).toBe(true);
    expect(bizIds.has('asset:asset-book1')).toBe(true);
    expect(bizIds.has('task:task-edit-b1')).toBe(true);
    expect(bizIds.has('context_seed:seed-brand')).toBe(true);
    expect(biz.graph.nodes.some((n) => n.kind === 'wiki_page' && n.title.includes('World Bible'))).toBe(true);
    expect(biz.graph.nodes.every((n) => n.scopeLayer !== 'engineering_reference')).toBe(true);
    expect(bizIds.has('context_seed:kpkg-software-engineering-core')).toBe(false);

    // Verify explicit asset -> ip and wiki -> wiki edges exist
    expect(
      biz.graph.edges.some(
        (e) => e.fromId === 'asset:asset-book1' && e.toId === 'ip:ip-chronicles' && e.label === 'asset of IP',
      ),
    ).toBe(true);
    expect(biz.graph.edges.some((e) => e.label === 'wikilink')).toBe(true);

    // Verify Engineering Reference lens isolates shared SE entries
    const eng = queryOrganisationalMemory(root, { lens: 'engineering', limit: 300 });
    expect(eng.graph.nodes.length).toBeGreaterThan(0);
    expect(eng.graph.nodes.every((n) => n.scopeLayer === 'engineering_reference')).toBe(true);
    expect(eng.graph.nodes.some((n) => n.kind === 'ip')).toBe(false);

    // Verify Workforce lens surfaces the newly recorded decision
    const wf = queryOrganisationalMemory(root, { lens: 'workforce', limit: 300 });
    expect(wf.graph.nodes.some((n) => n.kind === 'decision' && n.title.includes('paperback launch'))).toBe(true);

    // Verify full snapshot links the recorded decision to its subject IP via explicit subject_of
    const all = queryOrganisationalMemory(root, { lens: 'all', limit: 500 });
    expect(all.graph.edges.some((e) => e.toId === 'ip:ip-chronicles' && e.relation === 'subject_of')).toBe(true);

    // Verify Gap diagnostics catch orphan IP, broken [[wikilink]], unlinked Asset, and open Decision
    const gapCats = new Set(biz.gaps.map((g) => g.category));
    expect(gapCats.has('orphan_ip')).toBe(true);
    expect(gapCats.has('broken_wikilink')).toBe(true);
    expect(gapCats.has('unlinked_asset')).toBe(true);
    expect(gapCats.has('open_decision')).toBe(true);

    // Verify on-demand rich Markdown inspection
    const wikiNode = biz.graph.nodes.find((n) => n.kind === 'wiki_page' && n.title.includes('World Bible'));
    expect(wikiNode).toBeDefined();
    const inspectedWiki = inspectOrganisationalMemoryNode(root, wikiNode!.id);
    expect(inspectedWiki?.node.contentMarkdown).toContain('[[Character Roster]]');

    const inspectedIp = inspectOrganisationalMemoryNode(root, 'ip:ip-chronicles');
    expect(inspectedIp?.node.contentMarkdown).toContain('Chronicles of Sol');
    expect(inspectedIp?.node.contentMarkdown).toContain('Flagship transmedia sci-fi universe.');
  }, 30_000);

  it('federates all shipped demo organisations cleanly across lenses', () => {
    for (const pkg of DEMO_PACKAGES) {
      const root = makeTempDir(`bcc-demo-mem-${pkg.id}-`);
      generateDemoLibrary(pkg, root);
      rebuildIndex(root);

      const biz = queryOrganisationalMemory(root, { lens: 'business', limit: 300 });
      expect(biz.graph.nodes.length).toBeGreaterThan(0);
      expect(biz.lensCounts.business).toBeGreaterThan(0);
      expect(biz.graph.nodes.some((n) => n.kind === 'ip' || n.kind === 'asset' || n.kind === 'wiki_page')).toBe(true);
      expect(biz.graph.nodes.every((n) => n.scopeLayer !== 'engineering_reference')).toBe(true);
    }
  }, 90_000);
});
