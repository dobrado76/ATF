import { AsyncLocalStorage } from 'node:async_hooks';

export type LibraryCallContext = {
  root: string;
  libraryId: string;
  remoteCaller: boolean;
};

const storage = new AsyncLocalStorage<LibraryCallContext>();

export function libraryRootOverride(): string | null {
  return storage.getStore()?.root ?? null;
}

export function isRemoteCaller(): boolean {
  return storage.getStore()?.remoteCaller === true;
}

export function runWithLibrary<T>(context: LibraryCallContext, fn: () => T): T {
  return storage.run(context, fn);
}
