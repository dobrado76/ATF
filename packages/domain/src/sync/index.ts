export {
  resolvePathAlias,
  toAliasedPath,
  classifyAvailability,
  isConflictCopy,
  detectConflictCopies,
} from './pathAliases.js';
export type { SourceAvailability } from './pathAliases.js';
export {
  DROPBOX_OUTSIDE_FOLDER,
  DROPBOX_ROOT_ALIAS,
  isDropboxAliasPath,
  localiseDropboxPath,
  portableDropboxPath,
  presentDropboxCatalogue,
  restoreDropboxCatalogue,
  sameDropboxPath,
} from './dropboxRoot.js';
