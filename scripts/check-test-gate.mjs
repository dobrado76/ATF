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
const ACCESS_NAMES = (node) => {
  if (!node) return '';
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
    return node.argumentExpression.text;
  }
  return '';
};

function accessRoot(node) {
  let current = node;
  while (ts.isPropertyAccessExpression(current) || ts.isElementAccessExpression(current)) {
    current = current.expression;
  }
  return ts.isIdentifier(current) ? current.text : '';
}

export function detectForbiddenTestSyntax(source, file = 'test.ts') {
  const sourceFile = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found = { conditional: false, only: false };

  const visit = (node) => {
    if (
      (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))
      && TEST_ROOTS.has(accessRoot(node))
    ) {
      const modifier = ACCESS_NAMES(node);
      if (CONDITIONAL_MODIFIERS.has(modifier)) found.conditional = true;
      if (modifier === 'only') found.only = true;
    }
    if (
      ts.isCallExpression(node)
      && (ts.isPropertyAccessExpression(node.expression) || ts.isElementAccessExpression(node.expression))
      && accessRoot(node.expression) === 'ctx'
      && ACCESS_NAMES(node.expression) === 'skip'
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
    ['test.concurrent.skip', `test.concurrent.skip('x', () => {})`, 'conditional'],
    ['describe.sequential.only', `describe.sequential.only('x', () => {})`, 'only'],
    ['it.concurrent.skipIf', `it.concurrent.skipIf(condition)('x', () => {})`, 'conditional'],
    ['test.concurrent.runIf', `test.concurrent.runIf(condition)('x', () => {})`, 'conditional'],
    ['suite.sequential.todo', `suite.sequential.todo('x')`, 'conditional'],
    ['whitespace and bracket chain', `test\n  .concurrent\n  ['only']('x', () => {})`, 'only'],
    ['ctx.skip', `it('x', (ctx) => ctx.skip())`, 'conditional'],
    ['bracket ctx.skip', `it('x', (ctx) => ctx['skip']())`, 'conditional'],
  ];
  for (const [name, source, expected] of cases) {
    const found = detectForbiddenTestSyntax(source);
    if (!found[expected]) {
      throw new Error(`check-test-gate internal self-test failed for ${name}`);
    }
  }
  const allowed = detectForbiddenTestSyntax(`
    // test.concurrent.skip('comment', () => {})
    const example = "describe.only('string', () => {})";
    object.test.only('not a test registration', () => {});
  `);
  if (allowed.only || allowed.conditional) {
    throw new Error('check-test-gate internal self-test produced a false positive');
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
