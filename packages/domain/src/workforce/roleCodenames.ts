/**
 * Approved MMG role codenames (Cosner / Softeng scheme).
 *
 * Job titles stay formal (`employee.title` / position title).
 * `employee.name` is the short handle shown in the People rail, chat, and presence.
 *
 * Spellings: Cosner (not Costner), Softeng (not Sofeng).
 * Demo libraries keep their own character names — do not rewrite demos to these handles.
 */

export const APPROVED_ROLE_CODENAMES = [
  'Cosner',
  'Softeng',
  'Quade',
  'Knorator',
  'Marq',
  'Cana',
  'Reach',
  'Leman',
  'Chev',
  'Quill',
  'Glyph',
  'Revan',
] as const;

export type ApprovedRoleCodename = (typeof APPROVED_ROLE_CODENAMES)[number];

/** Primary templateKey → default hire display name. */
export const TEMPLATE_ROLE_CODENAMES: Readonly<Record<string, ApprovedRoleCodename>> = {
  chief_of_staff: 'Cosner',
  software_engineer: 'Softeng',
  qa_engineer: 'Quade',
  knowledge_curator: 'Knorator',
  marketing_manager: 'Marq',
  marketing_coordinator: 'Marq',
  campaign_analyst: 'Cana',
  audience_channel_researcher: 'Reach',
  chief_editor: 'Chev',
  content_writer: 'Quill',
  writing_partner: 'Quill',
  graphic_designer: 'Glyph',
  audience_review_analyst: 'Revan',
  critical_reviewer: 'Revan',
  independent_reviewer: 'Revan',
};

/**
 * Title fallbacks for seats that may lack `templateKey` (as on the MMG chart)
 * or use a short title such as Writer / Lead Manager.
 */
const TITLE_ROLE_CODENAMES: ReadonlyArray<{ pattern: RegExp; name: ApprovedRoleCodename }> = [
  { pattern: /^chief of staff$/i, name: 'Cosner' },
  { pattern: /^software engineer$/i, name: 'Softeng' },
  { pattern: /^quality assurance engineer$/i, name: 'Quade' },
  { pattern: /^qa engineer$/i, name: 'Quade' },
  { pattern: /^knowledge curator$/i, name: 'Knorator' },
  { pattern: /^marketing manager$/i, name: 'Marq' },
  { pattern: /^marketing coordinator$/i, name: 'Marq' },
  { pattern: /^campaign analyst$/i, name: 'Cana' },
  { pattern: /^audience(?:\s*&\s*|\s+and\s+)channel researcher$/i, name: 'Reach' },
  { pattern: /^lead manager$/i, name: 'Leman' },
  { pattern: /^chief editor$/i, name: 'Chev' },
  { pattern: /^(?:content\s+)?writer(?:\s*&\s*editor)?$/i, name: 'Quill' },
  { pattern: /^writing partner$/i, name: 'Quill' },
  { pattern: /^graphic designer$/i, name: 'Glyph' },
  { pattern: /^audience review analyst$/i, name: 'Revan' },
  { pattern: /^critical reviewer$/i, name: 'Revan' },
  { pattern: /^independent reviewer$/i, name: 'Revan' },
];

/** Resolve the suggested hire handle for a template and/or role title. */
export function suggestedRoleCodename(input: {
  templateKey?: string | null;
  title?: string | null;
}): ApprovedRoleCodename | undefined {
  const key = input.templateKey?.trim();
  if (key && TEMPLATE_ROLE_CODENAMES[key]) return TEMPLATE_ROLE_CODENAMES[key];
  const title = input.title?.trim() ?? '';
  if (!title) return undefined;
  for (const row of TITLE_ROLE_CODENAMES) {
    if (row.pattern.test(title)) return row.name;
  }
  return undefined;
}

/**
 * Prefill a hire/edit name field without clobbering a custom value.
 * Updates when empty, or when the field still holds the previous suggestion.
 */
export function nextSuggestedHireName(
  currentName: string,
  suggestion: string | undefined,
  previousSuggestion?: string,
): string {
  if (!suggestion) return currentName;
  const trimmed = currentName.trim();
  if (!trimmed) return suggestion;
  if (previousSuggestion && trimmed === previousSuggestion) return suggestion;
  return currentName;
}
