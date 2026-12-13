import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Standalone browser dev server for the renderer (no Electron). Run with
 * `npm run dev:web -w @mmg/desktop` to debug the UI in a normal browser with
 * full DevTools. `window.mmg` is stubbed by the renderer's browser mock, so no
 * IPC/filesystem backend is required.
 *
 * The Electron CSP meta tag is stripped in dev so Vite's HMR client and
 * websocket work; the packaged build keeps its strict CSP.
 */
function stripCspForDev(): Plugin {
  return {
    name: 'strip-csp-for-web-dev',
    transformIndexHtml(html) {
      return html.replace(/<meta[^>]*http-equiv="Content-Security-Policy"[^>]*>\s*/i, '');
    },
  };
}

export default defineConfig({
  root: resolve('src/renderer'),
  publicDir: resolve('resources/brand'),
  plugins: [react(), stripCspForDev()],
  resolve: {
    alias: {
      '@renderer': resolve('src/renderer'),
      '@brand': resolve('resources/brand'),
      '@mmg/ui-tokens': resolve('../../packages/ui-tokens/src'),
    },
  },
  server: {
    port: 5199,
    strictPort: true,
    open: process.env.MMG_WEB_OPEN !== '0',
  },
});
