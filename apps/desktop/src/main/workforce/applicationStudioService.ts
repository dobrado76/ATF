import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  APPLICATION_TEMPLATES,
  assertPreviewHostAllowed,
  attachApplicationDeliverable,
  createApplicationProject,
  getApplicationProject,
  markApplicationRuntime,
  readApplicationStudioStore,
  resolveApplicationSourceRoot,
  stoppedRuntime,
  updateApplicationSpecification,
  type ApplicationProject,
} from '@mmg/domain/applicationStudio';
import {
  DELIVERABLE_SCHEMA,
  DELIVERABLE_SCHEMA_VERSION,
  type OrganisationalDeliverable,
} from '@mmg/domain';
import { writeAtomic } from '@mmg/domain/wiki';
import { serializeCanonicalJson } from '@mmg/schemas';
import { libraryService } from '../libraryService.js';
import {
  getPreviewSession,
  startPreviewSession,
  stopAllPreviewSessions,
  stopPreviewSession,
} from './applicationPreviewHost.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function ctx(): { root: string; libraryId: string } | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  return { root, libraryId: libraryService.status().libraryId ?? path.basename(root) };
}

function listSourceFiles(sourceRoot: string, limit = 80): string[] {
  const out: string[] = [];
  function walk(dir: string, prefix = ''): void {
    if (out.length >= limit || !fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) {
      if (out.length >= limit) return;
      const full = path.join(dir, name);
      const rel = prefix ? `${prefix}/${name}` : name;
      if (fs.statSync(full).isDirectory()) walk(full, rel);
      else out.push(rel.replace(/\\/g, '/'));
    }
  }
  walk(sourceRoot);
  return out;
}

function writeDeliverable(root: string, row: OrganisationalDeliverable): void {
  const dir = path.join(root, 'workforce', 'deliverables');
  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(path.join(dir, `${row.id}.json`), Buffer.from(serializeCanonicalJson(row), 'utf8'));
}

