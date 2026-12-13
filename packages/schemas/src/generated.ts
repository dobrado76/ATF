// AUTO-GENERATED from packages/schemas/entities/*.schema.json — do not edit by hand.
// Run `npm run generate:types -w @mmg/schemas` to regenerate.

export interface AgentIntentGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "agent_intent";
  "title": string;
  "organizationId": string;
  "employeeId": string;
  "kind": "intervene" | "follow_up" | "future_assignment" | "amendment";
  "state": "pending" | "dispatched" | "withdrawn" | "delivered" | "superseded";
  "sortOrder": number;
  "text": string;
  "assignmentTaskId"?: string;
  "mode"?: "agent" | "plan" | "ask";
  "createdAt": string;
  "updatedAt": string;
  "providerReceivedAt"?: string;
  "note"?: string;
}

export interface AssetGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "asset";
  "title": string;
  "slug": string;
  "assetType": "software" | "website" | "documentation" | "scientific_paper" | "article" | "book" | "book_series" | "media_collection" | "video" | "diagram" | "other";
  "status": "idea" | "research" | "drafting" | "active_development" | "review" | "ready" | "published" | "maintained" | "superseded" | "archived";
  "priority"?: "critical" | "high" | "medium" | "low" | "someday";
  "ipId": string;
  "code"?: string;
  "lsmProject"?: string;
  "externalAssetFolder"?: string;
  "links"?: Array<{ "id": string; "kind": "lsm_project" | "external_folder" | "url" | "github_repo" | "external_file" | "document" | "wiki_page"; "label"?: string; "value": string }>;
  "displayOrder"?: number;
  "tags"?: Array<string>;
  "externalIds"?: Array<{ "system": string; "value": string; "url"?: string }>;
  "createdAt"?: string;
  "updatedAt"?: string;
  "extensions"?: Record<string, unknown>;
}

export interface AssignmentTeamGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "assignment_team";
  "title": string;
  "organizationId": string;
  "objectiveTaskId": string;
  "members": Array<{ "employeeId": string; "responsibility": "author" | "implementer" | "reviewer" | "approver" | "coordinator" | "other" }>;
  "createdAt"?: string;
  "updatedAt"?: string;
}

export interface BlogGenerated {
  "$schema"?: string;
  "id": string;
  "entityType": "blog";
  "schemaVersion": "1.0.0";
  "title": string;
  "slug"?: string;
  "description"?: string;
  "status": "enabled" | "disabled" | "unavailable";
  "siteOrigin"?: string;
  "publicPathPattern"?: string;
  "articleApiPattern"?: string;
  "endpoint"?: string;
  "publicationBucket"?: string;
  "mediaBucket"?: string;
  "prefix"?: string;
  "mediaPrefix"?: string;
  "publicBaseUrl"?: string;
  "guidanceDocumentId"?: string;
  "defaultIpId"?: string;
  "defaultAssetIds"?: Array<string>;
  "topics"?: Array<string>;
  "remixTargets"?: Array<{ "id": string; "label": string }>;
  "timeOffset"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
}

export interface BudgetPolicyGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "budget_policy";
  "title": string;
  "organizationId": string;
  "scope": "organization" | "unit" | "employee" | "assignment";
  "scopeId": string;
  "monthlyLimit"?: number;
  "perAssignmentLimit"?: number;
  "perExecutionLimit"?: number;
  "spent"?: number;
  "reserved"?: number;
  "allowPaidFallback"?: boolean;
  "allowedHighImpact"?: Array<string>;
  "createdAt"?: string;
  "updatedAt"?: string;
}

export interface CampaignGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "campaign";
  "title": string;
  "slug"?: string;
  "status": "planned" | "active" | "completed" | "cancelled" | "archived";
  "ipId"?: string;
  "projectId"?: string;
  "marketingProfileId"?: string;
  "assetIds"?: Array<string>;
  "channels"?: Array<"instagram" | "x" | "facebook" | "linkedin" | "reddit" | "newsletter" | "youtube" | "tiktok" | "bluesky" | "threads" | "pinterest" | "mastodon" | "google_business" | "medium" | "substack" | "mmg_website" | "spotify" | "dailymotion" | "linkedin_mmg" | "linkedin_personal" | "other">;
  "deliverables"?: Array<{ "title": string; "channel"?: string; "status": "planned" | "in_progress" | "blocked" | "done" | "cancelled"; "dueAt"?: string; "links"?: Array<{ "id": string; "kind": "lsm_project" | "external_folder" | "url" | "github_repo" | "external_file" | "document" | "wiki_page"; "label"?: string; "value": string }> }>;
  "approvalState"?: "draft" | "pending_review" | "approved" | "rejected";
  "startsAt"?: string;
  "endsAt"?: string;
  "objective"?: string;
  "audience"?: string;
  "keyMessage"?: string;
  "callToAction"?: string;
  "notes"?: string;
}

