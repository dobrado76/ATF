import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { TextDecoder } from 'node:util';
import { DOMParser } from '@xmldom/xmldom';
import ts from 'typescript';
import { atomicWriteExactText } from '@mmg/domain';
import { checkedScriptName, readScript, scriptPath } from '@mmg/domain/testing/scriptFiles';
import type { TestCompleteInventory, TestCompletePreview } from '../../shared/testCompleteContracts.js';
import { createScript } from './scriptService.js';

type Project = Omit<TestCompletePreview, 'token'> & {
  scripts: Array<{ name: string; source: string }>;
  nameMappingXml?: string;
};
const MAX_FILE = 1024 * 1024;
const MAX_TOTAL = 10 * MAX_FILE;
const pending = new Map<string, { root: string; project: Project }>();
const RUN_SCRIPT_TYPES = new Set([
  '{206B0810-0B42-45AB-90F5-9F8DF0D669D2}',
  '{16DC8186-4DEC-41AF-80A0-F8C655838299}',
]);

export function listTestCompleteInventories(root: string): TestCompleteInventory[] {
  const directory = path.join(root, 'testing', 'imports', 'testcomplete');
  if (!fs.existsSync(directory)) return [];
  projectFile(root, 'testing/imports/testcomplete');
  const filenames = fs.readdirSync(directory)
    .filter((name) => /^[\da-f-]+(?:\.project)?\.json$/i.test(name))
    .sort((a, b) => Number(b.endsWith('.project.json')) - Number(a.endsWith('.project.json')) || a.localeCompare(b));
  return filenames.map((id) => {
    const data: unknown = JSON.parse(readText(projectFile(directory, id)));
    if (!data || typeof data !== 'object') throw new Error(`Invalid TestComplete inventory: ${id}`);
    const item = data as Record<string, unknown>;
    if (typeof item.projectName !== 'string' || !Array.isArray(item.units) || !Array.isArray(item.keywords)) {
      throw new Error(`Invalid TestComplete inventory: ${id}`);
    }
    const units = item.units.map((unit: unknown) => {
      if (!unit || typeof unit !== 'object') throw new Error(`Invalid unit in ${id}`);
      const entry = unit as Record<string, unknown>;
      if (typeof entry.original !== 'string' || typeof entry.imported !== 'string') throw new Error(`Invalid unit in ${id}`);
      checkedScriptName(entry.original);
      checkedScriptName(entry.imported);
      return { original: entry.original, imported: entry.imported };
    });
    const keywords = item.keywords.map((keyword: unknown) => {
      if (!keyword || typeof keyword !== 'object') throw new Error(`Invalid keyword in ${id}`);
      const entry = keyword as Record<string, unknown>;
      if (typeof entry.name !== 'string' || !Array.isArray(entry.operations)) throw new Error(`Invalid keyword in ${id}`);
      const operations: TestCompleteInventory['keywords'][number]['operations'] = entry.operations.map((operation: unknown) => {
        if (!operation || typeof operation !== 'object') throw new Error(`Invalid operation in ${id}`);
        const value = operation as Record<string, unknown>;
        if ((value.kind !== 'run-script' && value.kind !== 'unsupported') ||
            typeof value.unit !== 'string' || typeof value.routine !== 'string') throw new Error(`Invalid operation in ${id}`);
        return { kind: value.kind, unit: value.unit, routine: value.routine,
          enabled: true, parameters: [], sourceFile: id, line: 0, diagnostic: '' };
      });
      return { name: entry.name, operations };
    });
    let mappings: unknown = item.mappedObjects;
    if (!Array.isArray(mappings) && typeof item.nameMappingXml === 'string') {
      const document = xml(item.nameMappingXml);
      const nodes = document.getElementsByTagName('Nodes')[0];
      const records: TestCompleteInventory['mappedObjects'] = [];
      const visit = (parent: Element, parentPath: string, depth: number) => {
        if (depth > 128) throw new Error(`Mapping nesting is too deep in ${id}`);
        for (const container of elements(parent, 'Children')) {
          for (const child of elements(container, 'Child')) {
            if (records.length >= 10000) throw new Error(`Too many mapped objects in ${id}`);
            const name = child.getAttribute('Name') ?? '';
            const objectPath = parentPath ? `${parentPath}.${name}` : name;
            const properties = new Map<string, string>();
            for (const group of elements(child, 'Properties')) {
              for (const property of elements(group, 'Property')) {
                properties.set(property.getAttribute('Name') ?? '', elements(property, 'Value')[0]?.getAttribute('Value') ?? '');
              }
            }
            records.push({ name, path: objectPath, properties: Object.fromEntries(properties) });
            visit(child, objectPath, depth + 1);
          }
        }
      };
      if (nodes) visit(nodes, '', 0);
      mappings = records;
    }
    if (mappings === undefined && item.mappedObjectCount === 0) mappings = [];
    if (!Array.isArray(mappings)) throw new Error(`Invalid mapped objects in ${id}`);
    const mappedObjects = mappings.map((mapped: unknown) => {
      if (!mapped || typeof mapped !== 'object') throw new Error(`Invalid mapped object in ${id}`);
      const value = mapped as Record<string, unknown>;
      if (typeof value.name !== 'string' || typeof value.path !== 'string' || !value.properties ||
          typeof value.properties !== 'object' || Array.isArray(value.properties)) throw new Error(`Invalid mapped object in ${id}`);
      const properties = Object.fromEntries(Object.entries(value.properties).map(([key, val]) => {
        if (typeof val !== 'string') throw new Error(`Invalid mapped property in ${id}`);
        return [key, val];
      }));
      return { name: value.name, path: value.path, properties };
    });
    if (item.executionPlan !== undefined && !Array.isArray(item.executionPlan)) throw new Error(`Invalid execution plan in ${id}`);
    const executionPlan = (item.executionPlan ?? []).map((value: unknown) => {
      if (!value || typeof value !== 'object') throw new Error(`Invalid execution plan in ${id}`);
      const plan = value as Record<string, unknown>;
      if (typeof plan.name !== 'string' || typeof plan.enabled !== 'boolean' ||
          typeof plan.unit !== 'string' || typeof plan.routine !== 'string') throw new Error(`Invalid execution plan in ${id}`);
      return { name: plan.name, enabled: plan.enabled, unit: plan.unit, routine: plan.routine, sourceFile: id, line: 0,
        routineSourceFile: '', routineLine: 0 };
    });
    const testedApps: TestCompleteInventory['testedApps'] = [];
    const routines = new Map<string, Map<string, { file: string; line: number }>>();
    for (const unit of units) {
      const source = ts.createSourceFile(unit.original, readScript(root, unit.imported), ts.ScriptTarget.Latest, true);
      routines.set(path.basename(unit.original, path.extname(unit.original)).toLowerCase(),
        new Map(source.statements.flatMap((statement) =>
          ts.isFunctionDeclaration(statement) && statement.name
            ? [[statement.name.text, {
              file: path.join('testing', 'scripts', unit.imported),
              line: source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1,
            }] as const] : [])));
    }
    for (const plan of executionPlan) {
      const location = routines.get(plan.unit.toLowerCase())?.get(plan.routine);
      if (location) {
        plan.routineSourceFile = location.file;
        plan.routineLine = location.line;
      }
    }
    if (item.source && typeof item.source === 'object') {
      const source = item.source as Record<string, unknown>;
      if (typeof source.path !== 'string') throw new Error(`Invalid project source in ${id}`);
      const projectPath = projectFile(root, source.path);
      const project = xml(readText(projectPath));
      for (const testItem of Array.from(project.getElementsByTagName('testItem'))) {
        const plan = executionPlan.find((entry) => entry.name === testItem.getAttribute('name'));
        if (plan) {
          plan.sourceFile = path.relative(root, projectPath);
          plan.line = (testItem as Element & { lineNumber?: number }).lineNumber ?? 0;
        }
      }
      const keywordReference = children(project).find((entry) => entry.getAttribute('type') === 'Keyword Testing')?.getAttribute('path');
      if (keywordReference) {
        const descriptor = projectFile(path.dirname(projectPath), keywordReference);
        for (const entry of children(xml(readText(descriptor)))) {
          const keyword = keywords.find((candidate) => candidate.name === entry.getAttribute('name'));
          if (!keyword) continue;
          const keywordPath = projectFile(path.dirname(descriptor), entry.getAttribute('path') ?? '');
          const operations = Array.from(xml(readText(keywordPath)).getElementsByTagName('Operation'));
          keyword.operations = operations.map((operation) => {
            const data = elements(operation, 'Data')[0];
            const unit = data?.getAttribute('Unit') || data?.getAttribute('Path')?.split('|').at(-1) || '';
            const routine = data?.getAttribute('TestName') ?? '';
            const kind = RUN_SCRIPT_TYPES.has((operation.getAttribute('Type') ?? '').toUpperCase()) ? 'run-script' as const : 'unsupported' as const;
            const sourceFile = path.relative(root, keywordPath);
            const line = (operation as Element & { lineNumber?: number }).lineNumber ?? 0;
            const parameters = data ? Array.from(data.getElementsByTagName('Parameter')).map((parameter) => ({
              name: parameter.getAttribute('Name') ?? '',
              value: parameter.getAttribute('ValueValue') ?? '',
            })) : [];
            return { kind, unit, routine, sourceFile, line, parameters,
              enabled: (operation.getAttribute('Enabled') ?? '').toLowerCase() !== 'false' &&
                (operation.getAttribute('Disabled') ?? '').toLowerCase() !== 'true',
              diagnostic: '' };
          });
        }
      }
      const reference = children(project).find((entry) => entry.getAttribute('type') === 'Tested Applications')?.getAttribute('path');
      if (reference) {
        const document = xml(readText(projectFile(path.dirname(projectPath), reference)));
        for (const app of children(document)) {
          const config = elements(app, 'config')[0];
          const simple = config && Array.from(config.getElementsByTagName('param')).find((entry) => entry.getAttribute('name') === 'Simple');
          if (!config) continue;
          testedApps.push({
            name: config.getAttribute('nodeName') ?? '',
            enabled: config.getAttribute('enabled') !== 'False',
            fileName: simple?.getAttribute('fileName') ?? '',
            filePath: simple?.getAttribute('filePath') ?? '',
            parameters: simple?.getAttribute('parameters') ?? '',
            workFolder: simple?.getAttribute('workFolder') ?? '',
          });
        }
      }
    }
    for (const keyword of keywords) {
      for (const operation of keyword.operations) {
        if (operation.kind === 'unsupported') operation.diagnostic = 'Unsupported TestComplete operation.';
        else if (!routines.get(operation.unit.toLowerCase())?.has(operation.routine)) {
          operation.diagnostic = `Routine ${operation.unit}.${operation.routine} was not found in the imported script units.`;
        }
      }
    }
    const events: TestCompleteInventory['events'] = Array.isArray(item.events)
      ? item.events.map((event: unknown) => {
        if (!event || typeof event !== 'object') throw new Error(`Invalid event in ${id}`);
        const value = event as Record<string, unknown>;
        if (typeof value.name !== 'string' || typeof value.handler !== 'string') throw new Error(`Invalid event in ${id}`);
        return { name: value.name, handler: value.handler };
      }) : [];
    const results: TestCompleteInventory['results'] = [];
    const runsDirectory = path.join(directory, 'runs');
    if (fs.existsSync(runsDirectory)) {
      projectFile(directory, 'runs');
      const runIds = fs.readdirSync(runsDirectory).filter((runId) => /^[\da-f-]{36}$/i.test(runId));
      if (runIds.length > 1000) throw new Error('Too many TestComplete results to display.');
      let totalBytes = 0;
      for (const runId of runIds) {
        const resultPath = projectFile(runsDirectory, `${runId}/result.json`);
        const text = readText(resultPath);
        totalBytes += Buffer.byteLength(text, 'utf8');
        if (totalBytes > MAX_TOTAL) throw new Error('TestComplete results exceed the 10 MiB display limit.');
        const parsed: unknown = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object') throw new Error(`Invalid TestComplete result: ${runId}`);
        const result = parsed as Record<string, unknown>;
        if (result.projectId !== id.replace(/(?:\.project)?\.json$/i, '')) continue;
        if (result.id !== runId || typeof result.status !== 'string' || !Array.isArray(result.logs) ||
            !result.logs.every((log: unknown) => typeof log === 'string')) throw new Error(`Invalid TestComplete result: ${runId}`);
        results.push({ id: runId, status: result.status, logs: result.logs as string[],
          mock: result.logs.some((log: string) => /\bmock\b/i.test(log)),
          updatedAt: fs.statSync(resultPath).mtime.toISOString() });
      }
      results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    return { id, projectName: item.projectName, units, keywords, mappedObjects, executionPlan, testedApps, events, results };
  });
}

function readText(file: string): string {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_FILE) {
    throw new Error('Project inputs must be regular files no larger than 1 MiB.');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(file));
  } catch (error) {
    if (error instanceof TypeError) throw new Error('Project input is not valid UTF-8.');
    throw error;
  }
}

