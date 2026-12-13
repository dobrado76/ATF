import type { SeedIndex, SeedSourceConfig } from './types.js';

export type ContextSeedWikiGrasp = {
  relativePath: string;
  title: string;
  markdown: string;
};

/**
 * Produce a compact, provenance-backed Markdown overview of an indexed Context Seed
 * suitable for proposing into a library's Knowledge Wiki without duplicating the
 * entire source corpus into Markdown files.
 */
export function buildContextSeedWikiGrasp(input: {
  config: SeedSourceConfig;
  index: SeedIndex;
}): ContextSeedWikiGrasp {
  const { config, index } = input;
  const safeName = config.id.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'Seed';
  const relativePath = `research/Context-Seed-${safeName}.md`;

  const domainCounts = new Map<string, { docs: number; passages: number }>();
  for (const doc of index.documents) {
    const cur = domainCounts.get(doc.domain) ?? { docs: 0, passages: 0 };
    cur.docs += 1;
    domainCounts.set(doc.domain, cur);
  }
  for (const passage of index.passages) {
    const cur = domainCounts.get(passage.domain) ?? { docs: 0, passages: 0 };
    cur.passages += 1;
    domainCounts.set(passage.domain, cur);
  }

  const entryDocs = index.documents
    .filter((doc) => /^(?:START_HERE|L1_QUICK_START|L2_CORE_CONTEXT|MMG_MASTER_OVERVIEW|MANIFEST|INDEX)\./i.test(doc.relativePath.split('/').pop() ?? ''))
    .slice(0, 12);

  const sampleEntities = index.entities.slice(0, 20);
  const sampleRels = index.relationships.slice(0, 20);
  const inferredRels = index.relationships.filter((rel) => rel.supportStatus === 'inferred');

  const lines: string[] = [
    '---',
    `id: context-seed-${safeName.toLowerCase()}`,
    `title: Context Seed — ${config.title}`,
    `scope: ${config.scope}`,
    ...(config.projectIds?.length ? ['projects:', ...config.projectIds.map((id) => `  - ${id}`)] : []),
    'tags:',
    '  - context-seed',
    '  - rag',
    `status: ${index.stats.documentCount > 0 ? 'active' : 'unknown'}`,
    '---',
    '',
    `# Context Seed — ${config.title}`,
    '',
    'This page is a compact wiki grasp of an indexed MCC Context Seed. It does not copy the corpus into the vault; query the full index on demand using `searchContextSeeds`, `expandContextPassage`, and `queryContextGraph`.',
    '',
    '## Source and coverage',
    '',
    `- **Seed ID:** \`${config.id}\``,
    `- **Source type:** \`${config.sourceType}\` (\`${config.sourcePath}\`)`,
    `- **Scope:** \`${config.scope}\``,
    ...(index.packageName ? [`- **Package:** ${index.packageName}${index.packageVersion ? ` v${index.packageVersion}` : ''}`] : []),
    `- **Source hash:** \`${index.sourceHash}\``,
    `- **Indexed at:** ${index.indexedAt}`,
    `- **Counts:** ${index.stats.documentCount} documents, ${index.stats.sectionCount} sections, ${index.stats.passageCount} passages, ${index.stats.entityCount} entities, ${index.stats.relationshipCount} relationships, ${index.stats.evidenceCount} evidence records, ${index.stats.chronologyCount} chronology events`,
    ...(index.stats.unsupportedCount > 0 ? [`- **Unsupported files skipped (diagnostics):** ${index.stats.unsupportedCount}`] : []),
    '',
  ];

  if (entryDocs.length) {
    lines.push('## Entry points', '');
    for (const doc of entryDocs) {
      lines.push(`- \`${doc.relativePath}\` — ${doc.title}${doc.authority ? ` (${doc.authority})` : ''}`);
    }
    lines.push('');
  }

  if (domainCounts.size) {
    lines.push('## Domains', '');
    for (const [domain, counts] of [...domainCounts.entries()].sort((a, b) => b[1].docs - a[1].docs || a[0].localeCompare(b[0])).slice(0, 20)) {
      lines.push(`- **${domain}**: ${counts.docs} document(s), ${counts.passages} passage(s)`);
    }
    lines.push('');
  }

  if (sampleEntities.length) {
    lines.push('## Key structured entities (sample)', '');
    for (const ent of sampleEntities) {
      lines.push(`- \`${ent.id}\` **${ent.label}** (${ent.entityType}, ${ent.domain})${ent.maturity ? ` [${ent.maturity}]` : ''}: ${ent.summary}`);
    }
    lines.push('');
  }

  if (sampleRels.length) {
    lines.push('## Relationships and authority notes', '');
    if (inferredRels.length) {
      lines.push(`> [!warning] Inferred relationships present: ${inferredRels.map((r) => `\`${r.id}\``).join(', ')} are marked \`inferred\`, not \`documented\`.`);
      lines.push('');
    }
    for (const rel of sampleRels) {
      lines.push(`- \`${rel.id}\`: \`${rel.fromId}\` -[${rel.relationType}]-> \`${rel.toId}\` (${rel.supportStatus ?? 'documented'})${rel.note ? ` — ${rel.note}` : ''}`);
    }
    lines.push('');
  }

  lines.push(
    '## Authority and live MCC state',
    '',
    '- Context Seeds are archival/portable snapshots. Live MCC projects, tasks, decisions, and workforce status supersede seed snapshots when checking current operational state.',
    '- Contradictions between live MCC records and archival seed statements are surfaced rather than merged silently.',
    '',
  );

  return {
    relativePath,
    title: `Context Seed — ${config.title}`,
    markdown: `${lines.join('\n').trimEnd()}\n`,
  };
}
