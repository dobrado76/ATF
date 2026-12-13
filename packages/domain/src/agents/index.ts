export type {
  IntegrationPermission,
  IntegrationKind,
  RegisteredIntegration,
  AuditEvent,
  ExternalActionActor,
  ExternalActionName,
  ExternalActionAuditStatus,
  ExternalActionAuditInput,
  ExternalSideEffectAuthorization,
  ExternalSideEffectAuthorizationResult,
  ToolName,
  ToolCall,
  ToolCallResult,
} from './types.js';
export {
  createIntegrationId,
  createAuditId,
  assertHermesAllowed,
  authorizeToolCall,
  authorizeExternalSideEffect,
  recordAudit,
  parseWorkflowResult,
  authorizeWorkforceAction,
  WORKFORCE_HIGH_IMPACT,
} from './gateway.js';
export type { ImportedWorkflowResult } from './gateway.js';
export { validateIntegrationProposal } from './proposalValidation.js';
export type {
  IntegrationCampaignCreate,
  IntegrationCampaignStrategyUpdate,
  IntegrationPromotionCreate,
  IntegrationProposalValidationResult,
  ValidatedIntegrationProposal,
} from './proposalValidation.js';
export { invokeRegisteredWorkflow } from './workflows.js';
export type { WorkflowInvokeResult } from './workflows.js';