export const applicationStudioService = {
  capabilities(): Result<{
    previewReady: true;
    agentEditReady: false;
    publicDeployReady: false;
    honesty: string;
    templates: Array<{ id: string; title: string; description: string; applicationClass: string }>;
  }> {
    return {
      ok: true,
      previewReady: true,
      agentEditReady: false,
      publicDeployReady: false,
      honesty:
        'Application Studio M1: trusted templates scaffold real static apps under the library; loopback preview is live. Free-form agent code edits, connectors, and public deploy are not ready — preview is never publication.',
      templates: APPLICATION_TEMPLATES.map((t) => ({
        id: t.id,
        title: t.title,
        description: t.description,
        applicationClass: t.applicationClass,
      })),
    };
  },

  listProjects(limit = 40): Result<{ projects: ApplicationProject[] }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const projects = readApplicationStudioStore(opened.root).projects.slice(0, limit).map((p) => {
      const live = getPreviewSession(p.id);
      if (!live) return p;
      return {
        ...p,
        runtime: {
          ...p.runtime,
          previewState: 'running' as const,
          previewHost: live.host,
          previewPort: live.port,
          previewUrl: live.url,
          logTail: live.logs.slice(-40),
        },
      };
    });
    return { ok: true, projects };
  },

  getProject(projectId: string): Result<{ project: ApplicationProject; files: string[] }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const project = getApplicationProject(readApplicationStudioStore(opened.root), projectId);
    if (!project) return { ok: false, message: `Application project not found: ${projectId}` };
    const live = getPreviewSession(project.id);
    const enriched = live
      ? {
          ...project,
          runtime: {
            ...project.runtime,
            previewState: 'running' as const,
            previewHost: live.host,
            previewPort: live.port,
            previewUrl: live.url,
            logTail: live.logs.slice(-80),
          },
        }
      : project;
    const files = listSourceFiles(resolveApplicationSourceRoot(opened.root, project));
    return { ok: true, project: enriched, files };
  },

  createProject(input: {
    title?: string;
    objective?: string;
    templateId?: string;
    requirementsText?: string;
    relatedWorkSpecificationIds?: string[];
  }): Result<{ project: ApplicationProject }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const created = createApplicationProject(opened.root, {
      libraryId: opened.libraryId,
      title: input.title,
      objective: input.objective,
      templateId: input.templateId,
      requirementsText: input.requirementsText,
      relatedWorkSpecificationIds: input.relatedWorkSpecificationIds,
    });
    if (!created.ok) return created;
    return { ok: true, project: created.project };
  },

  updateSpec(input: {
    projectId: string;
    title?: string;
    objective?: string;
    requirementsText?: string;
    specification?: Record<string, unknown>;
    relatedWorkSpecificationIds?: string[];
  }): Result<{ project: ApplicationProject }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const updated = updateApplicationSpecification(opened.root, input.projectId, {
      title: input.title,
      objective: input.objective,
      requirementsText: input.requirementsText,
      specification: input.specification as Parameters<typeof updateApplicationSpecification>[2]['specification'],
      relatedWorkSpecificationIds: input.relatedWorkSpecificationIds,
    });
    if (!updated.ok) return updated;
    return { ok: true, project: updated.project };
  },

  async startPreview(projectId: string): Promise<Result<{ project: ApplicationProject; previewUrl: string }>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const store = readApplicationStudioStore(opened.root);
    const project = getApplicationProject(store, projectId);
    if (!project) return { ok: false, message: `Application project not found: ${projectId}` };

    const hostCheck = assertPreviewHostAllowed(project, '127.0.0.1');
    if (!hostCheck.ok) return hostCheck;

    const sourceRoot = resolveApplicationSourceRoot(opened.root, project);
    const serveRoot = path.join(sourceRoot, project.previewConfig.entryRelativePath || 'app');
    markApplicationRuntime(opened.root, projectId, {
      ...project.runtime,
      previewState: 'starting',
      lastError: undefined,
    });

    const started = await startPreviewSession({ projectId, serveRoot, host: '127.0.0.1' });
    if (!started.ok) {
      markApplicationRuntime(opened.root, projectId, {
        ...stoppedRuntime(),
        previewState: 'error',
        lastError: started.message,
        logTail: [started.message],
      });
      return started;
    }

    const marked = markApplicationRuntime(
      opened.root,
      projectId,
      {
        previewState: 'running',
        previewHost: started.session.host,
        previewPort: started.session.port,
        previewUrl: started.session.url,
        lastStartedAt: started.session.startedAt,
        buildStatus: 'ok',
        testStatus: project.runtime.testStatus ?? 'idle',
        logTail: started.session.logs.slice(-40),
      },
      'preview',
    );
    if (!marked.ok) return marked;
    return { ok: true, project: marked.project, previewUrl: started.session.url };
  },

  async stopPreview(projectId: string): Promise<Result<{ project: ApplicationProject }>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    await stopPreviewSession(projectId);
    const now = new Date().toISOString();
    const marked = markApplicationRuntime(opened.root, projectId, {
      ...stoppedRuntime(),
      lastStoppedAt: now,
    }, 'development');
    if (!marked.ok) return marked;
    return { ok: true, project: marked.project };
  },

  async stopAll(): Promise<void> {
    await stopAllPreviewSessions();
  },

  prepareDeliverable(projectId: string): Result<{ project: ApplicationProject; deliverableId: string }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = getApplicationProject(readApplicationStudioStore(opened.root), projectId);
    if (!got) return { ok: false, message: `Application project not found: ${projectId}` };

    const sourceRoot = resolveApplicationSourceRoot(opened.root, got);
    const packageDir = path.join(sourceRoot, '.mcc-package');
    fs.mkdirSync(packageDir, { recursive: true });
    const manifest = {
      schema: 'mcc.application-package',
      schemaVersion: 1,
      projectId: got.id,
      title: got.title,
      sourceRelativePath: got.sourceRelativePath,
      preparedAt: new Date().toISOString(),
      note: 'Internal package preparation only — not public deployment.',
    };
    writeAtomic(
      path.join(packageDir, 'manifest.json'),
      Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'),
    );

    const existingId = got.deliverableIds[0];
    const deliverableId = existingId ?? `MMG-ODELIV-${crypto.randomBytes(10).toString('hex')}`;
    const now = new Date().toISOString();
    if (!existingId) {
      const row: OrganisationalDeliverable = {
        schema: DELIVERABLE_SCHEMA,
        schemaVersion: DELIVERABLE_SCHEMA_VERSION,
        id: deliverableId,
        sourceKey: `application:${got.id}`,
        libraryId: opened.libraryId,
        title: got.title,
        description: got.objective,
        type: 'implementation',
        lifecycle: 'ready_for_review',
        verificationStatus: 'partial',
        acceptanceStatus: 'pending',
        objectiveRef: got.objective,
        projectId: got.id,
        components: [
          {
            kind: 'path',
            ref: got.sourceRelativePath,
            title: 'Application source',
          },
        ],
        criteria: got.specification.acceptanceCriteria.map((text, i) => ({
          id: `ac-${i + 1}`,
          text,
          status: 'unverified' as const,
          evidenceRefs: [],
        })),
        currentVersion: 1,
        versions: [
          {
            version: 1,
            at: now,
            reason: 'Prepared from Application Studio package',
            componentRefs: [{ kind: 'path', ref: got.sourceRelativePath, title: 'Application source' }],
            verificationStatus: 'partial',
            acceptanceStatus: 'pending',
          },
        ],
        acceptanceHistory: [],
        createdAt: now,
        updatedAt: now,
      };
      writeDeliverable(opened.root, row);
    }

    const attached = attachApplicationDeliverable(opened.root, projectId, deliverableId, now);
    if (!attached.ok) return attached;
    return { ok: true, project: attached.project, deliverableId };
  },
};
