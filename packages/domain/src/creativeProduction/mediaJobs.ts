import type { MediaOperation } from './operations.js';
import { newCreativeId, type MediaAssetRef } from './types.js';

export type MediaJobStatus =
  | 'created'
  | 'validated'
  | 'queued'
  | 'running'
  | 'processing'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type MediaJobPrivacy = 'library' | 'restricted' | 'cloud_ok' | 'local_only';

export type MediaJob = {
  id: string;
  operation: MediaOperation;
  status: MediaJobStatus;
  requestingEmployeeId?: string;
  requestingHuman?: boolean;
  workSpecId?: string;
  mediaProjectId?: string;
  prompt?: string;
  inputAssetIds?: string[];
  outputAssetIds: string[];
  desiredFormat?: string;
  size?: string;
  quality?: string;
  providerPreference?: 'auto' | 'openai' | 'comfyui' | 'local' | 'ffmpeg' | 'notebooklm';
  modelPreference?: string;
  /** Actual provider/model used. */
  providerId?: string;
  modelId?: string;
  privacy: MediaJobPrivacy;
  costCeilingUsd?: number;
  estimatedCostUsd?: number;
  actualCostUsd?: number;
  usage?: Record<string, number | string>;
  error?: string;
  warnings?: string[];
  providerParams?: Record<string, unknown>;
  fingerprint: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
};

export function mediaJobFingerprint(input: {
  operation: MediaOperation;
  prompt?: string;
  size?: string;
  modelPreference?: string;
  inputAssetIds?: string[];
}): string {
  const raw = [
    input.operation,
    input.prompt?.trim() ?? '',
    input.size ?? '',
    input.modelPreference ?? '',
    ...(input.inputAssetIds ?? []),
  ].join('|');
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `mj_${(hash >>> 0).toString(16)}`;
}

export function createMediaJob(input: {
  operation: MediaOperation;
  prompt?: string;
  size?: string;
  quality?: string;
  desiredFormat?: string;
  requestingEmployeeId?: string;
  requestingHuman?: boolean;
  workSpecId?: string;
  mediaProjectId?: string;
  providerPreference?: MediaJob['providerPreference'];
  modelPreference?: string;
  privacy?: MediaJobPrivacy;
  costCeilingUsd?: number;
  inputAssetIds?: string[];
  providerParams?: Record<string, unknown>;
  now?: string;
}): MediaJob {
  const now = input.now ?? new Date().toISOString();
  return {
    id: newCreativeId('MJOB'),
    operation: input.operation,
    status: 'created',
    requestingEmployeeId: input.requestingEmployeeId,
    requestingHuman: input.requestingHuman,
    workSpecId: input.workSpecId,
    mediaProjectId: input.mediaProjectId,
    prompt: input.prompt?.trim(),
    inputAssetIds: input.inputAssetIds,
    outputAssetIds: [],
    desiredFormat: input.desiredFormat,
    size: input.size,
    quality: input.quality,
    providerPreference: input.providerPreference ?? 'auto',
    modelPreference: input.modelPreference,
    privacy: input.privacy ?? 'library',
    costCeilingUsd: input.costCeilingUsd,
    providerParams: input.providerParams,
    fingerprint: mediaJobFingerprint({
      operation: input.operation,
      prompt: input.prompt,
      size: input.size,
      modelPreference: input.modelPreference,
      inputAssetIds: input.inputAssetIds,
    }),
    createdAt: now,
    updatedAt: now,
  };
}

export function transitionMediaJob(
  job: MediaJob,
  status: MediaJobStatus,
  patch: Partial<MediaJob> = {},
  now = new Date().toISOString(),
): MediaJob {
  return {
    ...job,
    ...patch,
    status,
    updatedAt: now,
    completedAt: status === 'completed' || status === 'failed' || status === 'cancelled' ? now : job.completedAt,
  };
}

export function findOpenDuplicate(
  jobs: readonly MediaJob[],
  fingerprint: string,
): MediaJob | undefined {
  return jobs.find((job) =>
    job.fingerprint === fingerprint
    && (job.status === 'queued' || job.status === 'running' || job.status === 'processing' || job.status === 'verifying' || job.status === 'completed'));
}

export type MediaJobResult = {
  jobId: string;
  status: MediaJobStatus;
  assets: MediaAssetRef[];
  providerId?: string;
  modelId?: string;
  durationMs?: number;
  costUsd?: number;
  error?: string;
  warnings?: string[];
};
