import { app, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { loadSettings } from './settingsStore.js';

const INSTALLER_RE =
  /^(?:Business|MMG)-Control-Centre-(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)-win-x64\.exe$/i;

export type UpdateCheckResult = {
  ok: boolean;
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion: string | null;
  installerPath: string | null;
  installerName: string | null;
  source: string | null;
  message: string;
};

function parseVersionParts(version: string): number[] {
  const core = version.trim().replace(/^v/i, '').split('-')[0] ?? '';
  return core.split('.').map((p) => {
    const n = Number.parseInt(p, 10);
    return Number.isFinite(n) ? n : 0;
  });
}

/** Compare semver-ish strings. Returns 1 if a>b, -1 if a<b, 0 if equal. */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersionParts(a);
  const pb = parseVersionParts(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function defaultUpdateSource(): string {
  // Packaged or monorepo: repo-root `releases/` folder.
  const candidates = [
    path.resolve(app.getAppPath(), '../../../releases'),
    path.resolve(app.getAppPath(), '../../../../releases'),
    path.resolve(process.cwd(), 'releases'),
    path.resolve(process.cwd(), '../../releases'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      return candidate;
    }
  }
  return '';
}

function resolveSource(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (trimmed) return path.isAbsolute(trimmed) ? path.resolve(trimmed) : trimmed;
  return defaultUpdateSource();
}

function listLocalInstallers(dir: string): Array<{ version: string; absolutePath: string; name: string }> {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return [];
  const out: Array<{ version: string; absolutePath: string; name: string }> = [];
  for (const name of fs.readdirSync(dir)) {
    const match = INSTALLER_RE.exec(name);
    if (!match) continue;
    const absolutePath = path.join(dir, name);
    if (!fs.statSync(absolutePath).isFile()) continue;
    out.push({ version: match[1]!, absolutePath, name });
  }
  return out;
}

export function checkForAppUpdate(): UpdateCheckResult {
  const currentVersion = app.getVersion();
  const settings = loadSettings();
  const source = resolveSource(settings.updateSource);

  if (!source) {
    return {
      ok: false,
      updateAvailable: false,
      currentVersion,
      latestVersion: null,
      installerPath: null,
      installerName: null,
      source: null,
      message:
        'Set an update folder (e.g. the repo `releases` folder) — or leave empty to use it when present.',
    };
  }

  if (/^https?:\/\//i.test(source)) {
    return {
      ok: false,
      updateAvailable: false,
      currentVersion,
      latestVersion: null,
      installerPath: null,
      installerName: null,
      source,
      message:
        'HTTP(S) update feeds are not wired yet — point at a local folder of installer .exe files.',
    };
  }

  if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) {
    return {
      ok: false,
      updateAvailable: false,
      currentVersion,
      latestVersion: null,
      installerPath: null,
      installerName: null,
      source,
      message: `Update folder not found: ${source}`,
    };
  }

  const installers = listLocalInstallers(source);
  if (installers.length === 0) {
    return {
      ok: true,
      updateAvailable: false,
      currentVersion,
      latestVersion: null,
      installerPath: null,
      installerName: null,
      source,
      message: `No Business-Control-Centre-*-win-x64.exe installers in ${source}`,
    };
  }

  installers.sort((a, b) => compareVersions(b.version, a.version));
  const latest = installers[0]!;
  const newer = compareVersions(latest.version, currentVersion) > 0;

  return {
    ok: true,
    updateAvailable: newer,
    currentVersion,
    latestVersion: latest.version,
    installerPath: newer ? latest.absolutePath : null,
    installerName: newer ? latest.name : latest.name,
    source,
    message: newer
      ? `Update available: ${latest.version} (you have ${currentVersion})`
      : `You are up to date (${currentVersion}). Latest installer in folder: ${latest.version}`,
  };
}

export async function installAppUpdate(
  installerPath: string,
): Promise<{ ok: boolean; message?: string }> {
  const normalised = path.resolve(installerPath);
  if (!path.isAbsolute(normalised) || !normalised.toLowerCase().endsWith('.exe')) {
    return { ok: false, message: 'Installer must be an absolute .exe path' };
  }
  if (!fs.existsSync(normalised) || !fs.statSync(normalised).isFile()) {
    return { ok: false, message: 'Installer file not found' };
  }

  // Ensure the chosen exe is still a recognised installer under the configured source (or its path).
  const check = checkForAppUpdate();
  const allowed =
    check.installerPath &&
    path.resolve(check.installerPath).toLowerCase() === normalised.toLowerCase();
  const nameOk = INSTALLER_RE.test(path.basename(normalised));
  if (!allowed && !nameOk) {
    return { ok: false, message: 'Not a recognised Business Control Centre installer' };
  }

  const err = await shell.openPath(normalised);
  if (err) return { ok: false, message: err };
  return {
    ok: true,
    message: 'Installer launched — finish the setup wizard to update.',
  };
}

/** Open project docs (local README) or a configured help URL. */
export async function openAppHelp(): Promise<{ ok: boolean; message?: string }> {
  const settings = loadSettings();
  const helpUrl = (settings.helpUrl ?? '').trim();
  if (helpUrl) {
    try {
      if (/^https?:\/\//i.test(helpUrl)) {
        await shell.openExternal(helpUrl);
        return { ok: true };
      }
      if (fs.existsSync(helpUrl)) {
        const err = await shell.openPath(helpUrl);
        return err ? { ok: false, message: err } : { ok: true };
      }
      return { ok: false, message: 'Help URL / path not found' };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  const candidates = [
    path.resolve(app.getAppPath(), '../../../docs/README.md'),
    path.resolve(app.getAppPath(), '../../docs/README.md'),
    path.resolve(process.cwd(), 'docs/README.md'),
    path.resolve(process.cwd(), '../../docs/README.md'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const err = await shell.openPath(candidate);
      return err ? { ok: false, message: err } : { ok: true };
    }
  }
  return {
    ok: false,
    message: 'No help URL set and local docs/README.md was not found. Set a Help URL in Settings → About.',
  };
}
