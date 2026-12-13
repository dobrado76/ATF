import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_JARVIS_PERSONAS,
  DEFAULT_JARVIS_PERSONA_ID,
  JARVIS_PERSONAS_SCHEMA,
  JARVIS_SAFETY_PREAMBLE,
  composeJarvisSystemPrompt,
  createDefaultJarvisPersonaStore,
  formatJarvisDateContext,
  normaliseJarvisPersonaStore,
  resolveActiveJarvisPersona,
} from './personas.js';

describe('jarvis personas domain', () => {
  it('seeds built-in starter personas with Default Jarvis active', () => {
    const store = createDefaultJarvisPersonaStore('2026-12-01T00:00:00.000Z');
    expect(store.schema).toBe(JARVIS_PERSONAS_SCHEMA);
    expect(store.version).toBe(1);
    expect(store.activePersonaId).toBe(DEFAULT_JARVIS_PERSONA_ID);
    expect(store.personas.map((p) => p.id)).toEqual(BUILT_IN_JARVIS_PERSONAS.map((p) => p.id));
    expect(store.personas.every((p) => p.isBuiltIn)).toBe(true);
  });

  it('normalises invalid or missing persona store back to defaults', () => {
    expect(normaliseJarvisPersonaStore(null).activePersonaId).toBe(DEFAULT_JARVIS_PERSONA_ID);
    expect(normaliseJarvisPersonaStore({ personas: [] }).personas.length).toBe(
      BUILT_IN_JARVIS_PERSONAS.length,
    );
  });

  it('falls back to default persona when activePersonaId points to a missing id', () => {
    const store = normaliseJarvisPersonaStore({
      schema: JARVIS_PERSONAS_SCHEMA,
      version: 1,
      activePersonaId: 'missing-id',
      personas: createDefaultJarvisPersonaStore().personas,
    });
    expect(store.activePersonaId).toBe(DEFAULT_JARVIS_PERSONA_ID);
    expect(resolveActiveJarvisPersona({ ...store, activePersonaId: 'nonexistent' }).id).toBe(
      DEFAULT_JARVIS_PERSONA_ID,
    );
  });

  it('clamps temperature and strips invalid voice values', () => {
    const store = normaliseJarvisPersonaStore({
      activePersonaId: 'custom-1',
      personas: [
        {
          id: 'custom-1',
          name: 'Custom',
          description: 'Test',
          systemPrompt: 'Be concise.',
          voice: 'not-a-voice',
          temperature: 9.5,
        },
      ],
    });
    expect(store.personas[0]?.voice).toBeUndefined();
    expect(store.personas[0]?.temperature).toBe(2);
  });

  it('composes active persona systemPrompt with non-negotiable BCC HITL safety preamble', () => {
    const composed = composeJarvisSystemPrompt({
      systemPrompt: 'Speak like a sharp executive advisor.',
    });
    expect(composed).toContain(JARVIS_SAFETY_PREAMBLE);
    expect(composed).toMatch(/Never publish, send, approve, delete, or deploy/i);
    expect(composed).toMatch(/HITL/i);
    expect(composed).toContain('Speak like a sharp executive advisor.');
  });

  it('production Ask/Agent prompts (JARVIS_SAFETY_PREAMBLE) carry Folio news access guardrails', () => {
    expect(JARVIS_SAFETY_PREAMBLE).toMatch(/listNewsFeeds|searchNews|getNewsFolioSummary/);
    expect(JARVIS_SAFETY_PREAMBLE).toMatch(/refreshNewsFolio/);
    expect(JARVIS_SAFETY_PREAMBLE).toMatch(/News Folio/i);
    expect(JARVIS_SAFETY_PREAMBLE).toMatch(/no news access/i);
    const composed = composeJarvisSystemPrompt({
      systemPrompt: 'Stay brief.',
    });
    expect(composed).toMatch(/listNewsFeeds|searchNews|getNewsFolioSummary/);
    expect(composed).toMatch(/refreshNewsFolio/);
    expect(composed).toMatch(/no news access/i);
    expect(composed).toMatch(/Folio/i);
  });

  it('production Ask/Agent prompts (JARVIS_SAFETY_PREAMBLE) carry Live Web Access (searchWeb/fetchWebPage) guardrails for all built-in and custom personas', () => {
    expect(JARVIS_SAFETY_PREAMBLE).toMatch(/searchWeb/);
    expect(JARVIS_SAFETY_PREAMBLE).toMatch(/fetchWebPage/);
    expect(JARVIS_SAFETY_PREAMBLE).toMatch(/Live Web Access/i);
    expect(JARVIS_SAFETY_PREAMBLE).toMatch(/cite/i);
    expect(BUILT_IN_JARVIS_PERSONAS[0]!.systemPrompt).toMatch(/searchWeb/);
    expect(BUILT_IN_JARVIS_PERSONAS[0]!.systemPrompt).toMatch(/fetchWebPage/);

    for (const builtIn of BUILT_IN_JARVIS_PERSONAS) {
      const composed = composeJarvisSystemPrompt(builtIn);
      expect(composed).toMatch(/searchWeb/);
      expect(composed).toMatch(/fetchWebPage/);
      expect(composed).toMatch(/Live Web Access/i);
    }

    const customComposed = composeJarvisSystemPrompt({
      systemPrompt: 'Respond with crisp bullet points.',
    });
    expect(customComposed).toMatch(/searchWeb/);
    expect(customComposed).toMatch(/fetchWebPage/);
    expect(customComposed).toContain('Respond with crisp bullet points.');
  });

  it('falls back to built-in default prompt when persona is missing or empty', () => {
    const composed = composeJarvisSystemPrompt(null);
    expect(composed).toContain(JARVIS_SAFETY_PREAMBLE);
    expect(composed).toContain(BUILT_IN_JARVIS_PERSONAS[0]!.systemPrompt);
  });

  it('includes current local date, day of week, and timezone in composed system prompt', () => {
    const fixedNow = new Date('2026-12-05T00:00:00.000Z');
    const dateLine = formatJarvisDateContext(fixedNow, 'UTC');
    expect(dateLine).toContain('Saturday');
    expect(dateLine).toContain('2026-12-05');
    expect(dateLine).toContain('UTC');

    const composed = composeJarvisSystemPrompt(null, { now: fixedNow, timeZone: 'UTC' });
    expect(composed).toContain('Saturday, 2026-12-05');
    expect(composed).toContain('timezone: UTC');
    expect(composed).toContain('listCalendarEvents');
  });
});
