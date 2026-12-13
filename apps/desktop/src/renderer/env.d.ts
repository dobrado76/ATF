/// <reference types="vite/client" />

import type { MmgDesktopApi } from '../shared/contracts.js';

declare global {
  interface Window {
    mmg: MmgDesktopApi;
  }
}

export {};
