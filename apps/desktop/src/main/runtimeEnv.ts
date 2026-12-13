import { app } from 'electron';

/** True for installed/packaged builds; false under electron-vite / unpackaged. */
export function isProductionBuild(): boolean {
  return app.isPackaged;
}

/** Branch name when running as an isolated UI-only branch preview, or empty string otherwise. */
export function branchPreviewName(env: NodeJS.ProcessEnv = process.env): string {
  return env.MMG_BRANCH_PREVIEW?.trim() || '';
}

/** True when this process is an isolated UI-only branch preview (`MMG_BRANCH_PREVIEW` is set). */
export function isBranchPreviewMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(branchPreviewName(env));
}
