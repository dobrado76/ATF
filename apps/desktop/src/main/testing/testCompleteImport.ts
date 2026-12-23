import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { TextDecoder } from 'node:util';
import { DOMParser } from '@xmldom/xmldom';
import ts from 'typescript';
import { atomicWriteExactText } from '@mmg/domain';
import { checkedScriptName, readScript, scriptPath, scriptsDirectory } from '@mmg/domain/testing/scriptFiles';
import type { TestCompleteKeywordEdit, TestCompleteKeywordOverride, TestCompletePreview, TestCompleteProjectRecord } from '../../shared/testCompleteContracts.js';
import { createScript } from './scriptService.js';

type Project = Omit<TestCompletePreview, 'token'> & {
  scripts: Array<{ name: string; unitName: string; source: string; relativePath: string }>;
  nameMappingXml?: string;
  testedAppsFingerprint: { size: number; sha256: string } | null;
};
const MAX_FILE = 1024 * 1024;
const MAX_TOTAL = 10 * MAX_FILE;
const pending = new Map<string, {
  root: string; project: Project; projectPath: string;
  fingerprint: { size: number; sha256: string };
  source: { path: string; size: number; sha256: string } | null;
}>();
const RUN_SCRIPT_TYPES = new Set([
  '{206B0810-0B42-45AB-90F5-9F8DF0D669D2}',
  '{16DC8186-4DEC-41AF-80A0-F8C655838299}',
]);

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
    const file = projectFile(path.dirname(descriptorPath), relative);
    const unitName = entry.getAttribute('name') || path.basename(name, path.extname(name));
    return { name, unitName, source: read(file), relativePath: path.relative(projectRoot, file) };
  });
  if (new Set(scripts.map((item) => item.name.toLowerCase())).size !== scripts.length) {
    throw new Error('Duplicate script unit names are not supported.');
  }
  if (new Set(scripts.map((item) => item.unitName.toLowerCase())).size !== scripts.length) {
    throw new Error('Duplicate TestComplete unit identifiers are not supported.');
  }
  const routines: Project['routines'] = Object.create(null) as Project['routines'];
  for (const script of scripts) {
    const source = ts.createSourceFile(script.name, script.source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    routines[script.unitName] = source.statements.flatMap((statement) => {
      if (ts.isFunctionDeclaration(statement) && statement.name) return [statement.name.text];
      if (!ts.isVariableStatement(statement)) return [];
      return statement.declarationList.declarations.flatMap((declaration) =>
        ts.isIdentifier(declaration.name) && declaration.initializer &&
        (ts.isFunctionExpression(declaration.initializer) || ts.isArrowFunction(declaration.initializer))
          ? [declaration.name.text] : []);
    });
  }
  const hasRoutine = (unit: string, routine: string) => Boolean(routines[unit]?.includes(routine));
  const unitKeys = new Map(units.map((entry) => [
    (entry.getAttribute('key') ?? '').toUpperCase(), entry.getAttribute('name') ?? '',
  ]));
  const executionPlan = Array.from(project.getElementsByTagName('testItem')).map((item) => {
    const moniker = item.getAttribute('testMoniker') ?? '';
    const match = /^(\{[^}]+\})(.*)$/.exec(moniker);
    const unit = match ? unitKeys.get(match[1]!.toUpperCase()) ?? '' : '';
    const routine = match?.[2] ?? '';
    return {
      name: item.getAttribute('name') ?? '',
      enabled: item.getAttribute('enabled')?.toLowerCase() !== 'false',
      unit, routine, missing: !hasRoutine(unit, routine),
    };
  });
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
        const kind = RUN_SCRIPT_TYPES.has((operation.getAttribute('Type') ?? '').toUpperCase()) ? 'run-script' as const : 'unsupported' as const;
        const unit = data?.getAttribute('Unit') || data?.getAttribute('Path')?.split('|').at(-1) || '';
        const routine = data?.getAttribute('TestName') ?? '';
        return { kind, unit, routine, ...(kind === 'run-script' && !hasRoutine(unit, routine) ? { missing: true } : {}) };
      });
      if (operations.length > 1000) throw new Error('A keyword test has too many operations.');
      keywords.push({ name: test.getAttribute('name') ?? '', operations });
    }
  }
  let nameMappingXml: string | undefined;
  let mappedObjectCount = 0;
  const mappedObjects: Project['mappedObjects'] = [];
  const mappingReference = find('Name Mapping');
  if (mappingReference) {
    if (!mappingReference.toLowerCase().endsWith('.tcnm')) throw new Error('Unsupported name mapping descriptor.');
    nameMappingXml = read(projectFile(projectRoot, mappingReference));
    const document = xml(nameMappingXml);
    const nodes = document.getElementsByTagName('Nodes')[0];
    mappedObjectCount = nodes ? nodes.getElementsByTagName('Child').length : 0;
    const walk = (parent: Element, parentPath: string) => {
      const container = elements(parent, 'Children')[0];
      for (const child of container ? elements(container, 'Child') : []) {
        const name = child.getAttribute('Name') ?? '';
        const objectPath = parentPath ? `${parentPath}.${name}` : name;
        const properties: Record<string, string> = Object.create(null) as Record<string, string>;
        const propertyContainer = elements(child, 'Properties')[0];
        for (const property of propertyContainer ? elements(propertyContainer, 'Property') : []) {
          const propertyName = property.getAttribute('Name');
          if (propertyName) properties[propertyName] = elements(property, 'Value')[0]?.getAttribute('Value') ?? '';
        }
        mappedObjects.push({ name, path: objectPath, properties });
        walk(child, objectPath);
      }
    };
    if (nodes) walk(nodes, '');
  }
  const events: Project['events'] = [];
  const eventsReference = find('Events');
  if (eventsReference) {
    if (!eventsReference.toLowerCase().endsWith('.tcax')) throw new Error('Unsupported events descriptor.');
    const eventDocument = xml(read(projectFile(projectRoot, eventsReference)));
    for (const config of Array.from(eventDocument.getElementsByTagName('config'))) {
      const info = elements(config, 'eventInfo')[0];
      const handler = elements(config, 'handlerInfo')[0];
      if (info) events.push({ name: info.getAttribute('infoEventName') ?? '', handler: handler?.getAttribute('handlerName') ?? '' });
    }
  }
  const testedApps: Project['testedApps'] = [];
  let testedAppsFingerprint: Project['testedAppsFingerprint'] = null;
  const testedAppsReference = find('Tested Applications');
  if (testedAppsReference) {
    if (!testedAppsReference.toLowerCase().endsWith('.tctas')) throw new Error('Unsupported tested applications descriptor.');
    const testedAppsText = read(projectFile(projectRoot, testedAppsReference));
    testedAppsFingerprint = { size: Buffer.byteLength(testedAppsText), sha256: crypto.createHash('sha256').update(testedAppsText).digest('hex') };
    const testedAppsDocument = xml(testedAppsText);
    const apps = children(testedAppsDocument);
    if (apps.length > 100) throw new Error('The project contains too many tested applications.');
    for (const app of apps) {
      const config = elements(app, 'config')[0];
      if (!config) throw new Error('A tested application has no configuration.');
      const enabled = config.getAttribute('enabled');
      if (enabled && !['true', 'false'].includes(enabled.toLowerCase())) throw new Error('Invalid tested application enabled state.');
      const runModes = elements(config, 'runModeParams')[0];
      const simple = runModes && elements(runModes, 'param').find((param) => param.getAttribute('name') === 'Simple');
      testedApps.push({
        name: config.getAttribute('nodeName') ?? '',
        enabled: enabled?.toLowerCase() !== 'false',
        runMode: runModes?.getAttribute('activeRunMode') ?? '',
        executableName: simple?.getAttribute('fileName') ?? '',
        executableDirectory: simple?.getAttribute('filePath') ?? '',
      });
    }
  }
  return {
    projectName: path.basename(projectPath, path.extname(projectPath)),
    units: scripts.map((item) => item.name), scripts, keywords, mappedObjectCount, nameMappingXml,
    routines, executionPlan, mappedObjects, events, testedApps, testedAppsFingerprint,
  };
}

