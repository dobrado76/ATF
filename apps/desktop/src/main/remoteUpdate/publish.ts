import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  INSTALLER_RE,
  UPDATE_MANIFEST,
  UPDATE_STATUS,
  type PublishedUpdate,
  type UpdatePublishStatus,
  computeSourceStamp,
  readDesktopVersion,
  readPublishedUpdate,
  writeBuildInfo,
} from './stamp.js';
import { renameSyncWithRetry } from '@mmg/domain';

let chain: Promise<void> = Promise.resolve();
let queued = false;
let wait: ReturnType<typeof setTimeout> | null = null;

/** Wait until the library server is up, then build. A restart during this wait cancels the timer. */
const PUBLISH_DELAY_MS = 5_000;

function enqueuePublish(repoRoot: string): void {
  queued = true;
  chain = chain
    .then(async () => {
      while (queued) {
        queued = false;
        await publishUpdate(repoRoot);
      }
    })
    .catch(() => undefined);
}

export function scheduleUpdatePublish(repoRoot: string): void {
  if (process.env.MMG_UPDATE_PUBLISH === '1') return;
  const desktop = path.join(repoRoot, 'apps', 'desktop', 'package.json');
  if (!fs.existsSync(desktop)) return;
  if (wait) clearTimeout(wait);
  wait = setTimeout(() => {
    wait = null;
    enqueuePublish(repoRoot);
  }, PUBLISH_DELAY_MS);
}

/**
 * Shared publish entry for Product Evolution deploy, home server, and paired-client request.
 * Immediate by default for explicit requests; still dedupes the same sourceStamp while building.
 */
export function requestUpdatePublish(
  repoRoot: string,
  options?: { immediate?: boolean },
): { ok: true; phase: UpdatePublishStatus['phase']; message: string; sourceStamp: string } | { ok: false; message: string } {
  if (process.env.MMG_UPDATE_PUBLISH === '1') {
    return { ok: false, message: 'Installer publish is not available inside a nested publish build.' };
  }
  const desktop = path.join(repoRoot, 'apps', 'desktop', 'package.json');
  if (!fs.existsSync(desktop)) {
    return { ok: false, message: 'This computer is not a source checkout that can publish installers.' };
  }
  const sourceStamp = computeSourceStamp(repoRoot);
  const status = readUpdatePublishStatus(repoRoot);
  if (status.phase === 'building' && status.sourceStamp === sourceStamp) {
    return {
      ok: true,
      phase: 'building',
      message: status.message || 'An installer for this source is already building.',
      sourceStamp,
    };
  }
  const existing = readPublishedUpdate(path.join(repoRoot, 'releases'));
  if (existing && existing.sourceStamp === sourceStamp && fs.existsSync(path.join(repoRoot, 'releases', existing.fileName))) {
    return {
      ok: true,
      phase: 'ready',
      message: `Paired computers can already install ${existing.version}.`,
      sourceStamp,
    };
  }
  if (wait) {
    clearTimeout(wait);
    wait = null;
  }
  if (options?.immediate === false) {
    scheduleUpdatePublish(repoRoot);
  } else {
    writeStatus(path.join(repoRoot, 'releases'), {
      phase: 'building',
      message: 'Building an installer for paired computers. This takes several minutes.',
      sourceStamp,
      at: new Date().toISOString(),
    });
    enqueuePublish(repoRoot);
  }
  return {
    ok: true,
    phase: 'building',
    message: 'Building an installer for paired computers. This takes several minutes.',
    sourceStamp,
  };
}

/** After Product Evolution reaches deployment with external_installer_required. */
export function publishInstallerForProductEvolution(repoRoot: string): void {
  requestUpdatePublish(repoRoot, { immediate: true });
}

export function readUpdatePublishStatus(repoRoot: string): UpdatePublishStatus {
  const file = path.join(repoRoot, 'releases', UPDATE_STATUS);
  if (!fs.existsSync(file)) {
    const published = readPublishedUpdate(path.join(repoRoot, 'releases'));
    return published
      ? { phase: 'ready', message: `Paired computers can install ${published.version}.`, sourceStamp: published.sourceStamp, at: published.builtAt }
      : { phase: 'idle', message: 'No installer has been published for paired computers yet.', sourceStamp: '', at: '' };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<UpdatePublishStatus>;
    if (parsed.phase === 'building' || parsed.phase === 'ready' || parsed.phase === 'failed') {
      return {
        phase: parsed.phase,
        message: typeof parsed.message === 'string' ? parsed.message : '',
        sourceStamp: typeof parsed.sourceStamp === 'string' ? parsed.sourceStamp : '',
        at: typeof parsed.at === 'string' ? parsed.at : '',
      };
    }
  } catch {
    // Fall through to the manifest.
  }
  return { phase: 'idle', message: 'No installer has been published for paired computers yet.', sourceStamp: '', at: '' };
}

