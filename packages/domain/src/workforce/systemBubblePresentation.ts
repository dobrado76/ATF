/**
 * Workforce chat system-bubble headers and intent colours.
 *
 * Owner: this module (`@mmg/domain/workforce/systemBubblePresentation`).
 * Presentation only — Desktop and Phone AgentWorkbench share these maps so
 * snake_case categories never leak into bubble headers, and intent washes stay DRY.
 */

export type SystemBubbleIntent = 'status' | 'assignment' | 'decision' | 'blocker' | 'secondary';

export type ChatBubbleRole = 'you' | 'them' | 'system';

/** You / employee reply / system — instruction and reply headers stay unchanged. */
export function chatBubbleRole(category: string): ChatBubbleRole {
  if (category === 'instruction') return 'you';
  if (category === 'reply' || category === 'assistant_message') return 'them';
  return 'system';
}

/**
 * Short human header for a system (non-You / non-reply) category.
 * Never returns snake_case; unknown kinds fall back to Status.
 */
export function systemBubbleLabel(category: string): string {
  switch (category) {
    case 'status':
      return 'Status';
    case 'objective_created':
      return 'Assignment';
    case 'decision':
      return 'Decision';
    case 'blocker':
      return 'Blocker';
    case 'assignment_amended':
      return 'Amended';
    case 'delegation':
      return 'Delegation';
    case 'completion':
      return 'Completed';
    case 'proposal':
      return 'Proposal';
    case 'exception':
      return 'Exception';
    case 'approval_required':
      return 'Approval';
    default:
      return 'Status';
  }
}

/**
 * Intent wash for system bubbles — four primary intents plus muted secondary.
 * Unknown / Status-fallback kinds stay on the muted info Status wash.
 */
export function systemBubbleIntent(category: string): SystemBubbleIntent {
  switch (category) {
    case 'status':
      return 'status';
    case 'objective_created':
      return 'assignment';
    case 'decision':
      return 'decision';
    case 'blocker':
      return 'blocker';
    case 'assignment_amended':
    case 'delegation':
    case 'completion':
    case 'proposal':
    case 'exception':
    case 'approval_required':
      return 'secondary';
    default:
      return 'status';
  }
}

/** CSS modifier for a system bubble (e.g. `is-assignment`). */
export function systemBubbleClassName(category: string): string {
  switch (systemBubbleIntent(category)) {
    case 'assignment':
      return 'is-assignment';
    case 'decision':
      return 'is-decision';
    case 'blocker':
      return 'is-blocker';
    case 'secondary':
      return 'is-system-secondary';
    case 'status':
    default:
      return 'is-status';
  }
}

/** Full bubble class modifier including You / Them. */
export function workforceBubbleClassName(category: string): string {
  const role = chatBubbleRole(category);
  if (role === 'you') return 'is-you';
  if (role === 'them') return 'is-them';
  return systemBubbleClassName(category);
}

/** Header text for a chat bubble (You / employee title / system label). */
export function workforceBubbleHeader(category: string, employeeTitle: string): string {
  const role = chatBubbleRole(category);
  if (role === 'you') return 'You';
  if (role === 'them') return employeeTitle;
  return systemBubbleLabel(category);
}
