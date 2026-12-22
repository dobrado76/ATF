import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { dialog, type BrowserWindow } from 'electron';
import {
  readDemoLocalSettings,
  readDemoMarker,
  readIsolationLog,
  readLibraryProfile,
  writeLibraryProfile,
  type LibraryProfile,
} from '@mmg/domain';
import type {
  DemoStatusDto,
  LibraryProfileDto,
  LibraryProfileImageKind,
  LibraryProfileSaveResult,
} from '../shared/contracts.js';
import { libraryService } from './libraryService.js';
import { renameSyncWithRetry } from '@mmg/domain';

const IMAGE_KINDS: readonly LibraryProfileImageKind[] = ['logo', 'logoLight', 'icon', 'banner', 'heroImage'];
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MIME: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

/** Library-relative image as a data URL. Paths that leave the library are ignored. */
export function libraryImageDataUrl(root: string, relative: string | undefined): string | undefined {
  if (!relative) return undefined;
  const full = path.resolve(root, relative);
  const inside = path.relative(path.resolve(root), full);
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) return undefined;
  const mime = MIME[path.extname(full).toLowerCase()];
  if (!mime || !fs.existsSync(full)) return undefined;
  const stat = fs.statSync(full);
  if (!stat.isFile() || stat.size > MAX_IMAGE_BYTES) return undefined;
  return `data:${mime};base64,${fs.readFileSync(full).toString('base64')}`;
}

export function demoStatus(root: string): DemoStatusDto | null {
  const marker = readDemoMarker(root);
  if (!marker) return null;
  return {
    packageId: marker.packageId,
    packageVersion: marker.packageVersion,
    ...(marker.instance ? { instance: marker.instance } : {}),
    settings: readDemoLocalSettings(root),
    blockedActions: readIsolationLog(root).filter((row) => row.outcome === 'blocked').length,
  };
}

export function profileDto(root: string): LibraryProfileDto {
  const { profile, issues, exists } = readLibraryProfile(root);
  const assets: LibraryProfileDto['assets'] = {};
  for (const kind of IMAGE_KINDS) {
    const url = libraryImageDataUrl(root, profile.identity[kind]);
    if (url) assets[kind] = url;
  }
  return { profile, issues, exists, assets, demo: demoStatus(root) };
}

/** Accent and icon for a library row in the selector. */
export function libraryBrand(root: string): { accentColor?: string; iconDataUrl?: string; demo: boolean } {
  const { profile } = readLibraryProfile(root);
  const icon = libraryImageDataUrl(root, profile.identity.icon ?? profile.identity.logo);
  return {
    ...(profile.identity.accentColor ? { accentColor: profile.identity.accentColor } : {}),
    ...(icon ? { iconDataUrl: icon } : {}),
    demo: !!readDemoMarker(root),
  };
}

export const libraryProfileService = {
  get(): LibraryProfileDto | null {
    const root = libraryService.getRoot();
    return root ? profileDto(root) : null;
  },

  save(raw: unknown): LibraryProfileSaveResult {
    const root = libraryService.getRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    if (!raw || typeof raw !== 'object') return { ok: false, message: 'That profile is not valid.' };
    writeLibraryProfile(root, raw);
    return { ok: true, profile: profileDto(root) };
  },

  async importImage(kind: LibraryProfileImageKind, win: BrowserWindow | null): Promise<LibraryProfileSaveResult> {
    const root = libraryService.getRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    if (!IMAGE_KINDS.includes(kind)) return { ok: false, message: 'Unknown image.' };
    const options = {
      title: 'Choose an image',
      buttonLabel: 'Use this image',
      properties: ['openFile' as const],
      filters: [{ name: 'Images', extensions: ['svg', 'png', 'jpg', 'jpeg', 'webp'] }],
    };
    const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    const source = picked.filePaths[0];
    if (picked.canceled || !source) return { ok: false, message: 'No image chosen.', cancelled: true };
    const ext = path.extname(source).toLowerCase();
    if (!MIME[ext]) return { ok: false, message: 'Choose an SVG, PNG, JPEG or WebP image.' };
    const bytes = fs.readFileSync(source);
    if (bytes.length > MAX_IMAGE_BYTES) return { ok: false, message: 'Choose an image under 2 MB.' };
    const name = `${kind}-${createHash('sha256').update(bytes).digest('hex').slice(0, 10)}${ext}`;
    const relative = path.posix.join('brand', name);
    fs.mkdirSync(path.join(root, 'brand'), { recursive: true });
    const target = path.join(root, 'brand', name);
    const temp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(temp, bytes);
    renameSyncWithRetry(temp, target);
    const { profile } = readLibraryProfile(root);
    const next: LibraryProfile = { ...profile, identity: { ...profile.identity, [kind]: relative } };
    writeLibraryProfile(root, next);
    return { ok: true, profile: profileDto(root) };
  },
};
