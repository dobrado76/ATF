/**
 * Shared worktree node_modules can omit sharp / AWS SDK packages (empty junctions).
 * Restore minimal stubs before suites import those modules.
 * Does not run npm install or change package.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const setupDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(setupDir, '../..');
const nmRoot = path.join(repoRoot, 'node_modules');

function isBusy(error: unknown): boolean {
  const code = error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : '';
  return code === 'EBUSY' || code === 'EEXIST' || code === 'EPERM';
}

function writeFile(filePath: string, contents: string): void {
  if (fs.existsSync(filePath)) return;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, contents, 'utf8');
    fs.renameSync(tmp, filePath);
  } catch (error) {
    if (fs.existsSync(filePath) || isBusy(error)) return;
    throw error;
  }
}

function copyFile(dest: string, source: string): void {
  if (fs.existsSync(dest)) return;
  try {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const tmp = `${dest}.${process.pid}.tmp`;
    fs.copyFileSync(source, tmp);
    fs.renameSync(tmp, dest);
  } catch (error) {
    if (fs.existsSync(dest) || isBusy(error)) return;
    throw error;
  }
}

function ensureColour(): void {
  const colourDir = path.join(nmRoot, '@img', 'colour');
  if (fs.existsSync(path.join(colourDir, 'index.cjs')) && fs.existsSync(path.join(colourDir, 'package.json'))) {
    return;
  }
  writeFile(
    path.join(colourDir, 'package.json'),
    `${JSON.stringify({
      name: '@img/colour',
      version: '1.1.0',
      description: 'Local stub — restores sharp when the shared install omitted @img/colour',
      type: 'module',
      main: './index.cjs',
      module: './index.js',
      exports: {
        '.': {
          import: './index.js',
          require: './index.cjs',
          default: './index.cjs',
        },
      },
    }, null, 2)}\n`,
  );
  copyFile(path.join(colourDir, 'index.js'), path.join(setupDir, 'imgColourStub.mjs'));
  copyFile(path.join(colourDir, 'index.cjs'), path.join(setupDir, 'imgColourStub.cjs'));
}

function ensureSharpWin32Entry(): void {
  const win32Dir = path.join(nmRoot, '@img', 'sharp-win32-x64');
  const win32Node = path.join(win32Dir, 'lib', 'sharp-win32-x64-0.35.5.node');
  const indexPath = path.join(win32Dir, 'index.cjs');
  if (fs.existsSync(win32Node) && !fs.existsSync(indexPath)) {
    writeFile(indexPath, "module.exports = require('./lib/sharp-win32-x64-0.35.5.node');\n");
  }
}

function ensureAwsS3Client(): void {
  const clientDir = path.join(nmRoot, '@aws-sdk', 'client-s3');
  const hasReal = fs.existsSync(path.join(clientDir, 'dist-cjs'))
    || fs.existsSync(path.join(clientDir, 'dist-es'))
    || fs.existsSync(path.join(clientDir, 'dist-types'));
  if (hasReal) return;
  if (fs.existsSync(path.join(clientDir, 'index.cjs')) && fs.existsSync(path.join(clientDir, 'package.json'))) {
    return;
  }
  writeFile(
    path.join(clientDir, 'package.json'),
    `${JSON.stringify({
      name: '@aws-sdk/client-s3',
      version: '3.0.0-local-stub',
      description: 'Local stub — restores journal R2 imports when shared @aws-sdk is empty',
      type: 'module',
      main: './index.cjs',
      module: './index.js',
      exports: {
        '.': {
          import: './index.js',
          require: './index.cjs',
          default: './index.cjs',
        },
      },
    }, null, 2)}\n`,
  );
  copyFile(path.join(clientDir, 'index.js'), path.join(setupDir, 'awsS3ClientStub.mjs'));
  copyFile(path.join(clientDir, 'index.cjs'), path.join(setupDir, 'awsS3ClientStub.cjs'));
}

ensureColour();
ensureSharpWin32Entry();
ensureAwsS3Client();
