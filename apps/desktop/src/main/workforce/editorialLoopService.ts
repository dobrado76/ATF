import { generateEntityId, type EntityPrefix } from '@mmg/schemas';
import {
  CHIEF_EDITOR_ROLE,
  DEFAULT_MAX_REVISION_ROUNDS,
  EDITORIAL_CHIEF_EDITOR_SERVICE_KIND,
  EDITORIAL_HANDOFF_SERVICE_KIND,
  EDITORIAL_REVIEW_SERVICE_KIND,
  EDITORIAL_WRITER_SERVICE_KIND,
  WRITER_ROLE,
  buildEditorialWorkSpec,
  createEditorialCycle,
  readEditorialStore,
  resolveEditorialStaff,
  runEditorialServiceStep,
  upsertEditorialCycle,
  writeEditorialStore,
  type EditorialCycle,
  type EditorialMarketingLink,
  type EditorialStepDeps,
  type WriterReviser,
} from '@mmg/domain/editorial';
import { ANALYST_ROLE, type ReviewContentType } from '@mmg/domain/reviewBoard';
import type { WorkforceSnapshot } from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { reviewBoardService } from './reviewBoardService.js';
import { registerWorkServiceStep } from './workEngineHooks.js';
import { workEngineService } from './workEngineService.js';
import { workforceService } from './workforceService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string; code?: string };

const newId = (prefix: string) => generateEntityId(prefix as EntityPrefix);
const now = () => new Date().toISOString();

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function snapshot(): WorkforceSnapshot | undefined {
  const result = workforceService.snapshot();
  if (!result.ok) return undefined;
  return (result.desk as unknown as { snapshot: WorkforceSnapshot }).snapshot;
}

function activeEmployeeByRole(role: string, snap = snapshot()) {
  if (!snap) return undefined;
  const positions = new Set(snap.positions.filter((p) => p.templateKey === role).map((p) => p.id));
  return snap.employees.find((e) => e.positionId && positions.has(e.positionId) && e.status === 'active');
}

let testReviserOverride: WriterReviser | undefined;

/** Deterministic test hook for stubbing Writer revisions without paid inference. */
export function setEditorialLoopTestReviser(reviser: WriterReviser | undefined): void {
  testReviserOverride = reviser;
}

function stepDeps(libraryRoot: string): EditorialStepDeps {
  return {
    libraryRoot,
    now,
    newId,
    runReviewBoard: async ({ cycle, text, baselineReviewId }) => {
      const submitted = await reviewBoardService.submit(
        {
          title: cycle.title,
          text,
          contentType: cycle.contentType,
          intendedAudience: cycle.intendedAudience,
          objective: cycle.objective,
          ...(cycle.maxBudgetUsd !== undefined ? { maxBudgetUsd: cycle.maxBudgetUsd } : {}),
          ...(cycle.allowExternalProviders ? { allowExternalProviders: true } : {}),
          ...(baselineReviewId ? { baselineReviewId } : {}),
          start: false,
        },
        { kind: 'human', id: 'library-owner' },
      );
      if (!submitted.ok) {
        return { ok: false, ...(submitted.code ? { code: submitted.code } : {}), message: submitted.message };
      }
      await workEngineService.advance(submitted.workSpecId);
      const fetched = reviewBoardService.get(submitted.review.id);
      if (!fetched.ok) {
        return { ok: false, ...(fetched.code ? { code: fetched.code } : {}), message: fetched.message };
      }
      return { ok: true, review: fetched.review };
    },
    getReview: (reviewId) => {
      const found = reviewBoardService.get(reviewId);
      return found.ok ? found.review : undefined;
    },
    ...(testReviserOverride ? { reviser: testReviserOverride } : {}),
  };
}

for (const kind of [
  EDITORIAL_REVIEW_SERVICE_KIND,
  EDITORIAL_CHIEF_EDITOR_SERVICE_KIND,
  EDITORIAL_WRITER_SERVICE_KIND,
  EDITORIAL_HANDOFF_SERVICE_KIND,
]) {
  registerWorkServiceStep(kind, async (spec, step) => {
    const libraryRoot = openRoot();
    if (!libraryRoot) return { state: 'blocked', error: 'Open a library first.' };
    return runEditorialServiceStep(stepDeps(libraryRoot), spec, step);
  });
}

export type StartEditorialCycleInput = {
  title: string;
  text: string;
  contentType: ReviewContentType;
  intendedAudience?: string;
  objective?: string;
  maxRevisionRounds?: number;
  runReviewBoard?: boolean;
  maxBudgetUsd?: number;
  allowExternalProviders?: boolean;
  marketingLink?: EditorialMarketingLink;
  requesterId?: string;
  requireChiefEditor?: boolean;
  start?: boolean;
};

