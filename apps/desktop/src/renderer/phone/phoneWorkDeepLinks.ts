import { phoneBoardDeepLink } from '@mmg/domain/boards';

/**
 * Phone deep links for Work surfaces (Gantt → Tasks detail / Agenda day / Board).
 * Keep query language aligned with Desktop (`taskId`, `date`, `sprintId`, `projectId`).
 */

export function phoneTaskDeepLink(taskId: string): string {
  const id = taskId.trim();
  if (!id) return '/phone/tasks';
  return `/phone/tasks?taskId=${encodeURIComponent(id)}`;
}

export function phoneCalendarDeepLink(options: {
  day?: string;
  sprintId?: string;
  projectId?: string;
} = {}): string {
  const params = new URLSearchParams();
  const day = typeof options.day === 'string' ? options.day.trim() : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) params.set('date', day);
  const sprintId = typeof options.sprintId === 'string' ? options.sprintId.trim() : '';
  if (sprintId) params.set('sprintId', sprintId);
  const projectId = typeof options.projectId === 'string' ? options.projectId.trim() : '';
  if (projectId) params.set('projectId', projectId);
  const q = params.toString();
  return q ? `/phone/calendar?${q}` : '/phone/calendar';
}

export { phoneBoardDeepLink };

/** Map Desktop Work routes onto Phone, preserving task id and calendar query filters. */
export function mapWorkDesktopRouteToPhone(route: string): string {
  const raw = route.trim();
  if (raw.startsWith('/tasks')) {
    const pathOnly = raw.split('?')[0] ?? raw;
    const match = /^\/tasks\/([^/]+)$/.exec(pathOnly);
    if (match?.[1]) return phoneTaskDeepLink(decodeURIComponent(match[1]));
    return '/phone/tasks';
  }
  if (raw.startsWith('/calendar')) {
    const qIndex = raw.indexOf('?');
    const query = qIndex >= 0 ? raw.slice(qIndex + 1) : '';
    if (!query) return '/phone/calendar';
    const incoming = new URLSearchParams(query);
    return phoneCalendarDeepLink({
      day: incoming.get('date') ?? undefined,
      sprintId: incoming.get('sprintId') ?? undefined,
      projectId: incoming.get('projectId') ?? undefined,
    });
  }
  if (raw.startsWith('/boards')) {
    const qIndex = raw.indexOf('?');
    const query = qIndex >= 0 ? raw.slice(qIndex + 1) : '';
    if (!query) return phoneBoardDeepLink();
    const incoming = new URLSearchParams(query);
    return phoneBoardDeepLink({
      projectId: incoming.get('projectId') ?? undefined,
      sprintId: incoming.get('sprintId') ?? undefined,
    });
  }
  if (raw.startsWith('/gantt')) {
    const qIndex = raw.indexOf('?');
    return qIndex >= 0 ? `/phone/gantt${raw.slice(qIndex)}` : '/phone/gantt';
  }
  if (raw.startsWith('/sprints')) {
    const qIndex = raw.indexOf('?');
    return qIndex >= 0 ? `/phone/sprints${raw.slice(qIndex)}` : '/phone/sprints';
  }
  return raw;
}