export interface CapabilityGapGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "capability_gap";
  "title": string;
  "organizationId": string;
  "observedNeed": string;
  "existingWorkaround"?: string;
  "operationalCost"?: string;
  "frequency"?: string;
  "affectedAssignmentIds"?: Array<string>;
  "reporterEmployeeId"?: string;
  "reviewerEmployeeId"?: string;
  "proposedSolution"?: string;
  "expectedBenefit"?: string;
  "priority"?: "critical" | "high" | "medium" | "low" | "someday";
  "status": "identified" | "assessed" | "proposed" | "approved" | "deferred" | "rejected" | "implementing" | "implemented" | "verified" | "closed";
  "relatedGapIds"?: Array<string>;
  "evidence"?: Array<{ "kind": string; "ref": string; "note"?: string }>;
  "resolutionKind"?: "no_action" | "existing" | "configuration" | "documentation" | "automation" | "integration" | "extension" | "subsystem";
  "resolutionJustification"?: string;
  "capabilityId"?: string;
  "requiresDevelopment"?: boolean;
  "alternatives"?: Array<string>;
  "affectedModules"?: Array<string>;
  "architecturalImpact"?: string;
  "securityImplications"?: string;
  "migrationNotes"?: string;
  "testRequirements"?: Array<string>;
  "acceptanceCriteria"?: Array<string>;
  "rollbackStrategy"?: string;
  "estimatedEffort"?: string;
  "touchesGovernance"?: boolean;
  "governanceApprovedByHuman"?: boolean;
  "independentVerification"?: boolean;
  "workspaceRoot"?: string;
  "releaseCandidate"?: string;
  "previousVersion"?: string;
  "deploymentEligible"?: boolean;
  "rolledBack"?: boolean;
  "rollbackReason"?: string;
  "startupVerified"?: boolean;
  "operationalEvidence"?: string;
  "implementationTaskId"?: string;
  "correlationKey"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
}

export interface CompanyGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "company";
  "name": string;
  "status"?: string;
  "createdAt"?: string;
}

export interface ContactGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "contact";
  "title": string;
  "role"?: string;
  "email"?: string;
  "phone"?: string;
  "organisationId"?: string;
  "status"?: "active" | "inactive" | "archived";
  "notes"?: string;
  "externalIds"?: Array<{ "system": string; "value": string; "url"?: string }>;
  "createdAt"?: string;
  "updatedAt"?: string;
  "extensions"?: Record<string, unknown>;
}

export interface DecisionGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "decision";
  "title": string;
  "status": "proposed" | "accepted" | "rejected" | "superseded";
  "context"?: string;
  "decision"?: string;
  "consequences"?: string;
  "decidedAt"?: string;
  "supersedesId"?: string;
  "ipId"?: string;
  "projectId"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
  "extensions"?: Record<string, unknown>;
}

export interface DistributionGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "distribution";
  "title": string;
  "assetId"?: string;
  "releaseId"?: string;
  "channel": string;
  "status"?: "planned" | "live" | "paused" | "retired";
  "url"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
  "extensions"?: Record<string, unknown>;
}

export interface EmployeeGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "employee";
  "title": string;
  "name"?: string;
  "organizationId": string;
  "positionId": string;
  "unitId": string;
  "reportsToEmployeeId"?: string;
  "actorKind": "human" | "virtual" | "service";
  "status": "active" | "paused" | "disabled";
  "actorId"?: string;
  "preferredProviderId"?: string;
  "preferredModelId"?: string;
  "modelSelection"?: "fixed" | "router";
  "fallbackProviderId"?: string;
  "instructionsDocumentId"?: string;
  "allowedProjectIds"?: Array<string>;
  "allowedBlogIds"?: Array<string>;
  "allowedCapabilities"?: Array<string>;
  "standingAuthority"?: Array<string>;
  "knowledgeScope"?: { "organization"?: boolean; "projectIds"?: Array<string>; "restricted"?: boolean };
  "budgetPolicyId"?: string;
  "concurrencyLimit"?: number;
  "maxDelegationDepth"?: number;
  "operationalBoundaries"?: Array<string>;
  "executionPolicyId"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
}