async function publishUpdate(repoRoot: string): Promise<void> {
  const releases = path.join(repoRoot, 'releases');
  fs.mkdirSync(releases, { recursive: true });
  const sourceStamp = computeSourceStamp(repoRoot);
  const existing = readPublishedUpdate(releases);
  if (existing && existing.sourceStamp === sourceStamp && fs.existsSync(path.join(releases, existing.fileName))) return;
  writeStatus(releases, {
    phase: 'building',
    message: 'Building an installer for paired computers. This takes several minutes.',
    sourceStamp,
    at: new Date().toISOString(),
  });
  try {
    writeBuildInfo(repoRoot, sourceStamp);
    const desktop = path.join(repoRoot, 'apps', 'desktop');
    const staging = path.join(repoRoot, '.mmg', 'update-staging');
    fs.rmSync(staging, { recursive: true, force: true });
    fs.mkdirSync(staging, { recursive: true });
    const env = { ...process.env, MMG_UPDATE_PUBLISH: '1', CI: '1', MMG_UPDATE_OUTPUT: staging };
    // A separate output directory leaves the running development `out/` folder alone.
    await run(desktop, 'npx', ['electron-vite', 'build', '--outDir', '.mmg-update-out'], env);
    await run(desktop, 'npx', ['electron-builder', '--win', '--x64', '--config', 'electron-builder.remote.cjs'], env);
    const installer = newestInstaller(staging);
    if (!installer) throw new Error('The build finished without a Business-Control-Centre-*-win-x64.exe installer.');
    const version = readDesktopVersion(repoRoot);
    const fileName = `Business-Control-Centre-${version}-${sourceStamp.slice(0, 12)}-win-x64.exe`;
    if (!INSTALLER_RE.test(fileName)) throw new Error('The published installer name is not recognised.');
    const dest = path.join(releases, fileName);
    const partial = `${dest}.partial`;
    fs.copyFileSync(installer.file, partial);
    renameSyncWithRetry(partial, dest);
    const sha256 = await hashFile(dest);
    const published: PublishedUpdate = {
      version,
      sourceStamp,
      builtAt: new Date().toISOString(),
      fileName,
      bytes: fs.statSync(dest).size,
      sha256,
    };
    const manifest = path.join(releases, UPDATE_MANIFEST);
    const temp = `${manifest}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(published, null, 2)}\n`, 'utf8');
    renameSyncWithRetry(temp, manifest);
    writeStatus(releases, {
      phase: 'ready',
      message: `Paired computers can install ${published.version}.`,
      sourceStamp,
      at: published.builtAt,
    });
    for (const name of fs.readdirSync(releases)) {
      if (!INSTALLER_RE.test(name) || name === fileName) continue;
      fs.rmSync(path.join(releases, name), { force: true });
    }
    fs.rmSync(staging, { recursive: true, force: true });
  } catch (error) {
    writeStatus(releases, {
      phase: 'failed',
      message: error instanceof Error ? error.message : 'The installer build failed.',
      sourceStamp,
      at: new Date().toISOString(),
    });
  }
}

function writeStatus(releases: string, status: UpdatePublishStatus): void {
  fs.mkdirSync(releases, { recursive: true });
  fs.writeFileSync(path.join(releases, UPDATE_STATUS), `${JSON.stringify(status, null, 2)}\n`, 'utf8');
}

function newestInstaller(releases: string): { file: string; name: string } | null {
  if (!fs.existsSync(releases)) return null;
  const found = fs
    .readdirSync(releases)
    .filter((name) => INSTALLER_RE.test(name))
    .map((name) => {
      const file = path.join(releases, name);
      return { file, name, mtimeMs: fs.statSync(file).mtimeMs };
    })
    .filter((item) => fs.statSync(item.file).isFile())
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  return found[0] ?? null;
}

function hashFile(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = fs.createReadStream(file);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function run(cwd: string, command: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, shell: true, windowsHide: true });
    let tail = '';
    const take = (chunk: Buffer) => {
      tail = `${tail}${chunk.toString('utf8')}`.slice(-4000);
    };
    child.stdout?.on('data', take);
    child.stderr?.on('data', take);
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(' ')} exited ${code ?? 'unknown'}.\n${tail.trim()}`));
    });
  });
}
