import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { expect, it } from 'vitest';
import config from '../apps/desktop/electron.vite.config';

it('builds and handles a missing optional Playwright proxy dependency', async () => {
  const main = config.main;
  if (!main || typeof main !== 'object' || main instanceof Promise) throw new Error('Expected main build config');
  const entry = 'virtual:optional-proxy';
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [{
      name: 'optional-proxy-fixture',
      resolveId: (id) => id === entry ? `\0${entry}` : null,
      load: (id) => id === `\0${entry}`
        ? 'export async function probe() { try { await import("kerberos"); return "loaded"; } catch { return "missing"; } }'
        : null,
    }],
    build: {
      ssr: true,
      write: false,
      rollupOptions: { input: entry, external: main.build?.rollupOptions?.external },
    },
  });
  if (Array.isArray(result)) throw new Error('Expected one build output');
  const chunk = result.output.find((item) => item.type === 'chunk');
  if (!chunk) throw new Error('Expected a bundled fixture');
  const dir = mkdtempSync(join(tmpdir(), 'atf-optional-proxy-'));
  const file = join(dir, 'fixture.mjs');
  try {
    writeFileSync(file, chunk.code);
    const script = `const fixture = await import(${JSON.stringify(pathToFileURL(file).href)}); console.log(await fixture.probe());`;
    expect(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' }).trim()).toBe('missing');
  } finally {
    unlinkSync(file);
    rmdirSync(dir);
  }
});
