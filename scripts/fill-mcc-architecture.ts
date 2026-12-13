import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { commitProposal, coverageReport, loadPages, scanRepository, type InventoryItem } from '../packages/domain/src/wiki/index.ts';
import { AREA_GUIDES, areaGuide } from './mcc-capability-copy.ts';
import { mccMapPrefix, resolveVaultTargets } from './mcc-wiki-paths.ts';

const configured = process.env.MMG_LIBRARY_ROOT?.trim();
if (!configured) {
  console.error('Set MMG_LIBRARY_ROOT to the library folder to update.');
  process.exit(1);
}
const libraryRoot = path.resolve(configured);
const vaultRoot = path.join(libraryRoot, 'knowledge-vault');

function revision(): string {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: process.cwd(), encoding: 'utf8' }).trim();
  } catch {
    return 'unrecorded';
  }
}

type Chapter = {
  slug: string;
  title: string;
  description: string;
  intro: string;
  take: (item: InventoryItem) => boolean;
};

const chapters: Chapter[] = [
  {
    slug: 'Records-and-library',
    title: 'Records and library',
    description: 'The library folder is the canonical store for companies, IP, assets, and the other entity records.',
    intro: `Automated Testing Framework keeps canonical records as human-readable JSON in the open library. \`packages/domain\` validates those records against JSON Schema before a write. The desktop shell is not allowed to treat a hidden database as the source of truth. Generated indexes can be rebuilt.

The library service opens a library, reads and writes entity files, and rebuilds the index. Schemas under \`packages/schemas\` name the record types the rest of the app is allowed to store.`,
    take: (item) => item.kind === 'schema'
      || item.source.includes('libraryService')
      || item.source.includes('libraryAdmin')
      || /mmg:(library|entity|entities|companies|ip|asset)/.test(item.name)
      || item.name.startsWith('/ip')
      || item.name.startsWith('/assets')
      || item.name === '/projects'
      || item.name.startsWith('/projects/'),
  },
  {
    slug: 'Documents',
    title: 'Documents',
    description: 'Documents stay in the folders the library already points at. The catalogue is an overlay, not a second copy.',
    intro: `The Documents screen catalogues files that already live in category folders. MCC resolves a document link to that file. It does not import the file into a private store. Watchers refresh the catalogue when those folders change on disk.`,
    take: (item) => item.source.includes('documents') || item.name.includes('document') || item.name === '/documents',
  },
  {
    slug: 'Journal-coverage-and-tracker',
    title: 'Journal, coverage, and tracker',
    description: 'Journal issues, coverage, and the global tracker are operational views over the same library records.',
    intro: `The journal records issues and remix targets. Coverage shows how assets and publications line up. The global tracker is the cross-library status view. These screens read the library. They do not keep a separate canon.`,
    take: (item) => item.source.includes('journal')
      || item.source.includes('globalTracker')
      || item.source.includes('coverage')
      || item.name.startsWith('/journal')
      || item.name === '/coverage'
      || item.name === '/tracker'
      || item.name.includes('journal'),
  },
  {
    slug: 'Tasks-boards-and-calendar',
    title: 'Tasks, boards, and calendar',
    description: 'Tasks, the board, the calendar, and daily checks schedule work that already belongs to the library.',
    intro: `Tasks, the board, the calendar, and daily checks are scheduling surfaces. A task record lives in the library. The board and calendar are arrangements of those records. Daily checks record a recurring operational pass. None of these screens is a second task database.`,
    take: (item) => item.source.includes('taskService')
      || item.source.includes('dailyChecks')
      || item.name.startsWith('/tasks')
      || item.name === '/boards'
      || item.name === '/calendar'
      || item.name === '/daily-checks'
      || item.name.includes('task')
      || item.name.includes('calendar'),
  },
  {
    slug: 'Workforce',
    title: 'Workforce',
    description: 'Virtual organisation, Work Engine, Attention, Institution, and autonomy live in the Workforce model.',
    intro: `Workforce is the organization inside MCC: units, positions, employees, assignments, proposals, Work Specifications, Attention, and Institution registries. Dispatch is explicit. A message stored on the thread is not a model call. Provider selection follows the employee record. An unset provider makes no call.

The registered agent tools are the gateway tools. Wiki text is not a tool registration. \`authorize()\` remains the permission check.`,
    take: (item) => item.kind === 'command'
      || item.kind === 'agent-tool'
      || item.source.includes('workforce')
      || item.source.includes('agents/')
      || item.source.includes('workEngine')
      || item.source.includes('attention')
      || item.name.includes('workforce')
      || item.name === '/workforce',
  },
  {
    slug: 'Skills-and-packages',
    title: 'Skills and packages',
    description: 'Skills Bank assignments and Capability Packages equip the organisation without copying skill bodies per employee.',
    intro: `Skills live under \`workforce/skills/\` and are assigned by reference. Capability Packages reference skills and Work Engine templates. Install never grants shell or silent privileges.`,
    take: (item) => item.source.includes('skills')
      || item.source.includes('capabilityPackage')
      || item.name === '/skills'
      || item.name.includes('skills')
      || item.name.includes('capability-package'),
  },
  {
    slug: 'Review-Board',
    title: 'Audience Review Board',
    description: 'Built-in personalities, hats, panels and demonstration reviews available in every library by reference.',
    intro: `The Audience Review Board and JSON Personality Engine ship with MCC. Libraries inherit the catalogue by reference. Live reviews use the Work Engine; browsing and examples do not need a model.`,
    take: (item) => item.source.includes('reviewBoard')
      || item.source.includes('personalities')
      || item.name.includes('review-board')
      || item.name === '/review-board'
      || item.name.includes('personality'),
  },
  {
    slug: 'Creative-Studio',
    title: 'Creative Studio',
    description: 'Design, Media & Presentation — Media Projects, production pipelines and media tool readiness.',
    intro: `Creative Production owns Media Projects under workforce/creative-production. Creative Studio is the operator surface. Adapters (FFmpeg and others) report readiness honestly. Public media still needs HITL.`,
    take: (item) => item.source.includes('creativeProduction')
      || item.source.includes('creative/')
      || item.name.includes('creative')
      || item.name === '/creative'
      || item.name.includes('media_project')
      || item.name.includes('ffmpeg'),
  },
  {
    slug: 'Work-and-approvals',
    title: 'Work and approvals',
    description: 'Work Specifications and HITL publication approvals are the executable and outbound gates.',
    intro: `Work Specifications live under \`workforce/work-specifications/\`. HITL authorisations live under \`workforce/hitl/\`. Preparation approval is not publishing.`,
    take: (item) => item.source.includes('hitl')
      || item.source.includes('workEngine')
      || item.name.includes('hitl')
      || item.name.includes('work-specification')
      || item.name.startsWith('mmg:workforce:work'),
  },
  {
    slug: 'Self-illustrating-capabilities',
    title: 'Self-illustrating capabilities',
    description: 'Read-only application demonstrations for empty libraries.',
    intro: `Bundled illustrations in \`@mmg/domain/illustrations\` never write organisational records. They teach Work Specs, campaigns, approvals and skills without seeding fictional business history.`,
    take: (item) => item.source.includes('illustrations')
      || item.name.includes('illustrations'),
  },
  {
    slug: 'Knowledge-wiki',
    title: 'Knowledge wiki',
    description: 'The wiki is a Markdown vault beside the library. Review is the default way a page is written.',
    intro: `The knowledge vault is Markdown in \`knowledge-vault\`, one vault for the open library. Sources stay in their original files. A change set is staged and reviewed before it is committed. The curator cannot write \`index.md\`, \`log.md\`, or \`sources/\` directly. MCC compiles the index and appends the log in the same transaction.

This architecture map was written from the static interface inventory of this checkout. A page here documents an interface. It does not, by itself, prove a behavior test passed. Discovery of the repository is still incomplete: dynamic registrations and duplicate export names are not a full product list.`,
    take: (item) => item.source.includes('wiki') || item.name.includes('wiki') || item.name === '/wiki',
  },
  {
    slug: 'Publishing-and-marketing',
    title: 'Publishing and marketing',
    description: 'Campaigns, News and Channel Intelligence, metrics, reports, and jobs are the distribution side of the library.',
    intro: `Publishing covers publications, the Marketing Campaign Engine, News Intelligence, Channel Intelligence, metrics, and reports. Jobs are external work requests. These flows write proposals or library records. They do not publish by a silent background poll.`,
    take: (item) => item.source.includes('marketing')
      || item.source.includes('publication')
      || item.source.includes('distribution')
      || item.source.includes('newsIntelligence')
      || item.source.includes('channelIntelligence')
      || item.source.includes('reportService')
      || item.source.includes('metricService')
      || item.source.includes('jobService')
      || item.name.startsWith('/jobs')
      || item.name === '/metrics'
      || item.name === '/reports'
      || item.name === '/news'
      || item.name === '/channels'
      || item.name.includes('campaign')
      || item.name.includes('marketing')
      || item.name.includes('news')
      || item.name.includes('channel'),
  },
  {
    slug: 'Import-search-and-AI',
    title: 'Import, search, and AI',
    description: 'Import proposes records. Search reads the index. AI and Model Intelligence stay proposal- or policy-gated.',
    intro: `Import scans a folder or a git tree and files proposals. Search queries the rebuilt index. AI tasks return proposals. Model Intelligence discovers and routes models without treating unknown price as zero. Context Seeds attach portable knowledge with local retrieval.`,
    take: (item) => item.source.includes('aiService')
      || item.source.includes('searchService')
      || item.source.includes('intelligence')
      || item.source.includes('modelIntelligence')
      || item.source.includes('contextSeed')
      || item.name.startsWith('/import')
      || item.name.startsWith('/search')
      || item.name.startsWith('/ai')
      || item.name.includes('import')
      || item.name.includes('search')
      || item.name.startsWith('mmg:ai')
      || item.name.includes('contextSeeds')
      || item.name.includes('models'),
  },
  {
    slug: 'Shell-and-operations',
    title: 'Shell and operations',
    description: 'The Electron shell, settings, git, GitHub, updates, and integrations surround the library.',
    intro: `The shell is Electron. The renderer reaches the disk, git, and the network only through preload channels. Git commands used by the app are read-only except where a screen explicitly initializes a repository. Settings, onboarding, updates, and integrations configure the open library. They are not a second canon.`,
    take: () => true,
  },
];

