export type LibrarySession = {
  mode: () => 'local' | 'remote' | 'none';
  forward: (channel: string, args: unknown[], timeoutMs: number) => Promise<unknown>;
};

const idle: LibrarySession = {
  mode: () => 'none',
  forward: async () => {
    throw new Error('Library access is not ready.');
  },
};

let current: LibrarySession = idle;

export function configureLibrarySession(next: LibrarySession): void {
  current = next;
}

export function librarySession(): LibrarySession {
  return current;
}
