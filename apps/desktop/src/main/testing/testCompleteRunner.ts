import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteExactText } from '@mmg/domain';
import { readScript } from '@mmg/domain/testing/scriptFiles';
import { parseNxImportedScript } from '@mmg/domain/testing/nxScriptImport';
import type { TestCompleteProjectRecord, TestCompleteRun, TestCompleteSavedRun, TestCompleteSelection } from '../../shared/testCompleteContracts.js';
import { compileTestCompleteRoutine, type CompatibilityStep } from './testCompleteCompiler.js';
import { inspectTestCompleteProject, listTestCompleteProjects } from './testCompleteImport.js';

type ActiveRun = { root: string; run: TestCompleteRun; cancelled: boolean };
const runs = new Map<string, ActiveRun>();
const copy = (run: TestCompleteRun): TestCompleteRun => structuredClone(run);

function safePath(root: string, relative: string, createDirectories = false): string {
  if (!relative || path.win32.isAbsolute(relative) || path.posix.isAbsolute(relative)) throw new Error('Invalid library path.');
  const parts = relative.split(/[\\/]/);
  if (parts.some((part) => !part || part === '.' || part === '..' || /[:\0]/.test(part))) throw new Error('Invalid library path.');
  let current = root;
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part);
    if (createDirectories && index < parts.length - 1 && !fs.existsSync(current)) fs.mkdirSync(current);
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw new Error('Library paths must not contain links.');
  }
  return current;
}

function selectRoutines(project: TestCompleteProjectRecord, selection: TestCompleteSelection): Array<{ unit: string; routine: string }> {
  if (selection.kind === 'routine') return [{ unit: selection.unit, routine: selection.routine }];
  if (selection.kind === 'project') {
    const enabled = project.executionPlan.filter((item) => item.enabled);
    if (!enabled.length) throw new Error('The project has no enabled execution-plan entries.');
    if (enabled.some((item) => item.missing)) throw new Error('An execution-plan routine is missing.');
    return enabled;
  }
  const keyword = project.keywords.find((item) => item.name === selection.name);
  if (!keyword) throw new Error('Keyword test not found.');
  if (!keyword.operations.length) throw new Error('Keyword test has no operations.');
  for (const [index, item] of keyword.operations.entries()) {
    if (item.kind !== 'run-script') throw new Error(`Keyword test ${keyword.name} step ${index + 1} has an unsupported operation.`);
    if (item.missing) throw new Error(`Keyword test ${keyword.name} step ${index + 1} references missing routine ${item.unit}.${item.routine}.`);
  }
  return keyword.operations;
}

function compile(project: TestCompleteProjectRecord, root: string, selection: TestCompleteSelection): CompatibilityStep[] {
  if (project.source?.state !== 'current' || project.units.some((unit) => unit.state !== 'current' || unit.sourceState !== 'current')) {
    throw new Error('Project or script source is missing, untracked, or changed; reimport it before running.');
  }
  const current = inspectTestCompleteProject(safePath(root, project.source.path));
  for (const key of ['routines', 'executionPlan', 'keywords', 'mappedObjects', 'events'] as const) {
    if (JSON.stringify(current[key]) !== JSON.stringify(key === 'keywords' ? project.sourceKeywords ?? project.keywords : project[key])) {
      throw new Error(`Project ${key} changed; reimport it before running.`);
    }
  }
  if (project.testedAppsState !== 'live' &&
      (JSON.stringify(current.testedApps) !== JSON.stringify(project.testedApps) ||
       JSON.stringify(current.testedAppsFingerprint) !== JSON.stringify(project.testedAppsFingerprint))) {
    throw new Error('Project tested applications changed; reimport it before running.');
  }
  if (current.scripts.length !== project.units.length || current.scripts.some((script, index) =>
    script.name !== project.units[index]?.original ||
    script.unitName !== (project.units[index]?.unitName ?? path.parse(script.name).name) ||
    crypto.createHash('sha256').update(script.source).digest('hex') !== project.units[index]?.sha256)) {
    throw new Error('Project script descriptor or source changed; reimport it before running.');
  }
  const steps: CompatibilityStep[] = [];
  const visit = (selected: { unit: string; routine: string }, stack: string[]) => {
    const key = `${selected.unit}.${selected.routine}`;
    if (stack.includes(key) || stack.length >= 16) throw new Error(`Recursive or deeply nested routine: ${key}.`);
    if (!project.routines[selected.unit]?.includes(selected.routine)) throw new Error(`Missing routine ${selected.unit}.${selected.routine}.`);
    const unit = project.units.find((item) => (item.unitName ?? path.parse(item.original).name) === selected.unit);
    if (!unit) throw new Error(`Missing script unit ${selected.unit}.`);
    const text = readScript(root, unit.imported);
    if (Buffer.byteLength(text) !== unit.size || crypto.createHash('sha256').update(text).digest('hex') !== unit.sha256) {
      throw new Error(`Script ${unit.original} changed before compilation; reimport it.`);
    }
    const result = compileTestCompleteRoutine(unit.original, text, selected.routine);
    if (result.diagnostics.length) throw new Error(result.diagnostics.map((item) => `${item.file}:${item.line}: ${item.message}`).join('\n'));
    for (const step of result.steps) {
      if (step.kind === 'call-routine') {
        const matches = Object.entries(project.routines).filter(([, routines]) => routines.includes(step.routine));
        if (matches.length !== 1) throw new Error(`RunScript must resolve to one project routine; found ${matches.length}.`);
        visit({ unit: matches[0]![0], routine: step.routine }, [...stack, key]);
      } else {
        steps.push(step);
        if (steps.length > 1000) throw new Error('Compiled plan exceeds 1000 steps.');
      }
    }
  };
  for (const selected of selectRoutines(project, selection)) {
    visit(selected, []);
  }
  if (steps.some((step) => step.kind === 'activate' || step.kind === 'keys' || step.kind === 'nx-script') &&
      !project.mappedObjects.some((item) => item.path === 'Sys.NX.wndIntelliCADPro8ApplicationWindow')) {
    throw new Error('Mapped NX window is missing from NameMapping.');
  }
  return steps;
}

