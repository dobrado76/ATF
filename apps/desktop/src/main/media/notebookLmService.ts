import fs from 'node:fs';
import path from 'node:path';
import {
  NOTEBOOKLM_CAPABILITY_MATRIX,
  NOTEBOOKLM_STUDIO_URL,
  attachImportedAsset,
  buildSourcePackage,
  compileNotebookLmPrompt,
  createProductionPackage,
  describeCapabilityHonesty,
  getPackage,
  listNotebookLmPresets,
  markPackageAwaitingUser,
  pendingUserActions,
  readNotebookLmStore,
  upsertPackage,
  writeNotebookLmStore,
  type NotebookLmAudience,
  type NotebookLmDepth,
  type NotebookLmOutputType,
  type NotebookLmPromptFields,
  type NotebookLmSourceRole,
} from '@mmg/domain/notebookLm';
import { createMediaJob, readCreativeStore, transitionMediaJob, upsertMediaJob, writeCreativeStore } from '@mmg/domain/workforce';
import { newId, sha256, writeAtomic } from '@mmg/domain/wiki';
import { absoluteMediaPath, readMediaManagerStore, upsertMediaAsset, writeMediaManagerStore, type MediaManagerCategory, type UniversalMediaAsset } from '@mmg/domain/mediaManager';
import { libraryService } from '../libraryService.js';
import { shell } from 'electron';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function ctx(): { root: string; libraryId: string } | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  const libraryId = libraryService.status().libraryId ?? path.basename(root);
  return { root, libraryId };
}

function mimeFromExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.mp3': return 'audio/mpeg';
    case '.wav': return 'audio/wav';
    case '.m4a': return 'audio/mp4';
    case '.mp4': return 'video/mp4';
    case '.webm': return 'video/webm';
    case '.png': return 'image/png';
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.webp': return 'image/webp';
    case '.pdf': return 'application/pdf';
    default: return 'application/octet-stream';
  }
}

function categoryFromExt(ext: string): MediaManagerCategory {
  const mime = mimeFromExt(ext);
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('image/')) return 'image';
  return 'other';
}

function outputOperation(outputType: NotebookLmOutputType) {
  if (outputType === 'audio_overview') return 'notebooklm.audio_overview' as const;
  if (outputType === 'video_overview') return 'notebooklm.video_overview' as const;
  if (outputType === 'infographic') return 'notebooklm.infographic' as const;
  return 'notebooklm.package' as const;
}

function parseOutputTypes(value: unknown): NotebookLmOutputType[] {
  if (!Array.isArray(value)) return ['audio_overview'];
  const allowed: NotebookLmOutputType[] = [
    'audio_overview', 'video_overview', 'infographic', 'report', 'slide_deck', 'mind_map', 'study_guide',
  ];
  const picked = value
    .map((item) => String(item))
    .filter((item): item is NotebookLmOutputType => (allowed as string[]).includes(item));
  return picked.length ? picked : ['audio_overview'];
}

function parseSources(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.map((row) => {
    const item = (row ?? {}) as Record<string, unknown>;
    return {
      title: String(item.title ?? 'Source'),
      role: (String(item.role ?? 'authoritative') as NotebookLmSourceRole),
      originKind: (String(item.originKind ?? 'document') as 'document'),
      documentId: typeof item.documentId === 'string' ? item.documentId : undefined,
      relativePath: typeof item.relativePath === 'string' ? item.relativePath : undefined,
      url: typeof item.url === 'string' ? item.url : undefined,
      mimeType: typeof item.mimeType === 'string' ? item.mimeType : undefined,
      contentHash: typeof item.contentHash === 'string' ? item.contentHash : undefined,
      notes: typeof item.notes === 'string' ? item.notes : undefined,
    };
  });
}

