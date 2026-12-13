import { createElement } from 'react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearFallbackModuleMemory,
  patchModuleMemory,
  persistedViewCacheKey,
  readModuleMemory,
  resolveStorage,
  writeModuleMemory,
} from './useModuleMemory';
import { DEFAULT_MARKETING_VIEW } from './usePersistedView';
import { useAppStore } from '../state/appStore';
import { WorkforcePage } from '../modules/workforce/WorkforcePage';
import { ProjectsPage } from '../modules/projects/ProjectsPage';
import { WikiPage } from '../modules/wiki/WikiPage';
import { CampaignsPage } from '../modules/campaigns/CampaignsPage';
import { SkillsBankPage } from '../modules/skills/SkillsBankPage';
import { NewsIntelligencePage } from '../modules/news/NewsIntelligencePage';
import { BusinessOperationsPage } from '../modules/businessOperations/BusinessOperationsPage';
import { PhoneSprints } from '../phone/PhoneSprints';
import { PhoneWiki } from '../phone/PhoneWiki';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rendererRoot = path.resolve(__dirname, '..');

const TEST_LIBRARY_ID = 'lib-regression-test';

describe('Multi-tab module view-state persistence regressions', () => {
  beforeEach(() => {
    clearFallbackModuleMemory();
    useAppStore.setState({
      ready: true,
      status: {
        open: true,
        libraryId: TEST_LIBRARY_ID,
        name: 'Regression Library',
        entityCount: 0,
        availability: 'ready',
      } as ReturnType<typeof useAppStore.getState>['status'],
      ips: [],
      assets: [],
      projects: [],
      tasks: [],
      campaigns: [],
      publications: [],
      promotions: [],
      coverage: [],
      findings: [],
    });
  });

  it('WorkforcePage restores persisted tab, sub-tab, employee, and conversation on remount without flashing workspace', () => {
    writeModuleMemory(
      'workforce',
      {
        tab: 'work',
        institutionSection: 'assumptions',
        workSection: 'worklog',
        dashboardSection: 'lab',
        selectedEmployee: 'emp-softeng',
        conversationByEmployee: { 'emp-softeng': 'conv-99' },
      },
      { libraryId: TEST_LIBRARY_ID },
    );

    // Unmount -> remount at plain /workforce (no query params)
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/workforce'] },
        createElement(WorkforcePage),
      ),
    );

    // Top-level "Work" tab is synchronously active on first paint
    expect(html).toContain('data-testid="workforce-tab-work"');
    expect(html).toMatch(/data-testid="workforce-tab-work"[^>]*aria-selected="true"/);
    expect(html).toMatch(/data-testid="workforce-tab-workspace"[^>]*aria-selected="false"/);

    // Explicit deep-link overrides persisted tab
    const deepLinkHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/workforce?tab=institution'] },
        createElement(WorkforcePage),
      ),
    );
    expect(deepLinkHtml).toMatch(/data-testid="workforce-tab-institution"[^>]*aria-selected="true"/);
  });

  it('ProjectsPage restores persisted tab across unmount/remount and respects deep-link precedence', () => {
    patchModuleMemory('projects', { tab: 'review' }, { tab: 'portfolio' }, { libraryId: TEST_LIBRARY_ID });

    const remountHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/projects'] },
        createElement(
          Routes,
          null,
          createElement(Route, { path: '/projects', element: createElement(ProjectsPage) }),
        ),
      ),
    );
    expect(remountHtml).toMatch(/class="btn primary"[^>]*>Founder review</);

    // Deep-link ?tab=timeline takes precedence over persisted 'review'
    const deepLinkHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/projects?tab=timeline'] },
        createElement(
          Routes,
          null,
          createElement(Route, { path: '/projects', element: createElement(ProjectsPage) }),
        ),
      ),
    );
    expect(deepLinkHtml).toMatch(/class="btn primary"[^>]*>Timeline</);
  });

  it('WikiPage + KnowledgeFoundationsPanel restore mode and sub-tab synchronously on remount', () => {
    patchModuleMemory('wiki', { mode: 'foundations' }, { mode: 'vault' }, { libraryId: TEST_LIBRARY_ID });
    patchModuleMemory(
      'wiki.foundations',
      { subTab: 'compliance' },
      { subTab: 'packages' },
      { libraryId: TEST_LIBRARY_ID },
    );

    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/wiki'] },
        createElement(WikiPage),
      ),
    );
    // Foundations mode tab is synchronously active
    expect(html).toMatch(/aria-selected="true"[^>]*data-testid="wiki-mode-foundations"/);
    // Knowledge Foundations "Compliance" sub-tab is synchronously active
    expect(html).toMatch(/aria-selected="true"[^>]*class="folio-mode-tab is-active"[^>]*>[\s\S]*?Standards Compliance/);
  });

  it('CampaignsPage restores persisted marketing tab synchronously via usePersistedView cache', () => {
    resolveStorage().setItem(
      persistedViewCacheKey('marketingView', TEST_LIBRARY_ID),
      JSON.stringify({ ...DEFAULT_MARKETING_VIEW, tab: 'performance' }),
    );

    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/campaigns'] },
        createElement(
          Routes,
          null,
          createElement(Route, { path: '/campaigns', element: createElement(CampaignsPage) }),
        ),
      ),
    );
    expect(html).toMatch(/id="marketing-tab-performance"[^>]*aria-selected="true"/);
    expect(html).toMatch(/id="marketing-tab-overview"[^>]*aria-selected="false"/);
  });

  it('SkillsBankPage, NewsIntelligencePage, and BusinessOperationsPage preserve persisted tabs after item selection', () => {
    // Simulate: user switches tab, then selects an item (sharing moduleKey)
    patchModuleMemory('skills', { tab: 'sources' }, {}, { libraryId: TEST_LIBRARY_ID });
    patchModuleMemory('skills', { selectedId: 'skill-1' }, { selectedId: '' }, { libraryId: TEST_LIBRARY_ID });
    expect(readModuleMemory('skills', { tab: 'installed', selectedId: '' }, { libraryId: TEST_LIBRARY_ID })).toEqual({
      tab: 'sources',
      selectedId: 'skill-1',
    });
    const skillsHtml = renderToStaticMarkup(
      createElement(MemoryRouter, { initialEntries: ['/skills'] }, createElement(SkillsBankPage)),
    );
    expect(skillsHtml).toMatch(/aria-selected="true"[^>]*>Sources</);

    patchModuleMemory('news', { tab: 'saved' }, {}, { libraryId: TEST_LIBRARY_ID });
    patchModuleMemory('news', { selectedId: 'article-9' }, { selectedId: '' }, { libraryId: TEST_LIBRARY_ID });
    const newsHtml = renderToStaticMarkup(
      createElement(MemoryRouter, { initialEntries: ['/news'] }, createElement(NewsIntelligencePage)),
    );
    expect(newsHtml).toMatch(/aria-selected="true"[^>]*data-testid="news-tab-saved"/);

    patchModuleMemory('businessOperations', { tab: 'deadlines' }, {}, { libraryId: TEST_LIBRARY_ID });
    patchModuleMemory(
      'businessOperations',
      { selectedLeadId: 'lead-5' },
      { selectedId: '', selectedLeadId: '' },
      { libraryId: TEST_LIBRARY_ID },
    );
    const bizHtml = renderToStaticMarkup(
      createElement(MemoryRouter, { initialEntries: ['/business-operations'] }, createElement(BusinessOperationsPage)),
    );
    expect(bizHtml).toMatch(/class="folio-mode-tab is-active"[^>]*>[\s\S]*?Deadlines/);
  });

  it('PhoneSprints and PhoneWiki respect deep-links without trapping when cleared', () => {
    // Deep-link to /phone/wiki?path=notes/guide.md opens that page immediately
    const wikiDeepHtml = renderToStaticMarkup(
      createElement(MemoryRouter, { initialEntries: ['/phone/wiki?path=notes%2Fguide.md'] }, createElement(PhoneWiki)),
    );
    expect(wikiDeepHtml).toContain('notes/guide.md');

    // After user taps Back (clears selectedPath + clears ?path=), remounting /phone/wiki shows list
    patchModuleMemory('phone.wiki', { selectedPath: null }, { cwd: '', readFilter: 'all', tab: 'browse', selectedPath: null }, { libraryId: TEST_LIBRARY_ID });
    const wikiBackHtml = renderToStaticMarkup(
      createElement(MemoryRouter, { initialEntries: ['/phone/wiki'] }, createElement(PhoneWiki)),
    );
    expect(wikiBackHtml).not.toContain('notes/guide.md');

    // PhoneSprints restores list cleanly when selectedId is cleared
    patchModuleMemory('phone.sprints', { selectedId: null }, { selectedId: null }, { libraryId: TEST_LIBRARY_ID });
    const sprintsHtml = renderToStaticMarkup(
      createElement(MemoryRouter, { initialEntries: ['/phone/sprints'] }, createElement(PhoneSprints)),
    );
    expect(sprintsHtml).toContain('data-testid="phone-sprints"');
  });

  it('guards against deep-link traps and inline allowed-array snap-backs across Desktop + Phone', () => {
    // 1. usePersistedTab stabilizes `allowed` via ref and tracks applied queryValue
    const hookSrc = readFileSync(path.join(rendererRoot, 'hooks/useModuleMemory.ts'), 'utf8');
    expect(hookSrc).toContain('allowedRef');
    expect(hookSrc).toContain('appliedQueryRef');
    expect(hookSrc).toContain('patchModuleMemory(moduleKey, resolved');

    // 2. Deep-link consumers clear/sync searchParams on user selection changes so users are never trapped
    for (const relPath of [
      'modules/workforce/WorkforcePage.tsx',
      'modules/projects/ProjectsPage.tsx',
      'modules/skills/SkillsBankPage.tsx',
      'modules/wiki/WikiPage.tsx',
      'phone/PhoneConversation.tsx',
      'phone/PhoneSprints.tsx',
      'phone/PhoneWiki.tsx',
    ]) {
      const src = readFileSync(path.join(rendererRoot, relPath), 'utf8');
      expect(src, `${relPath} must use setSearchParams to clear/sync deep-link params`).toContain('setSearchParams');
    }
  });
});
