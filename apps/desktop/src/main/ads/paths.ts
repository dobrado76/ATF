/** NTFS ADS path helpers (MyFileExplorer / Trinet.Core.IO.Ntfs parity). */

const INVALID_STREAM_CHARS = /[<>:"/\\|?*]/;

export const ADS_MAX_PATH = 32_767;

export function validateStreamName(streamName: string): void {
  const name = streamName.trim();
  if (!name) throw new Error('Stream name is empty');
  if (INVALID_STREAM_CHARS.test(name)) {
    throw new Error(`Invalid stream name characters: ${streamName}`);
  }
}

/**
 * Build `path:streamName:$DATA`, with `\\?\` when the result is long.
 */
export function buildStreamPath(filePath: string, streamName: string): string {
  validateStreamName(streamName);
  const raw = `${filePath}:${streamName}:$DATA`;
  if (raw.length < 260 && !filePath.startsWith('\\\\?\\')) return raw;
  if (filePath.startsWith('\\\\?\\') || filePath.startsWith('\\\\.\\')) {
    return `${filePath}:${streamName}:$DATA`;
  }
  if (filePath.startsWith('\\\\')) {
    return `\\\\?\\UNC\\${filePath.slice(2)}:${streamName}:$DATA`;
  }
  return `\\\\?\\${filePath}:${streamName}:$DATA`;
}

/** BackupRead names like `:NAME:$DATA` → `NAME`; empty / primary → null. */
export function parseBackupStreamName(raw: string): string | null {
  let s = raw;
  if (s.startsWith(':')) s = s.slice(1);
  const dollar = s.indexOf(':$');
  if (dollar >= 0) s = s.slice(0, dollar);
  s = s.replace(/:$/, '');
  if (!s || s.toUpperCase() === '$DATA') return null;
  return s;
}