export interface EngagementGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "engagement";
  "title": string;
  "jobRequestId"?: string;
  "providerId": string;
  "proposalId"?: string;
  "rightsProfileId"?: string;
  "status": "draft" | "active" | "on_hold" | "completed" | "terminated";
  "startDate"?: string;
  "endDate"?: string;
  "contractAmount"?: number;
  "currency"?: string;
  "notes"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
  "fields"?: Record<string, unknown>;
}

export interface ExternalReferenceGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "external_reference";
  "title": string;
  "referenceType": "repository" | "website" | "document" | "application" | "other";
  "url"?: string;
  "pathAlias"?: string;
  "relativePath"?: string;
}

export interface ImportSessionGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "import_session";
  "title"?: string;
  "source"?: string;
  "status": "scanning" | "review" | "committed" | "cancelled";
  "startedAt": string;
  "completedAt"?: string;
  "proposalCount"?: number;
  "committedCount"?: number;
  "createdAt"?: string;
  "extensions"?: Record<string, unknown>;
}

export interface IPCollectionGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "ip";
  "title": string;
  "slug": string;
  "status": "idea" | "active" | "maintained" | "paused" | "archived";
  "classification"?: string;
  "displayOrder"?: number;
  "tags"?: Array<string>;
  "externalIds"?: Array<{ "system": string; "value": string; "url"?: string }>;
  "createdAt"?: string;
  "updatedAt"?: string;
  "onboarding"?: Record<string, unknown>;
  "extensions"?: Record<string, unknown>;
}

export interface JobProposalGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "job_proposal";
  "title": string;
  "jobRequestId": string;
  "providerId": string;
  "status": "submitted" | "shortlisted" | "accepted" | "rejected" | "withdrawn";
  "amount"?: number;
  "currency"?: string;
  "timelineDays"?: number;
  "score"?: number;
  "mandatoryGatesPassed"?: boolean;
  "scores"?: Record<string, unknown>;
  "notes"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
  "fields"?: Record<string, unknown>;
}

export interface JobRequestGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "job_request";
  "title": string;
  "description"?: string;
  "url"?: string;
  "workingFolder"?: string;
  "jobType"?: string;
  "status": "draft" | "open" | "sourcing" | "evaluating" | "awarded" | "closed" | "cancelled";
  "priority"?: "critical" | "high" | "medium" | "low" | "someday";
  "ipId"?: string;
  "assetId"?: string;
  "budgetMin"?: number;
  "budgetMax"?: number;
  "currency"?: string;
  "deadline"?: string;
  "rightsRequired"?: string;
  "evaluationCriteria"?: Array<{ "key": string; "label": string; "weight": number; "mandatory"?: boolean }>;
  "tags"?: Array<string>;
  "createdAt"?: string;
  "updatedAt"?: string;
  "fields"?: Record<string, unknown>;
}