function macroSteps(root: string, project: TestCompleteProjectRecord, name: string): string[] {
  if (!project.source || !/^Script[123]\.scr$/i.test(name)) throw new Error('Unsupported script.');
  const relative = path.join(path.dirname(path.dirname(path.dirname(project.source.path))), 'macros', name);
  const file = safePath(root, relative);
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > 65_536) throw new Error(`Macro ${name} is missing or too large.`);
  const parsed = parseNxImportedScript(fs.readFileSync(file, 'utf8'));
  return parsed.actions.map((action) => {
    if (action.op !== 'run_command' || typeof action.command !== 'string') throw new Error('Invalid imported NX action.');
    return action.command;
  });
}

function persist(active: ActiveRun): void {
  const { root, run } = active;
  const folder = path.join('testing', 'imports', 'testcomplete', 'runs', run.id);
  const escapeXml = (value: string) => Array.from(value, (character) => {
    const code = character.codePointAt(0)!;
    return code === 9 || code === 10 || code === 13 || (code >= 32 && code <= 0xd7ff) ||
      (code >= 0xe000 && code <= 0xfffd) || code >= 0x10000 ? character : '\ufffd';
  }).join('').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const files: Array<[string, string]> = [
    ['result.json', ''],
    ['report.md', `# TestComplete mock run\n\nStatus: ${run.status}\n\n${run.logs.map((line) => `- ${line.replace(/\n/g, ' ')}`).join('\n')}\n`],
    ['junit.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<testsuite tests="1" skipped="1"><testcase name="${escapeXml(run.projectId)}"><skipped message="${escapeXml(run.status)}"/><system-out>${escapeXml(run.logs.join('\n'))}</system-out></testcase></testsuite>\n`],
  ];
  run.artifacts = files.map(([name]) => path.join(folder, name));
  files[0]![1] = JSON.stringify(run, null, 2);
  if (Buffer.byteLength(files[0]![1]) > 8 * 1024 * 1024) throw new Error('Run result exceeds the 8 MiB history limit.');
  for (const [name, content] of [...files.slice(1), files[0]!]) {
    atomicWriteExactText(safePath(root, path.join(folder, name), true), content, true);
  }
}

const runIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readSavedRun(root: string, id: string): TestCompleteRun {
  if (!runIdPattern.test(id)) throw new Error('Invalid TestComplete run ID.');
  const file = safePath(root, path.join('testing', 'imports', 'testcomplete', 'runs', id, 'result.json'));
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > 8 * 1024 * 1024) throw new Error(`Invalid or oversized TestComplete run ${id}.`);
  const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`Invalid TestComplete run ${id}.`);
  const data = raw as Record<string, unknown>;
  if (data.id !== id || typeof data.projectId !== 'string' || !runIdPattern.test(data.projectId) ||
      !['blocked', 'cancelled', 'error'].includes(String(data.status)) ||
      !Array.isArray(data.logs) || data.logs.some((item) => typeof item !== 'string') ||
      !Array.isArray(data.artifacts) || data.artifacts.some((item) => typeof item !== 'string') ||
      !data.selection || typeof data.selection !== 'object' || Array.isArray(data.selection)) {
    throw new Error(`Invalid TestComplete run ${id}.`);
  }
  const selection = data.selection as Record<string, unknown>;
  let selected: TestCompleteSelection;
  if (selection.kind === 'project') selected = { kind: 'project' };
  else if (selection.kind === 'keyword' && typeof selection.name === 'string') selected = { kind: 'keyword', name: selection.name };
  else if (selection.kind === 'routine' && typeof selection.unit === 'string' && typeof selection.routine === 'string') {
    selected = { kind: 'routine', unit: selection.unit, routine: selection.routine };
  } else throw new Error(`Invalid TestComplete run selection ${id}.`);
  const artifacts = ['result.json', 'report.md', 'junit.xml']
    .map((name) => path.join('testing', 'imports', 'testcomplete', 'runs', id, name));
  if (JSON.stringify(data.artifacts) !== JSON.stringify(artifacts)) throw new Error(`Invalid TestComplete run artifacts ${id}.`);
  for (const artifact of artifacts) {
    const file = safePath(root, artifact);
    if (!fs.lstatSync(file).isFile()) throw new Error(`Missing or invalid TestComplete run artifact ${artifact}.`);
  }
  const status = data.status;
  if (status !== 'blocked' && status !== 'cancelled' && status !== 'error') throw new Error(`Invalid TestComplete run status ${id}.`);
  return { id, projectId: data.projectId, selection: selected, status, logs: data.logs, artifacts };
}

