import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary } from '../initLibrary.js';
import {
  executeWikiOpsTool,
  WIKI_OPS_TOOL_NAMES,
} from './wikiOpsTools.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempLib(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-wiki-'));
  tempDirs.push(dir);
  initLibrary({ root: dir, name: 'Wiki CRUD fixture' });
  return dir;
}

describe('wiki ops tools (software + category knowledge)', () => {
  it('exposes CRUD names without delete/publish verbs', () => {
    expect([...WIKI_OPS_TOOL_NAMES]).toEqual([
      'listWikiPages',
      'getWikiPage',
      'searchWikiPages',
      'prepareWikiPage',
      'prepareWikiFolder',
      'prepareWikiMove',
      'prepareWikiRemoval',
    ]);
    expect(WIKI_OPS_TOOL_NAMES.some((name) => /delete|publish|approve/i.test(name))).toBe(false);
  });

  it('seeds software manuals and category packs on a new library', () => {
    const root = tempLib();
    const listed = executeWikiOpsTool({ tool: 'listWikiPages', libraryRoot: root });
    expect(listed.ok).toBe(true);
    const pages = (listed.output?.pages as Array<{ path: string }>) ?? [];
    const paths = pages.map((page) => page.path);
    expect(paths).toContain('software/overview.md');
    expect(paths).toContain('software/user-manual.md');
    expect(paths).toContain('software/ui-map.md');
    expect(paths).toContain('categories/cad/overview.md');
    expect(paths).toContain('categories/video-editor/overview.md');
    expect(paths).toContain('topics/testing/overview.md');
    expect(paths).toContain('topics/testing/unit.md');
    expect(paths).toContain('topics/testing/regression.md');
    expect(paths).toContain('topics/quality/ui.md');
    expect(paths).toContain('topics/quality/ux.md');
    expect(paths).toContain('topics/frameworks/playwright.md');
    const overview = executeWikiOpsTool({
      tool: 'getWikiPage',
      libraryRoot: root,
      args: { path: 'software/overview.md' },
    });
    expect(overview.ok).toBe(true);
    expect(String(overview.output?.markdown)).not.toContain('Replace this stub');
    const unit = executeWikiOpsTool({
      tool: 'getWikiPage',
      libraryRoot: root,
      args: { path: 'topics/testing/unit.md' },
    });
    expect(String(unit.output?.markdown)).toContain('Do not fake the unit you are testing');
  });

  it('creates, reads, updates, and removes a software wiki page', () => {
    const root = tempLib();
    const created = executeWikiOpsTool({
      tool: 'prepareWikiPage',
      libraryRoot: root,
      args: {
        path: 'software/known-bugs.md',
        markdown: '---\ntitle: Known bugs\nscope: organization\n---\n\nCrash on File > Export.\n',
      },
    });
    expect(created.ok).toBe(true);
    expect(created.output?.created).toBe(true);

    const read = executeWikiOpsTool({
      tool: 'getWikiPage',
      libraryRoot: root,
      args: { path: 'software/known-bugs.md' },
    });
    expect(read.ok).toBe(true);
    expect(String(read.output?.markdown)).toContain('File > Export');

    const updated = executeWikiOpsTool({
      tool: 'prepareWikiPage',
      libraryRoot: root,
      args: {
        path: 'software/known-bugs.md',
        markdown: '---\ntitle: Known bugs\nscope: organization\n---\n\nFixed in build 2.\n',
      },
    });
    expect(updated.ok).toBe(true);
    expect(updated.output?.updated).toBe(true);

    const searched = executeWikiOpsTool({
      tool: 'searchWikiPages',
      libraryRoot: root,
      args: { query: 'build 2' },
    });
    expect(searched.ok).toBe(true);

    const removed = executeWikiOpsTool({
      tool: 'prepareWikiRemoval',
      libraryRoot: root,
      args: { path: 'software/known-bugs.md' },
    });
    expect(removed.ok).toBe(true);
    expect(
      executeWikiOpsTool({
        tool: 'getWikiPage',
        libraryRoot: root,
        args: { path: 'software/known-bugs.md' },
      }).ok,
    ).toBe(false);
  });
});