export interface JournalArticleGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "journal_article";
  "blogId"?: string;
  "title": string;
  "editorialStatus": "draft" | "in_review" | "ready";
  "notes"?: string;
  "article": { "postId": string; "slug": string; "title": string; "publishedAt": string; "updatedAt"?: string; "description": string; "markdown": string; "migrated": boolean; "categories"?: Array<string>; "tags"?: Array<string>; "featuredImage"?: string; "coverAlt"?: string; "imageSources"?: Array<string>; "author"?: string; "contentStatus"?: string; "wordCount"?: number; "newsletterEdition"?: string };
  "identity": { "slugLocked": boolean; "publishedAtLocked": boolean };
  "remote"?: { "visibility"?: "published" | "unpublished" | "none"; "baseManifestEtag"?: string; "baseRevisionKey"?: string; "baseRevisionSha256"?: string; "observedManifestEtag"?: string; "observedRevisionSha256"?: string; "publicUrl"?: string; "manifestGeneration"?: number };
  "links"?: { "ipId"?: string; "assetIds"?: Array<string>; "publicationIds"?: Array<string>; "campaignIds"?: Array<string> };
  "remixes"?: Array<{ "id": string; "target": string; "title": string; "description": string; "markdown": string; "status": "draft" | "rewriting" | "ready" | "queued" | "sent"; "notes"?: string; "delivery"?: { "channel": "medium"; "postId": string; "url": string; "visibility": "draft" | "public" | "unlisted"; "at": string }; "createdAt": string; "updatedAt": string }>;
  "sync": { "state": "local_draft" | "locally_modified" | "publishing" | "synchronized" | "remote_newer" | "verification_pending" | "conflict" | "failed" | "unpublished"; "lastSyncAt"?: string; "lastVerifiedAt"?: string; "lastError"?: string; "verification"?: "not_checked" | "uploaded" | "manifest_committed" | "site_visible" | "revision_verified" | "pending" | "hidden" };
  "receipts"?: Array<{ "at": string; "operation": "publish" | "update" | "unpublish" | "republish" | "restore" | "verify"; "postId": string; "slug": string; "publicUrl"?: string; "revisionKey"?: string; "sha256"?: string; "manifestGeneration"?: number; "manifestEtag"?: string; "verification"?: string; "message"?: string }>;
  "createdAt"?: string;
  "updatedAt"?: string;
}

export interface LibraryGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "library";
  "name": string;
  "organisationId"?: string;
  "createdAt"?: string;
  "defaultTimeZone"?: string;
  "onboarding"?: { "state"?: "empty" | "partial" | "complete" };
  "demo"?: { "packageId": string; "packageVersion": string; "fictional": true; "generatedAt"?: string; "instance"?: string };
}

export interface MarketingIdeaGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "marketing_idea";
  "title": string;
  "status": "backlog" | "library" | "promoted" | "archived";
  "content": string;
  "callToAction"?: string;
  "targetUrl"?: string;
  "tags"?: Array<string>;
  "channels"?: Array<"instagram" | "x" | "facebook" | "linkedin" | "reddit" | "newsletter" | "youtube" | "tiktok" | "bluesky" | "threads" | "pinterest" | "mastodon" | "google_business" | "medium" | "substack" | "mmg_website" | "spotify" | "dailymotion" | "other">;
  "ipId"?: string;
  "campaignId"?: string;
  "assetId"?: string;
  "marketingProfileId"?: string;
  "sourceRecordIds"?: Array<string>;
  "claims"?: Array<{ "text": string; "grounding": "grounded" | "creative" | "needs_human_verification"; "sourceRefs"?: Array<string>; "sourceRecordIds"?: Array<string> }>;
  "promotedPromotionIds"?: Array<string>;
  "createdAt"?: string;
  "updatedAt"?: string;
  "notes"?: string;
}

export interface MarketingProfileGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "marketing_profile";
  "title": string;
  "status": "active" | "archived";
  "voiceRules": Array<string>;
  "exclusions": Array<string>;
  "defaultChannels"?: Array<"instagram" | "x" | "facebook" | "linkedin" | "reddit" | "newsletter" | "youtube" | "tiktok" | "bluesky" | "threads" | "pinterest" | "mastodon" | "google_business" | "medium" | "substack" | "mmg_website" | "spotify" | "dailymotion" | "other">;
  "documentRefs"?: Array<{ "categoryId": string; "entryId": string }>;
  "ipId"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
  "notes"?: string;
}

export interface MetricDefinitionGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "metric_definition";
  "title": string;
  "key": string;
  "description"?: string;
  "unit"?: string;
  "category"?: string;
  "direction"?: "higher_better" | "lower_better" | "neutral";
  "aggregation"?: "latest" | "latest_per_promotion_sum" | "latest_per_promotion_average";
  "target"?: number;
  "status"?: "active" | "archived";
  "createdAt"?: string;
  "updatedAt"?: string;
  "fields"?: Record<string, unknown>;
}

export interface MetricObservationGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "metric_observation";
  "title"?: string;
  "metricId": string;
  "value": number;
  "observedAt": string;
  "note"?: string;
  "ipId"?: string;
  "assetId"?: string;
  "campaignId"?: string;
  "promotionId"?: string;
  "source"?: unknown;
  "createdAt"?: string;
  "fields"?: Record<string, unknown>;
}

