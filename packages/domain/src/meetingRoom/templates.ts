import type { MeetingTemplateId } from './types.js';

export type MeetingTemplate = {
  id: MeetingTemplateId;
  title: string;
  purpose: string;
  suggestedRoles: string[];
  agendaTitles: string[];
  expectedOutputs: string[];
};

export const MEETING_TEMPLATES: readonly MeetingTemplate[] = [
  {
    id: 'executive-strategy',
    title: 'Executive Strategy',
    purpose: 'Align on organisational direction and priorities.',
    suggestedRoles: ['Chief of Staff', 'Strategy', 'Finance'],
    agendaTitles: ['Context', 'Options', 'Risks', 'Decision', 'Next steps'],
    expectedOutputs: ['decision_proposal', 'action_items'],
  },
  {
    id: 'technical-architecture',
    title: 'Technical Architecture Review',
    purpose: 'Review design options with engineering judgment.',
    suggestedRoles: ['Chief of Staff', 'CTO', 'Architect'],
    agendaTitles: ['Problem', 'Constraints', 'Options', 'Trade-offs', 'Recommendation'],
    expectedOutputs: ['decision_proposal', 'open_questions'],
  },
  {
    id: 'research-committee',
    title: 'Research Committee',
    purpose: 'Evaluate evidence and research priorities.',
    suggestedRoles: ['Chief of Staff', 'Research Director', 'Analyst'],
    agendaTitles: ['Question', 'Evidence', 'Gaps', 'Methods', 'Next experiments'],
    expectedOutputs: ['action_items', 'open_questions'],
  },
  {
    id: 'creative-editorial',
    title: 'Creative Editorial Board',
    purpose: 'Editorial direction and creative quality.',
    suggestedRoles: ['Chief of Staff', 'Creative Lead', 'Editor'],
    agendaTitles: ['Brief', 'Draft review', 'Tone', 'Cuts', 'Ship criteria'],
    expectedOutputs: ['action_items', 'decision_proposal'],
  },
  {
    id: 'marketing-planning',
    title: 'Marketing Planning',
    purpose: 'Campaign planning with channel constraints.',
    suggestedRoles: ['Chief of Staff', 'Marketing Director', 'Copywriter'],
    agendaTitles: ['Objective', 'Audience', 'Channels', 'Budget', 'Approvals'],
    expectedOutputs: ['action_items'],
  },
  {
    id: 'incident-investigation',
    title: 'Incident Investigation',
    purpose: 'Understand cause and containment without blame theatre.',
    suggestedRoles: ['Chief of Staff', 'Ops', 'Engineering'],
    agendaTitles: ['Timeline', 'Impact', 'Hypotheses', 'Containment', 'Follow-up'],
    expectedOutputs: ['action_items', 'open_questions'],
  },
  {
    id: 'project-kickoff',
    title: 'Project Kickoff',
    purpose: 'Align scope, owners and first milestones.',
    suggestedRoles: ['Chief of Staff', 'Project Lead'],
    agendaTitles: ['Goal', 'Scope', 'Roles', 'Risks', 'First sprint'],
    expectedOutputs: ['action_items'],
  },
  {
    id: 'retrospective',
    title: 'Retrospective',
    purpose: 'Learn from a completed cycle.',
    suggestedRoles: ['Chief of Staff', 'Team leads'],
    agendaTitles: ['What went well', 'What hurt', 'Experiments', 'Commitments'],
    expectedOutputs: ['action_items'],
  },
  {
    id: 'investment-scenario',
    title: 'Investment / Scenario Review',
    purpose: 'Compare scenarios with explicit assumptions.',
    suggestedRoles: ['Chief of Staff', 'Finance', 'Strategy'],
    agendaTitles: ['Assumptions', 'Scenarios', 'Sensitivities', 'Recommendation'],
    expectedOutputs: ['decision_proposal', 'open_questions'],
  },
  {
    id: 'manuscript-development',
    title: 'Manuscript Development',
    purpose: 'Editorial development for long-form work.',
    suggestedRoles: ['Chief of Staff', 'Editor', 'Author liaison'],
    agendaTitles: ['Structure', 'Voice', 'Evidence', 'Cuts', 'Next draft'],
    expectedOutputs: ['action_items'],
  },
  {
    id: 'scientific-peer-review',
    title: 'Scientific Peer Review',
    purpose: 'Evidence-grounded critique before external submission.',
    suggestedRoles: ['Chief of Staff', 'Research Director', 'Methodologist'],
    agendaTitles: ['Claim', 'Methods', 'Limitations', 'Evidence gaps', 'Revision plan'],
    expectedOutputs: ['open_questions', 'action_items'],
  },
] as const;

export function meetingTemplateById(id: string): MeetingTemplate | undefined {
  return MEETING_TEMPLATES.find((item) => item.id === id);
}
