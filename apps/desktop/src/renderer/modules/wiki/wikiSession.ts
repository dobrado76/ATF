import type { WikiViewState } from '../../../shared/contracts';

export type WikiSessionStatus = {
  vaultPath: string;
  ready: boolean;
  pages: unknown[];
  folders?: string[];
  folderRelevance?: Record<string, string>;
  proposals: unknown[];
  findings: unknown[];
  coverage: unknown;
  discoveryComplete: false;
};

type Snapshot = {
  status: WikiSessionStatus;
  revision: number;
  vaultPath: string;
};

let snapshot: Snapshot | null = null;
let rememberedView: WikiViewState | null = null;

export function readWikiSnapshot(): Snapshot | null {
  return snapshot;
}

export function writeWikiSnapshot(status: WikiSessionStatus, revision: number, vaultPath: string): void {
  snapshot = { status, revision, vaultPath };
}

export function readRememberedWikiView(): WikiViewState | null {
  return rememberedView;
}

export function writeRememberedWikiView(view: WikiViewState): void {
  rememberedView = view;
}