export interface ContractMilestoneGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "milestone";
  "title": string;
  "engagementId": string;
  "status": "pending" | "in_progress" | "submitted" | "approved" | "paid" | "overdue" | "cancelled";
  "sequence"?: number;
  "dueDate"?: string;
  "amount"?: number;
  "currency"?: string;
  "notes"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
  "fields"?: Record<string, unknown>;
}

export interface OrganizationalUnitGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "org_unit";
  "title": string;
  "organizationId": string;
  "parentUnitId"?: string;
  "status": "active" | "inactive";
  "sortOrder"?: number;
  "actorId"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
}

export interface OrganisationGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "organisation";
  "title": string;
  "organisationType"?: string;
  "status"?: "active" | "prospect" | "inactive" | "archived";
  "website"?: string;
  "notes"?: string;
  "externalIds"?: Array<{ "system": string; "value": string; "url"?: string }>;
  "createdAt"?: string;
  "updatedAt"?: string;
  "extensions"?: Record<string, unknown>;
}

export interface PaymentGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "payment";
  "title": string;
  "engagementId": string;
  "milestoneId"?: string;
  "status": "scheduled" | "pending" | "paid" | "failed" | "refunded" | "cancelled";
  "amount": number;
  "currency"?: string;
  "method"?: string;
  "dueDate"?: string;
  "paidAt"?: string;
  "notes"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
  "fields"?: Record<string, unknown>;
}

export interface PositionGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "position";
  "title": string;
  "organizationId": string;
  "unitId": string;
  "status": "active" | "inactive";
  "responsibilities"?: Array<string>;
  "requiredCapabilities"?: Array<string>;
  "templateKey"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
}

export interface ProjectGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "project";
  "title": string;
  "status": "planned" | "active" | "blocked" | "paused" | "completed" | "archived";
  "phase"?: string;
  "priority"?: "critical" | "high" | "medium" | "low" | "someday";
  "health"?: "on_track" | "attention" | "at_risk" | "blocked" | "paused" | "completed";
  "ipId"?: string;
  "nextAction"?: string;
  "links"?: Array<{ "id": string; "kind": "lsm_project" | "external_folder" | "url" | "github_repo" | "external_file" | "document" | "wiki_page"; "label"?: string; "value": string }>;
}

export interface PromotionGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "promotion";
  "title": string;
  "assetId": string;
  "channel": "instagram" | "x" | "facebook" | "linkedin" | "linkedin_mmg" | "linkedin_personal" | "reddit" | "newsletter" | "medium" | "substack" | "mmg_website" | "youtube" | "spotify" | "dailymotion" | "tiktok" | "bluesky" | "threads" | "pinterest" | "mastodon" | "google_business" | "other";
  "status": "planned" | "scheduled" | "published" | "failed" | "cancelled";
  "body"?: string;
  "callToAction"?: string;
  "targetUrl"?: string;
  "tracking"?: { "source"?: string; "medium"?: string; "campaign"?: string; "content"?: string; "term"?: string };
  "destinationKey"?: string;
  "mediaLinks"?: Array<{ "id": string; "kind": "lsm_project" | "external_folder" | "url" | "github_repo" | "external_file" | "document" | "wiki_page"; "label"?: string; "value": string }>;
  "tags"?: Array<string>;
  "sourceIdeaId"?: string;
  "selectedAngle"?: { "id": string; "title": string; "rationale": string };
  "claimLineage"?: Array<{ "text": string; "grounding": "grounded" | "creative" | "needs_human_verification"; "sourceRefs"?: Array<string>; "sourceRecordIds"?: Array<string> }>;
  "scheduledAt"?: string;
  "approvalState"?: "draft" | "pending_review" | "approved" | "rejected";
  "provenance"?: { "sourceKind": "human" | "ai" | "integration" | "import"; "proposalId"?: string; "provider"?: string; "model"?: string; "taskVersion"?: string; "acceptedAt"?: string; "sourceRecordIds"?: Array<string> };
  "transport"?: { "provider": string; "schedulingMode"?: "provider" | "local" | "manual"; "remotePostId"?: string; "remoteChannelId"?: string; "remoteStatus"?: "draft" | "needs_approval" | "scheduled" | "sending" | "sent" | "error" | "unknown" | "awaiting_confirmation"; "synchronisedFingerprint"?: string; "outOfSync"?: boolean; "remoteDueAt"?: string; "remoteSentAt"?: string; "lastSyncedAt"?: string };
  "deliveryError"?: { "message": string; "supportUrl"?: string; "occurredAt": string };
  "publishedAt"?: string;
  "url"?: string;
  "campaignId"?: string;
}

