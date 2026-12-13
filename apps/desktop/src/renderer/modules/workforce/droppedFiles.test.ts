import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  isFileDataTransfer,
  partitionDroppedFiles,
  resolveDroppedFilePath,
} from './droppedFiles';

function makeFile(name: string, opts?: { type?: string; legacyPath?: string }): File {
  const file = new File(['sample-bytes'], name, { type: opts?.type ?? 'image/png' });
  if (opts?.legacyPath !== undefined) {
    Object.defineProperty(file, 'path', { value: opts.legacyPath, configurable: true });
  }
  return file;
}

function makeFileList(files: File[]): FileList {
  const list: Record<number | string, unknown> = {
    length: files.length,
    item: (index: number) => files[index] ?? null,
    [Symbol.iterator]: function* () {
      for (const file of files) yield file;
    },
  };
  files.forEach((file, index) => {
    list[index] = file;
  });
  return list as unknown as FileList;
}

function makeDataTransfer(input: {
  files?: File[];
  items?: Array<{ kind: 'file' | 'string'; file?: File | null }>;
  types?: string[];
}): DataTransfer {
  const files = makeFileList(input.files ?? []);
  const items = (input.items ?? []).map((item) => ({
    kind: item.kind,
    getAsFile: () => (item.kind === 'file' ? (item.file ?? null) : null),
  }));
  return {
    files,
    items: Object.assign(items, { length: items.length }) as unknown as DataTransferItemList,
    types: input.types ?? (input.files?.length || items.some((item) => item.kind === 'file') ? ['Files'] : []),
  } as unknown as DataTransfer;
}

describe('partitionDroppedFiles', () => {
  it('resolves native disk paths via Electron webUtils.getPathForFile', () => {
    const png = makeFile('screenshot.png');
    const pdf = makeFile('brief.pdf', { type: 'application/pdf' });
    const dt = makeDataTransfer({ files: [png, pdf] });
    const pathMap = new Map<File, string>([
      [png, 'C:\\Users\\owner\\Pictures\\screenshot.png'],
      [pdf, 'C:\\Users\\owner\\Documents\\brief.pdf'],
    ]);

    const result = partitionDroppedFiles(dt, (file) =>
      resolveDroppedFilePath(file, (f) => pathMap.get(f) ?? ''),
    );

    expect(result.paths).toEqual([
      'C:\\Users\\owner\\Pictures\\screenshot.png',
      'C:\\Users\\owner\\Documents\\brief.pdf',
    ]);
    expect(result.browserFiles).toEqual([]);
  });

  it('falls back to browserFiles when webUtils and legacy File.path are missing or empty', () => {
    const img = makeFile('pasted.png');
    const note = makeFile('notes.txt', { type: 'text/plain', legacyPath: '' });
    const dt = makeDataTransfer({ files: [img, note] });

    const result = partitionDroppedFiles(dt, () => '');

    expect(result.paths).toEqual([]);
    expect(result.browserFiles).toEqual([img, note]);
  });

  it('handles mixed drops (some native paths, some legacy File.path, some browser Files)', () => {
    const electronFile = makeFile('explorer.png');
    const legacyFile = makeFile('legacy.pdf', {
      type: 'application/pdf',
      legacyPath: 'C:\\Legacy\\legacy.pdf',
    });
    const webImage = makeFile('web-drag.webp', { type: 'image/webp' });
    const dt = makeDataTransfer({ files: [electronFile, legacyFile, webImage] });

    const result = partitionDroppedFiles(dt, (file) =>
      file === electronFile ? 'C:\\Explorer\\explorer.png' : '',
    );

    expect(result.paths).toEqual([
      'C:\\Explorer\\explorer.png',
      'C:\\Legacy\\legacy.pdf',
    ]);
    expect(result.browserFiles).toEqual([webImage]);
  });

  it('inspects data.items with kind === "file" when data.files is empty', () => {
    const dragged = makeFile('from-items.png');
    const dt = makeDataTransfer({
      files: [],
      items: [
        { kind: 'string' },
        { kind: 'file', file: dragged },
      ],
    });

    const result = partitionDroppedFiles(dt, () => '');

    expect(result.paths).toEqual([]);
    expect(result.browserFiles).toEqual([dragged]);
  });

  it('safely handles resolvePath throwing or returning a rejected Promise (Phone shell proxy)', () => {
    const file = makeFile('phone-drop.jpg', { type: 'image/jpeg' });
    const dt = makeDataTransfer({ files: [file] });

    const fromThrow = partitionDroppedFiles(dt, () => {
      throw new Error('webUtils unavailable');
    });
    expect(fromThrow.paths).toEqual([]);
    expect(fromThrow.browserFiles).toEqual([file]);

    const resolved = resolveDroppedFilePath(file, () => Promise.reject(new Error('Phone refusal')));
    expect(resolved).toBe('');
  });

  it('returns empty partitions for null or non-file drops', () => {
    expect(partitionDroppedFiles(null)).toEqual({ paths: [], browserFiles: [] });
    expect(isFileDataTransfer(null)).toBe(false);
    expect(isFileDataTransfer(makeDataTransfer({ types: ['text/plain'] }))).toBe(false);
    expect(isFileDataTransfer(makeDataTransfer({ types: ['Files'] }))).toBe(true);
  });
});

describe('preload & AgentWorkbench wiring for drag-and-drop', () => {
  const root = path.dirname(fileURLToPath(import.meta.url));

  it('exposes webUtils.getPathForFile on window.mmg.shell in preload', () => {
    const preload = readFileSync(path.resolve(root, '../../../preload/index.ts'), 'utf8');
    expect(preload).toMatch(/import\s*\{[^}]*\bwebUtils\b[^}]*\}\s*from\s*['"]electron['"]/);
    expect(preload).toMatch(/getPathForFile\s*:\s*\(file:\s*File\)/);
    expect(preload).toMatch(/webUtils\??\.getPathForFile/);

    const contracts = readFileSync(path.resolve(root, '../../../shared/contracts.ts'), 'utf8');
    expect(contracts).toMatch(/export type ShellApi\s*=/);
    expect(contracts).toMatch(/getPathForFile\?:\s*\(file:\s*File\)\s*=>\s*string/);
  });

  it('wires AgentWorkbench onDrop to partitionDroppedFiles, stagePaths, stageBrowserFiles, and missing-thread warning', () => {
    const workbench = readFileSync(path.resolve(root, 'AgentWorkbench.tsx'), 'utf8');
    expect(workbench).toMatch(/partitionDroppedFiles/);
    expect(workbench).toMatch(/window\.mmg\?\.shell\?\.getPathForFile/);
    expect(workbench).toContain('Start or select a thread first, then drop files to attach.');
    expect(workbench).toMatch(/if\s*\(paths\.length\)\s*void\s+stagePaths\(paths\)/);
    expect(workbench).toMatch(/if\s*\(browserFiles\.length\)\s*void\s+stageBrowserFiles\(browserFiles\)/);
  });
});
