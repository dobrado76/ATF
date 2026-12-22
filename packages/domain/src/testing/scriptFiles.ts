import fs from 'node:fs';
import path from 'node:path';
import { TextDecoder } from 'node:util';
import { isValidScriptName } from './scriptName.js';

export const MAX_SCRIPT_BYTES = 1024 * 1024;
export function checkedScriptName(value: unknown): string {
  if (!isValidScriptName(value)) {
    throw new Error('Use a simple .js, .mjs, .cjs, or .ts file name.');
  }
  return value;
}

export function checkedScriptText(value: unknown): string {
  if (typeof value !== 'string' || Buffer.byteLength(value, 'utf8') > MAX_SCRIPT_BYTES) {
    throw new Error('Script must be UTF-8 text no larger than 1 MiB.');
  }
  return value;
}

export function scriptsDirectory(root: string, create: boolean): string | null {
  if (!root || !fs.statSync(root).isDirectory()) throw new Error('Open a library first.');
  let current = root;
  for (const component of ['testing', 'scripts']) {
    current = path.join(current, component);
    if (!fs.existsSync(current)) {
      if (!create) return null;
      fs.mkdirSync(current);
    }
    const stat = fs.lstatSync(current);
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error('The scripts directory must not be a link.');
  }
  return current;
}

export function scriptPath(root: string, name: unknown, createDirectory = false): string {
  const fileName = checkedScriptName(name);
  const directory = scriptsDirectory(root, createDirectory);
  if (!directory) throw new Error('Script does not exist.');
  return path.join(directory, fileName);
}

export function listScripts(root: string): string[] {
  const directory = scriptsDirectory(root, false);
  if (!directory) return [];
  return fs.readdirSync(directory, { withFileTypes: true })
    .filter((entry) => isValidScriptName(entry.name))
    .map((entry) => {
      if (!entry.isFile()) throw new Error(`Script is not a regular file: ${entry.name}`);
      return entry.name;
    })
    .sort((a, b) => a.localeCompare(b));
}

export function readScript(root: string, name: unknown): string {
  const file = scriptPath(root, name);
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_SCRIPT_BYTES) {
    throw new Error('Script must be a regular file no larger than 1 MiB.');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(file));
  } catch (error) {
    if (error instanceof TypeError) throw new Error('Script is not valid UTF-8.');
    throw error;
  }
}