export function prepareTestCompleteImport(root: string, projectPath: string): TestCompletePreview {
  const project = inspectTestCompleteProject(projectPath);
  const projectText = readText(projectPath);
  const fingerprint = { size: Buffer.byteLength(projectText), sha256: crypto.createHash('sha256').update(projectText).digest('hex') };
  const relative = path.relative(path.resolve(root), path.resolve(projectPath));
  let source: { path: string; size: number; sha256: string } | null = null;
  if (relative && !path.isAbsolute(relative) && !relative.split(path.sep).includes('..')) {
    const bytes = fs.readFileSync(projectFile(root, relative));
    source = { path: relative, size: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
  }
  const token = crypto.randomUUID();
  pending.clear();
  pending.set(token, { root, project, projectPath: path.resolve(projectPath), fingerprint, source });
  return {
    token, projectName: project.projectName, units: project.units, keywords: project.keywords,
    mappedObjectCount: project.mappedObjectCount, routines: project.routines,
    executionPlan: project.executionPlan, mappedObjects: project.mappedObjects, events: project.events, testedApps: project.testedApps,
  };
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
  const projectPath = entry.source ? projectFile(root, entry.source.path) : entry.projectPath;
  const text = readText(projectPath);
  if (Buffer.byteLength(text) !== entry.fingerprint.size ||
      crypto.createHash('sha256').update(text).digest('hex') !== entry.fingerprint.sha256) {
    throw new Error('The project changed after preview; preview it again.');
  }
  const current = inspectTestCompleteProject(projectPath);
  if (JSON.stringify(current.scripts) !== JSON.stringify(entry.project.scripts)) {
    throw new Error('Script source or descriptor changed after preview; preview the project again.');
  }
  for (const key of ['routines', 'executionPlan', 'keywords', 'mappedObjects', 'events', 'testedApps', 'testedAppsFingerprint', 'nameMappingXml'] as const) {
    if (JSON.stringify(current[key]) !== JSON.stringify(entry.project[key])) {
      throw new Error(`Project ${key} changed after preview; preview it again.`);
    }
  }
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
    const manifestName = `${id}.project.json`;
    atomicWriteExactText(path.join(directory, manifestName), JSON.stringify({
      version: 2, projectName: entry.project.projectName, source: entry.source,
      units: created.map((item, index) => ({
        original: entry.project.scripts[index]!.name, unitName: entry.project.scripts[index]!.unitName, imported: item.name,
        size: Buffer.byteLength(item.source), sha256: crypto.createHash('sha256').update(item.source).digest('hex'),
        sourcePath: entry.source ? path.join(path.dirname(entry.source.path), entry.project.scripts[index]!.relativePath) : null,
      })),
      keywords: entry.project.keywords, mappedObjectCount: entry.project.mappedObjectCount,
      nameMappingXml: entry.project.nameMappingXml, routines: entry.project.routines,
      executionPlan: entry.project.executionPlan, mappedObjects: entry.project.mappedObjects,
      events: entry.project.events, testedApps: entry.project.testedApps, testedAppsFingerprint: entry.project.testedAppsFingerprint,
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

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid project record.');
  return value as Record<string, unknown>;
}

function string(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Invalid project record.');
  return value;
}

function array<T>(value: unknown, parse: (item: unknown) => T): T[] {
  if (!Array.isArray(value) || value.length > 10_000) throw new Error('Invalid project record.');
  return value.map(parse);
}

export function listTestCompleteProjects(root: string): TestCompleteProjectRecord[] {
  const directory = importsDirectory(root);
  const scriptDirectory = scriptsDirectory(root, false);
  return fs.readdirSync(directory).filter((name) => /^[0-9a-f-]{36}\.project\.json$/i.test(name)).sort().map((name) => {
    try {
      const data = object(JSON.parse(readText(projectFile(directory, name))) as unknown);
      if (data.version !== 2) throw new Error('This project record uses an unsupported version; import it again.');
      const routines = Object.fromEntries(Object.entries(object(data.routines)).map(([key, value]) => [
        key, array(value, string),
      ]));
      const sourceKeywords = array(data.keywords, (value) => {
        const keyword = object(value);
        return { name: string(keyword.name), operations: array(keyword.operations, (item) => {
          const operation = object(item);
          if (operation.kind !== 'run-script' && operation.kind !== 'unsupported') throw new Error('Invalid operation.');
          if (operation.missing !== undefined && typeof operation.missing !== 'boolean') throw new Error('Invalid operation.');
          const kind: 'run-script' | 'unsupported' = operation.kind;
          return {
            kind, unit: string(operation.unit), routine: string(operation.routine),
            ...(operation.missing === true ? { missing: true } : {}),
          };
        }) };
      });
      const executionPlan = array(data.executionPlan, (value) => {
        const item = object(value);
        if (typeof item.enabled !== 'boolean' || typeof item.missing !== 'boolean') throw new Error('Invalid execution plan.');
        return { name: string(item.name), enabled: item.enabled, unit: string(item.unit), routine: string(item.routine), missing: item.missing };
      });
      const mappedObjects = array(data.mappedObjects, (value) => {
        const item = object(value);
        return {
          name: string(item.name), path: string(item.path),
          properties: Object.fromEntries(Object.entries(object(item.properties)).map(([key, val]) => [key, string(val)])),
        };
      });
      const events = array(data.events, (value) => {
        const item = object(value);
        return { name: string(item.name), handler: string(item.handler) };
      });
      let source: TestCompleteProjectRecord['source'] = null;
      if (data.source !== null) {
        const entry = object(data.source);
        const relative = string(entry.path);
        const sha256 = string(entry.sha256);
        if (!/^[0-9a-f]{64}$/.test(sha256) || typeof entry.size !== 'number' ||
            !Number.isSafeInteger(entry.size) || entry.size < 0 || entry.size > MAX_FILE) throw new Error('Invalid project fingerprint.');
        let state: 'current' | 'changed' | 'missing';
        try {
          const file = projectFile(root, relative);
          const content = Buffer.from(readText(file), 'utf8');
          state = content.length === entry.size && crypto.createHash('sha256').update(content).digest('hex') === sha256 ? 'current' : 'changed';
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          state = 'missing';
        }
        source = { path: relative, size: entry.size, sha256, state };
      }
      const units = array(data.units, (value) => {
        const unit = object(value);
        const original = checkedScriptName(string(unit.original));
        const unitName = unit.unitName === undefined ? path.parse(original).name : string(unit.unitName);
        const imported = checkedScriptName(string(unit.imported));
        const sha256 = string(unit.sha256);
        const sourcePath = unit.sourcePath == null ? null : string(unit.sourcePath);
        if (!/^[0-9a-f]{64}$/.test(sha256) || typeof unit.size !== 'number' ||
            !Number.isSafeInteger(unit.size) || unit.size < 0 || unit.size > MAX_FILE) throw new Error('Invalid script fingerprint.');
        const sourceState = (() => {
          if (!sourcePath) return 'untracked' as const;
          try {
            const text = readText(projectFile(root, sourcePath));
            return Buffer.byteLength(text) === unit.size && crypto.createHash('sha256').update(text).digest('hex') === sha256 ? 'current' as const : 'changed' as const;
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 'missing' as const;
            throw error;
          }
        })();
        let state: 'current' | 'changed' | 'missing';
        try {
          if (!scriptDirectory) return { original, unitName, imported, size: unit.size, sha256, state: 'missing' as const, sourcePath, sourceState };
          const source = readScript(root, imported);
          state = Buffer.byteLength(source) === unit.size && crypto.createHash('sha256').update(source).digest('hex') === sha256 ? 'current' : 'changed';
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          state = 'missing';
        }
        return { original, unitName, imported, size: unit.size, sha256, state, sourcePath, sourceState };
      });
      let testedApps: TestCompletePreview['testedApps'] = [];
      let testedAppsState: NonNullable<TestCompleteProjectRecord['testedAppsState']>;
      let testedAppsIssue: string | undefined;
      let testedAppsFingerprint: TestCompleteProjectRecord['testedAppsFingerprint'];
      if (data.testedAppsFingerprint === null) testedAppsFingerprint = null;
      else if (data.testedAppsFingerprint !== undefined) {
        const fingerprint = object(data.testedAppsFingerprint);
        const sha256 = string(fingerprint.sha256);
        if (typeof fingerprint.size !== 'number' || !Number.isSafeInteger(fingerprint.size) ||
            fingerprint.size < 0 || fingerprint.size > MAX_FILE || !/^[0-9a-f]{64}$/.test(sha256)) {
          throw new Error('Invalid TestedApps fingerprint.');
        }
        testedAppsFingerprint = { size: fingerprint.size, sha256 };
      }
      if (data.testedApps !== undefined) {
        testedApps = array(data.testedApps, (value) => {
          const item = object(value);
          if (typeof item.enabled !== 'boolean') throw new Error('Invalid tested application.');
          return {
            name: string(item.name), enabled: item.enabled, runMode: string(item.runMode),
            executableName: string(item.executableName), executableDirectory: string(item.executableDirectory),
          };
        });
        if (source?.state === 'current') {
          try {
            const current = inspectTestCompleteProject(projectFile(root, source.path));
            if (testedAppsFingerprint === undefined) {
              testedApps = current.testedApps;
              testedAppsState = 'live';
            } else {
              testedAppsState = JSON.stringify(current.testedAppsFingerprint) === JSON.stringify(testedAppsFingerprint) &&
                JSON.stringify(current.testedApps) === JSON.stringify(testedApps) ? 'snapshot' : 'changed';
            }
          } catch (error) {
            testedAppsState = 'unavailable';
            testedAppsIssue = error instanceof Error ? error.message : String(error);
          }
        } else {
          testedAppsState = 'unavailable';
          testedAppsIssue = 'Project source is unavailable or changed.';
        }
      } else if (source?.state === 'current') {
        try {
          testedApps = inspectTestCompleteProject(projectFile(root, source.path)).testedApps;
          testedAppsState = 'live';
        } catch (error) {
          testedAppsState = 'unavailable';
          testedAppsIssue = error instanceof Error ? error.message : String(error);
        }
      } else {
        testedAppsState = 'unavailable';
        testedAppsIssue = 'Project source is unavailable or changed.';
      }
      const id = name.slice(0, -'.project.json'.length);
      const overrideFile = path.join(directory, `${id}.keyword-overrides.json`);
      let keywordOverrides: TestCompleteKeywordOverride[] = [];
      if (fs.existsSync(overrideFile)) {
        const overrides = object(JSON.parse(readText(projectFile(directory, `${id}.keyword-overrides.json`))) as unknown);
        const sourceDigest = crypto.createHash('sha256').update(JSON.stringify(sourceKeywords)).digest('hex');
        if (overrides.version !== 1 || overrides.sourceDigest !== sourceDigest) {
          throw new Error('Keyword overrides do not match the imported snapshot.');
        }
        keywordOverrides = array(overrides.entries, (item) => {
          const entry = object(item);
          if (typeof entry.index !== 'number' || !Number.isSafeInteger(entry.index) || entry.index < 0) throw new Error('Invalid keyword override index.');
          return { name: string(entry.name), index: entry.index, unit: string(entry.unit), routine: string(entry.routine) };
        });
      }
      const keywords = structuredClone(sourceKeywords);
      const seen = new Set<string>();
      for (const override of keywordOverrides) {
        const matching = keywords.filter((keyword) => keyword.name === override.name);
        const operation = matching.length === 1 ? matching[0]!.operations[override.index] : undefined;
        const key = JSON.stringify([override.name, override.index]);
        if (seen.has(key) || operation?.kind !== 'run-script' ||
            !routines[override.unit]?.includes(override.routine) ||
            !units.some((unit) => unit.unitName === override.unit)) {
          throw new Error('Invalid keyword override.');
        }
        seen.add(key);
        matching[0]!.operations[override.index] = { kind: 'run-script', unit: override.unit, routine: override.routine };
      }
      if (!Number.isSafeInteger(data.mappedObjectCount) || data.mappedObjectCount !== mappedObjects.length) throw new Error('Invalid mapping count.');
      return {
        id, projectName: string(data.projectName), source, units, routines,
        executionPlan, keywords, sourceKeywords, keywordOverrides, mappedObjectCount: mappedObjects.length, mappedObjects, events,
        testedApps, testedAppsState, ...(testedAppsIssue ? { testedAppsIssue } : {}),
        ...(testedAppsFingerprint !== undefined ? { testedAppsFingerprint } : {}),
      };
    } catch (error) {
      throw new Error(`Cannot open TestComplete project record ${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  });
}

export function saveTestCompleteKeywordEdit(root: string, input: TestCompleteKeywordEdit): void {
  if (!input || typeof input !== 'object' || typeof input.projectId !== 'string' ||
      typeof input.name !== 'string' || !Number.isSafeInteger(input.index) || input.index < 0 ||
      typeof input.expectedUnit !== 'string' || typeof input.expectedRoutine !== 'string' ||
      (input.target !== null && (!input.target || typeof input.target.unit !== 'string' || typeof input.target.routine !== 'string'))) {
    throw new Error('Invalid keyword edit.');
  }
  const project = listTestCompleteProjects(root).find((item) => item.id === input.projectId);
  if (!project) throw new Error('TestComplete project not found.');
  const matching = project.keywords.filter((keyword) => keyword.name === input.name);
  const current = matching.length === 1 ? matching[0]!.operations[input.index] : undefined;
  if (current?.kind !== 'run-script') throw new Error('This keyword operation cannot be edited.');
  if (current.unit !== input.expectedUnit || current.routine !== input.expectedRoutine) {
    throw new Error('Keyword operation changed; refresh before saving.');
  }
  const target = input.target;
  if (target && (!project.routines[target.unit]?.includes(target.routine) ||
      !project.units.some((unit) => unit.unitName === target.unit))) {
    throw new Error('Select a routine from this imported project.');
  }
  const entries = (project.keywordOverrides ?? []).filter((entry) => entry.name !== input.name || entry.index !== input.index);
  if (target) entries.push({ name: input.name, index: input.index, ...target });
  const sourceDigest = crypto.createHash('sha256').update(JSON.stringify(project.sourceKeywords ?? project.keywords)).digest('hex');
  const directory = importsDirectory(root);
  const name = `${project.id}.keyword-overrides.json`;
  const destination = path.join(directory, name);
  if (fs.existsSync(destination)) projectFile(directory, name);
  const contents = JSON.stringify({ version: 1, sourceDigest, entries }, null, 2);
  if (Buffer.byteLength(contents) > MAX_FILE) throw new Error('Keyword overrides exceed the 1 MiB limit.');
  atomicWriteExactText(destination, contents);
}