function projectFile(root: string, relative: string): string {
  if (!relative || path.win32.isAbsolute(relative) || path.posix.isAbsolute(relative)) {
    throw new Error('Project references must be relative.');
  }
  const parts = relative.split(/[\\/]/);
  if (parts.some((part) => !part || part === '.' || part === '..' || /[:\0]/.test(part))) {
    throw new Error('Invalid project reference.');
  }
  let current = root;
  for (const part of parts) {
    current = path.join(current, part);
    if (fs.lstatSync(current).isSymbolicLink()) throw new Error('Project references must not contain links.');
  }
  return current;
}

function xml(source: string): Document {
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(source)) throw new Error('XML document types and entities are not supported.');
  const errors: string[] = [];
  const document = new DOMParser({ locator: {}, errorHandler: {
    warning: (message: string) => { errors.push(message); },
    error: (message: string) => { errors.push(message); },
    fatalError: (message: string) => { errors.push(message); },
  } }).parseFromString(source, 'application/xml');
  if (errors.length || document.documentElement?.tagName !== 'Root') throw new Error('Invalid TestComplete XML.');
  return document;
}

function elements(parent: Element, name: string): Element[] {
  return Array.from(parent.childNodes).filter((node): node is Element => node.nodeType === 1 && (node as Element).tagName === name);
}