export interface ProviderGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "provider";
  "title": string;
  "providerType"?: string;
  "status": "prospect" | "active" | "preferred" | "on_hold" | "blocked" | "archived";
  "skills"?: Array<string>;
  "platforms"?: Array<string>;
  "contactEmail"?: string;
  "website"?: string;
  "rating"?: number;
  "notes"?: string;
  "tags"?: Array<string>;
  "createdAt"?: string;
  "updatedAt"?: string;
  "fields"?: Record<string, unknown>;
}

export interface PublicationGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "publication";
  "title": string;
  "assetId": string;
  "platform": "mmg_website" | "medium" | "substack" | "zenodo" | "orcid" | "researchgate" | "philarchive" | "google_scholar" | "ssrn" | "github" | "book_retailer" | "other";
  "status": "draft" | "scheduled" | "published" | "failed" | "withdrawn";
  "publishedAt"?: string;
  "url"?: string;
  "doi"?: string;
}

export interface RelationshipGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "relationship";
  "relationshipType": "explained_by" | "explains" | "derived_from" | "belongs_to_series" | "implements" | "hosts" | "promotes" | "related_media" | "depends_on" | "blocks" | "supersedes" | "references" | "authored_by" | "owned_by" | "part_of" | "distributed_as" | "released_as" | "version_of" | "other";
  "status"?: "active" | "proposed" | "deprecated" | "removed";
  "from": { "entityId": string; "entityType"?: string };
  "to": { "entityId": string; "entityType"?: string };
  "note"?: string;
  "externalIds"?: Array<{ "system": string; "value": string; "url"?: string }>;
  "createdAt"?: string;
  "updatedAt"?: string;
  "extensions"?: Record<string, unknown>;
}

export interface ReleaseGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "release";
  "title": string;
  "assetId"?: string;
  "versionId"?: string;
  "status": "planned" | "in_progress" | "released" | "yanked";
  "channel"?: string;
  "releasedAt"?: string;
  "notes"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
  "extensions"?: Record<string, unknown>;
}

export interface ReportGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "report";
  "title": string;
  "reportType": string;
  "status"?: "draft" | "final" | "archived";
  "generatedAt"?: string;
  "summary"?: string;
  "markdownPath"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
  "extensions"?: Record<string, unknown>;
}

export interface ReviewGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "review";
  "title": string;
  "submissionId": string;
  "status": "pending" | "approved" | "changes_requested" | "rejected";
  "reviewer"?: string;
  "decision"?: string;
  "comments"?: string;
  "reviewedAt"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
  "fields"?: Record<string, unknown>;
}

export interface RevisionRequestGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "revision";
  "title": string;
  "submissionId": string;
  "status": "open" | "in_progress" | "resolved" | "cancelled";
  "description"?: string;
  "requestedAt"?: string;
  "dueDate"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
  "fields"?: Record<string, unknown>;
}

export interface RightsProfileGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "rights";
  "title": string;
  "status": "draft" | "active" | "expired" | "revoked";
  "scope"?: string;
  "exclusivity"?: "exclusive" | "non_exclusive";
  "territory"?: string;
  "term"?: string;
  "usage"?: Array<string>;
  "notes"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
  "fields"?: Record<string, unknown>;
}

export interface SOEGenerated {
  "$schema"?: string;
  "id": string;
  "entityType": "soe";
  "schemaVersion": "1.0.0";
  "title": string;
  "slug": string;
  "description"?: string;
  "status": "enabled" | "disabled";
  "siteOrigin": string;
  "endpoint": string;
  "bucket": string;
  "namespace": string;
  "localWorkingDirectory"?: string;
  "ipId"?: string;
  "projectId"?: string;
  "assetRoots": Array<string>;
  "datasets": Array<{ "file": string; "identityField": string; "titleField": string; "kind": "records" | "categories" }>;
  "relationships"?: Record<string, unknown>;
  "sync"?: { "sourceGeneration"?: unknown; "sourcePublicationId"?: unknown; "isolatedGeneration"?: unknown; "isolatedPublicationId"?: unknown; "updatedAt"?: string };
  "createdAt"?: string;
  "updatedAt"?: string;
}

