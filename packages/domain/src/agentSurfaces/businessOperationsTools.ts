/**
 * Business Operations tools — CRM + Extensible Lead-Following + Publishing + Website (I41 / I58).
 * Prepare/list/get only. No purchases, email sending, auto-publish, or live crawl claims.
 */

export const BUSINESS_OPS_READ_TOOLS = [
  'listBusinessOperations',
  'getBusinessParty',
  'listLeads',
  'getLead',
  'listOperationalDeadlines',
  'listPublications',
  'listWebsites',
  'searchBusinessRelationships',
] as const;

export const BUSINESS_OPS_WRITE_TOOLS = [
  'prepareBusinessParty',
  'prepareBusinessInteraction',
  'prepareLeadCreate',
  'prepareLeadStateUpdate',
  'prepareOperationalDeadline',
  'prepareCrmOpportunity',
  'prepareEmailRelationshipIngest',
  'preparePublication',
  'preparePublicationStage',
  'prepareWebsiteProperty',
  'prepareWebsiteHealthCheck',
  'prepareWebsiteFindingHandoff',
] as const;

export const BUSINESS_OPS_TOOL_NAMES = [
  ...BUSINESS_OPS_READ_TOOLS,
  ...BUSINESS_OPS_WRITE_TOOLS,
] as const;

export const BUSINESS_OPS_LOOP_SYSTEM = [
  'Business Operations tools: listBusinessOperations, getBusinessParty, listLeads, getLead, prepareLeadCreate, prepareLeadStateUpdate, prepareBusinessParty, prepareBusinessInteraction, listOperationalDeadlines, prepareOperationalDeadline, prepareCrmOpportunity, prepareEmailRelationshipIngest, listPublications, preparePublication, preparePublicationStage, listWebsites, prepareWebsiteProperty, prepareWebsiteHealthCheck, prepareWebsiteFindingHandoff, searchBusinessRelationships.',
  'Lead-Following tracks every lead across extensible stages (new, initiating, waiting_their_reply, needs_our_reply, in_discussion, proposal_review, negotiating, sealed, executing, paused, closed_won, closed_lost, or custom library stages), subState/roundLabel, ballInCourt (us/them/mutual/none), email threads, and follow-up deadlines.',
  'Do not invent contacts or DOIs. Cite lead/party/publication/finding ids. No auto-purchase, unapproved email sending, auto-publish, or live crawl. HITL required for outbound email and public distribution. Campaigns stay in Channel Intelligence.',
].join(' ');

export type BusinessOpsToolResult = { ok: boolean; output: unknown };

export type BusinessOpsToolView = {
  list: () => Record<string, unknown>;
  getParty: (partyId: string) => Record<string, unknown>;
  listLeads?: (filter?: Record<string, unknown>) => Record<string, unknown>;
  getLead?: (leadId: string) => Record<string, unknown>;
  prepareLeadCreate?: (input: Record<string, unknown>) => Record<string, unknown>;
  prepareLeadStateUpdate?: (input: Record<string, unknown>) => Record<string, unknown>;
  prepareParty: (input: Record<string, unknown>) => Record<string, unknown>;
  prepareInteraction: (input: Record<string, unknown>) => Record<string, unknown>;
  listDeadlines: () => Record<string, unknown>;
  prepareDeadline: (input: Record<string, unknown>) => Record<string, unknown>;
  prepareOpportunity: (input: Record<string, unknown>) => Record<string, unknown>;
  ingestEmail: () => Record<string, unknown>;
  listPublications: () => Record<string, unknown>;
  preparePublication: (input: Record<string, unknown>) => Record<string, unknown>;
  preparePublicationStage: (input: Record<string, unknown>) => Record<string, unknown>;
  listWebsites: () => Record<string, unknown>;
  prepareWebsite: (input: Record<string, unknown>) => Record<string, unknown>;
  prepareWebsiteHealth: (propertyId?: string) => Record<string, unknown>;
  prepareWebsiteHandoff: (input: Record<string, unknown>) => Record<string, unknown>;
  search: (query: string) => Record<string, unknown>;
};

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function executeBusinessOpsTool(
  view: BusinessOpsToolView,
  request: Record<string, unknown>,
  options: { actorEmployeeId: string; allowWrites?: boolean },
): Promise<BusinessOpsToolResult> {
  const tool = str(request.tool);
  if ((BUSINESS_OPS_WRITE_TOOLS as readonly string[]).includes(tool) && options.allowWrites === false) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }

  switch (tool) {
    case 'listBusinessOperations':
      return { ok: true, output: view.list() };
    case 'getBusinessParty': {
      const partyId = str(request.partyId);
      if (!partyId) return { ok: false, output: { message: 'getBusinessParty needs partyId.' } };
      const output = view.getParty(partyId);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'listLeads': {
      if (!view.listLeads) {
        return { ok: false, output: { message: 'listLeads is not available in this workspace.' } };
      }
      return { ok: true, output: view.listLeads(request) };
    }
    case 'getLead': {
      if (!view.getLead) {
        return { ok: false, output: { message: 'getLead is not available in this workspace.' } };
      }
      const leadId = str(request.leadId);
      if (!leadId) return { ok: false, output: { message: 'getLead needs leadId.' } };
      const output = view.getLead(leadId);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareLeadCreate': {
      if (!view.prepareLeadCreate) {
        return { ok: false, output: { message: 'prepareLeadCreate is not available in this workspace.' } };
      }
      const output = view.prepareLeadCreate({ ...request, actor: options.actorEmployeeId });
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareLeadStateUpdate': {
      if (!view.prepareLeadStateUpdate) {
        return { ok: false, output: { message: 'prepareLeadStateUpdate is not available in this workspace.' } };
      }
      const leadId = str(request.leadId);
      if (!leadId) return { ok: false, output: { message: 'prepareLeadStateUpdate needs leadId.' } };
      const output = view.prepareLeadStateUpdate({ ...request, actor: options.actorEmployeeId });
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareBusinessParty': {
      const output = view.prepareParty(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareBusinessInteraction': {
      const output = view.prepareInteraction(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'listOperationalDeadlines':
      return { ok: true, output: view.listDeadlines() };
    case 'prepareOperationalDeadline': {
      const output = view.prepareDeadline(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareCrmOpportunity': {
      const output = view.prepareOpportunity(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareEmailRelationshipIngest': {
      const output = view.ingestEmail();
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'listPublications':
      return { ok: true, output: view.listPublications() };
    case 'preparePublication': {
      const output = view.preparePublication(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'preparePublicationStage': {
      const output = view.preparePublicationStage(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'listWebsites':
      return { ok: true, output: view.listWebsites() };
    case 'prepareWebsiteProperty': {
      const output = view.prepareWebsite(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareWebsiteHealthCheck': {
      const propertyId = str(request.propertyId) || undefined;
      const output = view.prepareWebsiteHealth(propertyId);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareWebsiteFindingHandoff': {
      const output = view.prepareWebsiteHandoff(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'searchBusinessRelationships': {
      const query = str(request.query ?? request.prompt ?? 'What operational work matters?');
      return { ok: true, output: view.search(query) };
    }
    default:
      return { ok: false, output: { message: `Unknown Business Operations tool: ${tool}` } };
  }
}