export const editorialLoopService = {
  state(): Result<{
    cycles: EditorialCycle[];
    staff: {
      chiefEditor: { id: string; name: string } | null;
      writer: { id: string; name: string } | null;
      analyst: { id: string; name: string } | null;
    };
  }> {
    const libraryRoot = openRoot();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const snap = snapshot();
    const chiefEditor = activeEmployeeByRole(CHIEF_EDITOR_ROLE, snap);
    const writer = activeEmployeeByRole(WRITER_ROLE, snap) ?? activeEmployeeByRole('writing_partner', snap);
    const analyst = activeEmployeeByRole(ANALYST_ROLE, snap);
    const store = readEditorialStore(libraryRoot, now());
    return {
      ok: true,
      cycles: store.cycles,
      staff: {
        chiefEditor: chiefEditor ? { id: chiefEditor.id, name: chiefEditor.name ?? chiefEditor.title } : null,
        writer: writer ? { id: writer.id, name: writer.name ?? writer.title } : null,
        analyst: analyst ? { id: analyst.id, name: analyst.name ?? analyst.title } : null,
      },
    };
  },

  get(cycleId: string): Result<{ cycle: EditorialCycle }> {
    const libraryRoot = openRoot();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const cycle = readEditorialStore(libraryRoot, now()).cycles.find((c) => c.id === cycleId);
    if (!cycle) return { ok: false, code: 'not_found', message: 'Editorial cycle not found.' };
    return { ok: true, cycle };
  },

  async startCycle(input: StartEditorialCycleInput): Promise<Result<{ cycle: EditorialCycle; workSpecId: string; message: string }>> {
    const libraryRoot = openRoot();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    if (!input.text?.trim()) return { ok: false, code: 'empty_content', message: 'Provide draft text to start an Editorial cycle.' };

    const snap = snapshot();
    if (input.requireChiefEditor) {
      const resolved = resolveEditorialStaff(snap);
      if (!resolved.ok) return resolved;
    }
    const chiefEditor = activeEmployeeByRole(CHIEF_EDITOR_ROLE, snap);
    const writer = activeEmployeeByRole(WRITER_ROLE, snap) ?? activeEmployeeByRole('writing_partner', snap);
    const analyst = activeEmployeeByRole(ANALYST_ROLE, snap);
    const specId = generateEntityId('WSPEC');
    const createdAt = now();

    const cycle = createEditorialCycle({
      id: newId('ECYC'),
      title: input.title,
      text: input.text,
      contentType: input.contentType,
      ...(input.intendedAudience ? { intendedAudience: input.intendedAudience } : {}),
      ...(input.objective ? { objective: input.objective } : {}),
      maxRevisionRounds: input.maxRevisionRounds ?? DEFAULT_MAX_REVISION_ROUNDS,
      ...(input.runReviewBoard !== undefined ? { runReviewBoard: input.runReviewBoard } : {}),
      ...(input.maxBudgetUsd !== undefined ? { maxBudgetUsd: input.maxBudgetUsd } : {}),
      ...(input.allowExternalProviders !== undefined ? { allowExternalProviders: input.allowExternalProviders } : {}),
      workSpecId: specId,
      ...(chiefEditor ? { chiefEditorEmployeeId: chiefEditor.id } : {}),
      ...(writer ? { writerEmployeeId: writer.id } : {}),
      ...(analyst ? { analystEmployeeId: analyst.id } : {}),
      ...(input.marketingLink ? { marketingLink: input.marketingLink } : {}),
      now: createdAt,
    });

    const store = readEditorialStore(libraryRoot, createdAt);
    writeEditorialStore(libraryRoot, upsertEditorialCycle(store, cycle, createdAt));

    const spec = buildEditorialWorkSpec({
      cycle,
      specId,
      organizationId: libraryService.query({ entityType: 'company' })[0]?.id ?? 'organisation',
      requesterId: input.requesterId ?? 'library-owner',
      ...(input.maxBudgetUsd !== undefined ? { maxBudgetUsd: input.maxBudgetUsd } : {}),
      newId,
      now: createdAt,
    });

    const saved = await workEngineService.submitSpecified(spec, { start: false });
    if (!saved.ok) return saved;
    if (input.start !== false) await workEngineService.advance(specId);

    const updated = readEditorialStore(libraryRoot, now()).cycles.find((c) => c.id === cycle.id) ?? cycle;
    return {
      ok: true,
      cycle: updated,
      workSpecId: specId,
      message: updated.ownerHandoff
        ? 'Editorial cycle completed and handed off to owner for HITL publication review.'
        : 'Editorial revision cycle queued under Work Engine.',
    };
  },
};
