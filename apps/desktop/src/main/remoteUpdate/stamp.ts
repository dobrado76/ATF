import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const INSTALLER_RE =
  /^(?:Business|MMG)-Control-Centre-(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)-win-x64\.exe$/i;

export const UPDATE_MANIFEST = 'mmg-update.json';
export const UPDATE_STATUS = 'mmg-update-status.json';
export const BUILD_INFO = 'build-info.json';

const SKIP_DIRS = new Set([
  'node_modules',
  'out',
  'dist',
  'release',
  'releases',
  '.git',
  'coverage',
  'test-results',
  'playwright-report',
]);

export type BuildInfo = {
  version: string;
  sourceStamp: string;
  builtAt: string;
};

export type PublishedUpdate = BuildInfo & {
  fileName: string;
  bytes: number;
  sha256: string;
};

export type UpdatePublishStatus = {
  phase: 'idle' | 'building' | 'ready' | 'failed';
  message: string;
  sourceStamp: string;
  at: string;
};

export function computeSourceStamp(repoRoot: string): string {
  const hash = createHash('sha256');
  const roots = [
    path.join(repoRoot, 'package.json'),
    path.join(repoRoot, 'apps', 'desktop', 'package.json'),
    path.join(repoRoot, 'apps', 'desktop', 'electron.vite.config.ts'),
    path.join(repoRoot, 'apps', 'desktop', 'src'),
    path.join(repoRoot, 'packages'),
  ];
  const files: string[] = [];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    if (fs.statSync(root).isFile()) files.push(root);
    else collectFiles(root, files);
  }
  files.sort((a, b) => a.localeCompare(b));
  for (const file of files) {
    const relative = path.relative(repoRoot, file).replaceAll('\\', '/');
    if (relative === `apps/desktop/${BUILD_INFO}`) continue;
    hash.update(relative);
    hash.update('\0');
    hash.update(fs.readFileSync(file));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function collectFiles(dir: string, out: string[]): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === BUILD_INFO) continue;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      collectFiles(path.join(dir, entry.name), out);
      continue;
    }
    if (!entry.isFile()) continue;
    out.push(path.join(dir, entry.name));
  }
}

export function readDesktopVersion(repoRoot: string): string {
  const file = path.join(repoRoot, 'apps', 'desktop', 'package.json');
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { version?: string };
  return typeof parsed.version === 'string' && parsed.version.trim() ? parsed.version.trim() : '0.0.0';
}

export function writeBuildInfo(repoRoot: string, sourceStamp = computeSourceStamp(repoRoot)): BuildInfo {
  const info: BuildInfo = {
    version: readDesktopVersion(repoRoot),
    sourceStamp,
    builtAt: new Date().toISOString(),
  };
  const file = path.join(repoRoot, 'apps', 'desktop', BUILD_INFO);
  fs.writeFileSync(file, `${JSON.stringify(info, null, 2)}\n`, 'utf8');
  return info;
}

export function readBuildInfo(file: string): BuildInfo | null {
  if (!fs.existsSync(file)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<BuildInfo>;
    if (!parsed.sourceStamp || !parsed.version) return null;
    return {
      version: parsed.version,
      sourceStamp: parsed.sourceStamp,
      builtAt: typeof parsed.builtAt === 'string' ? parsed.builtAt : '',
    };
  } catch {
    return null;
  }
}

export function readPublishedUpdate(releasesDir: string): PublishedUpdate | null {
  const file = path.join(releasesDir, UPDATE_MANIFEST);
  if (!fs.existsSync(file)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<PublishedUpdate>;
    if (!parsed.fileName || !parsed.sha256 || !parsed.sourceStamp || !parsed.version) return null;
    if (!INSTALLER_RE.test(parsed.fileName)) return null;
    return {
      version: parsed.version,
      sourceStamp: parsed.sourceStamp,
      builtAt: typeof parsed.builtAt === 'string' ? parsed.builtAt : '',
      fileName: parsed.fileName,
      bytes: typeof parsed.bytes === 'number' ? parsed.bytes : 0,
      sha256: parsed.sha256,
    };
  } catch {
    return null;
  }
}

export function resolvePublishedInstaller(releasesDir: string, published: PublishedUpdate): string | null {
  if (!INSTALLER_RE.test(published.fileName)) return null;
  const root = path.resolve(releasesDir);
  const file = path.resolve(root, published.fileName);
  const relative = path.relative(root, file);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return file;
}

/** A packaged client installs when the home publish was built from different source. */
export function remoteUpdateAvailable(local: { packaged: boolean; sourceStamp: string }, published: PublishedUpdate | null): boolean {
  if (!local.packaged || !published) return false;
  if (!published.sha256 || !published.fileName) return false;
  return local.sourceStamp !== published.sourceStamp;
}

export type ClientUpdateOffer = {
  phase: UpdatePublishStatus['phase'];
  message: string;
  update: PublishedUpdate | null;
  /** Live checkout stamp on the home computer (may be ahead of the published installer). */
  homeSourceStamp?: string;
  homeVersion?: string;
};

export type ClientUpdateDescription = {
  phase: 'available' | 'outdated' | 'current' | 'building' | 'failed' | 'idle';
  message: string;
  version: string | null;
  fileName: string | null;
  canRequestPublish: boolean;
};

export function describeClientUpdate(
  local: { packaged: boolean; sourceStamp: string },
  offer: ClientUpdateOffer | null,
): ClientUpdateDescription {
  if (!local.packaged) {
    return {
      phase: 'idle',
      message: 'This development session is not an installed client.',
      version: null,
      fileName: null,
      canRequestPublish: false,
    };
  }
  if (!offer) {
    return {
      phase: 'idle',
      message: 'Pair with the home MCC to check for an app update.',
      version: null,
      fileName: null,
      canRequestPublish: false,
    };
  }
  if (remoteUpdateAvailable(local, offer.update)) {
    return {
      phase: 'available',
      message: `A newer Business Control Centre is ready on the home computer (${offer.update!.version}). Install it to get new sections and screens. Library files stay on the home computer.`,
      version: offer.update!.version,
      fileName: offer.update!.fileName,
      canRequestPublish: false,
    };
  }
  if (offer.phase === 'building') {
    return {
      phase: 'building',
      message: offer.message || 'The home computer is building an update for paired computers.',
      version: offer.homeVersion ?? offer.update?.version ?? null,
      fileName: null,
      canRequestPublish: false,
    };
  }
  const homeStamp = offer.homeSourceStamp?.trim() || '';
  if (homeStamp && homeStamp !== local.sourceStamp) {
    return {
      phase: 'outdated',
      message:
        'New features are on the home computer. Request an update so home can build the installer, then install it here. Library files stay on the home computer.',
      version: offer.homeVersion ?? offer.update?.version ?? null,
      fileName: null,
      canRequestPublish: true,
    };
  }
  if (offer.update && offer.update.sourceStamp === local.sourceStamp) {
    return {
      phase: 'current',
      message: 'This installed app matches the home computer’s published build.',
      version: offer.update.version,
      fileName: offer.update.fileName,
      canRequestPublish: false,
    };
  }
  if (offer.phase === 'failed') {
    return {
      phase: 'failed',
      message: offer.message || 'The home computer could not build an update. Request again when home is ready.',
      version: null,
      fileName: null,
      canRequestPublish: true,
    };
  }
  return {
    phase: 'idle',
    message: offer.message || 'No published update is ready on the home computer.',
    version: offer.update?.version ?? null,
    fileName: null,
    canRequestPublish: Boolean(homeStamp),
  };
}
