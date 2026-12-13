import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Resolve packages/schemas whether running from TS sources, Vitest,
 * Electron main under apps/desktop/out/main, or a packaged install
 * (extraResources → resources/schemas).
 */
export function resolveSchemasRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const electronProcess = process as NodeJS.Process & {
    resourcesPath?: string;
  };
  const resourcesPath =
    typeof electronProcess.resourcesPath === 'string'
      ? electronProcess.resourcesPath
      : null;
  const candidates = [
    // Packaged NSIS / win-unpacked: electron-builder extraResources
    ...(resourcesPath
      ? [
          path.join(resourcesPath, 'schemas'),
          path.join(resourcesPath, 'app.asar.unpacked', 'schemas'),
        ]
      : []),
    path.resolve(here, '../../schemas'), // packages/domain/src → packages/schemas
    path.resolve(here, '../schemas'), // packages/domain/dist → packages/schemas
    path.resolve(here, '../../../../packages/schemas'), // apps/desktop/out/main bundle
    path.resolve(here, '../../../packages/schemas'), // apps/desktop/out (alternate)
    path.resolve(process.cwd(), 'packages/schemas'), // repo root cwd
    path.resolve(process.cwd(), '../../packages/schemas'), // apps/desktop cwd
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'schema-catalogue.json'))) {
      return candidate;
    }
  }

  throw new Error(
    `Cannot locate @mmg/schemas. Searched:\n${candidates.map((c) => ` - ${c}`).join('\n')}`,
  );
}
