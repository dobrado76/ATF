import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { TextDecoder } from 'node:util';
import { DOMParser } from '@xmldom/xmldom';
import { atomicWriteExactText } from '@mmg/domain';
import { checkedScriptName, readScript, scriptPath } from '@mmg/domain/testing/scriptFiles';
import type { TestCompletePreview } from '../../shared/testCompleteContracts.js';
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
  const document = new DOMParser({ errorHandler: {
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
