/**
 * Package 01 — Business Domain Glossary for MMG.
 * Terms are extracted from the MMG Context Seed glossary
 * (F:/Sites-MMG/MMG-Context-Seed/.../08_Reference/GLOSSARY.md).
 * Do not invent organisational facts; fiction terms are excluded here.
 */

import { joinFrontmatter } from '../../wiki/frontmatter.js';
import { sha256 } from '../../wiki/paths.js';
import type { KnowledgePackageInventoryItem, KnowledgePackageManifest } from '../types.js';
import { KNOWLEDGE_PACKAGE_SCHEMA, KNOWLEDGE_PACKAGE_SCHEMA_VERSION } from '../types.js';

const SOURCE = 'MMG-Context-Seed/08_Reference/GLOSSARY.md';
const NOW = '2026-11-24T00:00:00.000Z';

export type GlossaryTerm = {
  id: string;
  term: string;
  acronym?: string;
  aliases?: string[];
  definition: string;
  context?: string;
  related?: string[];
  see?: string;
  ambiguity?: string;
};

/** Out-of-world MMG language from the Context Seed glossary first table + acronyms. */
export const MMG_BUSINESS_GLOSSARY_TERMS: GlossaryTerm[] = [
  {
    id: 'mmg.glossary.mmg',
    term: 'MMG',
    acronym: 'MMG',
    aliases: ['Meaningfulness Media Group'],
    definition: 'Meaningfulness Media Group. The real organization.',
    context: 'Fictional institutions in the novels are not MMG.',
    see: 'F01',
  },
  {
    id: 'mmg.glossary.mcc',
    term: 'MCC',
    acronym: 'MCC',
    aliases: ['MMG Control Centre', 'Business Control Centre', 'BCC', 'Automated Testing Framework', 'ATF'],
    definition: 'Historical fork name. This product is Automated Testing Framework (ATF), a desktop-only testing shell. The library is a folder of JSON and Markdown. Do not describe Business Control Centre phone, marketing, or IP-library screens as ATF features.',
    ambiguity: 'MCC and BCC name the fork, not the running app.',
    related: ['mmg.glossary.mmg', 'mmg.glossary.pasd'],
    see: 'T12',
  },
  {
    id: 'mmg.glossary.pasd',
    term: 'PASD',
    acronym: 'PASD',
    aliases: ['Portable AI Support Documentation'],
    definition: 'Portable AI Support Documentation. Public draft. Canonical payload is AI-SUPPORT.md.',
    related: ['mmg.glossary.ai-support', 'mmg.glossary.ats'],
    ambiguity: 'Do not confuse with ATS.',
    see: 'T03',
  },
  {
    id: 'mmg.glossary.ai-support',
    term: 'AI-SUPPORT.md',
    definition: 'The support file PASD says to ship with software, and the file LSM Studio tells a user to give an assistant.',
    related: ['mmg.glossary.pasd', 'mmg.glossary.lsm-studio'],
    see: 'T03, T04',
  },
  {
    id: 'mmg.glossary.ats',
    term: 'ATS',
    acronym: 'ATS',
    aliases: ['Authorship Transparency Statement'],
    definition: 'Authorship Transparency Statement, protocol ATS-FRAMEWORK-1.0. Bright line: who wrote the first complete draft. Tiers 0–5. Thesis layer L6.',
    ambiguity: 'Do not confuse with PASD.',
    see: 'T05, F03',
  },
  {
    id: 'mmg.glossary.lsm',
    term: 'LSM',
    acronym: 'LSM',
    aliases: ['Language State Machine', 'Narrative State Model'],
    definition: 'Language State Machine, protocol MMG-LSM-1.0. The model proposes. The engine commits. The ledger is the state.',
    context: 'Narrative State Model is the retired name of the Language State Machine, not a second system.',
    related: ['mmg.glossary.lsm-studio', 'mmg.glossary.narrative-state-model'],
    see: 'R24, T01',
  },
  {
    id: 'mmg.glossary.lsm-studio',
    term: 'LSM Studio',
    definition: 'Reference distribution for LSM. The Context Seed tree records shell 0.6.5; it was not executed as part of seed curation.',
    related: ['mmg.glossary.lsm'],
    see: 'T01',
  },
  {
    id: 'mmg.glossary.narrative-state-model',
    term: 'Narrative State Model',
    definition: 'Retired name of the Language State Machine. Not a second system.',
    related: ['mmg.glossary.lsm'],
    see: 'N04',
  },
  {
    id: 'mmg.glossary.soe',
    term: 'SOE',
    acronym: 'SOE',
    aliases: ['Speculative Ontological Engine'],
    definition: 'Speculative Ontological Engine. Four objects: the Concordat, the methodology paper (MODEL: Kernel, Variable, Antivalent Cycle, CORE), the World Editor, and an in-world paper.',
    ambiguity: 'Do not confuse with the in-world SOE article or the World Editor alone.',
    related: ['mmg.glossary.soe-world-editor', 'mmg.glossary.concordat', 'mmg.glossary.spo'],
    see: 'T02, T15, T14, R22',
  },
  {
    id: 'mmg.glossary.soe-world-editor',
    term: 'SOE World Editor',
    definition: 'LSM reference app for authoring SPO world databases. Not gameplay. Not a site deployer. Not executed in seed curation.',
    related: ['mmg.glossary.soe', 'mmg.glossary.spo', 'mmg.glossary.lsm'],
    see: 'T15',
  },
  {
    id: 'mmg.glossary.spo',
    term: 'SPO',
    acronym: 'SPO',
    aliases: ['Speculative Procedural Ontopunk'],
    definition: 'Speculative Procedural Ontopunk. Thesis layer L4, and a use named in TR-009.',
    ambiguity: 'Do not confuse with SOE.',
    related: ['mmg.glossary.soe'],
    see: 'N02',
  },
  {
    id: 'mmg.glossary.dsp',
    term: 'Disclosure-Stable Prediction',
    acronym: 'DSP',
    aliases: ['DSP'],
    definition: 'A forecast that still holds after the agent is told it, without hiding it or cutting the agent’s options.',
    related: ['mmg.glossary.process-sovereignty', 'mmg.glossary.unpredictability-horizon'],
    see: 'R18',
  },
  {
    id: 'mmg.glossary.agency-depth',
    term: 'Agency Depth',
    definition: 'TR-002’s formal scalar. D_A := T_h · C_w · H_i, each factor a normalized index in [0, 1]. TR-001 named it and deferred the equation.',
    related: ['mmg.glossary.effective-agency'],
    see: 'R16',
  },
  {
    id: 'mmg.glossary.effective-agency',
    term: 'Effective Agency',
    definition: 'A_e = D_A · R_m. Model fidelity is the multiplier. High depth with a false model is coherent impotence.',
    related: ['mmg.glossary.agency-depth'],
    see: 'R17',
  },
  {
    id: 'mmg.glossary.process-sovereignty',
    term: 'Process Sovereignty',
    definition: 'Two conditions in TR-002: the outcome depends on the deliberative state, and no cheaper outside bypass preserves that deliberation.',
    related: ['mmg.glossary.dsp'],
    see: 'R18',
  },
  {
    id: 'mmg.glossary.unpredictability-horizon',
    term: 'Unpredictability Horizon',
    definition: 'TR-001’s name for the informational limit on predicting a complex agent.',
    related: ['mmg.glossary.dsp'],
    see: 'R18',
  },
  {
    id: 'mmg.glossary.ontological-harm',
    term: 'Ontological harm',
    definition: 'TR-003’s name for harm to a person’s model of their own causal standing.',
    related: ['mmg.glossary.right-to-remain-incomputable'],
    see: 'R19',
  },
  {
    id: 'mmg.glossary.right-to-remain-incomputable',
    term: 'Right to Remain Incomputable',
    definition: 'Proposal in TR-003. Not a statute.',
    related: ['mmg.glossary.ontological-harm'],
    see: 'R19',
  },
  {
    id: 'mmg.glossary.gardeners-calculus',
    term: 'Gardener’s Calculus',
    definition: 'Eight-step protocol, MMG-GARDENER-1.0. Steps named in the README: legitimacy, subsidiarity, harm assessment, readiness, intervention gradient, the gambit, disclosure debt, oversight and aftercare.',
    related: ['mmg.glossary.protocol-42', 'mmg.glossary.compassionate-logic'],
    see: 'E02',
  },
  {
    id: 'mmg.glossary.protocol-42',
    term: 'Protocol 42',
    definition: 'Long Compassionate Logic charter. Opening sections were read during seed curation; the full file was not.',
    related: ['mmg.glossary.compassionate-logic', 'mmg.glossary.gardeners-calculus'],
    see: 'E01',
  },
  {
    id: 'mmg.glossary.compassionate-logic',
    term: 'Compassionate Logic',
    definition: 'The ethical frame. Protocol 42 is a long charter for using it with an assistant.',
    related: ['mmg.glossary.protocol-42'],
    see: 'E01',
  },
  {
    id: 'mmg.glossary.concordat',
    term: 'Concordat',
    definition: 'Out-of-world specification family for ontological modeling. The SOE framework PDF lives with it. The PDF body was not abstracted in the seed.',
    related: ['mmg.glossary.soe'],
    see: 'T02, T14',
  },
  {
    id: 'mmg.glossary.state-beneath-surface',
    term: 'State Beneath Surface',
    definition: 'Thesis rule: the authoritative record stays separate from the volatile rendering.',
    related: ['mmg.glossary.mcc', 'mmg.glossary.ats'],
    see: 'F03',
  },
  {
    id: 'mmg.glossary.stratum-echo',
    term: 'Stratum Echo',
    definition: 'Out-of-universe, live, in-character extension of The Caldwell Legacy. One real day equals one in-world day. Not an in-world object. Not the Codex.',
    ambiguity: 'Do not confuse with the in-world Stratum digital realm.',
    related: ['mmg.glossary.tcl'],
    see: 'N06',
  },
  {
    id: 'mmg.glossary.tcl',
    term: 'TCL',
    acronym: 'TCL',
    aliases: ['The Caldwell Legacy'],
    definition: 'The Caldwell Legacy. Nine numbered books.',
    ambiguity: 'Do not confuse with The Calia Chronicles (TCC).',
    related: ['mmg.glossary.tcc', 'mmg.glossary.toa'],
    see: 'L02, L12',
  },
  {
    id: 'mmg.glossary.tcc',
    term: 'TCC',
    acronym: 'TCC',
    aliases: ['The Calia Chronicles'],
    definition: 'The Calia Chronicles. Five books. Shares a setting with the Caldwell saga.',
    ambiguity: 'Do not confuse with The Caldwell Legacy (TCL).',
    related: ['mmg.glossary.tcl'],
    see: 'L03, L12',
  },
  {
    id: 'mmg.glossary.toa',
    term: 'TOA',
    acronym: 'TOA',
    aliases: ['The Octavian Archives'],
    definition: 'The Octavian Archives. Five books. The overview places them in the distant past relative to the main saga.',
    related: ['mmg.glossary.tcl'],
    see: 'L04',
  },
  {
    id: 'mmg.glossary.codex-totalis',
    term: 'Codex Totalis',
    definition: 'The Caldwell reference archive. Thesis layer L4 calls it the canonical output of that layer.',
    related: ['mmg.glossary.codex-liminalis', 'mmg.glossary.tcl'],
    see: 'N07, L02',
  },
  {
    id: 'mmg.glossary.codex-liminalis',
    term: 'Codex Liminalis',
    definition: 'The Calia reference archive. Interior entries were not abstracted in the seed.',
    related: ['mmg.glossary.codex-totalis', 'mmg.glossary.tcc'],
    see: 'N08, L03',
  },
  {
    id: 'mmg.glossary.agentiotectonics',
    term: 'Agentiotectonics',
    definition: 'Proposed synthesis, version 0.1, dated 2026-10-29. The file says it is not a published report and not canonical. Formal synthesis is sequenced after the fourteen reports.',
    see: 'F04',
  },
];

