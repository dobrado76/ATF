import type { ReviewBoardToolView } from '@mmg/domain/agentSurfaces';
import type { WorkExecutionReport, WorkSpecification, WorkStep } from '@mmg/domain/workforce';

/** Lets the tool loop reach the Work Engine without a circular import. */
export type WorkEngineToolHandler = (input: {
  employeeId: string;
  taskId: string;
  request: Record<string, unknown>;
}) => Promise<{ ok: boolean; output: unknown }>;

let handler: WorkEngineToolHandler | undefined;

export function setWorkEngineToolHandler(next: WorkEngineToolHandler | undefined): void {
  handler = next;
}

export function workEngineToolHandler(): WorkEngineToolHandler | undefined {
  return handler;
}

/** Runs one `service_call` step. Services register by `step.service.kind`. */
export type WorkServiceStepHandler = (
  spec: WorkSpecification,
  step: WorkStep,
) => Promise<WorkExecutionReport>;

const serviceHandlers = new Map<string, WorkServiceStepHandler>();

export function registerWorkServiceStep(kind: string, run: WorkServiceStepHandler): void {
  serviceHandlers.set(kind, run);
}

export function workServiceStep(kind: string): WorkServiceStepHandler | undefined {
  return serviceHandlers.get(kind);
}

let reviewBoardView: ReviewBoardToolView | undefined;

export function setReviewBoardToolView(next: ReviewBoardToolView | undefined): void {
  reviewBoardView = next;
}

export function reviewBoardToolView(): ReviewBoardToolView | undefined {
  return reviewBoardView;
}
