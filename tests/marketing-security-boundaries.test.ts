import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');

function source(relativePath: string): string {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

function sourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(absolute);
    // Product renderer only — Vitest helpers under renderer/ may import node:fs.
    if (/\.test\.(?:ts|tsx)$/.test(entry.name)) return [];
    return /\.(?:ts|tsx)$/.test(entry.name) ? [absolute] : [];
  });
}

describe('Marketing Studio security boundaries', () => {
  it('keeps Node and filesystem APIs out of the renderer', () => {
    const rendererRoot = path.join(root, 'apps/desktop/src/renderer');
    for (const file of sourceFiles(rendererRoot)) {
      const contents = fs.readFileSync(file, 'utf8');
      expect(contents, path.relative(root, file)).not.toMatch(
        /(?:from\s+['"]node:|require\(\s*['"](?:node:)?(?:fs|path|child_process)|process\.(?:cwd|env)|\bBuffer\.(?:from|alloc|isBuffer)\s*\()/,
      );
    }
  });

  it('keeps Buffer transport fixed-endpoint and preload methods narrow', () => {
    const client = source('apps/desktop/src/main/bufferClient.ts');
    const preload = source('apps/desktop/src/preload/index.ts');
    expect(client).toContain(
      "export const BUFFER_GRAPHQL_ENDPOINT = 'https://api.buffer.com'",
    );
    expect(client).not.toMatch(/endpoint(?:Url)?\??:\s*string/i);
    expect(preload).not.toMatch(/graphql|authorization|apiKeyEnc/i);
    const marketingApi = preload.slice(
      preload.indexOf('marketing: {'),
      preload.indexOf('drafts: {'),
    );
    expect(marketingApi).not.toMatch(/openExternalUrl|shell\.|query\s*:/i);
  });

  it('excludes Buffer credentials and operation journals from diagnostics', () => {
    const diagnostics = source('scripts/export-diagnostics.ts');
    expect(diagnostics).not.toMatch(
      /buffer-marketing|marketing-transport-operations|marketing-metrics-sync|apiKeyEnc|Authorization/i,
    );
  });

  it('redacts public transport and metric-operation payloads by construction', () => {
    const publishing = source(
      'apps/desktop/src/main/marketingPublishingService.ts',
    );
    const metrics = source('apps/desktop/src/main/marketingMetricsService.ts');
    expect(publishing).toContain('submittedText: _submittedText');
    expect(publishing).toContain('publishSnapshot: _publishSnapshot');
    expect(metrics).not.toMatch(/apiKeyEnc|Authorization|submittedText|postBody|authorizationHeader/i);
  });
});
