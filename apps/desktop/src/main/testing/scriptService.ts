import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { renameSyncWithRetry } from '@mmg/domain';
import {
  checkedScriptName, checkedScriptText, listScripts, readScript, scriptPath,
} from '@mmg/domain/testing/scriptFiles';
import ts from 'typescript';
import type { ScriptAnalysis, ScriptAnalysisRequest } from '../../shared/scriptContracts.js';

export { listScripts, readScript };

function writeTemporary(file: string, text: string): string {
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${crypto.randomUUID()}.tmp`);
  fs.writeFileSync(temporary, text, { encoding: 'utf8', flag: 'wx' });
  return temporary;
}

export function createScript(root: string, name: unknown, text: unknown): void {
  const file = scriptPath(root, name, true);
  const temporary = writeTemporary(file, checkedScriptText(text));
  try {
    // A hard link publishes a fully written file without replacing an existing name.
    fs.linkSync(temporary, file);
  } finally {
    fs.unlinkSync(temporary);
  }
}

export function saveScript(root: string, name: unknown, text: unknown, expected: unknown): void {
  const file = scriptPath(root, name);
  const next = checkedScriptText(text);
  const previous = checkedScriptText(expected);
  if (readScript(root, name) !== previous) throw new Error('Script changed on disk; your edits were not saved.');
  const temporary = writeTemporary(file, next);
  try {
    renameSyncWithRetry(temporary, file);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

export function analyzeScript(input: ScriptAnalysisRequest): ScriptAnalysis {
  const fileName = checkedScriptName(input?.fileName);
  const text = checkedScriptText(input?.text);
  if (!Number.isInteger(input.position) || input.position < 0 || input.position > text.length ||
      !['diagnostics', 'completions', 'hover', 'discovery'].includes(input.kind)) {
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
  const result: ScriptAnalysis = { diagnostics: [], completions: [], hover: null, discoveries: [] };
  if (input.kind === 'discovery') {
    const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression;
        const base = ts.isPropertyAccessExpression(callee) ? callee.expression : callee;
        const modifier = ts.isPropertyAccessExpression(callee) ? callee.name.text : undefined;
        if (ts.isIdentifier(base) && ['describe', 'test', 'it'].includes(base.text) &&
            (!modifier || ['skip', 'todo', 'only'].includes(modifier))) {
          const argument = node.arguments[0];
          const name = argument && ts.isStringLiteralLike(argument) ? argument.text : '<dynamic name>';
          result.discoveries.push({
            kind: base.text === 'describe' ? 'suite' : 'test',
            name,
            line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
            ...(modifier ? { modifier } : {}),
          });
        }
      }
      if (ts.isFunctionDeclaration(node) && node.name &&
          node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
        result.discoveries.push({
          kind: 'export', name: node.name.text,
          line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
        });
      }
      if (ts.isVariableStatement(node) &&
          node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
        for (const declaration of node.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name) && declaration.initializer &&
              (ts.isArrowFunction(declaration.initializer) || ts.isFunctionExpression(declaration.initializer))) {
            result.discoveries.push({
              kind: 'export', name: declaration.name.text,
              line: source.getLineAndCharacterOfPosition(declaration.getStart(source)).line + 1,
            });
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    return result;
  }
  const service = ts.createLanguageService(host);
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
