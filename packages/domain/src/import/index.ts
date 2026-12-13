export type {
  ImportSession,
  ImportProposal,
  ImportReport,
  ImportSessionStatus,
  ProposalAction,
  ProposalReviewState,
  DuplicateMatch,
} from './session.js';
export {
  createImportSessionId,
  createProposalId,
  summariseSession,
} from './session.js';
export { findDuplicates, identitiesFromIndex } from './duplicates.js';
export type { ExistingIdentity } from './duplicates.js';
export { discoverLocalFolder } from './discoverFolder.js';
export { discoverGitReference } from './discoverGit.js';
export { commitImportSession, cancelImportSession } from './commitImport.js';
export type { CommitImportResult } from './commitImport.js';
