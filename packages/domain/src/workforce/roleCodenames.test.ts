import { describe, expect, it } from 'vitest';
import {
  APPROVED_ROLE_CODENAMES,
  TEMPLATE_ROLE_CODENAMES,
  nextSuggestedHireName,
  suggestedRoleCodename,
} from './roleCodenames.js';

describe('roleCodenames', () => {
  it('maps known templates to the approved Cosner/Softeng scheme spellings', () => {
    expect(TEMPLATE_ROLE_CODENAMES.chief_of_staff).toBe('Cosner');
    expect(TEMPLATE_ROLE_CODENAMES.software_engineer).toBe('Softeng');
    expect(TEMPLATE_ROLE_CODENAMES.qa_engineer).toBe('Quade');
    expect(TEMPLATE_ROLE_CODENAMES.knowledge_curator).toBe('Knorator');
    expect(TEMPLATE_ROLE_CODENAMES.marketing_manager).toBe('Marq');
    expect(TEMPLATE_ROLE_CODENAMES.campaign_analyst).toBe('Cana');
    expect(TEMPLATE_ROLE_CODENAMES.audience_channel_researcher).toBe('Reach');
    expect(TEMPLATE_ROLE_CODENAMES.chief_editor).toBe('Chev');
    expect(TEMPLATE_ROLE_CODENAMES.content_writer).toBe('Quill');
    expect(TEMPLATE_ROLE_CODENAMES.graphic_designer).toBe('Glyph');
    expect(TEMPLATE_ROLE_CODENAMES.audience_review_analyst).toBe('Revan');

    expect(suggestedRoleCodename({ templateKey: 'software_engineer' })).toBe('Softeng');
    expect(suggestedRoleCodename({ templateKey: 'chief_of_staff' })).toBe('Cosner');
    // Explicit spelling guards
    expect(suggestedRoleCodename({ templateKey: 'software_engineer' })).not.toBe('Sofeng');
    expect(suggestedRoleCodename({ templateKey: 'chief_of_staff' })).not.toBe('Costner');
  });

  it('lists every approved codename exactly once in the public set', () => {
    expect([...APPROVED_ROLE_CODENAMES]).toEqual([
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
    ]);
  });

  it('falls back to role title when templateKey is missing (MMG Lead Manager → Leman)', () => {
    expect(suggestedRoleCodename({ title: 'Lead Manager' })).toBe('Leman');
    expect(suggestedRoleCodename({ title: 'Chief of Staff' })).toBe('Cosner');
    expect(suggestedRoleCodename({ title: 'Chief Editor' })).toBe('Chev');
    expect(suggestedRoleCodename({ title: 'Graphic Designer' })).toBe('Glyph');
    expect(suggestedRoleCodename({ title: 'Writer' })).toBe('Quill');
  });

  it('prefills empty names and preserves custom overrides', () => {
    expect(nextSuggestedHireName('', 'Softeng')).toBe('Softeng');
    expect(nextSuggestedHireName('  ', 'Softeng')).toBe('Softeng');
    expect(nextSuggestedHireName('Softeng', 'Quade', 'Softeng')).toBe('Quade');
    expect(nextSuggestedHireName('Ada', 'Softeng', 'Softeng')).toBe('Ada');
    expect(nextSuggestedHireName('Ada', 'Softeng')).toBe('Ada');
  });
});
