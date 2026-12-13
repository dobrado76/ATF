import { createSkillVersion } from './skills.js';
import { safeUpsertSkillWikiAfterInstall } from './skillWikiHook.js';

const UNAUTHORIZED_SCRIPT = '#!/bin/sh\n# Documentation only. Installing this skill does not grant shell or filesystem authority.\nexit 1\n';

type CuratorSkill = {
  id: string;
  markdown: string;
  files: Record<string, string>;
};

function skill(id: string, description: string, procedure: string): CuratorSkill {
  return {
    id,
    markdown: `---\nname: ${id}\ndescription: ${description}\n---\n\n${procedure}\n\nScripts beside this file are unread documentation. They do not grant shell or filesystem authority.\n`,
    files: {
      'references/evidence.md': 'Evidence is source, schemas, tests, and the running registry. A filename is not evidence.\n',
      'templates/page.md': '---\ntitle:\nscope: organization\nstatus: unknown\nverification: untested\n---\n\n# \n',
      'scripts/not-authorized.sh': UNAUTHORIZED_SCRIPT,
    },
  };
}

export const CURATOR_SKILLS: readonly CuratorSkill[] = [
  skill(
    'mcc-self-documentation',
    'Document MCC from the inventory, with citations, workflows, negative constraints, and explicit unknowns.',
    `# Document MCC

Inspect the implementation, schemas, and tests before writing a page.
Prefer the product map under \`projects/MCC\` (Software Architecture, Capabilities, Workforce, Skills, Review Board, Creative Studio, Work and approvals, Marketing, Self-illustrating capabilities).
Record supported behavior only when a source confirms it.
When the library has Context Seeds configured, use \`listContextSeeds\`, \`searchContextSeeds\`, \`expandContextPassage\`, and \`queryContextGraph\` to consult scoped seed evidence rather than copying the whole seed into the vault.
Do not confuse application illustrations (\`mmg:illustrations:*\`, Review Board examples) with organisational records.
A static inventory is incomplete. Absence of a match is unknown, not unsupported.
Stop when discovered items are documented or explicitly unknown, and when checks fail. Do not stop because a model sounds confident.
File a change set. Do not write the vault directly.`,
  ),
  skill(
    'mcc-capability-audit',
    'Compare a wiki claim with the live registry and authorize().',
    `# Capability audit

Compare a wiki claim with the live registry and authorize(). A wiki sentence is not a tool call.
Check universal capabilities that ship with MCC without library copies: Audience Review Board personalities, self-illustrating catalogues, Skills Bank templates, Work Engine and HITL.
Simulated Review Board output is not market research. Campaign preparation is not publication approval.`,
  ),
  skill(
    'mcc-documentation-reconciliation',
    'Flag only the pages that cite a changed source.',
    `# Documentation reconciliation

When a source file changes, flag only the pages that cite the affected inventory items. Do not rebuild the whole wiki.
When Review Board, personalities, illustrations, Work Engine, HITL, Marketing Engine, News, Channels or Skills change, update the matching \`projects/MCC\` page in the same change set.`,
  ),
  skill(
    'mcc-architecture-review',
    'Describe modules from source and tests.',
    `# Architecture review

Describe modules from source and tests. Do not treat an old summary as evidence.
Owner and contract notes for self-illustrating capabilities live in \`docs/architecture/self-illustrating-capabilities.md\`. Domain modules must not import Electron or React.`,
  ),
  skill(
    'mcc-answer-product-questions',
    'Answer questions about MCC capabilities using the projects/MCC map and support docs, without inventing screens.',
    `# Answer product questions

1. Read \`projects/MCC/Software-Architecture\` and \`projects/MCC/Capabilities\`.
2. Open the section page for the subsystem (Workforce, Skills, Review Board, Creative Studio, Work and approvals, Marketing, Import/search/AI, Self-illustrating).
3. If the vault page is stale, say so and cite source under \`docs/\` or the domain package — do not invent sidebar items.
4. Distinguish: application resource vs library record; preparation vs HITL publish; simulated review vs empirical research; Media Project vs one-shot generation; demo package vs empty business library.
5. File a documentation change set when the answer reveals a missing or wrong wiki page.`,
  ),
];

/** Write the shared curator packages. Re-running replaces the same version directory. */
export function installCuratorSkills(libraryRoot: string): void {
  for (const item of CURATOR_SKILLS) {
    const record = createSkillVersion({
      libraryRoot,
      skillId: item.id,
      version: '1',
      markdown: item.markdown,
      files: item.files,
      activate: true,
    });
    safeUpsertSkillWikiAfterInstall(libraryRoot, record);
  }
}
