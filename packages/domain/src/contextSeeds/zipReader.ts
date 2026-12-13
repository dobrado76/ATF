import { createHash } from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';

export type ZipEntryData = {
  relativePath: string;
  bytes: Buffer;
  uncompressedSize: number;
  compressedSize: number;
};

export type ZipReadOptions = {
  maxEntries?: number;
  maxEntryBytes?: number;
  maxTotalBytes?: number;
  maxCompressionRatio?: number;
};

const DEFAULT_MAX_ENTRIES = 20_000;
const DEFAULT_MAX_ENTRY_BYTES = 32 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_BYTES = 256 * 1024 * 1024;
const DEFAULT_MAX_RATIO = 100;

const OS_METADATA_PATTERNS = [
  /^__MACOSX\//i,
  /(^|\/)\.DS_Store$/i,
  /(^|\/)Thumbs\.db$/i,
  /(^|\/)desktop\.ini$/i,
  /(^|\/)__pycache__\//i,
  /(^|\/)\.git\//i,
];

export function isOsMetadataPath(relativePath: string): boolean {
  return OS_METADATA_PATTERNS.some((pattern) => pattern.test(relativePath));
}

export function sanitizeArchivePath(rawName: string): { ok: true; relativePath: string } | { ok: false; reason: string } {
  if (!rawName || rawName.includes('\0')) {
    return { ok: false, reason: 'Archive entry contains NUL or empty path.' };
  }
  const normalized = rawName.replaceAll('\\', '/').replace(/^\.\//, '');
  if (/^[A-Za-z]:/.test(normalized) || normalized.startsWith('/')) {
    return { ok: false, reason: `Unsafe absolute path in archive: ${rawName}` };
  }
  const segments = normalized.split('/').filter((segment) => segment.length > 0);
  if (segments.some((segment) => segment === '..' || segment === '.')) {
    return { ok: false, reason: `Path traversal rejected in archive: ${rawName}` };
  }
  return { ok: true, relativePath: segments.join('/') };
}

function findEndOfCentralDirectory(buf: Buffer): number {
  const minOffset = Math.max(0, buf.length - 65_557);
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      return i;
    }
  }
  return -1;
}