function slugFile(term: GlossaryTerm): string {
  return `${term.id.replace(/^mmg\.glossary\./, '')}.md`;
}

export function glossaryEntryMarkdown(term: GlossaryTerm): string {
  const related = (term.related ?? []).map((id) => ({ type: 'related_to', id }));
  const body = [
    `# ${term.term}`,
    '',
    term.definition,
    '',
    ...(term.context ? ['## Business context', '', term.context, ''] : []),
    ...(term.ambiguity ? ['## Ambiguity', '', term.ambiguity, ''] : []),
    ...(term.see ? ['## Source locator in Context Seed', '', term.see, ''] : []),
    '## Applicable business',
    '',
    'Meaningfulness Media Group (MMG) library.',
    '',
  ].join('\n');

  return joinFrontmatter({
    id: term.id,
    title: term.term,
    type: 'glossary',
    package: 'business-domain-glossary',
    version: '1.0.0',
    status: 'approved',
    scope: 'organization',
    domain: 'mmg-business',
    authority: 'advisory',
    ...(term.acronym ? { acronym: term.acronym } : {}),
    ...(term.aliases?.length ? { aliases: term.aliases } : {}),
    ...(term.related?.length ? { related: term.related } : {}),
    ...(related.length ? { relations: related } : {}),
    provenance: [
      {
        kind: 'business_context_seed',
        note: SOURCE,
        verified: true,
      },
    ],
    sources: [],
  }, body);
}

