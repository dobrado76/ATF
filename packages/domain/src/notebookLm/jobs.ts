import { executionModeForOutput } from './capabilityMatrix.js';
import { compileNotebookLmPrompt } from './promptCompiler.js';
import { detectRoleConflicts } from './sourcePackage.js';
import {
  newNotebookLmId,
  type NotebookLmChildJob,
  type NotebookLmExecutionMode,
  type NotebookLmJobStatus,
  type NotebookLmOutputType,
  type NotebookLmProductionPackage,
  type NotebookLmPromptFields,
  type NotebookLmSourcePackage,
} from './types.js';

export function createChildJob(input: {
  outputType: NotebookLmOutputType;
  executionMode: NotebookLmExecutionMode;
  effectivePrompt: string;
  presetId?: string;
  now?: string;
}): NotebookLmChildJob {
  const now = input.now ?? new Date().toISOString();
  const userActionRequired =
    input.executionMode === 'api'
      ? undefined
      : `Complete ${input.outputType.replace(/_/g, ' ')} in NotebookLM Studio, then import the file into MCC.`;
  return {
    id: newNotebookLmId('NLJOB'),
    outputType: input.outputType,
    status: 'ready',
    executionMode: input.executionMode,
    presetId: input.presetId,
    effectivePrompt: input.effectivePrompt,
    userActionRequired,
    resultAssetIds: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function createProductionPackage(input: {
  title: string;
  libraryId: string;
  sourcePackage: NotebookLmSourcePackage;
  promptFields: NotebookLmPromptFields;
  outputTypes: NotebookLmOutputType[];
  presetId?: string;
  enterpriseApiConfigured?: boolean;
  projectId?: string;
  notebookTitle?: string;
  requestingEmployeeId?: string;
  requestingHuman?: boolean;
  brandNotes?: string;
  editorialBrief?: string;
  now?: string;
}): { package: NotebookLmProductionPackage; warnings: string[] } {
  const now = input.now ?? new Date().toISOString();
  const enterprise = Boolean(input.enterpriseApiConfigured);
  const compiled = compileNotebookLmPrompt({
    fields: input.promptFields,
    outputTypes: input.outputTypes,
    sourcePackage: input.sourcePackage,
    presetId: input.presetId,
    brandNotes: input.brandNotes,
    editorialBrief: input.editorialBrief,
  });
  const warnings = [...compiled.warnings, ...detectRoleConflicts(input.sourcePackage)];

  const childJobs = compiled.outputTypes.map((outputType) => {
    const mode = executionModeForOutput(outputType, enterprise);
    return createChildJob({
      outputType,
      executionMode: mode,
      effectivePrompt: compiled.prompt,
      presetId: compiled.presetId ?? input.presetId,
      now,
    });
  });

  const packageMode: NotebookLmExecutionMode = childJobs.every((j) => j.executionMode === 'api')
    ? 'api'
    : childJobs.some((j) => j.executionMode === 'manual_assisted')
      ? 'manual_assisted'
      : 'unsupported';

  const pkg: NotebookLmProductionPackage = {
    id: newNotebookLmId('NLPKG'),
    title: input.title.trim() || 'NotebookLM production package',
    libraryId: input.libraryId,
    projectId: input.projectId,
    notebookTitle: input.notebookTitle,
    sourcePackage: input.sourcePackage,
    promptFields: input.promptFields,
    presetId: compiled.presetId ?? input.presetId,
    composedPrompt: compiled.prompt,
    childJobs,
    status: 'ready',
    executionMode: packageMode,
    requestingEmployeeId: input.requestingEmployeeId,
    requestingHuman: input.requestingHuman,
    createdAt: now,
    updatedAt: now,
  };

  return { package: pkg, warnings };
}

export function markPackageAwaitingUser(
  pkg: NotebookLmProductionPackage,
  now = new Date().toISOString(),
): NotebookLmProductionPackage {
  return {
    ...pkg,
    status: 'awaiting_user_action',
    updatedAt: now,
    childJobs: pkg.childJobs.map((job) => {
      if (job.status === 'completed' || job.status === 'imported' || job.status === 'cancelled' || job.status === 'failed') {
        return job;
      }
      if (job.executionMode === 'api') {
        return { ...job, status: 'submitted', updatedAt: now };
      }
      return {
        ...job,
        status: 'awaiting_user_action',
        userActionRequired: job.userActionRequired
          ?? `Complete ${job.outputType.replace(/_/g, ' ')} in NotebookLM, then import.`,
        updatedAt: now,
      };
    }),
  };
}

export function attachImportedAsset(
  pkg: NotebookLmProductionPackage,
  input: { childJobId?: string; outputType?: NotebookLmOutputType; assetId: string; now?: string },
): NotebookLmProductionPackage {
  const now = input.now ?? new Date().toISOString();
  const childJobs = pkg.childJobs.map((job) => {
    const match = input.childJobId
      ? job.id === input.childJobId
      : input.outputType
        ? job.outputType === input.outputType && job.status !== 'completed' && job.status !== 'imported'
        : false;
    if (!match) return job;
    return {
      ...job,
      status: 'imported' as NotebookLmJobStatus,
      resultAssetIds: [...new Set([...job.resultAssetIds, input.assetId])],
      updatedAt: now,
      completedAt: now,
    };
  });

  const allDone = childJobs.every((job) =>
    job.status === 'imported' || job.status === 'completed' || job.status === 'cancelled');
  const anyFailed = childJobs.some((job) => job.status === 'failed');

  return {
    ...pkg,
    childJobs,
    status: allDone ? (anyFailed ? 'failed' : 'completed') : 'awaiting_user_action',
    updatedAt: now,
  };
}

export function pendingUserActions(pkg: NotebookLmProductionPackage): Array<{ jobId: string; outputType: NotebookLmOutputType; action: string }> {
  return pkg.childJobs
    .filter((job) => job.status === 'awaiting_user_action' || job.status === 'ready_for_import' || job.status === 'ready')
    .filter((job) => job.executionMode !== 'api' || Boolean(job.userActionRequired))
    .map((job) => ({
      jobId: job.id,
      outputType: job.outputType,
      action: job.userActionRequired ?? 'Complete generation in NotebookLM and import the result.',
    }));
}

export const NOTEBOOKLM_STUDIO_URL = 'https://notebooklm.google.com/';
