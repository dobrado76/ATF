import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { SCHEMA_VERSION } from '@mmg/schemas';
import { LIBRARY_PROFILE_FILE, LIBRARY_PROFILE_SCHEMA_ID } from '../libraryProfile/types.js';
import { installBundledKnowledgePackagesForLibrary } from '../knowledgePackages/demoInstall.js';
import type { SeedConfigFile } from '../contextSeeds/types.js';
import { initVault } from '../wiki/vault.js';
import { DEMO_FIXTURE_ORIGIN, DEMO_FIXTURES_FILE } from '../libraryProfile/provenance.js';
import { brandAvatar, brandBanner, brandIcon, brandLogo } from './brand.js';
import { storeFixtureIds, writeStoreFixtures } from './storeFixtures.js';
import { demoDate, demoId } from './ids.js';
import type {
  DemoDocument,
  DemoMarker,
  DemoPackage,
  DemoPackageSummary,
  DemoProject,
  DemoScenario,
  DemoTaskRow,
} from './types.js';

/** Library-relative folders the generator owns. Reset removes and rewrites exactly these. */
export const DEMO_OWNED_PATHS = [
  'mmg.json',
  'company',
  'ip',
  'tasks',
  'sprints',
  'contacts',
  'operations',
  'relationships',
  'documents',
  'knowledge-vault',
  'knowledge',
  'knowledge-foundations',
  'metrics',
  'workforce',
  'demo',
  'context-seeds.json',
  LIBRARY_PROFILE_FILE,
  'README.md',
  'DEMO-NOTICE.md',
  'brand',
  '.generated',
] as const;

export const DEMO_SCENARIOS_FILE = path.join('demo', 'scenarios.json');
export const DEMO_PACKAGE_FILE = path.join('demo', 'package.json');

type Ids = {
  library: string;
  company: string;
  ip: string;
  unit: (key: string) => string;
  position: (key: string) => string;
  employee: (key: string) => string;
  project: (key: string) => string;
  task: (key: string) => string;
  sprint: (key: string) => string;
  external: (key: string, kind: 'organisation' | 'contact') => string;
  decision: (key: string) => string;
  relationship: (key: string) => string;
  mint: (prefix: string, key: string) => string;
};

/** Instances of the same package get their own ids so they can sit side by side. */
function namespaceFor(pkg: DemoPackage, instance?: string): string {
  return instance ? `${pkg.id}#${instance}` : pkg.id;
}

export function demoInstanceSlug(raw: string): string {
  return slug(raw).slice(0, 24);
}

