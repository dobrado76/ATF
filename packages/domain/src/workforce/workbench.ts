/** Browser-safe slash helpers (re-exported so the renderer avoids the Node-bearing workforce barrel). */
export {
  activeSlashSkillQuery,
  buildSkillSlashPickerRows,
  parseSlashSkillIds,
  replaceActiveSlashSkill,
  skillWikiRelativePath,
} from './skillSlashShared.js';
export type { SkillSlashPickerRow } from './skillSlashShared.js';

const CLOSED = new Set(['completed', 'canceled']);

type Assignment = { assigneeEmployeeId?: string; lifecycle?: string };

/**
 * The thread, queue, assignment, and execution both Wiki and Workforce render for one employee.
 * Neither screen keeps a second transcript.
 */
export function workbenchForEmployee<
  TEvent extends { actorEmployeeId?: string },
  TIntent extends { employeeId: string },
  TTask extends { id: string; assignment?: Assignment },
  TExecution extends { employeeId?: string; assignmentTaskId?: string },
>(
  snapshot: {
    events: readonly TEvent[];
    intents: readonly TIntent[];
    tasks: readonly TTask[];
    executions: readonly TExecution[];
  },
  employeeId: string | undefined,
): { events: TEvent[]; intents: TIntent[]; assignment?: TTask; execution?: TExecution } {
  const events = snapshot.events.filter((event) => event.actorEmployeeId === employeeId);
  const intents = snapshot.intents.filter((intent) => intent.employeeId === employeeId);
  const assignment = snapshot.tasks.find((task) => {
    const lifecycle = task.assignment?.lifecycle;
    return task.assignment?.assigneeEmployeeId === employeeId && !!lifecycle && !CLOSED.has(lifecycle);
  });
  const execution = assignment
    ? [...snapshot.executions].reverse().find((item) => item.employeeId === employeeId && item.assignmentTaskId === assignment.id)
    : undefined;
  return { events, intents, assignment, execution };
}
