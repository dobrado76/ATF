import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadSettings } from './settingsStore.js';

/** LSM Studio apps we can launch from an asset. */
export type LsmAppId = 'book_crafter' | 'article_writer' | 'illuminator';

export type LsmProjectKind = 'book' | 'article' | 'graphics';

const APP_META: Record<
  LsmAppId,
  { title: string; folder: string; kinds: LsmProjectKind[]; assetTypes: string[] }
> = {
  book_crafter: {
    title: 'BookCrafter',
    folder: 'book_crafter',
    kinds: ['book'],
    assetTypes: ['book', 'book_series'],
  },
  article_writer: {
    title: 'ArticleWriter',
    folder: 'article_writer',
    kinds: ['article'],
    assetTypes: ['article'],
  },
  illuminator: {
    title: 'Illuminator',
    folder: 'illuminator',
    kinds: ['graphics'],
    // No dedicated `graphics` asset type yet — diagram / media_collection map here.
    assetTypes: ['diagram', 'media_collection'],
  },
};

export function resolveLsmStudioRoot(): string {
  const configured = loadSettings().lsmStudioRoot?.trim();
  return configured ? path.resolve(configured) : '';
}

export function lsmAppForAssetType(assetType: string): LsmAppId | null {
  const t = assetType.trim();
  for (const [id, meta] of Object.entries(APP_META) as Array<[LsmAppId, (typeof APP_META)[LsmAppId]]>) {
    if (meta.assetTypes.includes(t)) return id;
  }
  return null;
}

export function lsmAppTitle(appId: LsmAppId): string {
  return APP_META[appId].title;
}

export function expectedProjectKindForAssetType(assetType: string): LsmProjectKind | null {
  const app = lsmAppForAssetType(assetType);
  if (!app) return null;
  return APP_META[app].kinds[0] ?? null;
}

function readJsonObject(file: string): Record<string, unknown> | null {
  try {
    if (!fs.existsSync(file)) return null;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function detectLsmProjectKind(projectRoot: string): LsmProjectKind | null {
  const root = path.resolve(projectRoot);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) return null;

  const bookManifest = readJsonObject(path.join(root, 'book.json'));
  if (bookManifest && typeof bookManifest.book_format_version === 'string') return 'book';

  const setup = readJsonObject(path.join(root, 'setup.json'));
  if (setup) {
    if (typeof setup.article_format_version === 'string') return 'article';
    if (
      setup.graphics_format_version ||
      String(setup.figure_id ?? '').trim() ||
      setup.layout === 'standalone' ||
      setup.layout === 'article_embedded' ||
      setup.layout === 'workspace_graphic'
    ) {
      return 'graphics';
    }
  }

  // Legacy BookCrafter projects sometimes lack book.json but are still books.
  if (fs.existsSync(path.join(root, 'chapters')) || fs.existsSync(path.join(root, 'manuscript.md'))) {
    return 'book';
  }

  return null;
}

export function validateLsmProjectForAssetType(
  projectRoot: string,
  assetType: string,
): { ok: true; kind: LsmProjectKind; appId: LsmAppId } | { ok: false; error: string } {
  const appId = lsmAppForAssetType(assetType);
  const expected = expectedProjectKindForAssetType(assetType);
  if (!appId || !expected) {
    return {
      ok: false,
      error: `Asset type “${assetType}” has no LSM Studio app mapping (book/article → BookCrafter/ArticleWriter; diagram/media_collection → Illuminator).`,
    };
  }
  const kind = detectLsmProjectKind(projectRoot);
  if (!kind) {
    return {
      ok: false,
      error: `Folder is not a recognised LSM project (expected ${expected}: book.json / setup.json markers).`,
    };
  }
  if (kind !== expected) {
    return {
      ok: false,
      error: `Selected project looks like a ${kind} project, but this asset needs a ${expected} project for ${APP_META[appId].title}.`,
    };
  }
  return { ok: true, kind, appId };
}

function resolvePython(studioRoot: string): string | null {
  const win = path.join(studioRoot, 'venv', 'Scripts', 'python.exe');
  const nix = path.join(studioRoot, 'venv', 'bin', 'python');
  if (fs.existsSync(win)) return win;
  if (fs.existsSync(nix)) return nix;
  return null;
}

export function launchLsmProject(input: {
  assetType: string;
  projectPath: string;
}): { ok: boolean; message: string; appTitle?: string } {
  const validated = validateLsmProjectForAssetType(input.projectPath, input.assetType);
  if (!validated.ok) return { ok: false, message: validated.error };

  const studioRoot = resolveLsmStudioRoot();
  if (!studioRoot) {
    return { ok: false, message: 'Set the LSM Studio folder in Settings.' };
  }
  if (!fs.existsSync(studioRoot)) {
    return {
      ok: false,
      message: `LSM Studio root not found: ${studioRoot}. Set it in Settings.`,
    };
  }

  const appMeta = APP_META[validated.appId];
  const appRoot = path.join(studioRoot, 'apps', appMeta.folder);
  const script = path.join(appRoot, 'scripts', 'gui.py');
  if (!fs.existsSync(script)) {
    return { ok: false, message: `Missing ${appMeta.title} entrypoint: ${script}` };
  }

  const python = resolvePython(studioRoot);
  if (!python) {
    return {
      ok: false,
      message: `Python venv not found under ${studioRoot}. Run setup.bat in LSM Studio once.`,
    };
  }

  const packages = path.join(studioRoot, 'packages');
  const env = { ...process.env };
  const prior = env.PYTHONPATH ?? '';
  env.PYTHONPATH = prior ? `${packages}${path.delimiter}${prior}` : packages;
  env.LSM_STUDIO_APP_ROOT = appRoot;

  try {
    const child = spawn(python, [script, path.resolve(input.projectPath)], {
      cwd: appRoot,
      env,
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    child.unref();
    return {
      ok: true,
      message: `Launching ${appMeta.title}…`,
      appTitle: appMeta.title,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
