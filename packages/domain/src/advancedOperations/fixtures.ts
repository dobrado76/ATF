import {
  ADVANCED_OPS_SCHEMA,
  ADVANCED_OPS_SCHEMA_VERSION,
  type AdvancedOperationsStore,
  type AdvancedScaffold,
} from './types.js';

function scaffolds(now: string): AdvancedScaffold[] {
  const rows = [
    ['localisation', 'Translation & Localisation (Phase 4)'],
    ['preservation', 'Digital Preservation (Phase 3)'],
    ['commerce', 'Commerce & Fulfilment (Phase 8)'],
    ['education', 'Education & Learning (Phase 11)'],
    ['product_release', 'Product Release Lifecycle (Phase 2)'],
    ['security', 'Cybersecurity & Privacy (Phase 6)'],
    ['equipment', 'Equipment & Infrastructure (Phase 7)'],
    ['experiments', 'Experimental Research (Phase 5)'],
    ['membership', 'Membership & Audience (Phase 9)'],
    ['royalties', 'Royalty & Contributors (Phase 10)'],
    ['partnerships', 'Partnerships & Sponsorship (Phase 12)'],
  ] as const;
  return rows.map(([domain, title]) => ({
    id: `adv-scaffold-${domain}`,
    domain,
    title,
    status: 'not_ready',
    summary: `${title} — shared advanced-operations slot; workflow not ready in I42 M1.`,
    phaseReady: false as const,
    createdAt: now,
    updatedAt: now,
  }));
}

const CHOIR_BODY = `## Scene 4: The pump hall

Chase sequence. Corvin reaches the dry pump hall above the waterline, well beyond the Veil's edge. Cornered, he smashes the crystal against the pump housing. Outside the Veil, in the dry pump hall, the crystal detonates, blowing out the hall's sea door and flooding the stair behind Maren.
`;

export function buildDemoAdvancedOpsStore(input: {
  libraryId: string;
  now: string;
  flavour: 'emberforge' | 'meridian' | 'watershed';
}): AdvancedOperationsStore {
  const { now, flavour } = input;

  if (flavour === 'emberforge') {
    const projectId = 'lit-echoes';
    return {
      schema: ADVANCED_OPS_SCHEMA,
      schemaVersion: ADVANCED_OPS_SCHEMA_VERSION,
      updatedAt: now,
      projects: [{
        id: projectId,
        title: 'Echoes of Aether — Act II narrative',
        universe: 'Echoes of Aether',
        series: 'Echoes of Aether',
        soeRef: 'soe:echoes-of-aether',
        canonDocumentRefs: ['doc:doc-lore-bible', 'doc:lore/echoes-lore-bible.md'],
        status: 'active',
        notes: 'SOE / lore bible remain canon authority. Literary Production does not fork a universe DB.',
        createdAt: now,
        updatedAt: now,
      }],
      manuscripts: [{
        id: 'ms-sunken-choir',
        projectId,
        title: 'Act II Quest Script: The Sunken Choir',
        kind: 'quest_script',
        stage: 'continuity_review',
        body: CHOIR_BODY,
        documentRef: 'doc:doc-quest-act2-choir',
        spoilerBoundary: 'Act II midpoint',
        version: 2,
        evidence: ['demo:ember-quest'],
        createdAt: now,
        updatedAt: now,
      }],
      canonRules: [{
        id: 'rule-crystal-inert-outside-veil',
        projectId,
        title: 'Aether crystals inert outside the Veil',
        statement:
          'Aether crystals are inert once removed from the Veil. Outside it they cannot discharge or be used as weapons.',
        violationHints: ['crystal detonates', 'crystal explodes', 'detonates', 'blowing out'],
        contextHints: ['outside the veil', 'beyond the veil', 'dry pump hall'],
        evidence: [
          'doc:doc-lore-bible',
          'soe:echoes-of-aether',
          'canon:aether-crystals-inert-outside-veil',
        ],
        spoilerLevel: 'soft',
        createdAt: now,
        updatedAt: now,
      }],
      findings: [],
      revisions: [],
      scaffolds: scaffolds(now),
      audit: [{ at: now, actor: 'demo-fixture', event: 'seeded', detail: flavour }],
    };
  }

  if (flavour === 'meridian') {
    return {
      schema: ADVANCED_OPS_SCHEMA,
      schemaVersion: ADVANCED_OPS_SCHEMA_VERSION,
      updatedAt: now,
      projects: [{
        id: 'lit-mer-training',
        title: 'HX-40 operator briefing narrative',
        universe: undefined,
        soeRef: undefined,
        canonDocumentRefs: ['doc:hx40-thermal'],
        status: 'active',
        notes: 'Technical narrative for training — not a fiction SOE.',
        createdAt: now,
        updatedAt: now,
      }],
      manuscripts: [{
        id: 'ms-mer-brief',
        projectId: 'lit-mer-training',
        title: 'Operator briefing draft',
        kind: 'other',
        stage: 'draft',
        body: 'The HX-40 housing must not exceed documented thermal tolerances during continuous duty.',
        version: 1,
        evidence: ['demo:mer-lit'],
        createdAt: now,
        updatedAt: now,
      }],
      canonRules: [{
        id: 'rule-mer-thermal',
        projectId: 'lit-mer-training',
        title: 'Thermal tolerance must match spec',
        statement: 'Do not claim unlimited continuous duty without thermal limits.',
        violationHints: ['unlimited continuous duty', 'no thermal limit'],
        evidence: ['doc:hx40-thermal'],
        spoilerLevel: 'none',
        createdAt: now,
        updatedAt: now,
      }],
      findings: [],
      revisions: [],
      scaffolds: scaffolds(now),
      audit: [{ at: now, actor: 'demo-fixture', event: 'seeded', detail: flavour }],
    };
  }

  return {
    schema: ADVANCED_OPS_SCHEMA,
    schemaVersion: ADVANCED_OPS_SCHEMA_VERSION,
    updatedAt: now,
    projects: [{
      id: 'lit-ws-field',
      title: 'Kestrel field narrative for Streamwatch',
      soeRef: undefined,
      canonDocumentRefs: ['doc:grant-report-draft'],
      status: 'active',
      notes: 'Outreach narrative — must not invent monitoring results.',
      createdAt: now,
      updatedAt: now,
    }],
    manuscripts: [{
      id: 'ms-ws-stream',
      projectId: 'lit-ws-field',
      title: 'Streamwatch volunteer story draft',
      kind: 'chapter',
      stage: 'draft',
      body: 'Volunteers sample KR-07 each month. Do not invent dissolved oxygen values not present in lab records.',
      version: 1,
      evidence: ['demo:ws-lit'],
      createdAt: now,
      updatedAt: now,
    }],
    canonRules: [{
      id: 'rule-ws-no-invented-metrics',
      projectId: 'lit-ws-field',
      title: 'No invented water-quality numbers',
      statement: 'Outreach copy must not invent lab metrics.',
      violationHints: ['dissolved oxygen was 12.4', 'invented reading'],
      evidence: ['doc:grant-report-draft'],
      spoilerLevel: 'none',
      createdAt: now,
      updatedAt: now,
    }],
    findings: [],
    revisions: [],
    scaffolds: scaffolds(now),
    audit: [{ at: now, actor: 'demo-fixture', event: 'seeded', detail: flavour }],
  };
}
