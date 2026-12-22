import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteExactText } from '@mmg/domain';
import { readScript } from '@mmg/domain/testing/scriptFiles';
import { parseNxImportedScript } from '@mmg/domain/testing/nxScriptImport';
import type { TestCompleteProjectRecord, TestCompleteRun, TestCompleteSelection } from '../../shared/testCompleteContracts.js';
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
  if (keyword.operations.some((item) => item.kind !== 'run-script' || item.missing)) {
    throw new Error('Keyword test contains an unsupported operation or missing routine.');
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
  for (const [name, content] of files) atomicWriteExactText(safePath(root, path.join(folder, name), true), content, true);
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
  if (!active || active.root !== root) throw new Error('TestComplete run not found.');
  return copy(active.run);
}

export function cancelTestCompleteRun(root: string, id: string): void {
  const active = runs.get(id);
  if (!active || active.root !== root) throw new Error('TestComplete run not found.');
  if (active.run.status === 'running') active.cancelled = true;
}