export const notebookLmService = {
  capabilities(): Result<{
    matrix: typeof NOTEBOOKLM_CAPABILITY_MATRIX;
    enterpriseApiConfigured: boolean;
    honesty: string;
    studioUrl: string;
  }> {
    const opened = ctx();
    const store = opened ? readNotebookLmStore(opened.root) : undefined;
    const enterpriseApiConfigured = Boolean(store?.enterpriseApiConfigured);
    return {
      ok: true,
      matrix: NOTEBOOKLM_CAPABILITY_MATRIX,
      enterpriseApiConfigured,
      honesty: describeCapabilityHonesty(enterpriseApiConfigured),
      studioUrl: NOTEBOOKLM_STUDIO_URL,
    };
  },

  listPresets(): Result<{ presets: ReturnType<typeof listNotebookLmPresets> }> {
    const opened = ctx();
    const custom = opened ? readNotebookLmStore(opened.root).customPresets : [];
    return { ok: true, presets: listNotebookLmPresets(custom) };
  },

  compilePrompt(input: Record<string, unknown>): Result<{ prompt: string; warnings: string[]; outputTypes: NotebookLmOutputType[] }> {
    const fields: NotebookLmPromptFields = {
      objective: typeof input.objective === 'string' ? input.objective : undefined,
      audience: (typeof input.audience === 'string' ? input.audience : 'educated_non_specialists') as NotebookLmAudience,
      depth: (typeof input.depth === 'string' ? input.depth : 'detailed') as NotebookLmDepth,
      terminologyPolicy: typeof input.terminologyPolicy === 'string' ? input.terminologyPolicy : undefined,
      additionalInstructions: typeof input.additionalInstructions === 'string' ? input.additionalInstructions : undefined,
      audioFormat: typeof input.audioFormat === 'string' ? input.audioFormat : undefined,
      videoFormat: typeof input.videoFormat === 'string' ? input.videoFormat : undefined,
      visualStyle: typeof input.visualStyle === 'string' ? input.visualStyle : undefined,
      infographicOrientation: typeof input.infographicOrientation === 'string'
        ? input.infographicOrientation as NotebookLmPromptFields['infographicOrientation']
        : undefined,
      language: typeof input.language === 'string' ? input.language : undefined,
    };
    const compiled = compileNotebookLmPrompt({
      fields,
      outputTypes: parseOutputTypes(input.outputTypes),
      presetId: typeof input.presetId === 'string' ? input.presetId : undefined,
      editorialBrief: typeof input.editorialBrief === 'string' ? input.editorialBrief : undefined,
      brandNotes: typeof input.brandNotes === 'string' ? input.brandNotes : undefined,
    });
    return { ok: true, prompt: compiled.prompt, warnings: compiled.warnings, outputTypes: compiled.outputTypes };
  },

  preparePackage(input: Record<string, unknown> & { requestingEmployeeId?: string; requestingHuman?: boolean }): Result<{
    package: ReturnType<typeof createProductionPackage>['package'];
    warnings: string[];
    pendingActions: ReturnType<typeof pendingUserActions>;
  }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readNotebookLmStore(opened.root, now);
    const sources = buildSourcePackage({
      title: String(input.sourcePackageTitle ?? input.title ?? 'NotebookLM sources'),
      sources: parseSources(input.sources),
      now,
    });
    if (!sources.sources.length) {
      return { ok: false, message: 'Select at least one source document or attachment.' };
    }
    const fields: NotebookLmPromptFields = {
      objective: typeof input.objective === 'string' ? input.objective : undefined,
      audience: (typeof input.audience === 'string' ? input.audience : 'educated_non_specialists') as NotebookLmAudience,
      depth: (typeof input.depth === 'string' ? input.depth : 'detailed') as NotebookLmDepth,
      terminologyPolicy: typeof input.terminologyPolicy === 'string' ? input.terminologyPolicy : undefined,
      additionalInstructions: typeof input.additionalInstructions === 'string' ? input.additionalInstructions : undefined,
      audioFormat: typeof input.audioFormat === 'string' ? input.audioFormat : 'Deep Dive',
      videoFormat: typeof input.videoFormat === 'string' ? input.videoFormat : 'Explainer',
      visualStyle: typeof input.visualStyle === 'string' ? input.visualStyle : undefined,
      infographicOrientation: (typeof input.infographicOrientation === 'string'
        ? input.infographicOrientation
        : 'landscape') as NotebookLmPromptFields['infographicOrientation'],
      language: typeof input.language === 'string' ? input.language : 'en',
    };
    const { package: pkg, warnings } = createProductionPackage({
      title: String(input.title ?? 'Research-to-Media Package'),
      libraryId: opened.libraryId,
      sourcePackage: sources,
      promptFields: fields,
      outputTypes: parseOutputTypes(input.outputTypes),
      presetId: typeof input.presetId === 'string' ? input.presetId : 'research-to-media-package',
      enterpriseApiConfigured: store.enterpriseApiConfigured,
      projectId: typeof input.projectId === 'string' ? input.projectId : undefined,
      notebookTitle: typeof input.notebookTitle === 'string' ? input.notebookTitle : undefined,
      requestingEmployeeId: input.requestingEmployeeId,
      requestingHuman: input.requestingHuman ?? !input.requestingEmployeeId,
      brandNotes: typeof input.brandNotes === 'string' ? input.brandNotes : undefined,
      editorialBrief: typeof input.editorialBrief === 'string' ? input.editorialBrief : undefined,
      now,
    });

    let creative = readCreativeStore(opened.root, now);
    for (const child of pkg.childJobs) {
      let job = createMediaJob({
        operation: outputOperation(child.outputType),
        prompt: child.effectivePrompt,
        providerPreference: 'notebooklm',
        requestingEmployeeId: pkg.requestingEmployeeId,
        requestingHuman: pkg.requestingHuman,
        privacy: 'cloud_ok',
        providerParams: {
          notebookLmPackageId: pkg.id,
          notebookLmChildJobId: child.id,
          outputType: child.outputType,
          executionMode: child.executionMode,
        },
        now,
      });
      job = transitionMediaJob(job, 'validated', {}, now);
      creative = upsertMediaJob(creative, job, now);
      child.mediaJobId = job.id;
    }
    writeCreativeStore(opened.root, creative);
    store = upsertPackage(store, pkg, now);
    writeNotebookLmStore(opened.root, store);
    return {
      ok: true,
      package: pkg,
      warnings,
      pendingActions: pendingUserActions(pkg),
    };
  },

  listPackages(limit = 40): Result<{ packages: ReturnType<typeof readNotebookLmStore>['packages'] }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const packages = readNotebookLmStore(opened.root).packages.slice(0, limit);
    return { ok: true, packages };
  },

  getPackage(packageId: string): Result<{ package: NonNullable<ReturnType<typeof getPackage>>; pendingActions: ReturnType<typeof pendingUserActions> }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const pkg = getPackage(readNotebookLmStore(opened.root), packageId);
    if (!pkg) return { ok: false, message: `Package not found: ${packageId}` };
    return { ok: true, package: pkg, pendingActions: pendingUserActions(pkg) };
  },

  prepareHandoff(packageId: string, options?: { openBrowser?: boolean }): Result<{
    package: NonNullable<ReturnType<typeof getPackage>>;
    studioUrl: string;
    composedPrompt: string;
    pendingActions: ReturnType<typeof pendingUserActions>;
    honesty: string;
  }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readNotebookLmStore(opened.root, now);
    const existing = getPackage(store, packageId);
    if (!existing) return { ok: false, message: `Package not found: ${packageId}` };
    const pkg = markPackageAwaitingUser(existing, now);
    store = upsertPackage(store, pkg, now);
    writeNotebookLmStore(opened.root, store);

    let creative = readCreativeStore(opened.root, now);
    for (const child of pkg.childJobs) {
      if (!child.mediaJobId) continue;
      const job = creative.jobs.find((item) => item.id === child.mediaJobId);
      if (!job) continue;
      creative = upsertMediaJob(creative, transitionMediaJob(job, child.executionMode === 'api' ? 'running' : 'queued', {
        warnings: child.userActionRequired ? [child.userActionRequired] : job.warnings,
      }, now), now);
    }
    writeCreativeStore(opened.root, creative);

    if (options?.openBrowser !== false) {
      void shell.openExternal(NOTEBOOKLM_STUDIO_URL);
    }

    return {
      ok: true,
      package: pkg,
      studioUrl: NOTEBOOKLM_STUDIO_URL,
      composedPrompt: pkg.composedPrompt,
      pendingActions: pendingUserActions(pkg),
      honesty: 'Opening NotebookLM does not complete the job. Import generated files to finish each child output.',
    };
  },

  async importOutput(input: {
    packageId: string;
    childJobId?: string;
    outputType?: string;
    absolutePath?: string;
    relativePath?: string;
    requestingEmployeeId?: string;
  }): Promise<Result<{ package: NonNullable<ReturnType<typeof getPackage>>; asset: UniversalMediaAsset }>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readNotebookLmStore(opened.root, now);
    const existing = getPackage(store, input.packageId);
    if (!existing) return { ok: false, message: `Package not found: ${input.packageId}` };

    let absolute = input.absolutePath;
    if (!absolute && input.relativePath) {
      absolute = absoluteMediaPath(opened.root, input.relativePath);
    }
    if (!absolute || !fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
      return { ok: false, message: 'Import needs a readable absolutePath or library relativePath.' };
    }

    const bytes = fs.readFileSync(absolute);
    const hash = sha256(bytes);
    const ext = path.extname(absolute).toLowerCase() || '.bin';
    const id = newId('MMA');
    const fileName = `${id}${ext}`;
    const relative = `media/imports/notebooklm/${fileName}`;
    const target = absoluteMediaPath(opened.root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    writeAtomic(target, bytes);
    const mime = mimeFromExt(ext);
    const category = categoryFromExt(ext);
    const outputType = (input.outputType
      ?? existing.childJobs.find((j) => j.id === input.childJobId)?.outputType
      ?? 'audio_overview') as NotebookLmOutputType;

    const asset: UniversalMediaAsset = {
      id,
      libraryId: opened.libraryId,
      category,
      origin: 'generated',
      title: `${existing.title} — ${outputType.replace(/_/g, ' ')}`,
      description: `Imported NotebookLM output for package ${existing.id}`,
      originalFilename: path.basename(absolute),
      relativePath: relative,
      mimeType: mime,
      byteSize: bytes.byteLength,
      contentHash: hash,
      createdAt: now,
      updatedAt: now,
      importedAt: now,
      tags: ['notebooklm', outputType],
      collectionIds: [],
      relations: [],
      usages: [],
      sourceSystem: 'media_manager',
      sourceRecordId: existing.id,
      generatorTool: 'notebooklm',
      modelOrWorkflow: outputType,
      prompt: existing.composedPrompt,
      generationParams: {
        notebookLmPackageId: existing.id,
        childJobId: input.childJobId,
        sourceManifest: existing.sourcePackage.sources.map((s) => ({
          id: s.id,
          title: s.title,
          role: s.role,
          documentId: s.documentId,
          contentHash: s.contentHash,
        })),
        executionMode: existing.executionMode,
      },
      mediaJobId: existing.childJobs.find((j) => j.id === input.childJobId || j.outputType === outputType)?.mediaJobId,
      requestingEmployeeId: input.requestingEmployeeId ?? existing.requestingEmployeeId,
      rightsKind: 'generated',
      approvalState: 'draft',
      publicationState: 'internal',
    };

    let mediaStore = readMediaManagerStore(opened.root, opened.libraryId, now);
    mediaStore = upsertMediaAsset(mediaStore, asset, now);
    writeMediaManagerStore(opened.root, mediaStore);

    const pkg = attachImportedAsset(existing, {
      childJobId: input.childJobId,
      outputType: input.childJobId ? undefined : outputType,
      assetId: asset.id,
      now,
    });
    store = upsertPackage(store, pkg, now);
    writeNotebookLmStore(opened.root, store);

    const child = pkg.childJobs.find((j) => j.resultAssetIds.includes(asset.id));
    if (child?.mediaJobId) {
      let creative = readCreativeStore(opened.root, now);
      const job = creative.jobs.find((item) => item.id === child.mediaJobId);
      if (job) {
        creative = upsertMediaJob(creative, transitionMediaJob(job, 'completed', {
          outputAssetIds: [...job.outputAssetIds, asset.id],
          providerId: 'notebooklm',
        }, now), now);
        writeCreativeStore(opened.root, creative);
      }
    }

    return { ok: true, package: pkg, asset };
  },

  setEnterpriseConfigured(enabled: boolean): Result<{ enterpriseApiConfigured: boolean }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const store = {
      ...readNotebookLmStore(opened.root, now),
      enterpriseApiConfigured: Boolean(enabled),
      updatedAt: now,
    };
    writeNotebookLmStore(opened.root, store);
    return { ok: true, enterpriseApiConfigured: store.enterpriseApiConfigured };
  },
};
