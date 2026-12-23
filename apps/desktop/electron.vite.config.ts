import { cpSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const workspacePackages = ['@mmg/domain', '@mmg/schemas', '@mmg/ui-tokens'];
const isBranchPreview = Boolean(process.env.MMG_BRANCH_PREVIEW?.trim());

const previewWatchIgnored = [
  '**/node_modules/**',
  '**/.git/**',
  '**/out/**',
  '**/dist/**',
  '**/workforce/**',
];

/** Copy JEV skill/role markdown so packaged main can resolve them next to out/main. */
function copyWorkforceAssets(): Plugin {
  let outDir = resolve('out/main');
  return {
    name: 'mmg-copy-workforce-assets',
    configResolved(config) {
      if (config.build?.outDir) {
        outDir = resolve(config.root || process.cwd(), config.build.outDir);
      }
    },
    closeBundle() {
      const from = resolve('../../packages/domain/src/workforce/assets');
      const to = resolve(outDir, 'workforce-assets');
      mkdirSync(to, { recursive: true });
      cpSync(from, to, { recursive: true });
    },
  };
}

export default defineConfig({
  main: {
    plugins: [
      externalizeDepsPlugin({
        exclude: workspacePackages,
      }),
      copyWorkforceAssets(),
    ],
    build: {
      ...(isBranchPreview ? { watch: null } : {}),
      rollupOptions: {
        // Playwright loads this optional native package only for Negotiate proxy authentication.
        external: ['kerberos'],
        input: {
          index: resolve('src/main/index.ts'),
        },
      },
    },
  },
  preload: {
    plugins: [
      externalizeDepsPlugin({
        exclude: workspacePackages,
      }),
    ],
    build: {
      ...(isBranchPreview ? { watch: null } : {}),
      // Package `"type": "module"` would make electron-vite emit ESM (index.mjs), which
      // fails under sandbox. Force CommonJS explicitly via lib build.
      lib: {
        entry: resolve('src/preload/index.ts'),
        formats: ['cjs'],
        fileName: () => 'index.cjs',
      },
    },
  },
  renderer: {
    root: resolve('src/renderer'),
    publicDir: resolve('resources/brand'),
    ...(isBranchPreview
      ? {
          server: {
            hmr: false,
            watch: {
              usePolling: false,
              ignored: previewWatchIgnored,
            },
          },
        }
      : {
          server: {
            watch: {
              ignored: ['**/out/**', '**/.mmg-update-out/**', '**/.phone-build-*/**'],
            },
          },
        }),
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/renderer/index.html'),
        },
      },
    },
    plugins: [react()],
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer'),
        '@brand': resolve('resources/brand'),
      },
    },
  },
});
