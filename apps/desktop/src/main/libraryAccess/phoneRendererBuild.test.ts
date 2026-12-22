import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ChildProcess, spawn } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PHONE_RENDERER_STAMP_FILE,
  buildElectronViteSpawnEnv,
  checkPhoneRendererStaleness,
  createElectronViteBuildRunner,
  ensureFreshPhoneRenderer,
  rebuildPhoneRenderer,
  touchesPhoneRenderer,
  type PhoneRendererBuildRunner,
} from './phoneRendererBuild.js';

const tempDirs: string[] = [];

async function makeTempRepo(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mmg-phone-renderer-'));
  tempDirs.push(dir);
  await fs.mkdir(path.join(dir, 'apps', 'desktop', 'src', 'renderer'), { recursive: true });
  await fs.mkdir(path.join(dir, 'packages', 'domain', 'src'), { recursive: true });
  return dir;
}

async function writeFileWithMtime(filePath: string, content: string, mtimeMs: number): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
  const sec = mtimeMs / 1000;
  await fs.utimes(filePath, sec, sec);
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

describe('touchesPhoneRenderer', () => {
  it('detects renderer and domain source changes and ignores main, docs, and tests', () => {
    expect(touchesPhoneRenderer(['apps/desktop/src/renderer/App.tsx'])).toBe(true);
    expect(touchesPhoneRenderer(['apps\\desktop\\src\\renderer\\styles\\app.css'])).toBe(true);
    expect(touchesPhoneRenderer(['packages/domain/src/workforce/types.ts'])).toBe(true);

    expect(touchesPhoneRenderer(['apps/desktop/src/main/index.ts'])).toBe(false);
    expect(touchesPhoneRenderer(['apps/desktop/src/renderer/App.test.tsx'])).toBe(false);
    expect(touchesPhoneRenderer(['packages/domain/src/workforce/types.spec.ts'])).toBe(false);
    expect(touchesPhoneRenderer(['docs/troubleshooting.md'])).toBe(false);
  });
});

describe('checkPhoneRendererStaleness', () => {
  it('reports missing when out/renderer/index.html does not exist', async () => {
    const repo = await makeTempRepo();
    await writeFileWithMtime(path.join(repo, 'apps/desktop/src/renderer/App.tsx'), 'export const App = 1;', 1_700_000_000_000);

    const status = await checkPhoneRendererStaleness(repo);
    expect(status.stale).toBe(true);
    expect(status.reason).toBe('missing');
    expect(status.builtAtMs).toBeNull();
  });

  it('compares newest renderer/domain source mtime against build stamp and falls back to index.html mtime', async () => {
    const repo = await makeTempRepo();
    const rendererFile = path.join(repo, 'apps/desktop/src/renderer/App.tsx');
    const domainFile = path.join(repo, 'packages/domain/src/index.ts');
    const outIndex = path.join(repo, 'apps/desktop/out/renderer/index.html');
    const stampFile = path.join(repo, 'apps/desktop/out/renderer', PHONE_RENDERER_STAMP_FILE);

    await writeFileWithMtime(rendererFile, 'v1', 1_700_000_010_000);
    await writeFileWithMtime(domainFile, 'v1', 1_700_000_005_000);
    await writeFileWithMtime(outIndex, '<html>v1</html>', 1_700_000_020_000);

    // Without stamp: index.html mtime is newer than sources -> fresh
    const freshNoStamp = await checkPhoneRendererStaleness(repo);
    expect(freshNoStamp.stale).toBe(false);
    expect(freshNoStamp.reason).toBe('fresh');

    // Touch domain source newer than index.html -> stale
    await writeFileWithMtime(domainFile, 'v2', 1_700_000_030_000);
    const staleDomain = await checkPhoneRendererStaleness(repo);
    expect(staleDomain.stale).toBe(true);
    expect(staleDomain.reason).toBe('stale');
    expect(staleDomain.newestSourceFile).toBe('packages/domain/src/index.ts');

    // Write newer build stamp -> fresh again
    await fs.writeFile(
      stampFile,
      JSON.stringify({ builtAt: new Date(1_700_000_040_000).toISOString(), builtAtMs: 1_700_000_040_000, newestSourceMtimeMs: 1_700_000_040_000 }),
      'utf8',
    );
    const freshWithStamp = await checkPhoneRendererStaleness(repo);
    expect(freshWithStamp.stale).toBe(false);
    expect(freshWithStamp.reason).toBe('fresh');

    // Test files do not mark renderer stale
    await writeFileWithMtime(path.join(repo, 'apps/desktop/src/renderer/App.test.tsx'), 'test', 1_700_000_090_000);
    const stillFresh = await checkPhoneRendererStaleness(repo);
    expect(stillFresh.stale).toBe(false);
  });
});

