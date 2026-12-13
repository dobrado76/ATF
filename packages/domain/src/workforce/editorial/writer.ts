import { versionHash } from '../reviewBoard/index.js';
import type { ChiefEditorBrief, EditorialDraftVersion } from './types.js';

export type WriterReviserInput = {
  title: string;
  currentText: string;
  sourceVersionHash: string;
  brief: ChiefEditorBrief;
};

export type WriterReviserOutput = {
  revisedText: string;
  revisionSummary: string;
  addressedDirectives: string[];
};

/**
 * Pluggable Writer adapter. Production wires a model or human-assisted writer;
 * deterministic tests pass a stub reviser with no paid inference.
 */
export type WriterReviser = (input: WriterReviserInput) => Promise<WriterReviserOutput> | WriterReviserOutput;

export type ApplyRevisionResult =
  | {
    ok: true;
    version: EditorialDraftVersion;
    addressedDirectives: string[];
    revisionSummary: string;
  }
  | {
    ok: false;
    code: 'version_mismatch' | 'empty_revision' | 'unchanged_revision' | 'no_revision_requested';
    message: string;
  };

/**
 * Writer step: revises the exact pinned draft against the Chief Editor's brief.
 * Refuses to edit if the draft hash no longer matches the brief's `sourceVersionHash`.
 */
export async function applyRevisionBrief(input: {
  title: string;
  currentVersion: EditorialDraftVersion;
  brief: ChiefEditorBrief;
  writerEmployeeId?: string;
  reviser: WriterReviser;
  now: string;
}): Promise<ApplyRevisionResult> {
  if (input.brief.decision !== 'revise') {
    return {
      ok: false,
      code: 'no_revision_requested',
      message: 'Chief Editor marked this version ready for owner review; no Writer revision requested.',
    };
  }
  if (input.currentVersion.versionHash !== input.brief.sourceVersionHash) {
    return {
      ok: false,
      code: 'version_mismatch',
      message: `Draft version mismatch: brief targets ${input.brief.sourceVersionHash.slice(0, 12)}, but current draft is ${input.currentVersion.versionHash.slice(0, 12)}.`,
    };
  }

  const out = await input.reviser({
    title: input.title,
    currentText: input.currentVersion.text,
    sourceVersionHash: input.currentVersion.versionHash,
    brief: input.brief,
  });

  const revisedText = out.revisedText.replace(/\r\n/g, '\n').trim();
  if (!revisedText) {
    return { ok: false, code: 'empty_revision', message: 'Writer returned an empty revision.' };
  }

  const nextHash = versionHash(revisedText);
  if (nextHash === input.currentVersion.versionHash) {
    return {
      ok: false,
      code: 'unchanged_revision',
      message: 'Writer revision did not change the draft; refusing to loop on an unchanged version.',
    };
  }
  const version: EditorialDraftVersion = {
    round: input.brief.round,
    versionHash: nextHash,
    text: revisedText,
    authoredBy: input.writerEmployeeId ?? 'editorial-writer',
    createdAt: input.now,
    revisionSummary: out.revisionSummary.trim() || `Revised against Chief Editor brief ${input.brief.id}.`,
    basedOnBriefId: input.brief.id,
  };

  return {
    ok: true,
    version,
    addressedDirectives: out.addressedDirectives,
    revisionSummary: version.revisionSummary!,
  };
}
