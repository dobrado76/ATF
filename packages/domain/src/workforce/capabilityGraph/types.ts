/** Capability Dependency Graph — relationships among objectives, work, people, skills, models, tools and evidence. */

export const CAPABILITY_GRAPH_SCHEMA = 'mcc.capability-graph';
export const CAPABILITY_GRAPH_SCHEMA_VERSION = 1;

/** Stable organisational capability ids. Extensible via custom catalog entries. */
export type BuiltinCapabilityId =
  | 'web_research'
  | 'code_editing'
  | 'git_operations'
  | 'document_generation'
  | 'marketing_campaign'
  | 'scientific_citation'
  | 'soe_canon_validation'
  | 'image_generation'
  | 'external_api_access'
  | 'jev_decision'
  | 'planning'
  | 'delegation'
  | 'review'
  | 'testing'
  | 'knowledge_curation'
  | 'writing'
  | 'operations'
  | 'model_inference'
  | 'filesystem_access'
  | 'shell_execution'
  | 'mcp_tools';

export type CapabilityId = BuiltinCapabilityId | (string & {});

export type CapRequirementRole = 'mandatory' | 'optional' | 'alternative';

/** A requirement on a capability. Alternatives share `groupId` — any one satisfies the group. */
export type CapRequirement = {
  capabilityId: CapabilityId;
  role: CapRequirementRole;
  /** Alternatives with the same groupId form an OR group. */
  groupId?: string;
  note?: string;
};

export type CapResolutionStatus =
  | 'available_verified'
  | 'available_unverified'
  | 'partially_compatible'
  | 'missing'
  | 'permission_denied'
  | 'temporarily_unavailable'
  | 'unsupported'
  | 'unknown';

export type CapProviderKind =
  | 'employee'
  | 'position'
  | 'skill'
  | 'model'
  | 'provider'
  | 'tool'
  | 'authority'
  | 'seed'
  | 'runtime'
  | 'check'
  | 'mcc_feature'
  | 'objective'
  | 'task'
  | 'project'
  | 'work_spec';

export type CapProviderRef = {
  kind: CapProviderKind;
  id: string;
  title?: string;
};

export type CapEvidence = {
  kind: string;
  ref: string;
  note?: string;
  at?: string;
  /** When true, this evidence is an operational capability test result. */
  verified?: boolean;
};

export type CapabilityDefinition = {
  id: CapabilityId;
  title: string;
  summary: string;
  tags: string[];
  /** Other capabilities this one depends on (AND). */
  dependsOn?: CapabilityId[];
  /** Employee capability chips that claim this (not verification). */
  employeeChips?: string[];
  /** Skill id substrings or exact ids that can provide this. */
  skillHints?: string[];
  /** Runtime capabilities from skillRuntime that contribute. */
  runtimeNeeds?: Array<'instruction' | 'shell' | 'filesystem_read' | 'filesystem_write' | 'network' | 'mcp_tools' | 'native_skill_dirs'>;
  /** Model capability tags (e.g. tools, vision). */
  modelNeeds?: string[];
  /** Standing authority required. */
  authorityNeeds?: string[];
  /** Built-in tool ids that can provide this. */
  toolProviders?: string[];
  /** Health-check task/contract capability chips that verify this. */
  verificationChips?: string[];
};

export type CapNodeKind = 'capability' | CapProviderKind;

export type CapNode = {
  id: string;
  kind: CapNodeKind;
  title: string;
  capabilityId?: CapabilityId;
  ref?: CapProviderRef;
  status?: CapResolutionStatus;
  summary?: string;
};

export type CapEdgeRelation =
  | 'requires'
  | 'provides'
  | 'alternative'
  | 'depends_on'
  | 'verified_by'
  | 'uses'
  | 'assigned_to'
  | 'supports';

export type CapEdge = {
  id: string;
  from: string;
  to: string;
  relation: CapEdgeRelation;
  note?: string;
};

export type CapabilityResolution = {
  capabilityId: CapabilityId;
  title: string;
  status: CapResolutionStatus;
  providers: CapProviderRef[];
  evidence: CapEvidence[];
  blockers: string[];
  reasons: string[];
  /** Cheapest feasible provider path when several exist. */
  preferredPath?: CapProviderRef[];
};

export type RequirementSetResolution = {
  requirements: CapRequirement[];
  items: CapabilityResolution[];
  /** True when every mandatory requirement and every alternative group is satisfied. */
  ready: boolean;
  /** Mandatory or unsatisfied alternative-group items that block execution. */
  blocking: CapabilityResolution[];
  optionalGaps: CapabilityResolution[];
  explanation: string[];
};

