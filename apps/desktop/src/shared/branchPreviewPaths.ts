/**
 * Shared branch-preview mount helpers (main + renderer). No DOM / Node APIs.
 * Home library-access mounts the worktree Vite renderer under /branch-preview/<taskId>/.
 */

export const BRANCH_PREVIEW_MOUNT_PREFIX = '/branch-preview';

/** Sanitise a task id for a URL path segment. */
export function branchPreviewPathSegment(taskId: string): string {
  const trimmed = taskId.trim();
  if (!trimmed) return '';
  return encodeURIComponent(trimmed);
}

/** Mount path with trailing slash, e.g. `/branch-preview/TASK-1/`. */
export function branchPreviewMountPath(taskId: string): string {
  const segment = branchPreviewPathSegment(taskId);
  if (!segment) return '';
  return `${BRANCH_PREVIEW_MOUNT_PREFIX}/${segment}/`;
}

/** Full in-app phone URL for a live branch preview on the home origin. */
export function branchPreviewPhoneUrl(origin: string, taskId: string): string {
  const base = origin.replace(/\/+$/, '');
  const mount = branchPreviewMountPath(taskId);
  if (!base || !mount) return '';
  return `${base}${mount}#/phone`;
}

/** Normal home phone hash URL (after Stop preview). */
export function homePhoneUrl(origin: string): string {
  const base = origin.replace(/\/+$/, '');
  if (!base) return '';
  return `${base}/#/phone`;
}

/** True when the WebView is already on a branch-preview mount. */
export function isBranchPreviewPhonePath(pathname: string): boolean {
  return pathname === BRANCH_PREVIEW_MOUNT_PREFIX
    || pathname.startsWith(`${BRANCH_PREVIEW_MOUNT_PREFIX}/`);
}

/** Task id from `/branch-preview/<id>/…`, or null. */
export function taskIdFromBranchPreviewPath(pathname: string): string | null {
  if (!isBranchPreviewPhonePath(pathname)) return null;
  const rest = pathname.slice(BRANCH_PREVIEW_MOUNT_PREFIX.length).replace(/^\/+/, '');
  const segment = rest.split('/')[0] ?? '';
  if (!segment) return null;
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Rewrite Vite root-absolute asset paths so they stay under the preview mount.
 * Leaves `/v1/…` (library-access API) untouched.
 */
export function rewriteBranchPreviewRootPaths(text: string, mountPath: string): string {
  const mount = mountPath.endsWith('/') ? mountPath : `${mountPath}/`;
  if (!mount || mount === '/') return text;
  return text.replace(
    /(["'`(=])\/(?!\/)(?!v1(?:\/|[?"'`]|$))((?:@vite\/|@react-refresh|@fs\/|src\/|assets\/|node_modules\/|favicon\.ico|resources\/)[^"'`)\s]*)/g,
    `$1${mount}$2`,
  );
}

/** Strip a Vite origin then rewrite root-absolute preview assets onto the mount. */
export function rewriteProxiedPreviewText(
  text: string,
  viteOrigin: string,
  mountPath: string,
): string {
  const origin = viteOrigin.replace(/\/+$/, '');
  let next = origin ? text.split(origin).join('') : text;
  next = rewriteBranchPreviewRootPaths(next, mountPath);
  return next;
}

/** Match `/branch-preview/<taskId>` or `/branch-preview/<taskId>/…`. */
export function matchBranchPreviewRequest(pathname: string): { taskId: string; restPath: string } | null {
  if (pathname !== BRANCH_PREVIEW_MOUNT_PREFIX && !pathname.startsWith(`${BRANCH_PREVIEW_MOUNT_PREFIX}/`)) {
    return null;
  }
  const rest = pathname.slice(BRANCH_PREVIEW_MOUNT_PREFIX.length).replace(/^\/+/, '');
  const slash = rest.indexOf('/');
  const segment = slash === -1 ? rest : rest.slice(0, slash);
  if (!segment) return null;
  let taskId: string;
  try {
    taskId = decodeURIComponent(segment);
  } catch {
    taskId = segment;
  }
  const after = slash === -1 ? '' : rest.slice(slash + 1);
  const restPath = after ? `/${after}` : '/';
  return { taskId, restPath };
}

export type PhonePreviewState = 'idle' | 'launching' | 'ready';

export function phonePreviewState(input: {
  orphaned?: boolean;
  previewing?: boolean;
  previewPhoneReady?: boolean;
}): PhonePreviewState {
  if (input.orphaned || !input.previewing) return 'idle';
  return input.previewPhoneReady ? 'ready' : 'launching';
}

/** Status copy under Preview / Open controls. */
export function phonePreviewStatusCopy(state: PhonePreviewState, orphaned?: boolean): string {
  if (orphaned) {
    return 'No Preview — the temporary branch worktree is already gone. Use Mark done or Discard.';
  }
  if (state === 'launching') {
    return 'Launching… Home is starting the branch UI. Open on this phone appears when it is ready.';
  }
  if (state === 'ready') {
    return 'Preview is running. Open on this phone loads this branch’s UI (not main). Stop preview returns to home /#/phone.';
  }
  return 'Preview branch opens the Softeng UI from this worktree so you can verify on phone before Approve.';
}
