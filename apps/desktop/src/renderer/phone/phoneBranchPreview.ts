/**
 * Phone Verify — branch preview URL helpers (re-export shared module).
 */
export {
  BRANCH_PREVIEW_MOUNT_PREFIX,
  branchPreviewMountPath,
  branchPreviewPathSegment,
  branchPreviewPhoneUrl,
  homePhoneUrl,
  isBranchPreviewPhonePath,
  matchBranchPreviewRequest,
  phonePreviewState,
  phonePreviewStatusCopy,
  rewriteBranchPreviewRootPaths,
  rewriteProxiedPreviewText,
  taskIdFromBranchPreviewPath,
  type PhonePreviewState,
} from '../../shared/branchPreviewPaths';
