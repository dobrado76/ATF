/**
 * Application Studio — interactive applications as organisational Deliverables (I35).
 * Distinct from Creative Studio media projects and MCC monorepo engineering.
 */

export const APPLICATION_STUDIO_SCHEMA = 'mcc.application-studio' as const;
export const APPLICATION_STUDIO_SCHEMA_VERSION = 1 as const;

export type ApplicationClass =
  | 'interactive-dashboard'
  | 'data-application'
  | 'analytical-tool'
  | 'internal-web-app'
  | 'interactive-presentation'
  | 'immersive-3d'; // reserved — not scaffolded in M1

export type ApplicationDeploymentState =
  | 'development'
  | 'preview'
  | 'internal'
  | 'external'
  | 'archived';

export type ApplicationPreviewState = 'stopped' | 'starting' | 'running' | 'error';

export type ApplicationStack = {
  runtime: 'static-web';
  language: 'html-js';
  bundler?: 'none' | 'vite';
  uiFramework?: 'vanilla' | 'react';
  charting?: string;
};

export type ApplicationSpec = {
  intendedUsers: string[];
  businessObjective: string;
  functionalRequirements: string[];
  dataRequirements: string[];
  userInteractions: string[];
  visualDesign: string[];
  permissions: string[];
  performanceTargets: string[];
  validationRules: string[];
  acceptanceCriteria: string[];
  deploymentRequirements: string[];
  maintenanceExpectations: string[];
};

export type ApplicationDataBinding = {
  id: string;
  kind: 'bundled-json' | 'bundled-csv' | 'library-file' | 'connector' | 'user-upload';
  label: string;
  /** Relative path under the application source root, when applicable. */
  relativePath?: string;
  /** Connector id — never grants unrestricted MCC FS. */
  connectorId?: string;
};

export type ApplicationRevision = {
  id: string;
  label: string;
  createdAt: string;
  summary: string;
  sourceFingerprint?: string;
};

export type ApplicationRuntimeSnapshot = {
  previewState: ApplicationPreviewState;
  previewHost?: string;
  previewPort?: number;
  previewUrl?: string;
  lastError?: string;
  lastStartedAt?: string;
  lastStoppedAt?: string;
  buildStatus?: 'idle' | 'ok' | 'failed';
  testStatus?: 'idle' | 'ok' | 'failed';
  logTail?: string[];
};

export type ApplicationProject = {
  id: string;
  libraryId: string;
  title: string;
  objective: string;
  applicationClass: ApplicationClass;
  templateId: string;
  /** Relative path from library root to application source (e.g. applications/APP_xxx). */
  sourceRelativePath: string;
  stack: ApplicationStack;
  specification: ApplicationSpec;
  requirementsText: string;
  dependencies: string[];
  dataBindings: ApplicationDataBinding[];
  runtimeConfig: Record<string, string>;
  environmentVariables: Record<string, string>;
  buildCommand?: string;
  testCommand?: string;
  previewConfig: {
    entryRelativePath: string;
    allowedHosts: string[];
  };
  versionHistory: ApplicationRevision[];
  relatedWorkSpecificationIds: string[];
  verificationEvidenceIds: string[];
  deploymentState: ApplicationDeploymentState;
  deliverableIds: string[];
  runtime: ApplicationRuntimeSnapshot;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type ApplicationStudioStore = {
  schema: typeof APPLICATION_STUDIO_SCHEMA;
  schemaVersion: number;
  projects: ApplicationProject[];
  updatedAt: string;
};

export type ApplicationTemplateId =
  | 'interactive-dashboard'
  | 'analytical-tool'
  | 'data-application'
  | 'internal-web-app'
  | 'interactive-presentation'
  | 'financial-planner'
  | 'emberforge-game-kpi'
  | 'meridian-production-planner'
  | 'watershed-environment';

export function newApplicationId(prefix: 'APP' | 'AREV' | 'ADAT' = 'APP'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function emptyApplicationSpec(objective = ''): ApplicationSpec {
  return {
    intendedUsers: ['operators'],
    businessObjective: objective,
    functionalRequirements: [],
    dataRequirements: [],
    userInteractions: ['filter', 'inspect', 'export'],
    visualDesign: ['library-identity-optional'],
    permissions: ['preview-local-only'],
    performanceTargets: ['interactive on sample datasets'],
    validationRules: [],
    acceptanceCriteria: ['builds', 'preview starts', 'core interactions work'],
    deploymentRequirements: ['HITL before public exposure'],
    maintenanceExpectations: ['versioned source under library'],
  };
}

export function stoppedRuntime(): ApplicationRuntimeSnapshot {
  return {
    previewState: 'stopped',
    buildStatus: 'idle',
    testStatus: 'idle',
    logTail: [],
  };
}