describe('rebuildPhoneRenderer and ensureFreshPhoneRenderer', () => {
  it('atomically swaps a newly built renderer while keeping the previous bundle live during build', async () => {
    const repo = await makeTempRepo();
    const outRenderer = path.join(repo, 'apps/desktop/out/renderer');
    await writeFileWithMtime(path.join(repo, 'apps/desktop/src/renderer/App.tsx'), 'v2', Date.now() - 1_000);
    await writeFileWithMtime(path.join(outRenderer, 'index.html'), '<html>old-bundle</html>', Date.now() - 60_000);
    await writeFileWithMtime(path.join(outRenderer, 'assets/old-12345678.js'), 'old', Date.now() - 60_000);

    let liveHtmlDuringBuild = '';
    const runner: PhoneRendererBuildRunner = async ({ stagedRendererDir }) => {
      // Live out/renderer must still serve the old bundle while the build is running.
      liveHtmlDuringBuild = await fs.readFile(path.join(outRenderer, 'index.html'), 'utf8');
      await fs.mkdir(path.join(stagedRendererDir, 'assets'), { recursive: true });
      await fs.writeFile(path.join(stagedRendererDir, 'index.html'), '<html>new-bundle</html>', 'utf8');
      await fs.writeFile(path.join(stagedRendererDir, 'assets/new-87654321.js'), 'new', 'utf8');
      return { ok: true };
    };

    const logs: string[] = [];
    const result = await rebuildPhoneRenderer(repo, {
      reason: 'unit-test',
      buildRunner: runner,
      onLog: (line) => logs.push(line),
    });

    expect(result.ok).toBe(true);
    expect(liveHtmlDuringBuild).toBe('<html>old-bundle</html>');
    expect(await fs.readFile(path.join(outRenderer, 'index.html'), 'utf8')).toBe('<html>new-bundle</html>');
    expect(await fs.readFile(path.join(outRenderer, 'assets/new-87654321.js'), 'utf8')).toBe('new');
    await expect(fs.access(path.join(outRenderer, 'assets/old-12345678.js'))).rejects.toThrow();

    // Stamp written and staleness is now fresh
    const stampRaw = await fs.readFile(path.join(outRenderer, PHONE_RENDERER_STAMP_FILE), 'utf8');
    expect(JSON.parse(stampRaw).reason).toBe('unit-test');
    const after = await checkPhoneRendererStaleness(repo);
    expect(after.stale).toBe(false);

    // No leftover temp/backup directories in apps/desktop/out
    const outEntries = await fs.readdir(path.join(repo, 'apps/desktop/out'));
    expect(outEntries).toEqual(['renderer']);
    expect(logs.some((line) => line.includes('Phone renderer bundle rebuilt'))).toBe(true);
  });

  it('keeps the previous out/renderer intact when the build runner fails', async () => {
    const repo = await makeTempRepo();
    const outRenderer = path.join(repo, 'apps/desktop/out/renderer');
    await writeFileWithMtime(path.join(outRenderer, 'index.html'), '<html>working-bundle</html>', 1_700_000_000_000);

    const failingRunner: PhoneRendererBuildRunner = async ({ stagedRendererDir }) => {
      await fs.mkdir(stagedRendererDir, { recursive: true });
      await fs.writeFile(path.join(stagedRendererDir, 'partial.js'), 'broken', 'utf8');
      return { ok: false, message: 'Syntax error in App.tsx' };
    };

    const result = await rebuildPhoneRenderer(repo, { buildRunner: failingRunner });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('Syntax error in App.tsx');

    // Previous bundle is untouched and temp dir was cleaned up.
    expect(await fs.readFile(path.join(outRenderer, 'index.html'), 'utf8')).toBe('<html>working-bundle</html>');
    const outEntries = await fs.readdir(path.join(repo, 'apps/desktop/out'));
    expect(outEntries).toEqual(['renderer']);
  });

  it('ensureFreshPhoneRenderer skips rebuild when fresh and rebuilds when stale', async () => {
    const repo = await makeTempRepo();
    await writeFileWithMtime(path.join(repo, 'apps/desktop/src/renderer/App.tsx'), 'v1', Date.now() - 5_000);

    let calls = 0;
    const runner: PhoneRendererBuildRunner = async ({ stagedRendererDir }) => {
      calls += 1;
      await fs.mkdir(stagedRendererDir, { recursive: true });
      await fs.writeFile(path.join(stagedRendererDir, 'index.html'), `<html>build-${calls}</html>`, 'utf8');
      return { ok: true };
    };

    // Missing -> rebuilds
    const first = await ensureFreshPhoneRenderer(repo, { buildRunner: runner });
    expect(first.rebuilt).toBe(true);
    expect(calls).toBe(1);

    // Fresh -> skips
    const second = await ensureFreshPhoneRenderer(repo, { buildRunner: runner });
    expect(second.rebuilt).toBe(false);
    expect(calls).toBe(1);
  });
});