function line(item: InventoryItem): string {
  const kind = item.kind === 'service-operation'
    ? 'exported function'
    : item.kind === 'agent-tool'
      ? 'registered agent tool'
      : item.kind;
  return `- **${item.name}** (${kind}) in \`${item.source}\`. Static discovery only. \`id: ${item.id}\`.`;
}

const tree = revision();
const inventory = scanRepository(process.cwd(), tree);
const remaining = [...inventory.items];
const mapPrefix = mccMapPrefix(vaultRoot);
const draftPages: Array<{ preferredPath: string; markdown: string }> = [];

const overviewLinks: string[] = [];
for (const chapter of chapters) {
  const mine: InventoryItem[] = [];
  for (let index = remaining.length - 1; index >= 0; index -= 1) {
    const item = remaining[index];
    if (!item || !chapter.take(item)) continue;
    mine.push(item);
    remaining.splice(index, 1);
  }
  mine.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  const preferredPath = `${mapPrefix}/${chapter.slug}.md`;
  const guide = areaGuide(chapter.slug);
  overviewLinks.push(`- [[${mapPrefix}/${chapter.slug}|${chapter.title}]] — ${guide?.description ?? chapter.description}`);
  const groups = new Map<string, InventoryItem[]>();
  for (const item of mine) groups.set(item.kind, [...(groups.get(item.kind) ?? []), item]);
  const body = [...groups.entries()].map(([kind, items]) => `## ${kind}\n\n${items.map(line).join('\n')}`).join('\n\n');
  draftPages.push({
    preferredPath,
    markdown: `---
id: mcc-${chapter.slug.toLowerCase()}
title: ${chapter.title}
description: ${guide?.description ?? chapter.description}
type: architecture
status: documented
scope: organization
verification: untested
revision: ${tree}
inventoryIds:
${mine.map((item) => `  - ${item.id}`).join('\n')}
---

${guide?.body ?? `# ${chapter.title}\n\n${chapter.intro}`}

## Interface inventory

Names below were found by a static scan at \`${tree}\`. A name means the source contains that channel, route, schema, command, or export. It is not a tool an agent can call. ${mine.length} names are listed here. Discovery of the whole repository remains incomplete.

${body}
`,
  });
}

