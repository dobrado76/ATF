/** Business Capability Packages — equip the organisation for an outcome class; not a plugin platform. */

export const CAPABILITY_PACKAGE_SCHEMA = 'mcc.capability-package';
export const CAPABILITY_PACKAGE_INSTALLS_SCHEMA = 'mcc.capability-package-installs';
export const CAPABILITY_PACKAGE_SCHEMA_VERSION = 1;

export type PackageTrust = 'bundled' | 'local' | 'community';

export type VersionConstraint = {
  id: string;
  /** Semver-ish range string, e.g. ">=1.0.0". Empty means any. */
  range?: string;
};

export type PackageSkillRef = VersionConstraint & {
  optional?: boolean;
  note?: string;
};

export type PackageToolRef = VersionConstraint & {
  kind: 'work_action' | 'mcp' | 'runtime' | 'external';
  optional?: boolean;
  note?: string;
};

export type PackageCapabilityRef = {
  capabilityId: string;
  role: 'mandatory' | 'optional' | 'alternative';
  groupId?: string;
  note?: string;
};

export type PackageRoleRecommendation = {
  key: string;
  title: string;
  /** Position templateKey to prefer when mapping, e.g. software_engineer. */
  templateKey?: string;
  responsibilities: string[];
  requiredSkillIds: string[];
  requiredCapabilityIds: string[];
  /** One person may cover several roles when mapAllowsOverlap is true. */
  mapAllowsOverlap: boolean;
};

export type PackageWorkflowTemplate = {
  id: string;
  title: string;
  workKind: string;
  policy: 'plan_only' | 'supervised' | 'bounded_autonomous';
  objective: string;
  inputs: string[];
  expectedOutputs: string[];
  dependencies: string[];
  roleKeys: string[];
  acceptanceCriteria: string[];
  verificationMethods: string[];
  approach?: string;
};

export type PackageEvaluationScenario = {
  id: string;
  title: string;
  description: string;
  expectedOutcome: string;
  costCapUsd: number;
};

export type PackagePermissionAsk = {
  id: string;
  description: string;
  /** Never auto-granted on install. */
  autoGrantForbidden: true;
  risk: 'low' | 'medium' | 'high';
};

export type PackageContextSeedRef = {
  seedId?: string;
  domain?: string;
  note?: string;
  optional?: boolean;
};

export type CapabilityPackageManifest = {
  schema: typeof CAPABILITY_PACKAGE_SCHEMA;
  schemaVersion: typeof CAPABILITY_PACKAGE_SCHEMA_VERSION;
  id: string;
  slug: string;
  title: string;
  version: string;
  summary: string;
  purpose: string;
  category: string;
  trust: PackageTrust;
  competencies: string[];
  skills: PackageSkillRef[];
  tools: PackageToolRef[];
  runtimeRequirements: string[];
  contextSeeds: PackageContextSeedRef[];
  capabilities: PackageCapabilityRef[];
  workflows: PackageWorkflowTemplate[];
  roles: PackageRoleRecommendation[];
  evaluations: PackageEvaluationScenario[];
  permissions: PackagePermissionAsk[];
  optionalIntegrations: string[];
  documentation: string[];
  configurationDefaults: Record<string, string>;
  /** Estimated install/validation cost band for disclosure — not billed automatically. */
  estimatedValidationCostUsd: number;
  changelog?: string[];
  createdAt: string;
  updatedAt: string;
};

export type RoleMapping = {
  roleKey: string;
  employeeId?: string;
  positionId?: string;
  status: 'mapped' | 'unmapped' | 'overlap';
  note?: string;
};

export type PackageComponentStatus = {
  kind: 'skill' | 'tool' | 'capability' | 'runtime' | 'context_seed' | 'permission' | 'employee';
  id: string;
  title: string;
  state: 'present' | 'missing' | 'incompatible' | 'unverified' | 'blocked';
  detail: string;
  shared: boolean;
};

export type PackageReadinessReport = {
  packageId: string;
  version: string;
  ready: boolean;
  scoreNote: string;
  components: PackageComponentStatus[];
  missing: PackageComponentStatus[];
  remediations: string[];
  estimatedCostUsd: number;
  warnings: string[];
};

export type PackageInstallRecord = {
  packageId: string;
  slug: string;
  version: string;
  installedAt: string;
  updatedAt: string;
  trust: PackageTrust;
  /** Skill ids referenced — never copies of SKILL.md. */
  skillRefs: string[];
  workflowIds: string[];
  roleMappings: RoleMapping[];
  grantedPermissionIds: string[];
  localModifications?: string[];
  previousVersion?: string;
  status: 'installed' | 'disabled' | 'pending_validation';
};

export type CapabilityPackageInstallStore = {
  schema: typeof CAPABILITY_PACKAGE_INSTALLS_SCHEMA;
  schemaVersion: typeof CAPABILITY_PACKAGE_SCHEMA_VERSION;
  updatedAt: string;
  installs: PackageInstallRecord[];
};

export type PackageInstallPlan = {
  packageId: string;
  version: string;
  alreadyPresent: PackageComponentStatus[];
  toResolve: PackageComponentStatus[];
  willNotAuto: string[];
  roleMappings: RoleMapping[];
  readiness: PackageReadinessReport;
};

export type PackageUninstallImpact = {
  packageId: string;
  sharedSkillsRetained: string[];
  workflowsRemoved: string[];
  mappingsCleared: number;
  warnings: string[];
};

export type OrgMappingInput = {
  employees: Array<{
    id: string;
    title: string;
    positionId: string;
    status: string;
    templateKey?: string;
  }>;
  positions: Array<{
    id: string;
    title: string;
    templateKey?: string;
    status: string;
  }>;
  installedSkillIds: string[];
  availableCapabilityIds?: string[];
  runtimeNotes?: string[];
  contextSeedIds?: string[];
  grantedPermissionIds?: string[];
};