function idsFor(pkg: DemoPackage, instance?: string): Ids {
  const namespace = namespaceFor(pkg, instance);
  const id = (prefix: string, key: string) => demoId(namespace, prefix, key);
  return {
    library: id('LIB', 'library'),
    company: id('ORG', 'company'),
    ip: id('IP', pkg.ip.slug),
    unit: (key) => id('UNIT', key),
    position: (key) => id('POSITION', key),
    employee: (key) => id('EMP', key),
    project: (key) => id('PROJECT', key),
    task: (key) => id('TASK', key),
    sprint: (key) => id('SPRINT', key),
    external: (key, kind) => id(kind === 'organisation' ? 'ORGN' : 'CONTACT', key),
    decision: (key) => id('DECISION', key),
    relationship: (key) => id('REL', key),
    mint: id,
  };
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

const TASK_STATUS: Record<DemoTaskRow[2], string> = {
  backlog: 'backlog',
  planned: 'planned',
  in_progress: 'in_progress',
  blocked: 'blocked',
  completed: 'completed',
  cancelled: 'cancelled',
};

function frontmatter(fields: Record<string, string>): string {
  return `---\n${Object.entries(fields)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join('\n')}\n---\n\n`;
}

/** Every key the package defines, mapped to its generated id. Used to resolve references. */
function keyIndex(pkg: DemoPackage, ids: Ids): Map<string, { id: string; entityType: string; title: string }> {
  const index = new Map<string, { id: string; entityType: string; title: string }>();
  const add = (key: string, id: string, entityType: string, title: string) => {
    if (index.has(key)) throw new Error(`Demo ${pkg.id}: key "${key}" is used twice.`);
    index.set(key, { id, entityType, title });
  };
  for (const unit of pkg.units) add(unit.key, ids.unit(unit.key), 'org_unit', unit.title);
  for (const position of pkg.positions) add(position.key, ids.position(position.key), 'position', position.title);
  for (const employee of pkg.employees) add(employee.key, ids.employee(employee.key), 'employee', employee.name);
  for (const project of pkg.projects) {
    add(project.key, ids.project(project.key), 'project', project.title);
    for (const [key, title] of project.tasks) add(key, ids.task(key), 'task', title);
  }
  for (const external of pkg.externals) add(external.key, ids.external(external.key, external.kind), external.kind, external.title);
  for (const decision of pkg.decisions) add(decision.key, ids.decision(decision.key), 'decision', decision.title);
  for (const document of pkg.documents) add(document.key, `documents/${document.path}`, 'document', document.title);
  return index;
}

export function demoPackageSummary(pkg: DemoPackage): DemoPackageSummary {
  return {
    id: pkg.id,
    version: pkg.version,
    name: pkg.name,
    industry: pkg.industry,
    summary: pkg.summary,
    ...(pkg.profile.identity.tagline ? { tagline: pkg.profile.identity.tagline } : {}),
    ...(pkg.profile.identity.accentColor ? { accentColor: pkg.profile.identity.accentColor } : {}),
    counts: {
      employees: pkg.employees.length,
      projects: pkg.projects.length,
      tasks: pkg.projects.reduce((sum, project) => sum + project.tasks.length, 0),
      documents: pkg.documents.length + pkg.projects.length + pkg.decisions.length + pkg.externals.filter((item) => item.kind === 'organisation').length + 2,
      decisions: pkg.decisions.length,
      externals: pkg.externals.length,
      events: pkg.events.length + pkg.projects.reduce((sum, project) => sum + project.tasks.filter((row) => row[2] === 'completed').length, 0),
      scenarios: pkg.scenarios.length,
    },
  };
}

/** Ids of every record the package generates. Anything else in the library was added later. */
export function demoGeneratedIds(pkg: DemoPackage, instance?: string): Set<string> {
  const ids = idsFor(pkg, instance);
  const out = new Set<string>([ids.library, ids.company, ids.ip]);
  for (const entry of keyIndex(pkg, ids).values()) if (entry.id.startsWith('MMG-')) out.add(entry.id);
  for (const ref of relationshipRows(pkg, ids)) out.add(ref.id);
  for (const id of storeFixtureIds(pkg, ids)) out.add(id);
  return out;
}

/** The library id a package instance always generates. Reset and remove require a match. */
export function demoLibraryId(pkg: DemoPackage, instance?: string): string {
  return idsFor(pkg, instance).library;
}

function relationshipRows(pkg: DemoPackage, ids: Ids): Array<{ id: string; from: string; fromType: string; to: string; toType: string; type: string; note: string }> {
  const index = keyIndex(pkg, ids);
  const rows: Array<{ id: string; from: string; fromType: string; to: string; toType: string; type: string; note: string }> = [];
  for (const project of pkg.projects) {
    for (const [key, , , , , , , extra] of project.tasks) {
      for (const ref of extra?.refs ?? []) {
        const target = index.get(ref);
        if (!target) throw new Error(`Demo ${pkg.id}: task ${key} references unknown key "${ref}".`);
        if (!target.id.startsWith('MMG-')) continue;
        rows.push({
          id: ids.relationship(`${key}->${ref}`),
          from: ids.task(key),
          fromType: 'task',
          to: target.id,
          toType: target.entityType,
          type: 'references',
          note: `${index.get(key)!.title} → ${target.title}`,
        });
      }
    }
  }
  for (const external of pkg.externals) {
    if (external.kind !== 'contact' || !external.organisationKey) continue;
    rows.push({
      id: ids.relationship(`${external.key}->${external.organisationKey}`),
      from: ids.external(external.key, 'contact'),
      fromType: 'contact',
      to: ids.external(external.organisationKey, 'organisation'),
      toType: 'organisation',
      type: 'part_of',
      note: `${external.title} works at ${index.get(external.organisationKey)?.title ?? external.organisationKey}`,
    });
  }
  return rows;
}

function scopeOf(document: DemoDocument): 'shared' | 'restricted' | 'project' {
  if (document.restricted) return 'restricted';
  if (document.projectKey) return 'project';
  return 'shared';
}

function documentFile(document: DemoDocument): string {
  const scope = scopeOf(document);
  if (scope === 'project') return path.join('documents', 'projects', document.projectKey!, document.path);
  return path.join('documents', scope, document.path);
}

function projectPage(pkg: DemoPackage, project: DemoProject, names: Map<string, string>): string {
  const lead = names.get(project.lead) ?? project.lead;
  const done = project.tasks.filter((row) => row[2] === 'completed');
  const open = project.tasks.filter((row) => row[2] !== 'completed' && row[2] !== 'cancelled');
  const blocked = project.tasks.filter((row) => row[2] === 'blocked');
  const hours = project.tasks.reduce((sum, row) => sum + row[6], 0);
  const lines = [
    `# ${project.title}`,
    '',
    project.summary,
    '',
    `- Lead: ${lead}`,
    `- Phase: ${project.phase}`,
    `- Status: ${project.status.replace('_', ' ')}, health ${project.health.replace('_', ' ')}`,
    `- Window: ${demoDate(pkg.anchorDate, project.startDay).slice(0, 10)} to ${demoDate(pkg.anchorDate, project.endDay).slice(0, 10)}`,
    ...(project.budgetHours ? [`- Planned effort: ${project.budgetHours} hours; tasks currently estimate ${hours} hours`] : []),
    `- Next action: ${project.nextAction}`,
    '',
    '## Completed',
    '',
    ...(done.length ? done.map((row) => `- ${row[1]} (${names.get(row[3]) ?? row[3]})`) : ['- Nothing completed yet.']),
    '',
    '## Open',
    '',
    ...(open.length
      ? open.map((row) => `- ${row[1]} — ${row[2].replace('_', ' ')}, due ${demoDate(pkg.anchorDate, row[5]).slice(0, 10)} (${names.get(row[3]) ?? row[3]})`)
      : ['- No open work.']),
    ...(blocked.length ? ['', '## Blocked', '', ...blocked.map((row) => `- ${row[1]}${row[7]?.description ? `: ${row[7].description}` : ''}`)] : []),
    '',
  ];
  return lines.join('\n');
}

export type GenerateDemoResult = {
  root: string;
  libraryId: string;
  files: number;
  marker: DemoMarker;
};

/**
 * Write a demo package into an empty folder (or one that holds the same demo, for reset).
 * Output is byte-identical for the same package version. No machine path, clock or
 * environment value is written into the library.
 */
export function generateDemoLibrary(pkg: DemoPackage, rootInput: string, options: { instance?: string } = {}): GenerateDemoResult {
  const root = path.resolve(rootInput);
  const instance = options.instance ? demoInstanceSlug(options.instance) : undefined;
  const ids = idsFor(pkg, instance);
  const index = keyIndex(pkg, ids);
  const names = new Map(pkg.employees.map((item) => [item.key, item.name]));
  const at = (day: number, hour?: number) => demoDate(pkg.anchorDate, day, hour);
  const createdAt = at(-540);
  const written: string[] = [];
  const write = (relative: string, body: string | Uint8Array) => {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (typeof body === 'string') fs.writeFileSync(file, body, 'utf8');
    else fs.writeFileSync(file, body);
    written.push(relative.replaceAll('\\', '/'));
  };
  const fixture = { provenance: DEMO_FIXTURE_ORIGIN };
  const resolve = (key: string, context: string) => {
    const hit = index.get(key);
    if (!hit) throw new Error(`Demo ${pkg.id}: ${context} references unknown key "${key}".`);
    return hit;
  };

  const marker: DemoMarker = {
    packageId: pkg.id,
    packageVersion: pkg.version,
    fictional: true,
    generatedAt: at(0),
    ...(instance ? { instance } : {}),
  };

  write('mmg.json', json({
    $schema: 'mmg://schemas/library/1.0.0',
    schemaVersion: SCHEMA_VERSION,
    id: ids.library,
    entityType: 'library',
    name: instance ? `${pkg.name} (${instance})` : pkg.name,
    organisationId: ids.company,
    createdAt,
    defaultTimeZone: pkg.profile.identity.timeZone ?? 'UTC',
    onboarding: { state: 'complete' },
    demo: marker,
  }));
  write(path.join('company', 'company.json'), json({
    $schema: 'mmg://schemas/company/1.0.0',
    schemaVersion: SCHEMA_VERSION,
    id: ids.company,
    entityType: 'company',
    name: pkg.profile.identity.organisationName ?? pkg.name,
    status: 'active',
    createdAt,
  }));
  write(path.join('brand', 'logo.svg'), brandLogo(pkg.brand, 'dark'));
  write(path.join('brand', 'logo-light.svg'), brandLogo(pkg.brand, 'light'));
  write(path.join('brand', 'icon.svg'), brandIcon(pkg.brand));
  write(path.join('brand', 'banner.svg'), brandBanner(pkg.brand));
  for (const employee of pkg.employees) {
    write(path.join('brand', 'avatars', `${ids.employee(employee.key)}.svg`), brandAvatar(pkg.brand, employee.name));
  }
  write(LIBRARY_PROFILE_FILE, json({
    $schema: LIBRARY_PROFILE_SCHEMA_ID,
    schemaVersion: '1.0.0',
    ...pkg.profile,
    identity: { logo: 'brand/logo.svg', logoLight: 'brand/logo-light.svg', icon: 'brand/icon.svg', banner: 'brand/banner.svg', ...pkg.profile.identity },
  }));
  const notice = [
    `# ${pkg.name} — demo library`,
    '',
    `${pkg.name} is a fictional organisation. Every person, company, figure and document in this library is invented for demonstration and testing.`,
    '',
    'Demo libraries never publish, send or purchase anything. External actions use mock connectors, and AI employees use the offline mock provider unless you turn on live AI for this library.',
    '',
    'Open Workforce and select the Chief of Staff. The Desk briefing conversation already contains a formatted reply: a heading, a short list, and a table. Scenarios lists a walkthrough for each major section of this organisation.',
    '',
    `Package ${pkg.id} version ${pkg.version}. Reset restores this library to the package; your changes are discarded.`,
    '',
  ].join('\n');
  write('DEMO-NOTICE.md', notice);
  write('README.md', `${notice}\n${pkg.summary}\n`);

  write(path.join('ip', pkg.ip.slug, 'ip.json'), json({
    $schema: 'mmg://schemas/ip/1.0.0',
    schemaVersion: SCHEMA_VERSION,
    id: ids.ip,
    entityType: 'ip',
    title: pkg.ip.title,
    slug: pkg.ip.slug,
    status: 'active',
    classification: pkg.ip.classification,
    createdAt,
  }));
  const primarySiteUrl = pkg.profile.identity.links?.[0]?.url ?? `https://${pkg.id}.example.com`;
  write(
    path.join('ip', pkg.ip.slug, 'summary.md'),
    `# ${pkg.ip.title}\n\n${pkg.summary}\n\n- **Classification:** ${pkg.ip.classification}\n- **Portal:** [${pkg.name}](${primarySiteUrl})\n`,
  );

  for (const extraIp of pkg.additionalIps ?? []) {
    write(path.join('ip', extraIp.slug, 'ip.json'), json({
      $schema: 'mmg://schemas/ip/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      id: ids.mint('IP', extraIp.slug),
      entityType: 'ip',
      title: extraIp.title,
      slug: extraIp.slug,
      status: extraIp.status ?? 'maintained',
      classification: extraIp.classification,
      createdAt,
    }));
    write(
      path.join('ip', extraIp.slug, 'summary.md'),
      `# ${extraIp.title}\n\nMaintained ${extraIp.classification.toLowerCase()} catalogue under ${pkg.name}.\n`,
    );
  }

  for (const project of pkg.projects) {
    write(path.join('ip', pkg.ip.slug, 'projects', `${ids.project(project.key)}.json`), json({
      $schema: 'mmg://schemas/project/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      id: ids.project(project.key),
      entityType: 'project',
      title: project.title,
      status: project.status,
      phase: project.phase,
      priority: project.priority,
      health: project.health,
      ipId: ids.ip,
      nextAction: project.nextAction,
    }));
    resolve(project.lead, `project ${project.key} lead`);
    for (const [key, title, status, assignee, startDay, dueDay, estimate, extra] of project.tasks) {
      resolve(assignee, `task ${key} assignee`);
      for (const dep of extra?.dependsOn ?? []) resolve(dep, `task ${key} dependency`);
      const fields: Record<string, string | number> = {
        assigneeEmployeeId: ids.employee(assignee),
        demoKey: key,
        ...fixture,
        ...(extra?.fields ?? {}),
      };
      write(path.join('tasks', `${ids.task(key)}.json`), json({
        $schema: 'mmg://schemas/task/1.0.0',
        schemaVersion: SCHEMA_VERSION,
        id: ids.task(key),
        entityType: 'task',
        title,
        ...(extra?.description ? { description: extra.description } : {}),
        ...(extra?.type ? { taskType: extra.type } : {}),
        status: TASK_STATUS[status],
        priority: extra?.priority ?? project.priority,
        startAt: at(startDay),
        dueAt: at(dueDay, 17),
        ...(status === 'completed' ? { completedAt: at(Math.min(dueDay, 0), 16) } : {}),
        estimateHours: estimate,
        assignee: names.get(assignee) ?? assignee,
        projectId: ids.project(project.key),
        ipId: ids.ip,
        ...(extra?.sprintKey
          ? (() => {
              const sprintKeys = new Set((pkg.sprints ?? []).map((item) => item.key));
              if (!sprintKeys.has(extra.sprintKey)) {
                throw new Error(`Task ${key} references unknown sprint ${extra.sprintKey}`);
              }
              return { sprintId: ids.sprint(extra.sprintKey) };
            })()
          : {}),
        ...(extra?.dependsOn?.length ? { dependsOn: extra.dependsOn.map((dep) => ids.task(dep)) } : {}),
        ...(extra?.isMilestone ? { isMilestone: true } : {}),
        ...(extra?.tags?.length ? { tags: extra.tags } : {}),
        fields,
      }));
    }
  }

  for (const sprint of pkg.sprints ?? []) {
    if (sprint.projectKey) {
      const project = pkg.projects.find((item) => item.key === sprint.projectKey);
      if (!project) throw new Error(`Sprint ${sprint.key} references unknown project ${sprint.projectKey}`);
    }
    const completedAt =
      sprint.status === 'completed' || sprint.status === 'archived'
        ? at(Math.min(sprint.endDay, 0), 16)
        : undefined;
    write(path.join('sprints', `${ids.sprint(sprint.key)}.json`), json({
      $schema: 'mmg://schemas/sprint/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      id: ids.sprint(sprint.key),
      entityType: 'sprint',
      title: sprint.title,
      status: sprint.status,
      ...(sprint.goal ? { goal: sprint.goal } : {}),
      ...(sprint.projectKey ? { projectId: ids.project(sprint.projectKey) } : {}),
      ipId: ids.ip,
      startAt: at(sprint.startDay),
      endAt: at(sprint.endDay, 17),
      ...(typeof sprint.capacityHours === 'number' ? { capacityHours: sprint.capacityHours } : {}),
      ...(completedAt ? { completedAt } : {}),
      ...(sprint.summary ? { summary: sprint.summary } : {}),
      createdAt: at(sprint.startDay),
      updatedAt: completedAt ?? at(0, 12),
    }));
  }

  for (const external of pkg.externals) {
    const base = {
      $schema: `mmg://schemas/${external.kind}/1.0.0`,
      schemaVersion: SCHEMA_VERSION,
      id: ids.external(external.key, external.kind),
      entityType: external.kind,
      title: external.title,
      status: external.status,
      notes: external.notes,
      createdAt,
      extensions: { ...fixture, ...(external.fields ? { demo: external.fields } : {}) },
    };
    if (external.kind === 'organisation') {
      write(path.join('contacts', 'organisations', `${base.id}.json`), json({
        ...base,
        organisationType: external.type,
        ...(external.website ? { website: external.website } : {}),
      }));
    } else {
      if (external.organisationKey) resolve(external.organisationKey, `contact ${external.key}`);
      write(path.join('contacts', 'people', `${base.id}.json`), json({
        ...base,
        role: external.type,
        ...(external.email ? { email: external.email } : {}),
        ...(external.organisationKey ? { organisationId: ids.external(external.organisationKey, 'organisation') } : {}),
      }));
    }
  }

  for (const decision of pkg.decisions) {
    if (decision.projectKey) resolve(decision.projectKey, `decision ${decision.key}`);
    if (decision.supersedes) resolve(decision.supersedes, `decision ${decision.key}`);
    write(path.join('operations', 'decisions', `${ids.decision(decision.key)}.json`), json({
      $schema: 'mmg://schemas/decision/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      id: ids.decision(decision.key),
      entityType: 'decision',
      title: decision.title,
      status: decision.status,
      context: decision.context,
      decision: decision.decision,
      consequences: decision.consequences,
      decidedAt: at(decision.day),
      ...(decision.supersedes ? { supersedesId: ids.decision(decision.supersedes) } : {}),
      ...(decision.projectKey ? { projectId: ids.project(decision.projectKey) } : {}),
      ipId: ids.ip,
      createdAt: at(decision.day),
      extensions: {
        ...fixture,
        recordKind: decision.kind,
        ...(decision.confidence ? { confidence: decision.confidence } : {}),
      },
    }));
  }

  for (const row of relationshipRows(pkg, ids)) {
    write(path.join('relationships', `${row.id}.json`), json({
      $schema: 'mmg://schemas/relationship/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      id: row.id,
      entityType: 'relationship',
      relationshipType: row.type,
      status: 'active',
      from: { entityId: row.from, entityType: row.fromType },
      to: { entityId: row.to, entityType: row.toType },
      note: row.note,
      createdAt,
      extensions: fixture,
    }));
  }

  // Workforce. Provider preferences are recorded; dispatch in a demo uses the mock provider
  // unless live AI is switched on for the library.
  for (const unit of pkg.units) {
    if (unit.parentKey) resolve(unit.parentKey, `unit ${unit.key}`);
    write(path.join('workforce', 'units', `${ids.unit(unit.key)}.json`), json({
      $schema: 'mmg://schemas/org_unit/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      id: ids.unit(unit.key),
      entityType: 'org_unit',
      title: unit.title,
      organizationId: ids.company,
      ...(unit.parentKey ? { parentUnitId: ids.unit(unit.parentKey) } : {}),
      status: 'active',
      sortOrder: pkg.units.indexOf(unit),
      createdAt,
    }));
  }
  for (const position of pkg.positions) {
    resolve(position.unitKey, `position ${position.key}`);
    write(path.join('workforce', 'positions', `${ids.position(position.key)}.json`), json({
      $schema: 'mmg://schemas/position/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      id: ids.position(position.key),
      entityType: 'position',
      title: position.title,
      organizationId: ids.company,
      unitId: ids.unit(position.unitKey),
      status: 'active',
      responsibilities: position.responsibilities,
      ...(position.capabilities?.length ? { requiredCapabilities: position.capabilities } : {}),
      ...(position.templateKey ? { templateKey: position.templateKey } : {}),
      createdAt,
    }));
  }
  for (const employee of pkg.employees) {
    const position = pkg.positions.find((item) => item.key === employee.positionKey);
    if (!position) throw new Error(`Demo ${pkg.id}: employee ${employee.key} has unknown position ${employee.positionKey}.`);
    if (employee.reportsTo) resolve(employee.reportsTo, `employee ${employee.key}`);
    const projectIds = employee.projects === 'all'
      ? pkg.projects.map((item) => ids.project(item.key))
      : employee.projects.map((key) => {
          resolve(key, `employee ${employee.key} projects`);
          return ids.project(key);
        });
    write(path.join('workforce', 'employees', `${ids.employee(employee.key)}.json`), json({
      $schema: 'mmg://schemas/employee/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      id: ids.employee(employee.key),
      entityType: 'employee',
      title: employee.title,
      name: employee.name,
      organizationId: ids.company,
      positionId: ids.position(position.key),
      unitId: ids.unit(position.unitKey),
      ...(employee.reportsTo ? { reportsToEmployeeId: ids.employee(employee.reportsTo) } : {}),
      actorKind: 'virtual',
      status: 'active',
      preferredProviderId: employee.providerId ?? 'copilot',
      ...(employee.modelId ? { preferredModelId: employee.modelId } : {}),
      ...(employee.modelSelection === 'router' ? { modelSelection: 'router' as const } : {}),
      fallbackProviderId: 'mock',
      allowedProjectIds: projectIds,
      allowedCapabilities: employee.capabilities ?? position.capabilities ?? [],
      standingAuthority: employee.authority ?? [],
      knowledgeScope: { organization: true, projectIds, restricted: employee.restricted === true },
      concurrencyLimit: 2,
      maxDelegationDepth: employee.authority?.includes('delegate_task') ? 2 : 0,
      createdAt,
    }));
  }

  // Library-local Review Board overrides + historical Editorial review round fixture (never copy built-in personalities).
  if (pkg.positions.some((item) => item.templateKey === 'audience_review_analyst')) {
    const draftV0 = [
      `${pkg.name}: Dev Diary Draft`,
      `In the opening sequence of ${pkg.ip.title}, players meet three unnamed guild delegates and the drowned city archive before the first gameplay choice.`,
      'Our goal is to convey atmosphere and player agency without overwhelming newcomers.',
    ].join('\n\n');
    const draftV1 = [
      `${pkg.name}: Dev Diary Draft`,
      `In the opening minute of ${pkg.ip.title}, a lone salvager unlocks a flooded archive so players immediately feel the stakes without needing prior lore.`,
      'Our goal is to convey atmosphere and player agency without overwhelming newcomers.',
    ].join('\n\n');
    const hashV0 = createHash('sha256').update(draftV0).digest('hex');
    const hashV1 = createHash('sha256').update(draftV1).digest('hex');
    const reviewId = ids.mint('AREV', 'editorial-round-1');
    const cycleId = ids.mint('ECYC', 'editorial-dev-diary');
    const briefId = ids.mint('EBRIEF', 'editorial-round-1');
    const handoffId = ids.mint('EHAND', 'editorial-dev-diary');
    const analystEmp = pkg.employees.find((e) => pkg.positions.find((p) => p.key === e.positionKey)?.templateKey === 'audience_review_analyst');
    const chiefEditorEmp = pkg.employees.find((e) => pkg.positions.find((p) => p.key === e.positionKey)?.templateKey === 'chief_editor');
    const writerEmp = pkg.employees.find((e) => pkg.positions.find((p) => p.key === e.positionKey)?.templateKey === 'content_writer');
    const marketingEmp = pkg.employees.find((e) => pkg.positions.find((p) => p.key === e.positionKey)?.templateKey === 'marketing_manager');
    const engineRunId = ids.mint('MCE', 'editorial-dev-diary');
    const engineItemId = `${engineRunId}_ed_${cycleId}`;

    write(path.join('workforce', 'review-board', 'sources', `${hashV0}.txt`), draftV0);
    write(path.join('workforce', 'review-board', 'sources', `${hashV1}.txt`), draftV1);
    write(path.join('workforce', 'review-board', 'registry.json'), json({
      schema: 'mcc.review-board',
      schemaVersion: 1,
      hats: [],
      presets: [{
        id: `${pkg.id}-preferred-ya-fantasy`,
        name: `${pkg.name} YA Fantasy preference`,
        description: 'Library preferred panel pointing at the built-in Young Adult Fantasy hats without duplicating them.',
        families: ['fiction'],
        hatIds: ['fantasy-reader-12', 'reluctant-reader-13', 'ya-enthusiast-15', 'epic-fantasy-enthusiast', 'developmental-editor'],
        targetHatIds: ['fantasy-reader-12', 'ya-enthusiast-15'],
        scope: 'organisation',
        status: 'active',
      }],
      reviews: [{
        id: reviewId,
        title: `${pkg.name}: Dev Diary Draft`,
        createdAt,
        updatedAt: createdAt,
        requestedBy: chiefEditorEmp
          ? { kind: 'employee', id: ids.employee(chiefEditorEmp.key), label: chiefEditorEmp.name }
          : { kind: 'human', id: 'demo-fixture' },
        ...(analystEmp ? { analystEmployeeId: ids.employee(analystEmp.key) } : {}),
        source: {
          kind: 'text',
          title: `${pkg.name}: Dev Diary Draft`,
          contentType: 'blog_post',
          versionHash: hashV0,
          chars: draftV0.length,
          paragraphs: 3,
          segments: [{ index: 1, title: 'Opening', firstParagraph: 1, lastParagraph: 3 }],
          capturedAt: createdAt,
        },
        config: {
          objective: 'Check opening clarity for first-time readers.',
          intendedAudience: 'Curious players and indie game fans',
          mode: 'excerpt',
          depth: 'quick',
          language: 'English',
          maxBudgetUsd: 0,
          consolidation: 'transparent',
          targetWeight: 2,
        },
        rubric: 'blog',
        hats: [{
          id: 'curious-non-specialist',
          version: 1,
          name: 'Curious non-specialist',
          description: 'General reader approaching the topic cold.',
          category: 'behaviour',
          kind: 'reader',
          perspective: 'I am new to this world and want an immediate reason to care.',
          readingPreferences: [],
          genrePreferences: [],
          motivations: [],
          expectations: [],
          objections: [],
          familiarity: 'newcomer',
          attention: 'steady',
          emphasis: ['clarity', 'hook'],
          families: 'any',
          audienceTags: ['general', 'newcomer'],
          facets: ['familiarity:newcomer'],
          readingMode: 'cold',
          mode: 'cold',
          target: true,
          selectedBecause: 'Intended first-time reader.',
          scope: 'global',
          owner: 'catalogue',
          status: 'active',
        }],
        state: 'completed',
        runs: [{
          id: ids.mint('HRUN', 'editorial-round-1-1'),
          hatId: 'curious-non-specialist',
          state: 'completed',
          readingMode: 'cold',
          engine: 'mock',
          promptTokens: 0,
          completionTokens: 0,
          costUsd: 0,
          modelCalls: 0,
          coverage: { segmentsTotal: 1, directlyRead: [1], fromNotes: false },
          integrity: { issues: [], validAnchors: 1, droppedAnchors: 0 },
          output: {
            reaction: 'Paragraph 2 introduced too many unnamed factions before giving me a concrete anchor.',
            wouldContinue: 'maybe',
            wouldShare: 'maybe',
            overall: 58,
            scores: [{ criterion: 'clarity', score: 52, confidence: 'low', reason: 'Unexplained names in paragraph 2.', anchor: { paragraph: 2 } }],
            observations: [{ kind: 'suggestion', text: 'Ground paragraph 2 in one clear character action before naming factions.', sentiment: 'negative', severity: 'moderate', criterion: 'clarity', anchor: { paragraph: 2 }, anchorVerified: true }],
            confusions: [],
          },
        }],
        report: {
          generatedAt: createdAt,
          executiveSummary: 'Historical demo fixture (offline mock reviewer). Opening clarity flagged at paragraph 2.',
          target: { verdict: 'mixed', hatIds: ['curious-non-specialist'], summary: 'For the intended audience it works in part (simulated target-reader average 52).' },
          criteria: [{ criterion: 'clarity', label: 'Clarity', scores: [{ hatId: 'curious-non-specialist', score: 52, target: true }], mean: 52, median: 52, min: 52, max: 52, range: 0, stdev: 0, weightedMean: 52, targetMean: 52, agreement: 'consensus' }],
          findings: [],
          recommendations: [{ id: 'R-demo-1', text: 'Ground paragraph 2 in one clear character action before naming factions.', priority: 3, severity: 'moderate', hatIds: ['curious-non-specialist'], targetAudienceInvolved: true, anchors: [{ paragraph: 2 }], criterion: 'clarity', basis: 'reader_reaction', status: 'open' }],
          preserve: ['¶3: Clear statement of player agency.'],
          integrity: { hatsCompleted: 1, hatsTotal: 1, partial: [], failed: [], anchorsVerified: 1, anchorsDropped: 0, notesOnlyHats: [], models: [{ model: 'offline mock reviewer', hatIds: ['curious-non-specialist'] }] },
          costUsd: 0,
          modelCalls: 0,
          disclaimer: 'Simulated reader response from AI-generated perspectives. Not empirical reader research, not a sample of real people, and not a forecast. It never approves publication.',
        },
        revisionRound: 0,
        simulated: true,
        fixture: true,
      }],
      realFeedback: [],
      triggers: [],
      settings: {
        defaultPanelSize: 5,
        maxPanelSize: 8,
        targetWeight: 2,
        maxRevisionRounds: 3,
        employeeMaxBudgetUsd: 0.5,
        employeeDailyReviews: 10,
        employeeRequestsEnabled: true,
      },
      updatedAt: createdAt,
    }));

    write(path.join('workforce', 'editorial', 'registry.json'), json({
      schema: 'mcc.editorial-loop',
      schemaVersion: 1,
      cycles: [{
        id: cycleId,
        title: `${pkg.name}: Dev Diary Draft`,
        contentType: 'blog_post',
        intendedAudience: 'Curious players and indie game fans',
        objective: 'Check opening clarity for first-time readers.',
        maxRevisionRounds: 3,
        status: 'ready_for_owner_review',
        ...(chiefEditorEmp ? { chiefEditorEmployeeId: ids.employee(chiefEditorEmp.key) } : {}),
        ...(writerEmp ? { writerEmployeeId: ids.employee(writerEmp.key) } : {}),
        ...(analystEmp ? { analystEmployeeId: ids.employee(analystEmp.key) } : {}),
        visualReviewScope: 'deferred_v1',
        ...(marketingEmp
          ? {
              marketingLink: {
                campaignId: engineRunId,
                itemId: engineItemId,
                ipId: ids.ip,
                channel: 'website',
                format: 'full_article',
                requestedByEmployeeId: ids.employee(marketingEmp.key),
              },
            }
          : {}),
        versions: [
          { round: 0, versionHash: hashV0, text: draftV0, authoredBy: writerEmp ? ids.employee(writerEmp.key) : 'editorial-writer', createdAt },
          { round: 1, versionHash: hashV1, text: draftV1, authoredBy: writerEmp ? ids.employee(writerEmp.key) : 'editorial-writer', createdAt, revisionSummary: 'Grounded paragraph 2 in one concrete character action.', basedOnBriefId: briefId },
        ],
        rounds: [{
          round: 1,
          reviewedVersionHash: hashV0,
          reviewId,
          reviewMode: 'mock',
          reviewModeLabel: 'Simulated reader response (offline mock — not a model review)',
          livePanelRan: false,
          panelNotice: 'No live Audience Review Board panel ran (Simulated reader response (offline mock — not a model review)).',
          brief: {
            id: briefId,
            round: 1,
            reviewId,
            sourceVersionHash: hashV0,
            createdAt,
            ...(chiefEditorEmp ? { editorEmployeeId: ids.employee(chiefEditorEmp.key) } : {}),
            reviewMode: 'mock',
            reviewModeLabel: 'Simulated reader response (offline mock — not a model review)',
            livePanelRan: false,
            panelNotice: 'No live Audience Review Board panel ran (Simulated reader response (offline mock — not a model review)).',
            summary: 'Round 1 Chief Editor brief prepared one concrete clarity directive for paragraph 2.',
            directives: [{ id: 'EDIR-demo-1', priority: 1, severity: 'moderate', instruction: 'Ground paragraph 2 in one clear character action before naming factions.', rationale: 'Simulated reader reaction (1 hat, includes intended audience).', anchors: [{ paragraph: 2 }], criterion: 'clarity', targetAudienceInvolved: true }],
            polarisingFlags: [],
            preserve: ['¶3: Clear statement of player agency.'],
            decision: 'revise',
            decisionReason: '1 concrete directive prepared for the Writer (round 1/3).',
            rewroteDraftDirectly: false,
          },
          revisedVersionHash: hashV1,
          revisionSummary: 'Grounded paragraph 2 in one concrete character action.',
          addressedDirectives: ['EDIR-demo-1'],
          completedAt: createdAt,
        }],
        ownerHandoff: {
          id: handoffId,
          cycleId,
          title: `${pkg.name}: Dev Diary Draft`,
          finalVersionHash: hashV1,
          finalRound: 1,
          finalReviewId: reviewId,
          handedOffAt: createdAt,
          handedOffBy: chiefEditorEmp ? ids.employee(chiefEditorEmp.key) : 'chief_editor',
          livePanelRan: false,
          panelNotice: 'No live Audience Review Board panel ran (Simulated reader response (offline mock — not a model review)).',
          readinessSummary: `Piece “${pkg.name}: Dev Diary Draft” (version ${hashV1.slice(0, 12)}) completed 1 review round and is ready for owner publication review. Outbound publication is NOT approved and requires explicit human HITL approval.`,
          openPolarisingFlags: [],
          remainingOpenDirectives: [],
          reachedRoundCap: false,
          publicationApproved: false,
          requiresHitlApproval: true,
          nextAction: 'owner_hitl_review',
          visualReviewScope: 'deferred_v1',
        },
        fixture: true,
        createdAt,
        updatedAt: createdAt,
      }],
      updatedAt: createdAt,
    }));

    if (marketingEmp) {
      const mktId = ids.employee(marketingEmp.key);
      write(path.join('workforce', 'channel-intelligence', 'registry.json'), json({
        schema: 'mcc.channel-intelligence',
        schemaVersion: 1,
        config: {
          scoringWeights: {
            audienceRelevance: 1.4,
            discussionQuality: 1.2,
            topicFit: 1.3,
            activity: 0.8,
            accessibility: 0.7,
            restrictionFit: 1.1,
            effortInverse: 0.9,
            expectedValue: 1.0,
            contentFit: 1.0,
            historicalPerformance: 0.6,
            authenticityLikelihood: 1.5,
          },
          preferContributionWithoutLink: true,
          autoIngestNewsCoverageSignals: true,
        },
        channels: [
          {
            id: ids.mint('CH', 'mastodon'),
            title: 'Mastodon Indie Dev',
            kind: 'community',
            platform: 'mastodon',
            marketingChannel: 'mastodon',
            topics: ['indie-games', 'devlog'],
            objectiveIds: [],
            projectIds: pkg.projects[0] ? [ids.project(pkg.projects[0].key)] : [],
            coverageStatus: 'active',
            integrationMethod: 'manual',
            rules: { allowsSelfPromotion: true, requiresDisclosure: true, linkPolicy: 'allowed' },
            provenance: [DEMO_FIXTURE_ORIGIN],
            lastReviewedAt: createdAt,
            enabled: true,
            createdAt,
            updatedAt: createdAt,
          },
          {
            id: ids.mint('CH', 'bluesky'),
            title: 'Bluesky Studio Updates',
            kind: 'platform',
            platform: 'bluesky',
            marketingChannel: 'bluesky',
            topics: ['indie-games', 'community'],
            objectiveIds: [],
            projectIds: [],
            coverageStatus: 'active',
            integrationMethod: 'manual',
            rules: { allowsSelfPromotion: true, requiresDisclosure: false, linkPolicy: 'allowed' },
            provenance: [DEMO_FIXTURE_ORIGIN],
            lastReviewedAt: createdAt,
            enabled: true,
            createdAt,
            updatedAt: createdAt,
          },
          {
            id: ids.mint('CH', 'newsletter'),
            title: `${pkg.name} Newsletter`,
            kind: 'newsletter',
            platform: 'newsletter',
            marketingChannel: 'newsletter',
            topics: ['updates', 'devlog'],
            objectiveIds: [],
            projectIds: [],
            coverageStatus: 'active',
            integrationMethod: 'manual',
            rules: { allowsSelfPromotion: true, requiresDisclosure: false, linkPolicy: 'allowed' },
            provenance: [DEMO_FIXTURE_ORIGIN],
            lastReviewedAt: createdAt,
            enabled: true,
            createdAt,
            updatedAt: createdAt,
          },
        ],
        opportunities: (pkg.additionalIps ?? []).map((extraIp) => ({
          id: ids.mint('COP', `uncovered-${extraIp.slug}`),
          channelId: ids.mint('CH', 'newsletter'),
          type: 'coverage_gap',
          status: 'prioritised',
          title: `Coverage gap: ${extraIp.title} has no active channel campaign`,
          topic: extraIp.title,
          summary: `${extraIp.title} currently has zero active marketing coverage across configured channels.`,
          evidence: [DEMO_FIXTURE_ORIGIN],
          valuableWithoutLink: true,
          relevantIpIds: [ids.mint('IP', extraIp.slug)],
          priority: 80,
          fingerprint: `demo-gap-${extraIp.slug}`,
          createdAt,
          updatedAt: createdAt,
          history: [{ at: createdAt, event: 'created', note: 'Demo IP coverage fixture.' }],
        })),
        gaps: (pkg.additionalIps ?? []).map((extraIp) => ({
          id: ids.mint('CGAP', extraIp.slug),
          title: `${extraIp.title}: unaddressed catalogue IP`,
          audience: 'Existing studio community and returning players',
          topic: extraIp.title,
          verified: true,
          evidence: [DEMO_FIXTURE_ORIGIN],
          relatedChannelIds: [ids.mint('CH', 'newsletter')],
          relatedOpportunityIds: [ids.mint('COP', `uncovered-${extraIp.slug}`)],
          createdAt,
        })),
        updatedAt: createdAt,
      }));

      write(path.join('workforce', 'marketing-campaign-engine', 'registry.json'), json({
        schema: 'mcc.marketing-campaign-engine',
        schemaVersion: 1,
        config: {
          preferContributionWithoutLink: true,
          requireHitlForEveryPublicItem: true,
          advisorForStrategicCampaigns: true,
          jevOnlyForBoundedChoices: true,
          reviewSchedule: {
            newsReview: '12h',
            weeklyCoverageGaps: true,
            weeklyCampaignOpportunities: true,
            monthlyPerformanceReview: true,
            notes: 'Scheduled reviews prepare material only. Publication always needs item-level HITL approval.',
          },
        },
        runs: [{
          id: engineRunId,
          title: `Campaign: ${pkg.ip.title} Editorial Dev Diary`,
          objective: `Commission and review a clear ${pkg.ip.title} dev diary via Editorial for owner HITL approval.`,
          status: 'awaiting_publication_approvals',
          audience: 'Curious players and indie game fans',
          theme: 'Dev Diary Editorial Handoff',
          ipIds: [ids.ip],
          channelIds: ['website', 'mastodon', 'bluesky', 'newsletter'],
          responsibleRoles: ['marketing_manager', 'content_writer'],
          employeeAssignments: [
            { role: 'marketing_manager', employeeId: mktId },
            ...(writerEmp ? [{ role: 'content_writer', employeeId: ids.employee(writerEmp.key) }] : []),
          ],
          contentPlan: [{
            id: engineItemId,
            format: 'full_article',
            editorialProfile: 'owned_article',
            title: `${pkg.name}: Dev Diary Draft`,
            body: draftV1,
            channelHint: 'website',
            stage: 'human_approval',
            valuableWithoutLink: true,
            sources: [`editorial:${cycleId}`],
            approvalState: 'pending_review',
            connectorMode: 'manual_assisted',
            authoredBy: 'employee',
            editorialCycleId: cycleId,
            editorialHandoffId: handoffId,
            editorialVersionHash: hashV1,
          }],
          opportunityIds: [],
          rankedOpportunities: [],
          successMetrics: [{ name: 'Approved items published', availability: 'measured' }],
          advisorReviewed: false,
          jevUsed: false,
          lessons: [],
          history: [
            { at: createdAt, event: 'proposed', note: 'Demo Marketing → Editorial campaign fixture.' },
            { at: createdAt, event: 'editorial_material_attached', note: `Editorial cycle ${cycleId} attached; awaiting owner HITL approval.` },
          ],
          createdAt,
          updatedAt: createdAt,
        }],
        proposals: [],
        recommendations: [],
        updatedAt: createdAt,
      }));
    }
  }

  // Authored documents: Context Seed sources, scoped by folder.
  for (const document of pkg.documents) {
    if (document.projectKey) resolve(document.projectKey, `document ${document.key}`);
    write(documentFile(document), `${frontmatter({
      title: document.title,
      authority: document.authority,
      author: names.get(document.author) ?? document.author,
      date: at(document.day).slice(0, 10),
      provenance: DEMO_FIXTURE_ORIGIN,
    })}# ${document.title}\n\n${document.body.trim()}\n`);
  }
  const seeds = [
    { id: `${pkg.id}-shared`, title: `${pkg.name} — shared knowledge`, sourcePath: 'documents/shared', scope: 'organization' as const },
    { id: `${pkg.id}-restricted`, title: `${pkg.name} — restricted`, sourcePath: 'documents/restricted', scope: 'restricted' as const },
    ...pkg.projects
      .filter((project) => pkg.documents.some((doc) => doc.projectKey === project.key && !doc.restricted))
      .map((project) => ({
        id: `${pkg.id}-${project.key}`,
        title: `${project.title} — project files`,
        sourcePath: `documents/projects/${project.key}`,
        scope: 'project' as const,
        projectIds: [ids.project(project.key)],
      })),
  ];
  for (const seed of seeds) fs.mkdirSync(path.join(root, seed.sourcePath), { recursive: true });
  const baseSeedConfig: SeedConfigFile = {
    schemaVersion: '1.0.0',
    seeds: seeds.map((seed) => ({
      ...seed,
      enabled: true,
      sourceType: 'library_dir' as const,
      authorityPriority: seed.scope === 'restricted' ? 3 : seed.scope === 'project' ? 2 : 1,
      rerankerMode: 'term_overlap' as const,
      embeddingConfig: { providerId: 'local-tfidf-v1', modelVersion: '1' },
      updatedAt: createdAt,
    })),
  };
  // Global shared foundation packs (I47 Packages 02–06). Business glossary skipped unless owner matches.
  const foundation = installBundledKnowledgePackagesForLibrary({
    libraryRoot: root,
    seedConfig: baseSeedConfig,
    now: createdAt,
    libraryBusinessId: pkg.name,
    slugs: [
      'software-engineering-glossary',
      'implementation-standards',
      'engineering-patterns',
      'software-development-lifecycle',
      'engineering-decisions-lessons',
    ],
  });
  write('context-seeds.json', json(foundation.seedConfig));
  for (const relative of listRelativeFiles(path.join(root, 'knowledge-foundations'), 'knowledge-foundations')) {
    written.push(relative);
  }

  // Wiki: generated pages built from the same records, so they agree with them.
  const vault = path.join(root, 'knowledge-vault');
  initVault(vault);
  write(path.join('knowledge', 'config.json'), json({
    version: 1,
    vaultPath: 'knowledge-vault',
    folderRelevance: {
      'personal-notes': 'ignore',
    },
  }));
  write(path.join('knowledge', 'state', 'owner-read.json'), json({
    version: 1,
    read: {
      'organization/overview.md': {
        readAt: at(-3),
        path: 'organization/overview.md',
      },
      'personal-notes/tools-and-bookmarks.md': {
        readAt: at(-1),
        path: 'personal-notes/tools-and-bookmarks.md',
      },
    },
  }));
  const identity = pkg.profile.identity;
  write(path.join('knowledge-vault', 'organization', 'overview.md'), [
    '---',
    `title: ${identity.organisationName ?? pkg.name}`,
    'scope: organization',
    'agentRelevance: high',
    '---',
    '',
    `# ${identity.organisationName ?? pkg.name}`,
    '',
    identity.description ?? pkg.summary,
    '',
    ...(identity.mission ? ['## Mission', '', identity.mission, ''] : []),
    '## People',
    '',
    ...pkg.employees.map((item) => {
      const manager = item.reportsTo ? names.get(item.reportsTo) : undefined;
      return `- ${item.name}, ${item.title}${manager ? ` (reports to ${manager})` : ''}`;
    }),
    '',
    '## Departments',
    '',
    ...pkg.units.map((unit) => `- ${unit.title}`),
    '',
  ].join('\n'));
  for (const project of pkg.projects) {
    write(path.join('knowledge-vault', 'projects', `${slug(project.title)}.md`), projectPage(pkg, project, names));
  }
  for (const decision of pkg.decisions) {
    const project = pkg.projects.find((item) => item.key === decision.projectKey);
    const superseded = decision.supersedes ? index.get(decision.supersedes)?.title : undefined;
    write(path.join('knowledge-vault', 'decisions', `${slug(decision.title)}.md`), [
      `# ${decision.kind === 'assumption' ? 'Assumption' : 'Decision'}: ${decision.title}`,
      '',
      `- Status: ${decision.status}`,
      `- Recorded: ${at(decision.day).slice(0, 10)}`,
      ...(project ? [`- Project: ${project.title}`] : []),
      ...(decision.confidence ? [`- Confidence: ${decision.confidence}`] : []),
      ...(superseded ? [`- Supersedes: ${superseded}`] : []),
      '',
      '## Context',
      '',
      decision.context,
      '',
      `## ${decision.kind === 'assumption' ? 'What we assume' : 'Decision'}`,
      '',
      decision.decision,
      '',
      '## Consequences',
      '',
      decision.consequences,
      '',
    ].join('\n'));
  }
  for (const external of pkg.externals.filter((item) => item.kind === 'organisation')) {
    const people = pkg.externals.filter((item) => item.organisationKey === external.key);
    write(path.join('knowledge-vault', 'entities', `${slug(external.title)}.md`), [
      `# ${external.title}`,
      '',
      `- Relationship: ${external.type}`,
      `- Status: ${external.status}`,
      ...(external.website ? [`- Website: ${external.website}`] : []),
      ...Object.entries(external.fields ?? {}).map(([key, value]) => `- ${key}: ${value}`),
      '',
      external.notes,
      '',
      ...(people.length ? ['## People', '', ...people.map((item) => `- ${item.title}, ${item.type}`), ''] : []),
    ].join('\n'));
  }
  const timeline = [
    ...pkg.events.map((item) => ({ day: item.day, line: `**${item.title}.** ${item.detail}` })),
    ...pkg.projects.flatMap((project) =>
      project.tasks
        .filter((row) => row[2] === 'completed')
        .map((row) => ({ day: Math.min(row[5], 0), line: `${names.get(row[3]) ?? row[3]} completed “${row[1]}” (${project.title}).` })),
    ),
  ].sort((a, b) => a.day - b.day || a.line.localeCompare(b.line));
  write(path.join('knowledge-vault', 'organization', 'timeline.md'), [
    `# ${pkg.name} timeline`,
    '',
    ...timeline.map((item) => `- ${at(item.day).slice(0, 10)} — ${item.line}`),
    '',
  ].join('\n'));
  write(path.join('knowledge-vault', 'personal-notes', 'tools-and-bookmarks.md'), [
    '---',
    'title: Personal tools & bookmarks',
    'scope: organization',
    '---',
    '',
    '# Personal tools & bookmarks',
    '',
    `Operator-only reference list for ${pkg.name}. Marked human-only via the \`personal-notes\` folder rule so Workforce agents do not pull it into retrieval.`,
    '',
  ].join('\n'));
  write(path.join('knowledge-vault', 'personal-notes', 'evals', 'scratchpad.md'), [
    '---',
    'title: Vendor evaluation scratchpad',
    'scope: organization',
    '---',
    '',
    '# Vendor evaluation scratchpad',
    '',
    'Nested under `personal-notes/evals/` — inherits `agentRelevance: ignore` recursively from `personal-notes`.',
    '',
  ].join('\n'));

  // Curated company-wide Work Log milestones: manual milestones + historical org backup snapshot
  const manualMilestones = (pkg.events ?? []).slice(0, 8).map((item, idx) => {
    const lower = `${item.title} ${item.detail}`.toLowerCase();
    const category =
      /\b(agreement|signed|contract|deal|funding|payment|grant)\b/i.test(lower)
        ? 'deal'
        : /\b(post-mortem|devlog|article|book|published|newsletter|press release)\b/i.test(lower)
          ? 'publishing'
          : /\b(role|hire|hiring|department|team|unit|staff)\b/i.test(lower)
            ? 'organization'
            : /\b(vertical slice|alpha|milestone|sprint|production|project|launches)\b/i.test(lower)
              ? 'project'
              : 'milestone';
    const ts = at(item.day, 12);
    return {
      id: ids.mint('MS', `hist-${idx + 1}`),
      title: item.title,
      at: ts,
      category,
      summary: item.detail,
      ...(item.refs?.[0] ? { entityRef: item.refs[0] } : {}),
      createdAt: ts,
      updatedAt: ts,
    };
  });
  write(path.join('workforce', 'milestones.json'), json({
    schema: 'mcc.workforce-milestones',
    schemaVersion: 1,
    updatedAt: at(0, 12),
    milestones: manualMilestones,
  }));

  if (pkg.employees.length > 1) {
    const backupUnits = pkg.units.map((u) => ({
      id: ids.unit(u.key),
      title: u.title,
      status: 'active',
    }));
    const backupPositions = pkg.positions.map((p) => ({
      id: ids.position(p.key),
      title: p.title,
      unitId: ids.unit(p.unitKey),
      status: 'active',
    }));
    const posUnitByKey = new Map(pkg.positions.map((p) => [p.key, p.unitKey]));
    const backupEmployees = pkg.employees.slice(0, -1).map((e) => {
      const uKey = posUnitByKey.get(e.positionKey);
      return {
        id: ids.employee(e.key),
        name: e.name,
        positionId: ids.position(e.positionKey),
        ...(uKey ? { unitId: ids.unit(uKey) } : {}),
        status: 'active',
      };
    });
    write(path.join('workforce', 'backups', `organization-${pkg.anchorDate}-pre-expansion.json`), json({
      updatedAt: at(-90, 9),
      units: backupUnits,
      positions: backupPositions,
      employees: backupEmployees,
    }));
  }

  write(DEMO_SCENARIOS_FILE, json({ schemaVersion: '1.0.0', packageId: pkg.id, scenarios: pkg.scenarios.map((item) => publicScenario(item, pkg, ids)) }));
  write(DEMO_PACKAGE_FILE, json({ ...demoPackageSummary(pkg), anchorDate: pkg.anchorDate }));
  writeStoreFixtures(pkg, root, { ids, index, at, write });

  const files = [...written, DEMO_FIXTURES_FILE].sort();
  write(DEMO_FIXTURES_FILE, json({
    schemaVersion: '1.0.0',
    packageId: pkg.id,
    packageVersion: pkg.version,
    recordIds: [...demoGeneratedIds(pkg, instance)].sort(),
    files,
  }));
  return { root, libraryId: ids.library, files: files.length, marker };
}

export type PublicScenario = DemoScenario & {
  coordinatorEmployeeId: string;
  affectedRecords: Array<{ key: string; id: string; title: string; entityType: string }>;
};

function publicScenario(scenario: DemoScenario, pkg: DemoPackage, ids: Ids): PublicScenario {
  const index = keyIndex(pkg, ids);
  if (!pkg.employees.some((item) => item.key === scenario.coordinatorKey)) {
    throw new Error(`Demo ${pkg.id}: scenario ${scenario.id} coordinator ${scenario.coordinatorKey} is not an employee.`);
  }
  return {
    ...scenario,
    coordinatorEmployeeId: ids.employee(scenario.coordinatorKey),
    affectedRecords: scenario.affected.map((key) => {
      const hit = index.get(key);
      if (!hit) throw new Error(`Demo ${pkg.id}: scenario ${scenario.id} references unknown key "${key}".`);
      return { key, ...hit };
    }),
  };
}

export function demoRecordId(pkg: DemoPackage, key: string, instance?: string): string | undefined {
  return keyIndex(pkg, idsFor(pkg, instance)).get(key)?.id;
}

function listRelativeFiles(absoluteDir: string, prefix: string): string[] {
  if (!fs.existsSync(absoluteDir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(absoluteDir, { withFileTypes: true })) {
    const absolute = path.join(absoluteDir, entry.name);
    const relative = path.join(prefix, entry.name).replaceAll('\\', '/');
    if (entry.isDirectory()) out.push(...listRelativeFiles(absolute, relative));
    else out.push(relative);
  }
  return out;
}