export function listSavedTestCompleteRuns(root: string): TestCompleteSavedRun[] {
  const directory = safePath(root, path.join('testing', 'imports', 'testcomplete', 'runs'));
  if (!fs.existsSync(directory)) return [];
  const entries = fs.readdirSync(directory).filter((entry) => runIdPattern.test(entry));
  if (entries.length > 10_000) throw new Error('Too many TestComplete run directories.');
  const candidates = entries.map((id) => {
    return { id, modifiedAt: fs.lstatSync(path.join(directory, id)).mtime };
  }).sort((a, b) => b.modifiedAt.getTime() - a.modifiedAt.getTime()).slice(0, 50);
  return candidates.map(({ id, modifiedAt }) => {
    try {
      const run = readSavedRun(root, id);
      if (run.status === 'running') throw new Error('A saved run cannot be running.');
      return { id, projectId: run.projectId, status: run.status, modifiedAt: modifiedAt.toISOString() };
    } catch (error) {
      return { id, projectId: null, status: 'incomplete', modifiedAt: modifiedAt.toISOString(),
        issue: error instanceof Error ? error.message : String(error) };
    }
  });
}

async function execute(active: ActiveRun, project: TestCompleteProjectRecord): Promise<void> {
  const { run } = active;
  try {
    if (active.cancelled) {
      run.status = 'cancelled';
      run.logs.push('Cancelled before compilation.');
      return;
    }
    if (run.selection.kind === 'keyword') {
      for (const override of project.keywordOverrides ?? []) {
        if (override.name === run.selection.name) {
          const original = project.sourceKeywords?.find((keyword) => keyword.name === override.name)?.operations[override.index];
          run.logs.push(`ATF keyword override, step ${override.index + 1}: ${override.unit}.${override.routine}; original ${original?.unit}.${original?.routine}${original?.missing ? ' (missing)' : ''}.`);
        }
      }
    }
    const steps = compile(project, active.root, run.selection);
    run.logs.push(`Compiled ${steps.length} steps. Mock mode only; no NX, COM, UIA, or source JavaScript executes.`);
    for (const [index, step] of steps.entries()) {
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
      if (active.cancelled) {
        run.status = 'cancelled';
        run.logs.push('Cancelled before the next step.');
        return;
      }
      if ((step.kind === 'wait-command' || step.kind === 'wait-bom') && step.timeoutMs === 0) {
        throw new Error(`Step ${index + 1} timed out before mock completion.`);
      }
      if (step.kind === 'nx-script') {
        const commands = macroSteps(active.root, project, step.name);
        run.logs.push(`${index + 1}: mock ${step.name}: ${commands.join(', ')}`);
      } else {
        run.logs.push(`${index + 1}: mock ${JSON.stringify(step)}`);
      }
    }
    run.status = 'blocked';
    run.logs.push('No real target, drawing, exported BOM or configured golden was verified; no comparison passed.');
  } catch (error) {
    run.status = 'blocked';
    run.logs.push(error instanceof Error ? error.message : String(error));
  } finally {
    try { persist(active); }
    catch (error) {
      run.status = 'error';
      run.logs.push(`Could not save run reports: ${error instanceof Error ? error.message : String(error)}`);
      run.artifacts = [];
    }
  }
}

export function startTestCompleteRun(root: string, projectId: string, selection: TestCompleteSelection): TestCompleteRun {
  const project = listTestCompleteProjects(root).find((item) => item.id === projectId);
  if (!project) throw new Error('TestComplete project not found.');
  if (!selection || typeof selection !== 'object' ||
      !(selection.kind === 'project' ||
        (selection.kind === 'keyword' && typeof selection.name === 'string') ||
        (selection.kind === 'routine' && typeof selection.unit === 'string' && typeof selection.routine === 'string'))) {
    throw new Error('Invalid TestComplete run selection.');
  }
  const run: TestCompleteRun = {
    id: crypto.randomUUID(), projectId, selection: structuredClone(selection),
    status: 'running', logs: ['Starting compatibility mock run.'], artifacts: [],
  };
  const active = { root, run, cancelled: false };
  runs.set(run.id, active);
  setTimeout(() => { void execute(active, project); }, 0);
  return copy(run);
}

export function getTestCompleteRun(root: string, id: string): TestCompleteRun {
  const active = runs.get(id);
  if (active && active.root === root) return copy(active.run);
  return readSavedRun(root, id);
}

export function cancelTestCompleteRun(root: string, id: string): void {
  const active = runs.get(id);
  if (!active || active.root !== root) throw new Error('TestComplete run not found.');
  if (active.run.status === 'running') active.cancelled = true;
}