function children(document: Document): Element[] {
  const container = elements(document.documentElement, 'children')[0];
  return container ? elements(container, 'child') : [];
}

export function inspectTestCompleteProject(projectPath: string): Project {
  if (path.extname(projectPath).toLowerCase() !== '.mds') throw new Error('Select a TestComplete .mds project.');
  const projectRoot = path.dirname(projectPath);
  let bytes = 0;
  const read = (file: string) => {
    const text = readText(file);
    bytes += Buffer.byteLength(text, 'utf8');
    if (bytes > MAX_TOTAL) throw new Error('Project text exceeds the 10 MiB import limit.');
    return text;
  };
  const project = xml(read(projectPath));
  const references = children(project);
  const find = (type: string) => references.find((entry) => entry.getAttribute('type') === type)?.getAttribute('path');
  const scriptReference = find('Script');
  if (!scriptReference || !scriptReference.toLowerCase().endsWith('.tcscript')) {
    throw new Error('The project has no supported Script descriptor.');
  }
  const descriptorPath = projectFile(projectRoot, scriptReference);
  const units = children(xml(read(descriptorPath)));
  if (units.length > 100) throw new Error('The project contains too many script units.');
  const scripts = units.map((entry) => {
    const relative = entry.getAttribute('path') ?? '';
    const name = checkedScriptName(relative);
    if (!name.toLowerCase().endsWith('.js')) throw new Error('Only JavaScript TestComplete units are supported.');
    return { name, source: read(projectFile(path.dirname(descriptorPath), relative)) };
  });
  if (new Set(scripts.map((item) => item.name.toLowerCase())).size !== scripts.length) {
    throw new Error('Duplicate script unit names are not supported.');
  }
  const keywords: Project['keywords'] = [];
  const keywordReference = find('Keyword Testing');
  if (keywordReference) {
    if (!keywordReference.toLowerCase().endsWith('.tckdt')) throw new Error('Unsupported keyword descriptor.');
    const descriptor = projectFile(projectRoot, keywordReference);
    const tests = children(xml(read(descriptor)));
    if (tests.length > 100) throw new Error('The project contains too many keyword tests.');
    for (const test of tests) {
      const relative = test.getAttribute('path') ?? '';
      if (!relative.toLowerCase().endsWith('.tckdtest')) throw new Error('Unsupported keyword test file.');
      const document = xml(read(projectFile(path.dirname(descriptor), relative)));
      const operations = Array.from(document.getElementsByTagName('Operation')).map((operation) => {
        const data = elements(operation, 'Data')[0];
        return {
          kind: RUN_SCRIPT_TYPES.has((operation.getAttribute('Type') ?? '').toUpperCase()) ? 'run-script' as const : 'unsupported' as const,
          unit: data?.getAttribute('Unit') || data?.getAttribute('Path')?.split('|').at(-1) || '',
          routine: data?.getAttribute('TestName') ?? '',
        };
      });
      if (operations.length > 1000) throw new Error('A keyword test has too many operations.');
      keywords.push({ name: test.getAttribute('name') ?? '', operations });
    }
  }
  let nameMappingXml: string | undefined;
  let mappedObjectCount = 0;
  const mappingReference = find('Name Mapping');
  if (mappingReference) {
    if (!mappingReference.toLowerCase().endsWith('.tcnm')) throw new Error('Unsupported name mapping descriptor.');
    nameMappingXml = read(projectFile(projectRoot, mappingReference));
    const document = xml(nameMappingXml);
    const nodes = document.getElementsByTagName('Nodes')[0];
    mappedObjectCount = nodes ? nodes.getElementsByTagName('Child').length : 0;
  }
  return {
    projectName: path.basename(projectPath, path.extname(projectPath)),
    units: scripts.map((item) => item.name), scripts, keywords, mappedObjectCount, nameMappingXml,
  };
}

