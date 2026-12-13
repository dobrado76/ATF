export interface DroppedFilesPartition {
  paths: string[];
  browserFiles: File[];
}

export type ResolveDroppedFilePath = (file: File) => string;

/**
 * Resolve a dropped File's native disk path via Electron's `webUtils.getPathForFile`
 * (exposed on `window.mmg.shell.getPathForFile`), falling back to legacy `File.path`
 * (pre-Electron 32) or `''` when unavailable (browser / Phone WebView / virtual drops).
 */
export function resolveDroppedFilePath(
  file: File,
  getPathForFile?: (file: File) => unknown,
): string {
  if (typeof getPathForFile === 'function') {
    try {
      const candidate = getPathForFile(file);
      if (typeof candidate === 'string' && candidate.trim()) {
        return candidate.trim();
      }
      // Phone/web proxy namespaces may return a rejected Promise; swallow to avoid unhandled rejections.
      if (candidate && typeof (candidate as PromiseLike<unknown>).then === 'function') {
        void Promise.resolve(candidate).catch(() => undefined);
      }
    } catch {
      // Fall through to legacy File.path or browser File bytes fallback.
    }
  }
  const legacy = (file as File & { path?: unknown }).path;
  if (typeof legacy === 'string' && legacy.trim()) {
    return legacy.trim();
  }
  return '';
}

/**
 * Check whether a DataTransfer represents a file drop (as opposed to dragged text/DOM).
 */
export function isFileDataTransfer(data: DataTransfer | null | undefined): boolean {
  if (!data) return false;
  if (data.types && Array.from(data.types).includes('Files')) return true;
  if (data.files && data.files.length > 0) return true;
  if (data.items && data.items.length > 0) {
    for (let i = 0; i < data.items.length; i += 1) {
      if (data.items[i]?.kind === 'file') return true;
    }
  }
  return false;
}

/**
 * Partition dropped files into native disk paths (staged via `stagePaths` on Desktop)
 * and browser `File` objects (staged via `stageBrowserFiles` on Phone/browser or for
 * dragged images/files without a local disk path).
 */
export function partitionDroppedFiles(
  data: DataTransfer | null | undefined,
  resolvePath: ResolveDroppedFilePath = (file) => resolveDroppedFilePath(file),
): DroppedFilesPartition {
  const paths: string[] = [];
  const browserFiles: File[] = [];
  if (!data) return { paths, browserFiles };

  const files: File[] = [];
  if (data.files && data.files.length > 0) {
    for (let i = 0; i < data.files.length; i += 1) {
      const file = typeof data.files.item === 'function' ? data.files.item(i) : data.files[i];
      if (file) files.push(file);
    }
  } else if (data.items && data.items.length > 0) {
    for (let i = 0; i < data.items.length; i += 1) {
      const item = data.items[i];
      if (item?.kind !== 'file' || typeof item.getAsFile !== 'function') continue;
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }

  for (const file of files) {
    let resolved = '';
    try {
      const raw = resolvePath(file);
      if (typeof raw === 'string' && raw.trim()) {
        resolved = raw.trim();
      }
    } catch {
      resolved = '';
    }
    if (!resolved) {
      const legacy = (file as File & { path?: unknown }).path;
      if (typeof legacy === 'string' && legacy.trim()) {
        resolved = legacy.trim();
      }
    }
    if (resolved) {
      paths.push(resolved);
    } else {
      browserFiles.push(file);
    }
  }

  return { paths, browserFiles };
}
