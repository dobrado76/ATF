import path from 'node:path';
import {
  applicationsRoot,
  getApplicationProject,
  readApplicationStudioStore,
  resolveApplicationSourceRoot,
  upsertApplicationProject,
  writeApplicationStudioStore,
} from './records.js';
import {
  APPLICATION_TEMPLATES,
  applicationTemplateById,
  buildScaffoldFiles,
  writeScaffoldToDisk,
} from './scaffolds.js';
import {
  emptyApplicationSpec,
  newApplicationId,
  stoppedRuntime,
  type ApplicationProject,
  type ApplicationSpec,
  type ApplicationTemplateId,
} from './types.js';

export type CreateApplicationProjectInput = {
  libraryId: string;
  title?: string;
  objective?: string;
  templateId?: ApplicationTemplateId | string;
  requirementsText?: string;
  specification?: Partial<ApplicationSpec>;
  relatedWorkSpecificationIds?: string[];
  now?: string;
};

export function createApplicationProject(
  libraryRoot: string,
  input: CreateApplicationProjectInput,
): { ok: true; project: ApplicationProject } | { ok: false; message: string } {
  const template = applicationTemplateById(input.templateId ?? 'interactive-dashboard')
    ?? APPLICATION_TEMPLATES[0]!;
  const now = input.now ?? new Date().toISOString();
  const id = newApplicationId('APP');
  const title = (input.title?.trim() || template.title).slice(0, 160);
  const objective = (input.objective?.trim() || template.defaultObjective).slice(0, 500);
  const sourceRelativePath = path.join('applications', id).replace(/\\/g, '/');
  const sourceRoot = path.join(applicationsRoot(libraryRoot), id);

  const files = buildScaffoldFiles(template.id, title);
  writeScaffoldToDisk(sourceRoot, files);

  const hasData = files.some((f) => f.relativePath.startsWith('data/'));
  const spec = {
    ...emptyApplicationSpec(objective),
    ...input.specification,
    businessObjective: input.specification?.businessObjective ?? objective,
    functionalRequirements:
      input.specification?.functionalRequirements?.length
        ? input.specification.functionalRequirements
        : [`Use ${template.title} interactions`, ...template.description.split('. ').filter(Boolean)],
  };

  const project: ApplicationProject = {
    id,
    libraryId: input.libraryId,
    title,
    objective,
    applicationClass: template.applicationClass,
    templateId: template.id,
    sourceRelativePath,
    stack: {
      runtime: 'static-web',
      language: 'html-js',
      bundler: 'none',
      uiFramework: 'vanilla',
      charting: 'canvas',
    },
    specification: spec,
    requirementsText: input.requirementsText?.trim() || objective,
    dependencies: [],
    dataBindings: hasData
      ? [
          {
            id: newApplicationId('ADAT'),
            kind: 'bundled-json',
            label: 'Bundled dataset',
            relativePath: 'data/dataset.json',
          },
        ]
      : [],
    runtimeConfig: {},
    environmentVariables: {},
    buildCommand: undefined,
    testCommand: undefined,
    previewConfig: {
      entryRelativePath: 'app',
      allowedHosts: ['127.0.0.1', 'localhost'],
    },
    versionHistory: [
      {
        id: newApplicationId('AREV'),
        label: 'v1',
        createdAt: now,
        summary: `Scaffolded from template ${template.id}`,
      },
    ],
    relatedWorkSpecificationIds: input.relatedWorkSpecificationIds ?? [],
    verificationEvidenceIds: [],
    deploymentState: 'development',
    deliverableIds: [],
    runtime: stoppedRuntime(),
    version: 1,
    createdAt: now,
    updatedAt: now,
  };

  let store = readApplicationStudioStore(libraryRoot, now);
  store = upsertApplicationProject(store, project, now);
  writeApplicationStudioStore(libraryRoot, store);
  return { ok: true, project };
}

export function updateApplicationSpecification(
  libraryRoot: string,
  projectId: string,
  patch: {
    title?: string;
    objective?: string;
    requirementsText?: string;
    specification?: Partial<ApplicationSpec>;
    relatedWorkSpecificationIds?: string[];
  },
  now = new Date().toISOString(),
): { ok: true; project: ApplicationProject } | { ok: false; message: string } {
  const store = readApplicationStudioStore(libraryRoot, now);
  const existing = getApplicationProject(store, projectId);
  if (!existing) return { ok: false, message: `Application project not found: ${projectId}` };

  const next: ApplicationProject = {
    ...existing,
    title: patch.title?.trim() || existing.title,
    objective: patch.objective?.trim() || existing.objective,
    requirementsText: patch.requirementsText?.trim() || existing.requirementsText,
    specification: patch.specification
      ? { ...existing.specification, ...patch.specification }
      : existing.specification,
    relatedWorkSpecificationIds: patch.relatedWorkSpecificationIds ?? existing.relatedWorkSpecificationIds,
    version: existing.version + 1,
    updatedAt: now,
    versionHistory: [
      {
        id: newApplicationId('AREV'),
        label: `v${existing.version + 1}`,
        createdAt: now,
        summary: 'Updated application specification',
      },
      ...existing.versionHistory,
    ],
  };

  writeApplicationStudioStore(libraryRoot, upsertApplicationProject(store, next, now));
  return { ok: true, project: next };
}

export function markApplicationRuntime(
  libraryRoot: string,
  projectId: string,
  runtime: ApplicationProject['runtime'],
  deploymentState?: ApplicationProject['deploymentState'],
  now = new Date().toISOString(),
): { ok: true; project: ApplicationProject } | { ok: false; message: string } {
  const store = readApplicationStudioStore(libraryRoot, now);
  const existing = getApplicationProject(store, projectId);
  if (!existing) return { ok: false, message: `Application project not found: ${projectId}` };
  const next: ApplicationProject = {
    ...existing,
    runtime,
    deploymentState: deploymentState ?? existing.deploymentState,
    updatedAt: now,
  };
  writeApplicationStudioStore(libraryRoot, upsertApplicationProject(store, next, now));
  return { ok: true, project: next };
}

export function attachApplicationDeliverable(
  libraryRoot: string,
  projectId: string,
  deliverableId: string,
  now = new Date().toISOString(),
): { ok: true; project: ApplicationProject } | { ok: false; message: string } {
  const store = readApplicationStudioStore(libraryRoot, now);
  const existing = getApplicationProject(store, projectId);
  if (!existing) return { ok: false, message: `Application project not found: ${projectId}` };
  if (existing.deliverableIds.includes(deliverableId)) return { ok: true, project: existing };
  const next: ApplicationProject = {
    ...existing,
    deliverableIds: [...existing.deliverableIds, deliverableId],
    updatedAt: now,
    version: existing.version + 1,
  };
  writeApplicationStudioStore(libraryRoot, upsertApplicationProject(store, next, now));
  return { ok: true, project: next };
}

export function assertPreviewHostAllowed(
  project: ApplicationProject,
  host: string,
): { ok: true } | { ok: false; message: string } {
  const allowed = project.previewConfig.allowedHosts.length
    ? project.previewConfig.allowedHosts
    : ['127.0.0.1', 'localhost'];
  if (!allowed.includes(host)) {
    return { ok: false, message: `Preview host not allowed: ${host}. Loopback only.` };
  }
  if (host !== '127.0.0.1' && host !== 'localhost') {
    return { ok: false, message: `Non-loopback preview refused: ${host}` };
  }
  return { ok: true };
}

export { resolveApplicationSourceRoot, APPLICATION_TEMPLATES, applicationTemplateById };