export function prepareTestCompleteImport(root: string, projectPath: string): TestCompletePreview {
  const project = inspectTestCompleteProject(projectPath);
  const token = crypto.randomUUID();
  pending.clear();
  pending.set(token, { root, project });
  return { token, projectName: project.projectName, units: project.units, keywords: project.keywords, mappedObjectCount: project.mappedObjectCount };
}

function importsDirectory(root: string): string {
  let current = root;
  for (const component of ['testing', 'imports', 'testcomplete']) {
    current = path.join(current, component);
    if (!fs.existsSync(current)) fs.mkdirSync(current);
    const stat = fs.lstatSync(current);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('The import directory must not contain links.');
  }
  return current;
}

export function commitTestCompleteImport(root: string, token: unknown): { scripts: string[]; manifest: string } {
  const entry = typeof token === 'string' ? pending.get(token) : undefined;
  if (!entry || entry.root !== root) throw new Error('The import preview expired or the open library changed.');
  const id = crypto.randomUUID();
  const created: Array<{ name: string; source: string }> = [];
  try {
    for (const unit of entry.project.scripts) {
      const name = `TC-${id.slice(0, 8)}-${unit.name}`;
      checkedScriptName(name);
      createScript(root, name, unit.source);
      created.push({ name, source: unit.source });
    }
    const directory = importsDirectory(root);
    const manifestName = `${id}.json`;
    atomicWriteExactText(path.join(directory, manifestName), JSON.stringify({
      version: 1, projectName: entry.project.projectName,
      units: created.map((item, index) => ({ original: entry.project.scripts[index]!.name, imported: item.name })),
      keywords: entry.project.keywords, mappedObjectCount: entry.project.mappedObjectCount,
      nameMappingXml: entry.project.nameMappingXml,
      note: 'Imported for review. TestComplete keyword, mapping, and runtime execution are not implemented.',
    }, null, 2), true);
    pending.delete(token as string);
    return { scripts: created.map((item) => item.name), manifest: `testing/imports/testcomplete/${manifestName}` };
  } catch (error) {
    const remaining: string[] = [];
    for (const item of created) {
      try {
        if (readScript(root, item.name) !== item.source) throw new Error('Imported script changed.');
        fs.unlinkSync(scriptPath(root, item.name));
      } catch {
        remaining.push(item.name);
      }
    }
    if (remaining.length) throw new Error(`Import failed; these files were not removed: ${remaining.join(', ')}. ${String(error)}`);
    throw error;
  }
}
