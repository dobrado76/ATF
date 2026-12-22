import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { TextDecoder } from 'node:util';
import { renameSyncWithRetry } from '@mmg/domain';
import ts from 'typescript';
import type { ScriptAnalysis, ScriptAnalysisRequest } from '../../shared/scriptContracts.js';

const MAX_BYTES = 1024 * 1024;
const FILE_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._ -]{0,119}\.(?:js|mjs|cjs|ts)$/i;
const RESERVED = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

function checkedName(value: unknown): string {
  if (typeof value !== 'string' || !FILE_NAME.test(value) || RESERVED.test(value)) {
    throw new Error('Use a simple .js, .mjs, .cjs, or .ts file name.');
  }
  return value;
}

function checkedText(value: unknown): string {
  if (typeof value !== 'string' || Buffer.byteLength(value, 'utf8') > MAX_BYTES) {
    throw new Error('Script must be UTF-8 text no larger than 1 MiB.');
  }
  return value;
}

function scriptsDirectory(root: string, create: boolean): string | null {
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

function scriptPath(root: string, name: unknown, createDirectory = false): string {
  const fileName = checkedName(name);
  const directory = scriptsDirectory(root, createDirectory);
  if (!directory) throw new Error('Script does not exist.');
  return path.join(directory, fileName);
}

export function listScripts(root: string): string[] {
  const directory = scriptsDirectory(root, false);
  if (!directory) return [];
  return fs.readdirSync(directory, { withFileTypes: true })
    .filter((entry) => FILE_NAME.test(entry.name) && !RESERVED.test(entry.name))
    .map((entry) => {
      if (!entry.isFile()) throw new Error(`Script is not a regular file: ${entry.name}`);
      return entry.name;
    })
    .sort((a, b) => a.localeCompare(b));
}

export function readScript(root: string, name: unknown): string {
  const file = scriptPath(root, name);
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) {
    throw new Error('Script must be a regular file no larger than 1 MiB.');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(file));
  } catch (error) {
    if (error instanceof TypeError) throw new Error('Script is not valid UTF-8.');
    throw error;
  }
}

function writeTemporary(file: string, text: string): string {
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${crypto.randomUUID()}.tmp`);
  fs.writeFileSync(temporary, text, { encoding: 'utf8', flag: 'wx' });
  return temporary;
}

export function createScript(root: string, name: unknown, text: unknown): void {
  const file = scriptPath(root, name, true);
  const temporary = writeTemporary(file, checkedText(text));
  try {
    // A hard link publishes a fully written file without replacing an existing name.
    fs.linkSync(temporary, file);
  } finally {
    fs.unlinkSync(temporary);
  }
}

export function saveScript(root: string, name: unknown, text: unknown, expected: unknown): void {
  const file = scriptPath(root, name);
  const next = checkedText(text);
  const previous = checkedText(expected);
  if (readScript(root, name) !== previous) throw new Error('Script changed on disk; your edits were not saved.');
  const temporary = writeTemporary(file, next);
  try {
    renameSyncWithRetry(temporary, file);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

export function analyzeScript(input: ScriptAnalysisRequest): ScriptAnalysis {
  const fileName = checkedName(input?.fileName);
  const text = checkedText(input?.text);
  if (!Number.isInteger(input.position) || input.position < 0 || input.position > text.length ||
      !['diagnostics', 'completions', 'hover'].includes(input.kind)) {
    throw new Error('Invalid script analysis request.');
  }
  // Only the virtual document and TypeScript's bundled standard libraries are readable.
  const file = path.join(ts.sys.getCurrentDirectory(), '__atf_editor__', fileName);
  const libraryDirectory = path.dirname(ts.getDefaultLibFilePath({}));
  const options: ts.CompilerOptions = {
    allowJs: true, checkJs: true, noEmit: true, noResolve: true, types: [],
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
  };
  const isLibrary = (name: string) => path.dirname(path.resolve(name)) === path.resolve(libraryDirectory)
    && /^lib\..*\.d\.ts$/i.test(path.basename(name));
  const sameFile = (name: string) => {
    const candidate = path.resolve(name);
    const expected = path.resolve(file);
    return ts.sys.useCaseSensitiveFileNames ? candidate === expected : candidate.toLowerCase() === expected.toLowerCase();
  };
  const readFile = (name: string) => sameFile(name) ? text : isLibrary(name) ? ts.sys.readFile(name) : undefined;
  const host: ts.LanguageServiceHost = {
    getScriptFileNames: () => [file],
    getScriptVersion: () => '0',
    getScriptSnapshot: (name) => {
      const contents = readFile(name);
      return contents === undefined ? undefined : ts.ScriptSnapshot.fromString(contents);
    },
    getCurrentDirectory: () => path.dirname(file),
    getCompilationSettings: () => options,
    getDefaultLibFileName: (settings) => ts.getDefaultLibFilePath(settings),
    fileExists: (name) => readFile(name) !== undefined,
    readFile,
  };
  const service = ts.createLanguageService(host);
  const result: ScriptAnalysis = { diagnostics: [], completions: [], hover: null };
  try {
    if (input.kind === 'diagnostics') {
      result.diagnostics = [...service.getSyntacticDiagnostics(file), ...service.getSemanticDiagnostics(file)]
        .filter((item) => item.start !== undefined)
        .map((item) => ({
          from: item.start!,
          to: Math.min(text.length, item.start! + Math.max(item.length ?? 0, 1)),
          severity: item.category === ts.DiagnosticCategory.Error ? 'error' : 'warning',
          message: ts.flattenDiagnosticMessageText(item.messageText, '\n'),
        }));
    } else if (input.kind === 'completions') {
      result.completions = (service.getCompletionsAtPosition(file, input.position, {})?.entries ?? [])
        .slice(0, 300).map((entry) => ({ label: entry.name, detail: entry.kind }));
    } else {
      const info = service.getQuickInfoAtPosition(file, input.position);
      if (info) {
        result.hover = {
          from: info.textSpan.start,
          to: info.textSpan.start + info.textSpan.length,
          text: [ts.displayPartsToString(info.displayParts), ts.displayPartsToString(info.documentation)]
            .filter(Boolean).join('\n'),
        };
      }
    }
    return result;
  } finally {
    service.dispose();
  }
}
