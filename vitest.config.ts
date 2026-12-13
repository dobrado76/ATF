import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    // Shared worktree node_modules may omit sharp / AWS SDK packages (empty junctions).
    alias: {
      '@img/colour': path.join(root, 'tests/setup/imgColourStub.mjs'),
      '@aws-sdk/client-s3': path.join(root, 'tests/setup/awsS3ClientStub.mjs'),
    },
  },
  test: {
    globals: false,
    environment: 'node',
    pool: 'forks',
    poolOptions: {
      forks: {
        maxForks: 4,
      },
    },
    include: [
      'packages/**/src/**/*.test.ts',
      'tests/**/*.test.ts',
      'apps/desktop/src/**/*.test.ts',
      'apps/desktop/src/**/*.test.tsx',
    ],
    setupFiles: ['tests/setup/ensureSharpStubs.ts', 'tests/setup/installAuth.ts'],
    server: {
      deps: {
        inline: ['sharp'],
      },
    },
  },
});