export function buildBusinessDomainGlossaryManifest(): KnowledgePackageManifest {
  const inventory: KnowledgePackageInventoryItem[] = MMG_BUSINESS_GLOSSARY_TERMS.map((term) => {
    const relativePath = `entries/${slugFile(term)}`;
    const markdown = glossaryEntryMarkdown(term);
    return {
      id: term.id,
      relativePath,
      knowledgeType: 'glossary',
      title: term.term,
      contentHash: sha256(markdown),
    };
  });

  return {
    schema: KNOWLEDGE_PACKAGE_SCHEMA,
    schemaVersion: KNOWLEDGE_PACKAGE_SCHEMA_VERSION,
    id: 'kpkg.business-domain-glossary',
    slug: 'business-domain-glossary',
    name: 'MMG Business Domain Glossary',
    description: 'Organisation-specific terminology extracted from the MMG Context Seed glossary. Out-of-world MMG language only; in-world fiction terms are excluded.',
    version: '1.0.0',
    scope: 'business',
    owner: 'MMG',
    authority: 'advisory',
    domains: ['mmg-business', 'publishing', 'research', 'software-tools'],
    languages: ['en'],
    dependencies: [],
    inventory,
    access: { installScope: 'organization' },
    updatePolicy: 'manual',
    validationStatus: 'valid',
    contentRoot: 'entries',
    contextSeedId: 'kpkg-business-domain-glossary',
    changelog: ['1.0.0 — Extracted from MMG-Context-Seed GLOSSARY.md out-of-world table.'],
    createdAt: NOW,
    updatedAt: NOW,
  };
}

export function businessDomainGlossaryFiles(): Array<{ relativePath: string; markdown: string }> {
  return MMG_BUSINESS_GLOSSARY_TERMS.map((term) => ({
    relativePath: `entries/${slugFile(term)}`,
    markdown: glossaryEntryMarkdown(term),
  }));
}