export interface SourceGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "source";
  "title": string;
  "sourceType": "git_repository" | "local_file" | "managed_file" | "website" | "doi" | "url" | "other";
  "managementMode": "managed" | "external_reference";
  "authority"?: string;
  "assetId": string;
  "location"?: { "pathAlias"?: string; "relativePath"?: string; "url"?: string };
  "remote"?: { "url"?: string };
}

export interface SprintGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "sprint";
  "title": string;
  "status": "planned" | "active" | "completed" | "archived";
  "goal"?: string;
  "projectId"?: string;
  "ipId"?: string;
  "startAt"?: string;
  "endAt"?: string;
  "capacityHours"?: number;
  "completedAt"?: string;
  "summary"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
}

export interface DeliverableSubmissionGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "submission";
  "title": string;
  "engagementId": string;
  "milestoneId"?: string;
  "status": "submitted" | "in_review" | "accepted" | "rejected" | "revision_requested";
  "version"?: number;
  "submittedAt"?: string;
  "deliverableUrl"?: string;
  "notes"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
  "fields"?: Record<string, unknown>;
}

export interface TaskGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "task";
  "title": string;
  "description"?: string;
  "taskType"?: string;
  "status": "inbox" | "backlog" | "planned" | "in_progress" | "blocked" | "founder_review" | "approved" | "scheduled" | "completed" | "rejected" | "cancelled" | "archived";
  "priority"?: "critical" | "high" | "medium" | "low" | "someday";
  "urgency"?: "urgent" | "normal" | "someday";
  "dueAt"?: string;
  "startAt"?: string;
  "completedAt"?: string;
  "scheduledStart"?: string;
  "scheduledEnd"?: string;
  "allDay"?: boolean;
  "isMilestone"?: boolean;
  "reminders"?: Array<{ "minutesBefore": number; "firedAt"?: string }>;
  "color"?: string;
  "estimateHours"?: number;
  "assignee"?: string;
  "projectId"?: string;
  "sprintId"?: string;
  "assetId"?: string;
  "ipId"?: string;
  "parentTaskId"?: string;
  "boardId"?: string;
  "boardColumn"?: string;
  "rank"?: number;
  "dependsOn"?: Array<string>;
  "tags"?: Array<string>;
  "checklist"?: Array<{ "id": string; "text": string; "done": boolean }>;
  "fields"?: Record<string, unknown>;
  "reviewState"?: "requires_review" | "under_review" | "changes_required" | "approved" | "final";
  "assignment"?: { "lifecycle"?: "proposed" | "accepted" | "planned" | "delegated" | "executing" | "awaiting_review" | "revision_required" | "failed" | "completed" | "paused" | "blocked" | "awaiting_credentials" | "awaiting_approval" | "canceled" | "indeterminate"; "workKind"?: "software" | "research" | "writing" | "marketing" | "operations" | "creative" | "general"; "requesterEmployeeId"?: string; "assigneeEmployeeId"?: string; "supervisorEmployeeId"?: string; "acceptanceCriteria"?: string; "instructionRevision"?: string; "budgetReserved"?: number; "objectiveHash"?: string; "cancelRequested"?: boolean; "cancelConfirmed"?: boolean; "inputRefs"?: Array<string>; "outputRefs"?: Array<string>; "capabilityId"?: string; "capabilityGapId"?: string; "implementationTaskId"?: string; "blockedReason"?: string; "acceptedAt"?: string; "routedFromEmployeeId"?: string; "routedReason"?: string; "resumePolicy"?: "after_verification"; "workSpecId"?: string; "workStepId"?: string; "queueOrder"?: number; "evidence"?: Array<{ "kind": string; "ref": string; "note"?: string; "independent"?: boolean }> };
  "originatingPrompt"?: { "text": string; "sentAt": string; "employeeId"?: string; "attachments"?: Array<{ "id": string; "name"?: string; "kind"?: string; "mimeType"?: string; "byteSize"?: number; "stagedPath"?: string; "libraryRelativePath"?: string }> };
}

export interface VersionGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "version";
  "title"?: string;
  "assetId": string;
  "label": string;
  "status"?: "draft" | "current" | "superseded" | "archived";
  "releasedAt"?: string;
  "changelog"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
  "extensions"?: Record<string, unknown>;
}

