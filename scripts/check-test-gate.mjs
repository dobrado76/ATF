#!/usr/bin/env node
/**
 * Test-gate integrity check (WP-07, AUDIT-011). Fails when:
 *  - a *.test.* file is not collected by the configured Vitest include patterns;
 *  - a *.spec.* file is not a Playwright Electron spec under apps/desktop/e2e (testMatch *.electron.spec.ts);
 *  - a test file uses skip / skipIf / runIf / todo without an entry in tests/quarantine.json;
 *  - a test file uses .only;
 *  - a quarantine entry points at a missing file or one with no conditional/skip left.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = (file) => path.relative(root, path.resolve(root, file)).split(path.sep).join('/');
const problems = [];

const TEST_ROOTS = new Set(['describe', 'it', 'suite', 'test']);
const CONDITIONAL_MODIFIERS = new Set(['skip', 'skipIf', 'runIf', 'todo']);
const accessName = (node) => {
  if (!node) return '';
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
    return node.argumentExpression.text;
  }
  return '';
};

function testFramework(moduleName) {
  if (moduleName === 'vitest') return 'vitest';
  if (moduleName === '@playwright/test' || moduleName === 'playwright/test') return 'playwright';
  return '';
}

function unwrapExpression(node) {
  let current = node;
  while (
    ts.isParenthesizedExpression(current)
    || ts.isAsExpression(current)
    || ts.isTypeAssertionExpression(current)
    || ts.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

export function detectForbiddenTestSyntax(source, file = 'test.ts') {
  const fileName = path.resolve(root, `.atf-gate-${Buffer.from(file).toString('hex')}.ts${file.endsWith('x') ? 'x' : ''}`);
  const sourceFile = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const options = {
    target: ts.ScriptTarget.Latest,
    module: ts.ModuleKind.ESNext,
    jsx: ts.JsxEmit.Preserve,
    noResolve: true,
    skipLibCheck: true,
  };
  const host = ts.createCompilerHost(options);
  host.getSourceFile = (name) => path.resolve(name) === fileName ? sourceFile : undefined;
  host.fileExists = (name) => path.resolve(name) === fileName;
  host.readFile = (name) => path.resolve(name) === fileName ? source : undefined;
  host.writeFile = () => {};
  const program = ts.createProgram([fileName], options, host);
  const checker = program.getTypeChecker();
  const assignments = new Map();

  const symbolFor = (node) => ts.isIdentifier(node) ? checker.getSymbolAtLocation(node) : undefined;
  const collectAssignments = (node) => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const symbol = symbolFor(node.left);
      if (symbol) {
        const list = assignments.get(symbol) ?? [];
        list.push(node);
        assignments.set(symbol, list);
      }
    }
    ts.forEachChild(node, collectAssignments);
  };
  collectAssignments(sourceFile);

  const importFramework = (declaration) => {
    const importDecl = ts.findAncestor(declaration, ts.isImportDeclaration);
    if (!importDecl || !ts.isStringLiteral(importDecl.moduleSpecifier)) return '';
    return testFramework(importDecl.moduleSpecifier.text);
  };

  const api = (framework) => ({ kind: 'api', framework });
  const namespace = (framework) => ({ kind: 'namespace', framework });
  const context = (framework) => ({ kind: 'context', framework });
  const contextSkip = (framework) => ({ kind: 'contextSkip', framework });

  const callbackKind = (fn) => {
    let parent = fn.parent;
    while (parent && (
      ts.isParenthesizedExpression(parent)
      || ts.isAsExpression(parent)
      || ts.isTypeAssertionExpression(parent)
      || ts.isNonNullExpression(parent)
    )) {
      parent = parent.parent;
    }
    if (!parent || !ts.isCallExpression(parent)) return null;
    const callee = resolveExpression(parent.expression, fn.getStart(sourceFile), []);
    return callee?.kind === 'api' ? callee.framework : null;
  };

  const parameterKind = (declaration) => {
    let parameter = declaration;
    let bindingElement = null;
    while (parameter && !ts.isParameter(parameter)) {
      if (ts.isBindingElement(parameter)) bindingElement = parameter;
      parameter = parameter.parent;
    }
    if (!parameter || !parameter.parent || !ts.isFunctionLike(parameter.parent)) return null;
    const framework = callbackKind(parameter.parent);
    if (!framework) return null;
    const index = parameter.parent.parameters.indexOf(parameter);
    const contextIndex = framework === 'playwright' ? 1 : 0;
    if (index !== contextIndex) return null;
    if (!bindingElement) return context(framework);
    const property = bindingElement.propertyName?.getText(sourceFile) ?? bindingElement.name.getText(sourceFile);
    return property.replaceAll('"', '').replaceAll('\'', '') === 'skip'
      ? contextSkip(framework)
      : null;
  };

  const variableBindingKind = (declaration, at, stack) => {
    let variableDeclaration = declaration;
    while (variableDeclaration && !ts.isVariableDeclaration(variableDeclaration)) {
      variableDeclaration = variableDeclaration.parent;
    }
    if (!variableDeclaration?.initializer) return null;
    const element = declaration;
    if (!ts.isBindingElement(element)) return resolveExpression(variableDeclaration.initializer, at, stack);
    const property = element.propertyName?.getText(sourceFile) ?? element.name.getText(sourceFile);
    const name = property.replaceAll('"', '').replaceAll('\'', '');
    const sourceKind = resolveExpression(variableDeclaration.initializer, at, stack);
    if (sourceKind?.kind === 'namespace' && TEST_ROOTS.has(name)) {
      return api(sourceKind.framework);
    }
    if (sourceKind?.kind === 'context' && name === 'skip') {
      return contextSkip(sourceKind.framework);
    }
    return null;
  };

  const resolveSymbol = (symbol, at, stack) => {
    if (!symbol || stack.includes(symbol)) return null;
    const nextStack = [...stack, symbol];
    const symbolAssignments = assignments.get(symbol) ?? [];
    const latestAssignment = symbolAssignments
      .filter((assignment) => assignment.left.getStart(sourceFile) < at)
      .at(-1);
    if (latestAssignment) return resolveExpression(latestAssignment.right, at, nextStack);

    for (const declaration of symbol.declarations ?? []) {
      if (ts.isImportSpecifier(declaration)) {
        if (declaration.isTypeOnly) continue;
        const framework = importFramework(declaration);
        const imported = (declaration.propertyName ?? declaration.name).text;
        if (framework && TEST_ROOTS.has(imported)) return api(framework);
      }
      if (ts.isNamespaceImport(declaration)) {
        const framework = importFramework(declaration);
        if (framework) return namespace(framework);
      }
      if (ts.isImportClause(declaration)) {
        const framework = importFramework(declaration);
        if (!declaration.isTypeOnly && framework === 'playwright') return api(framework);
      }
      if (ts.isVariableDeclaration(declaration)) {
        if (declaration.getStart(sourceFile) < at) {
          const resolved = variableBindingKind(declaration, at, nextStack);
          if (resolved) return resolved;
        }
      }
      if (ts.isBindingElement(declaration)) {
        const parameterResult = parameterKind(declaration);
        if (parameterResult) return parameterResult;
        const variableResult = variableBindingKind(declaration, at, nextStack);
        if (variableResult) return variableResult;
      }
      if (ts.isParameter(declaration)) {
        const result = parameterKind(declaration);
        if (result) return result;
      }
    }
    return null;
  };

  function resolveExpression(node, at, stack) {
    const expression = unwrapExpression(node);
    if (ts.isIdentifier(expression)) {
      return resolveSymbol(checker.getSymbolAtLocation(expression), at, stack);
    }
    if (ts.isPropertyAccessExpression(expression) || ts.isElementAccessExpression(expression)) {
      const base = resolveExpression(expression.expression, at, stack);
      const name = accessName(expression);
      if (base?.kind === 'namespace' && TEST_ROOTS.has(name)) return api(base.framework);
      if (base?.kind === 'api') return api(base.framework);
      if (base?.kind === 'context' && name === 'skip') return contextSkip(base.framework);
      return null;
    }
    if (ts.isCallExpression(expression)) {
      const callee = resolveExpression(expression.expression, at, stack);
      if (callee?.kind === 'api') return callee;
      return null;
    }
    return null;
  }

  const found = { conditional: false, only: false };

  const visit = (node) => {
    if (
      (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))
      && resolveExpression(node.expression, node.getStart(sourceFile), [])?.kind === 'api'
    ) {
      const modifier = accessName(node);
      if (CONDITIONAL_MODIFIERS.has(modifier)) found.conditional = true;
      if (modifier === 'only') found.only = true;
    }
    if (
      ts.isCallExpression(node)
      && resolveExpression(node.expression, node.getStart(sourceFile), [])?.kind === 'contextSkip'
    ) {
      found.conditional = true;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

function runDetectorSelfTests() {
  const cases = [
    ['assigned test alias', `import { test } from 'vitest'; const x = test; x.only('x', () => {})`, 'only'],
    ['assigned chained alias', `import { test } from 'vitest'; let spec; spec = test; spec.concurrent.skip('x', () => {})`, 'conditional'],
    ['callback context', `import { it } from 'vitest'; it('x', (context) => context.skip())`, 'conditional'],
    ['destructured callback context', `import { it } from 'vitest'; it('x', ({ skip }) => skip())`, 'conditional'],
    ['renamed callback context', `import { it } from 'vitest'; it('x', ({ skip: omit }) => omit())`, 'conditional'],
    ['renamed Vitest import', `import { it as example } from 'vitest'; example.concurrent.todo('x')`, 'conditional'],
    ['renamed Playwright import', `import { test as spec } from '@playwright/test'; spec.concurrent.skipIf(true)('x', async () => {})`, 'conditional'],
    ['Vitest namespace import', `import * as v from 'vitest'; v.test.skip('x', () => {})`, 'conditional'],
    ['Playwright namespace import', `import * as p from '@playwright/test'; p.test.sequential.only('x', async () => {})`, 'only'],
    ['direct chain', `import { describe, test } from 'vitest'; describe.sequential.todo('x'); test.concurrent.runIf(true)('x', () => {})`, 'conditional'],
    ['whitespace and bracket chain', `import { test } from 'vitest'; test\n  .concurrent\n  ['only']('x', () => {})`, 'only'],
    ['bracket context', `import { it } from 'vitest'; it('x', (ctx) => ctx['skip']())`, 'conditional'],
  ];
  for (const [name, source, expected] of cases) {
    const found = detectForbiddenTestSyntax(source);
    if (!found[expected]) {
      throw new Error(`check-test-gate internal self-test failed for ${name}`);
    }
  }
  const allowedCases = [`
    // test.concurrent.skip('comment', () => {})
    const example = "describe.only('string', () => {})";
    object.test.only('not a test registration', () => {});
  `, `
    import { helper as test } from './not-vitest';
    test.only('not a supported test API', () => {});
  `, `
    const test = { only() {}, skip() {} };
    const context = { skip() {} };
    test.only();
    context.skip();
  `, `
    import { test } from '@playwright/test';
    test('x', ({ skip }) => skip());
  `];
  for (const [index, source] of allowedCases.entries()) {
    const allowed = detectForbiddenTestSyntax(source);
    if (allowed.only || allowed.conditional) {
      throw new Error(`check-test-gate false-positive self-test ${index + 1} failed`);
    }
  }
}

runDetectorSelfTests();

const listed = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
if (listed.status !== 0) {
  console.error(`check-test-gate: git ls-files failed: ${listed.stderr}`);
  process.exit(2);
}
const files = listed.stdout.split('\0').filter(Boolean).filter((file) => fs.existsSync(path.join(root, file)));
const testFiles = files.filter((file) => /\.test\.[cm]?[jt]sx?$/.test(file));
const specFiles = files.filter((file) => /\.spec\.[cm]?[jt]sx?$/.test(file));

const vitestBin = path.join(root, 'node_modules', 'vitest', 'vitest.mjs');
const jsonOut = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'atf-gate-')), 'list.json');
const vitest = spawnSync(process.execPath, [vitestBin, 'list', '--filesOnly', `--json=${jsonOut}`], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
if (vitest.status !== 0 || !fs.existsSync(jsonOut)) {
  console.error(`check-test-gate: vitest list failed (exit ${vitest.status}):\n${vitest.stderr || vitest.stdout}`);
  process.exit(2);
}
const collected = new Set(JSON.parse(fs.readFileSync(jsonOut, 'utf8')).map((entry) => rel(entry.file)));
fs.rmSync(path.dirname(jsonOut), { recursive: true, force: true });

for (const file of testFiles) {
  if (!collected.has(file)) problems.push(`${file}: not collected by vitest.config.ts include patterns`);
}
const quarantinePath = path.join(root, 'tests', 'quarantine.json');
const quarantine = JSON.parse(fs.readFileSync(quarantinePath, 'utf8'));
const quarantined = new Map();
for (const entry of quarantine.entries ?? []) {
  for (const key of ['file', 'requires', 'enable', 'reason', 'debt']) {
    if (typeof entry[key] !== 'string' || !entry[key].trim()) problems.push(`tests/quarantine.json: entry ${entry.file ?? '?'} is missing "${key}"`);
  }
  quarantined.set(entry.file, entry);
}

for (const file of specFiles) {
  if (!/^apps\/desktop\/e2e\/.+\.electron\.spec\.ts$/.test(file) && !quarantined.has(file)) {
    problems.push(`${file}: spec files must be Playwright Electron specs (apps/desktop/e2e/*.electron.spec.ts) or listed in tests/quarantine.json`);
  }
}

const inspectedTestFiles = [...new Set([...testFiles, ...specFiles])];
for (const file of inspectedTestFiles) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const detected = detectForbiddenTestSyntax(source, file);
  if (detected.only) problems.push(`${file}: .only is not allowed in committed tests`);
  if (detected.conditional && !quarantined.has(file)) {
    problems.push(`${file}: uses skip/skipIf/runIf/todo but has no tests/quarantine.json entry (add requires/enable/reason/debt)`);
  }
}
for (const [file] of quarantined) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) {
    problems.push(`tests/quarantine.json: ${file} does not exist`);
  } else if (!detectForbiddenTestSyntax(fs.readFileSync(full, 'utf8'), file).conditional) {
    problems.push(`tests/quarantine.json: ${file} has no skip/skipIf/runIf/todo left; remove the stale entry`);
  }
}

if (problems.length > 0) {
  console.error(`check-test-gate: ${problems.length} problem(s)`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(
  `check-test-gate: ok — ${testFiles.length} Vitest files collected, ${specFiles.length} Playwright specs, ${quarantined.size} quarantined (tests/quarantine.json).`,
);