describe('Electron spawn environment and real build verification', () => {
  it('buildElectronViteSpawnEnv sets ELECTRON_RUN_AS_NODE=1 and strips conflicting Electron/Node vars', () => {
    const env = buildElectronViteSpawnEnv({
      PATH: '/usr/bin',
      ELECTRON_NO_ATTACH_CONSOLE: '1',
      NODE_OPTIONS: '--inspect=9229',
    });
    expect(env.ELECTRON_RUN_AS_NODE).toBe('1');
    expect(env.ELECTRON_NO_ATTACH_CONSOLE).toBeUndefined();
    expect(env.NODE_OPTIONS).toBeUndefined();
    expect(env.PATH).toBe('/usr/bin');
  });

  it('createElectronViteBuildRunner spawns process.execPath with ELECTRON_RUN_AS_NODE=1', async () => {
    let capturedCmd = '';
    let capturedArgs: readonly string[] = [];
    let capturedEnv: NodeJS.ProcessEnv | undefined;

    const fakeSpawn = ((cmd: string, args: readonly string[], options: { env?: NodeJS.ProcessEnv }) => {
      capturedCmd = cmd;
      capturedArgs = args;
      capturedEnv = options.env;
      const proc = new EventEmitter() as ChildProcess;
      proc.stdout = new EventEmitter() as ChildProcess['stdout'];
      proc.stderr = new EventEmitter() as ChildProcess['stderr'];
      queueMicrotask(() => proc.emit('exit', 0));
      return proc;
    }) as unknown as typeof spawn;

    const runner = createElectronViteBuildRunner(fakeSpawn);
    const res = await runner({
      repoRoot: '/repo',
      desktopRoot: '/repo/apps/desktop',
      tempOutDir: '/repo/apps/desktop/out/.phone-build-test',
      stagedRendererDir: '/repo/apps/desktop/out/.phone-build-test/renderer',
    });

    expect(res).toEqual({ ok: true });
    expect(capturedCmd).toBe(process.execPath);
    expect(capturedArgs[0]).toContain('electron-vite.js');
    expect(capturedArgs.slice(1)).toEqual(['build', '--outDir', '/repo/apps/desktop/out/.phone-build-test']);
    expect(capturedEnv?.ELECTRON_RUN_AS_NODE).toBe('1');
  });

  // Legacy phone UI is outside the current product scope and is not part of the normal quality gate.
  it.runIf(process.env.ATF_REAL_BUILD === '1')('legacy phone renderer build diagnostic', async () => {
    const repoRoot = path.resolve(import.meta.dirname, '../../../../..');
    const tempOutDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mmg-phone-renderer-real-'));
    tempDirs.push(tempOutDir);
    const stagedRendererDir = path.join(tempOutDir, 'renderer');
    const result = await createElectronViteBuildRunner()({
      repoRoot,
      desktopRoot: path.join(repoRoot, 'apps', 'desktop'),
      tempOutDir,
      stagedRendererDir,
    });
    expect(result.ok).toBe(true);

    const html = await fs.readFile(path.join(stagedRendererDir, 'index.html'), 'utf8');
    expect(html).toMatch(/assets\/index-[A-Za-z0-9_-]+\.js/);

    const assetsDir = path.join(stagedRendererDir, 'assets');
    const assetFiles = (await fs.readdir(assetsDir)).filter((f) => f.endsWith('.js'));
    let hasEmpTrigger = false;
    let hasFreshContext = false;
    for (const file of assetFiles) {
      const content = await fs.readFile(path.join(assetsDir, file), 'utf8');
      if (content.includes('phone-emp-trigger')) hasEmpTrigger = true;
      if (content.includes('phone-fresh-context')) hasFreshContext = true;
      if (hasEmpTrigger && hasFreshContext) break;
    }

    expect(hasEmpTrigger).toBe(true);
    expect(hasFreshContext).toBe(true);
  }, 120_000);
});