export type AcquisitionKind =
  | 'assign_skill'
  | 'enable_tool'
  | 'reassign_employee'
  | 'change_model'
  | 'supply_knowledge'
  | 'install_skill'
  | 'configure_provider'
  | 'develop_feature'
  | 'request_authorisation';

export type AcquisitionProposal = {
  id: string;
  kind: AcquisitionKind;
  capabilityId: CapabilityId;
  title: string;
  summary: string;
  preferReuse: boolean;
  /** Rough relative cost: lower is cheaper (reuse first). */
  costRank: number;
  skillQuery?: string;
  employeeId?: string;
  modelId?: string;
  providerId?: string;
  productEvolutionTitle?: string;
  authorityAction?: string;
};

export type CapEmployeeView = {
  id: string;
  title: string;
  name?: string;
  status: string;
  actorKind: string;
  positionId?: string;
  templateKey?: string;
  preferredProviderId?: string;
  preferredModelId?: string;
  allowedCapabilities?: string[];
  standingAuthority?: string[];
  allowedProjectIds?: string[];
  openAssignmentCount: number;
};

export type CapSkillView = {
  id: string;
  title: string;
  version?: string;
  status?: string;
  enabled?: boolean;
  scriptPaths?: string[];
  assignedTo: CapProviderRef[];
};

export type CapModelView = {
  id: string;
  displayName: string;
  availability: string;
  capabilities?: string[];
  estimatedCostPer1k?: number;
};

export type CapVerificationView = {
  employeeId: string;
  checkId: string;
  taskId: string;
  outcome: string;
  requiredCapabilities: string[];
  at: string;
  runId: string;
};

export type CapSeedView = {
  id: string;
  title?: string;
};

export type CapObjectiveView = {
  id: string;
  title: string;
  projectIds?: string[];
};

export type CapabilityGraphInput = {
  now: string;
  employees: CapEmployeeView[];
  positions: Array<{ id: string; title: string; templateKey?: string; requiredCapabilities?: string[] }>;
  skills: CapSkillView[];
  models: CapModelView[];
  verifications: CapVerificationView[];
  seeds?: CapSeedView[];
  objectives?: CapObjectiveView[];
  /** Whether the JEV Decision Service is configured on this machine. */
  jevConfigured?: boolean;
  /** Whether SOE publishing/tools are present in the product. */
  soeAvailable?: boolean;
  /** Custom / extended capability definitions. */
  customCapabilities?: CapabilityDefinition[];
  /** Work / task under assessment (optional). */
  subject?: {
    kind: 'work_spec' | 'task' | 'project';
    id: string;
    title: string;
    workKind?: string;
    requirements?: CapRequirement[];
  };
};

export type CapabilityGraph = {
  schema: typeof CAPABILITY_GRAPH_SCHEMA;
  schemaVersion: typeof CAPABILITY_GRAPH_SCHEMA_VERSION;
  builtAt: string;
  nodes: CapNode[];
  edges: CapEdge[];
  capabilities: CapabilityDefinition[];
  /** Per-capability resolution against the current workforce. */
  inventory: CapabilityResolution[];
  subject?: RequirementSetResolution;
};

export type CapabilityGraphOverlay = {
  schema: typeof CAPABILITY_GRAPH_SCHEMA;
  schemaVersion: typeof CAPABILITY_GRAPH_SCHEMA_VERSION;
  updatedAt: string;
  customCapabilities: CapabilityDefinition[];
};

export type ExecutionPath = {
  employeeId: string;
  employeeTitle: string;
  providerId?: string;
  modelId?: string;
  status: CapResolutionStatus;
  costRank: number;
  openAssignments: number;
  missing: CapabilityId[];
  reasons: string[];
};

export type PlanningQueryResult = {
  ready: boolean;
  explanation: string[];
  missing: CapabilityResolution[];
  whoCan: Array<{ employeeId: string; title: string; status: CapResolutionStatus; openAssignments: number }>;
  cheapestPath?: ExecutionPath;
  singlePointsOfFailure: Array<{ capabilityId: CapabilityId; title: string; onlyProvider: CapProviderRef }>;
  unusedSkills: CapSkillView[];
  substitutes: Array<{ forEmployeeId: string; candidates: Array<{ employeeId: string; title: string; overlap: number }> }>;
  acquisition: AcquisitionProposal[];
  modelImpact?: Array<{ modelId: string; affectedCapabilities: CapabilityId[]; affectedEmployees: string[] }>;
};