const architecture = AREA_GUIDES['Software-Architecture'];
draftPages.unshift({
  preferredPath: `${mapPrefix}/Software-Architecture.md`,
  markdown: `---
id: mcc-software-architecture
title: ATF software architecture
description: ${architecture?.description ?? 'How Automated Testing Framework is put together, and where each existing area lives.'}
type: architecture
status: documented
scope: organization
verification: untested
revision: ${tree}
aliases:
  - ATF software architecture
tags:
  - architecture
  - atf
---

${architecture?.body ?? '# ATF software architecture'}

The interface appendix on each area page is a static scan of this checkout at \`${tree}\`. ${inventory.items.length} names were found. Discovery is still incomplete. A name is evidence, not a tool. The area list this generator would emit from the scan is:

${overviewLinks.join('\n')}
`,
});

const targets = resolveVaultTargets(vaultRoot, draftPages.map((page) => page.preferredPath));
const proposal = {
  id: 'wprop_mcc_architecture',
  status: 'pending' as const,
  summary: 'Write the ATF software architecture into the vault',
  log: {
    date: '2026-11-03',
    operation: 'document',
    subject: 'ATF software architecture',
    body: `Wrote the architecture map from the static inventory at ${tree}. ${inventory.items.length} discovered interfaces are listed. Discovery is still incomplete. Behavioral verification was not claimed.`,
  },
  pages: draftPages.map((page) => {
    const target = targets.get(page.preferredPath)!;
    return {
      relativePath: target.relativePath,
      markdown: page.markdown,
      baseHash: target.baseHash,
      rationale: 'Authored from the source inventory for the open library.',
    };
  }),
  createdAt: new Date().toISOString(),
};

const applied = commitProposal({ libraryRoot, vaultRoot, proposal });
if (!applied.ok) {
  console.error(applied.message);
  process.exit(1);
}
const loaded = loadPages(vaultRoot);
const report = coverageReport(inventory, loaded);
console.log(JSON.stringify({
  pages: loaded.map((page) => page.relativePath),
  discovered: report.interface.discovered,
  documented: report.interface.documented,
  verified: report.behavioral.verified,
  undocumented: report.interface.undocumented.length,
  leftover: remaining.length,
}, null, 2));