export interface WorkforceActivityEventGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "workforce_event";
  "title": string;
  "organizationId": string;
  "at": string;
  "category": string;
  "description"?: string;
  "actorEmployeeId"?: string;
  "assignmentTaskId"?: string;
  "executionId"?: string;
  "correlationId"?: string;
  "severity"?: "info" | "attention" | "exception";
  "confidentiality"?: "business" | "technical";
  "artifactRefs"?: Array<string>;
  "evidenceRefs"?: Array<string>;
  "projectId"?: string;
  "unitId"?: string;
  "detail"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
}

export interface WorkforceExecutionGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "workforce_execution";
  "title": string;
  "organizationId": string;
  "assignmentTaskId": string;
  "employeeId": string;
  "providerId": string;
  "modelId"?: string;
  "sessionId"?: string;
  "resumeRef"?: string;
  "processState": "idle" | "planning" | "working" | "waiting_for_dependency" | "awaiting_approval" | "reviewing" | "blocked" | "paused" | "completed" | "failed" | "unreachable" | "unknown" | "indeterminate";
  "instructionRevision"?: string;
  "cancelRequested"?: boolean;
  "cancelConfirmed"?: boolean;
  "duplicateGuard"?: string;
  "missingTelemetry"?: Array<string>;
  "liveVerified"?: boolean;
  "usage"?: { "tokens"?: number; "reportedCost"?: number; "estimatedCost"?: number; "billingKind"?: "subscription" | "metered" | "local" | "unknown"; "localMs"?: number; "costPrecision"?: "reported" | "estimated" | "unknown" };
  "evidenceRefs"?: Array<string>;
  "createdAt"?: string;
  "updatedAt"?: string;
}

export interface WorkforcePlanGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "workforce_plan";
  "title": string;
  "organizationId": string;
  "assignmentTaskId": string;
  "revisionReason"?: string;
  "estimateNote"?: string;
  "nextMilestone"?: string;
  "stages": Array<{ "id": string; "title": string; "state": "planned" | "in_progress" | "verified_completed" | "blocked" | "superseded"; "dependsOnStageIds"?: Array<string> }>;
  "createdAt"?: string;
  "updatedAt"?: string;
}

export interface WorkforceChangeProposalGenerated {
  "$schema": string;
  "schemaVersion": "1.0.0";
  "id": string;
  "entityType": "workforce_proposal";
  "title": string;
  "organizationId": string;
  "state": "draft" | "awaiting_approval" | "approved" | "rejected" | "revision_requested" | "applied" | "failed";
  "proposerEmployeeId"?: string;
  "rationale"?: string;
  "benefit"?: string;
  "risks"?: string;
  "costEstimate"?: number;
  "approvingAuthority"?: string;
  "operations": Array<{ "op": "create_unit" | "create_position" | "hire" | "deactivate" | "reparent" | "set_permissions" | "set_provider" | "set_instructions" | "increase_budget" | "assign_recurring" | "create_skill" | "revise_skill" | "retire_skill" | "assign_skill" | "unassign_skill" | "edit_wiki_schema"; "name"?: string; "title"?: string; "unitId"?: string; "parentUnitId"?: string; "positionId"?: string; "employeeId"?: string; "reportsToEmployeeId"?: string; "actorKind"?: string; "providerId"?: string; "modelId"?: string; "instructionsDocumentId"?: string; "permissions"?: Array<string>; "responsibilities"?: Array<string>; "requiredCapabilities"?: Array<string>; "amount"?: number; "templateKey"?: string; "skillId"?: string; "version"?: string; "skillMarkdown"?: string; "target"?: "employee" | "position" | "org_unit"; "targetId"?: string; "knowledgeScope"?: { "organization"?: boolean; "projectIds"?: Array<string>; "restricted"?: boolean }; "fallbackProviderId"?: string; "allowedProjectIds"?: Array<string>; "budgetPolicyId"?: string; "concurrencyLimit"?: number; "maxDelegationDepth"?: number; "operationalBoundaries"?: Array<string>; "scope"?: "organization" | "unit" | "employee" | "assignment"; "scopeId"?: string; "policyId"?: string; "perAssignmentLimit"?: number; "perExecutionLimit"?: number; "allowPaidFallback"?: boolean; "allowedHighImpact"?: Array<string> }>;
  "failure"?: string;
  "appliedSummary"?: string;
  "createdAt"?: string;
  "updatedAt"?: string;
}