export function fileIdentityHash(zipPath: string): string {
  const stat = fs.statSync(zipPath);
  const hash = createHash('sha256');
  const fd = fs.openSync(zipPath, 'r');
  try {
    const chunk = Buffer.alloc(65_536);
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(fd, chunk, 0, chunk.length, null)) > 0) {
      hash.update(chunk.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return `${stat.size}:${Math.trunc(stat.mtimeMs)}:${hash.digest('hex').slice(0, 16)}`;
}

/**
 * Pure, safe ZIP archive reader using Node's built-in `zlib.inflateRawSync`.
 * Rejects path traversal, symlinks, zip bombs, and never executes embedded contents.
 */
export function readSafeZipArchive(
  zipPath: string,
  options: ZipReadOptions = {},
): { entries: ZipEntryData[]; skippedMetadata: number; warnings: string[] } {
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const maxEntryBytes = options.maxEntryBytes ?? DEFAULT_MAX_ENTRY_BYTES;
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES;
  const maxRatio = options.maxCompressionRatio ?? DEFAULT_MAX_RATIO;

  const buf = fs.readFileSync(zipPath);
  const eocdOffset = findEndOfCentralDirectory(buf);
  if (eocdOffset < 0) {
    throw new Error(`Invalid ZIP archive (missing End of Central Directory): ${zipPath}`);
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (totalEntries > maxEntries) {
    throw new Error(`ZIP archive entry count (${totalEntries}) exceeds safety limit (${maxEntries}).`);
  }

  const entries: ZipEntryData[] = [];
  const warnings: string[] = [];
  let skippedMetadata = 0;
  let totalDecompressed = 0;
  let cursor = cdOffset;

  for (let index = 0; index < totalEntries; index += 1) {
    if (cursor + 46 > buf.length || buf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('Corrupt ZIP central directory header.');
    }
    const versionMadeBy = buf.readUInt16LE(cursor + 4);
    const flags = buf.readUInt16LE(cursor + 8);
    const method = buf.readUInt16LE(cursor + 10);
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const externalAttrs = buf.readUInt32LE(cursor + 38);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);

    const rawName = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor += 46 + nameLen + extraLen + commentLen;

    if (rawName.endsWith('/')) continue; // directory record

    // Reject Unix symlinks (mode 0120000 in upper 16 bits of externalAttrs when made on Unix=3)
    const creatorOs = versionMadeBy >> 8;
    const unixMode = (externalAttrs >>> 16) & 0o170000;
    if (creatorOs === 3 && unixMode === 0o120000) {
      throw new Error(`Unsafe symlink rejected in ZIP archive: ${rawName}`);
    }

    const sanitized = sanitizeArchivePath(rawName);
    if (!sanitized.ok) {
      throw new Error(sanitized.reason);
    }
    if (isOsMetadataPath(sanitized.relativePath)) {
      skippedMetadata += 1;
      continue;
    }
    if ((flags & 0x01) !== 0) {
      warnings.push(`Encrypted ZIP entry skipped: ${sanitized.relativePath}`);
      continue;
    }
    if (uncompressedSize > maxEntryBytes) {
      throw new Error(`ZIP entry exceeds max entry size (${maxEntryBytes} bytes): ${sanitized.relativePath}`);
    }
    if (compressedSize > 0 && uncompressedSize / compressedSize > maxRatio) {
      throw new Error(`ZIP entry compression ratio exceeds safety limit (${maxRatio}x): ${sanitized.relativePath}`);
    }
    totalDecompressed += uncompressedSize;
    if (totalDecompressed > maxTotalBytes) {
      throw new Error(`ZIP archive total decompressed size exceeds limit (${maxTotalBytes} bytes).`);
    }

    if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Corrupt ZIP local file header for ${sanitized.relativePath}`);
    }
    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buf.length) {
      throw new Error(`Truncated ZIP entry payload for ${sanitized.relativePath}`);
    }
    const payload = buf.subarray(dataStart, dataEnd);

    let bytes: Buffer;
    if (method === 0) {
      bytes = Buffer.from(payload);
    } else if (method === 8) {
      bytes = zlib.inflateRawSync(payload, { maxOutputLength: maxEntryBytes });
    } else {
      warnings.push(`Unsupported ZIP compression method (${method}) for ${sanitized.relativePath}`);
      continue;
    }

    entries.push({
      relativePath: sanitized.relativePath,
      bytes,
      uncompressedSize: bytes.length,
      compressedSize,
    });
  }

  entries.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  return { entries, skippedMetadata, warnings };
}

/**
 * Strip a single shared top-level wrapper folder when a ZIP wraps everything inside
 * one root directory (e.g. `MySeed-v1.0/START_HERE.md` -> `START_HERE.md`), unless
 * multiple top-level files/folders exist. Makes folder and ZIP imports logically equivalent.
 */
export function unwrapSingleRootFolder(entries: ZipEntryData[]): ZipEntryData[] {
  if (!entries.length) return entries;
  const topSegments = new Set(entries.map((entry) => entry.relativePath.split('/')[0] ?? ''));
  if (topSegments.size !== 1) return entries;
  const [root] = [...topSegments];
  if (!root || !entries.every((entry) => entry.relativePath.startsWith(`${root}/`))) return entries;
  return entries.map((entry) => ({
    ...entry,
    relativePath: entry.relativePath.slice(root.length + 1),
  }));
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC32_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Deterministic ZIP builder using sorted entry paths and fixed DOS timestamp
 * so identical input files produce byte-identical archives.
 */
export function buildDeterministicZipBuffer(
  files: ReadonlyArray<{ relativePath: string; bytes: Buffer }>,
): Buffer {
  const sorted = [...files]
    .map((f) => ({ relativePath: f.relativePath.replaceAll('\\', '/').replace(/^\/+/, ''), bytes: f.bytes }))
    .sort((a, b) => a.relativePath.localeCompare(b.relativePath));

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  // Fixed DOS time/date (2026-01-01 00:00:00) for reproducible archive bytes.
  const dosTime = 0;
  const dosDate = (46 << 9) | (1 << 5) | 1;

  for (const file of sorted) {
    const raw = file.bytes;
    const compressed = zlib.deflateRawSync(raw);
    const useDeflate = compressed.length < raw.length;
    const payload = useDeflate ? compressed : raw;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(raw);
    const nameBuf = Buffer.from(file.relativePath, 'utf8');

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);

    localParts.push(local, nameBuf, payload);
    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + payload.length;
  }

  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(sorted.length, 8);
  eocd.writeUInt16LE(sorted.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}
