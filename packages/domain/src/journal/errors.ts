export class JournalProtocolError extends Error {
  readonly code: 'validation' | 'identity' | 'integrity';

  constructor(code: 'validation' | 'identity' | 'integrity', message: string) {
    super(message);
    this.name = 'JournalProtocolError';
    this.code = code;
  }
}

export type JournalStoreCode =
  | 'precondition_failed'
  | 'conflict'
  | 'timeout'
  | 'network'
  | 'access_denied'
  | 'not_found';

export class JournalStoreError extends Error {
  readonly code: JournalStoreCode;

  constructor(code: JournalStoreCode, message: string) {
    super(message);
    this.name = 'JournalStoreError';
    this.code = code;
  }
}

export function isPrecondition(error: unknown): boolean {
  return error instanceof JournalStoreError && (error.code === 'precondition_failed' || error.code === 'conflict');
}

export function isTimeout(error: unknown): boolean {
  return error instanceof JournalStoreError && error.code === 'timeout';
}
