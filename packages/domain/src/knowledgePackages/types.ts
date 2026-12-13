/** Knowledge Packages — versioned Markdown corpora. Not Capability Packages and not Skills Bank. */

export const KNOWLEDGE_PACKAGE_SCHEMA = 'mcc.knowledge-package';
export const KNOWLEDGE_PACKAGE_INSTALLS_SCHEMA = 'mcc.knowledge-package-installs';
export const KNOWLEDGE_PACKAGE_SCHEMA_VERSION = 1;

export type KnowledgePackageScope =
  | 'global_shared'
  | 'business'
  | 'repository'
  | 'project'
  | 'owner_private';

export type KnowledgePackageAuthority = 'advisory' | 'mandatory';

export type KnowledgePackageUpdatePolicy = 'manual' | 'notify' | 'auto_patch';

export type KnowledgePackageValidationStatus =
  | 'unvalidated'
  | 'valid'
  | 'invalid'
  | 'conflicts';

export type KnowledgePackageDependency = {
  packageId: string;
  versionRange?: string;
  optional?: boolean;
  reason?: string;
};

export type KnowledgePackageInventoryItem = {
  id: string;
  relativePath: string;
  knowledgeType: string;
  title: string;
  contentHash?: string;
};

export type KnowledgePackageManifest = {
  schema: typeof KNOWLEDGE_PACKAGE_SCHEMA;
  schemaVersion: typeof KNOWLEDGE_PACKAGE_SCHEMA_VERSION;
  id: string;
  slug: string;
  name: string;
  description: string;
  version: string;
  scope: KnowledgePackageScope;
  owner: string;
  authority: KnowledgePackageAuthority;
  domains: string[];
  languages: string[];
  dependencies: KnowledgePackageDependency[];
  inventory: KnowledgePackageInventoryItem[];
  access: {
    /** Maps onto wiki/seed scope for installed content. */
    installScope: 'organization' | 'project' | 'restricted';
    projectIds?: string[];
    /** Owner-private: only these principals may read after install. */
    allowedPrincipalIds?: string[];
  };
  updatePolicy: KnowledgePackageUpdatePolicy;
  validationStatus: KnowledgePackageValidationStatus;
  /** Relative directory of Markdown entries inside the package root. */
  contentRoot: string;
  /** Optional Context Seed id to register on install. */
  contextSeedId?: string;
  changelog?: string[];
  createdAt: string;
  updatedAt: string;
};

export type KnowledgePackageInstallRecord = {
  packageId: string;
  slug: string;
  version: string;
  installedAt: string;
  updatedAt: string;
  enabled: boolean;
  /** Library-relative path of installed content copy. */
  installPath: string;
  contentHash: string;
  previousVersion?: string;
  /** Local overrides path (never mutates the bundled/shared canonical). */
  overridesPath?: string;
  contextSeedId?: string;
  validationStatus: KnowledgePackageValidationStatus;
};

export type KnowledgePackageInstallStore = {
  schema: typeof KNOWLEDGE_PACKAGE_INSTALLS_SCHEMA;
  schemaVersion: typeof KNOWLEDGE_PACKAGE_SCHEMA_VERSION;
  updatedAt: string;
  installs: KnowledgePackageInstallRecord[];
};

export type KnowledgePackageConflict = {
  entryId: string;
  reason: 'local_modified' | 'id_collision' | 'version_mismatch';
  localPath: string;
  incomingHash: string;
  localHash?: string;
};

export type KnowledgePackageValidationFinding = {
  severity: 'warning' | 'error';
  code:
    | 'invalid-manifest'
    | 'unsupported-schema-version'
    | 'missing-required-field'
    | 'missing-dependency'
    | 'circular-dependency'
    | 'inventory-mismatch'
    | 'duplicate-entry'
    | 'invalid-entry';
  message: string;
  path?: string;
};
