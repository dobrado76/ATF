import fs from 'node:fs';
import path from 'node:path';
import { installCuratorSkills } from '../packages/domain/src/workforce/curatorSkills.ts';
import { commitProposal } from '../packages/domain/src/wiki/index.ts';
import { areaGuide } from './mcc-capability-copy.ts';
import { mccMapPrefix, resolveVaultTargets } from './mcc-wiki-paths.ts';

const configured = process.env.MMG_LIBRARY_ROOT?.trim();
if (!configured) {
  console.error('Set MMG_LIBRARY_ROOT to the library folder to update.');
  process.exit(1);
}
const libraryRoot = path.resolve(configured);
const vaultRoot = path.join(libraryRoot, 'knowledge-vault');

const chapters: Array<{ slug: string; title: string; description: string; body: string }> = [
  {
    slug: 'Workflows',
    title: 'Workflows',
    description: 'How a source becomes a page, and how a journal article moves toward publication.',
    body: `A source enters only by an explicit selection. ATF extracts the text, files a change set, and writes the vault when a person approves it. Unchanged revisions are not processed again.

Publishing a journal article stays on the journal and publishing records. The wiki page that describes it links to [[projects/ATF/Journal-coverage-and-tracker|Journal, coverage, and tracker]] and [[projects/ATF/Publishing-and-marketing|Publishing and marketing]]. It does not publish by itself.

A failed fetch, an unreadable PDF, or a missing provider stops that step and records the reason. It does not guess text or switch providers.`,
  },
  {
    slug: 'Permissions',
    title: 'Permissions',
    description: 'What exists, what is enabled, who is authorized, and what an assignment still needs.',
    body: `A capability can exist in the product and still be unavailable to an employee. The wiki can describe Search the wiki. The gateway and authorize() decide whether this employee may call a tool. A provider can be configured and still be disabled. An assignment can name a source the employee is not allowed to read.

Those are different facts. This page does not grant any of them. Knowledge scope on the employee is the wiki grant. An empty project list grants no project pages. A missing scope grants nothing.`,
  },
  {
    slug: 'Limitations',
    title: 'Limitations',
    description: 'What this checkout inventory does not prove.',
    body: `The static inventory is not the whole product. Dynamic registrations and duplicated export names can be missing from it. Failure to find a name is unknown, not proof that ATF refuses the operation.

The wiki does not register tools, does not store secrets, and does not run a model because a file changed. Schema edits to AGENTS.md stay in review. A skill script is not authority.`,
  },
  {
    slug: 'Decisions',
    title: 'Decisions',
    description: 'The architecture choices that the vault and Workforce already follow.',
    body: `One vault per open library. Sources stay where they are. Review is the default write path. The Knowledge Curator is an ordinary employee with no provider selected until a person sets one. Obsidian can open the same Markdown. ATF does not draw a graph and does not embed another editor.

See [[projects/ATF/Software-Architecture|ATF software architecture]].`,
  },
  {
    slug: 'Testing',
    title: 'Testing',
    description: 'What the automated checks cover, and what they do not claim.',
    body: `Domain tests cover links, access, citations, transactions, retrieval, provider selection, skills, and the inventory. A mock completer is not a live provider. Verified coverage on the Wiki screen stays at zero until a page records verification: tested.

Obsidian itself is checked by hand. CI does not require the Obsidian application.`,
  },
  {
    slug: 'Capabilities',
    title: 'Capabilities',
    description: 'What the live registry says ATF can do, and what a wiki sentence cannot grant.',
    body: `Each capability page uses the same frontmatter as every other page: id, title, status, and verification. Agent access is not a field the model can turn on. Tool registration and authorize() remain the authority. A wiki description never becomes a tool call.

The live registry currently names mailing-list, tasks, publishing, workforce, and knowledge-wiki. The static interface inventory is a separate list. Where a page says an operation is supported and the registry does not expose it, that is a discrepancy.

See [[projects/ATF/Permissions|Permissions]] and [[projects/ATF/Knowledge-wiki|Knowledge wiki]].`,
  },
  {
    slug: 'Data-models',
    title: 'Data models',
    description: 'Where canonical records live, and where the wiki does not.',
    body: `Canonical records are JSON files validated against the schemas in packages/schemas. The wiki does not copy those records into a second database. A page may cite a record. The record stays in the library.

The vault itself is Markdown plus knowledge/config.json, knowledge/page-state.json, and sources/source-manifest.json. Generated indexes can be rebuilt. Secrets are not written into pages.

See [[projects/ATF/Records-and-library|Records and library]].`,
  },
  {
    slug: 'Operations',
    title: 'Operations',
    description: 'What a person does to keep the vault and the workforce current.',
    body: `Initialize the vault once. Staff the Knowledge Curator from Wiki or Workforce. Set a provider on that employee before asking for a model. File sources and answers as change sets, then approve or reject them.

When a source file changes, flag the citing pages and record a maintenance assignment. That assignment does not call a model by itself. A blocked assignment resumes only after the capability is verified and any new authorization is recorded.`,
  },
  {
    slug: 'Can-an-agent-do-this',
    title: 'For agents',
    description: 'What an agent can call versus what a person does on a screen.',
    body: `Prefer the guide under scripts/mcc-wiki/Can-an-agent-do-this.md when present.`,
  },
];

const mapPrefix = mccMapPrefix(vaultRoot);
const drafts = chapters.map((chapter) => {
  const preferredPath = `${mapPrefix}/${chapter.slug}.md`;
  const guide = areaGuide(chapter.slug);
  const markdown = `---
id: mcc-${chapter.slug.toLowerCase()}
title: ${chapter.title}
description: ${guide?.description ?? chapter.description}
type: architecture
status: documented
scope: organization
verification: untested
---

${guide?.body ?? `# ${chapter.title}\n\n${chapter.body}`}
`;
  return { preferredPath, markdown };
});
const targets = resolveVaultTargets(vaultRoot, drafts.map((page) => page.preferredPath));
const pages = drafts.map((page) => {
  const target = targets.get(page.preferredPath)!;
  return {
    relativePath: target.relativePath,
    markdown: page.markdown,
    baseHash: target.baseHash,
    rationale: 'Operational map pages named by the wiki plan.',
  };
});

const applied = commitProposal({
  libraryRoot,
  vaultRoot,
  proposal: {
    id: 'wprop_mcc_chapters',
    status: 'pending',
    summary: 'Add the remaining ATF map pages',
    log: { date: '2026-11-03', operation: 'document', subject: 'ATF map', body: 'Added workflows, permissions, limitations, decisions, testing, and operations.' },
    pages,
    createdAt: new Date().toISOString(),
  },
});
if (!applied.ok) {
  console.error(applied.message);
  process.exit(1);
}
installCuratorSkills(libraryRoot);
console.log(applied.journal.state);
