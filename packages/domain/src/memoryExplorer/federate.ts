import type { DecisionRecord } from '../workforce/decisionRecords.js';
import type { AssumptionRecord, AssumptionStore } from '../workforce/assumptions/types.js';
import type { ResearchInnovationStore } from '../workforce/researchInnovation/types.js';
import type { KnowledgeEntryRecord } from '../knowledgePackages/retrieval.js';
import type { OperationalMemoryStore, SeedSourceConfig } from '../contextSeeds/types.js';
import type { GeneratedIndex } from '../indexBuilder.js';
import type { WikiPage } from '../wiki/pages.js';
import { indexLinks, parseWikiLinks, resolveIndexed } from '../wiki/links.js';
import type {
  MemoryEdge,
  MemoryGraphSnapshot,
  MemoryNode,
  MemoryNodeKind,
  MemoryRelationType,
  MemoryScopeLayer,
} from './types.js';

function isEngineeringReferencePackage(slug: string, isOverride?: boolean): boolean {
  if (isOverride) return false;
  const s = slug.trim().toLowerCase();
  return s.startsWith('software-engineering') || s.startsWith('engineering-');
}

function nodeId(kind: MemoryNodeKind, sourceId: string): string {
  return `${kind}:${sourceId}`;
}

function edgeId(fromId: string, relation: MemoryRelationType, toId: string): string {
  return `${fromId}|${relation}|${toId}`;
}

function subjectKindToNodeKind(kind: string): MemoryNodeKind {
  switch (kind) {
    case 'decision':
      return 'decision';
    case 'project':
      return 'project';
    case 'work_spec':
      return 'work_spec';
    case 'task':
      return 'event';
    case 'seed':
      return 'source';
    case 'gap':
      return 'concept';
    case 'objective':
      return 'concept';
    default:
      return 'concept';
  }
}

function ensureSubjectNode(
  nodes: Map<string, MemoryNode>,
  kind: string,
  id: string,
  title?: string,
): MemoryNode {
  const nodeKind = subjectKindToNodeKind(kind);
  const nid = nodeId(nodeKind, id);
  const existing = nodes.get(nid);
  if (existing) {
    if (title && !existing.title) existing.title = title;
    return existing;
  }
  const node: MemoryNode = {
    id: nid,
    kind: nodeKind,
    title: title?.trim() || `${kind} ${id}`,
    authorityStore: 'subject_ref',
    sourceRecordId: id,
  };
  nodes.set(nid, node);
  return node;
}

/** Build a federated memory graph from existing authorities — not a new knowledge DB. */
export function federateMemoryGraph(input: {
  decisions: readonly DecisionRecord[];
  assumptions: AssumptionStore | null;
  research?: ResearchInnovationStore | null;
  knowledgeEntries?: readonly KnowledgeEntryRecord[];
  operationalMemory?: OperationalMemoryStore | null;
  libraryIndex?: GeneratedIndex | null;
  wikiPages?: readonly WikiPage[];
  contextSeeds?: readonly SeedSourceConfig[];
  now?: string;
}): MemoryGraphSnapshot {
  const now = input.now ?? new Date().toISOString();
  const nodes = new Map<string, MemoryNode>();
  const edges = new Map<string, MemoryEdge>();
  const sources = ['decisions', 'assumptions'];

  const addEdge = (edge: MemoryEdge) => {
    if (!nodes.has(edge.fromId) || !nodes.has(edge.toId)) return;
    edges.set(edge.id, edge);
  };

  for (const decision of input.decisions) {
    const id = nodeId('decision', decision.id);
    nodes.set(id, {
      id,
      kind: 'decision',
      title: decision.problem.slice(0, 120) || decision.id,
      summary: decision.recommendation,
      status: decision.outcome ? 'has_outcome' : 'open',
      createdAt: decision.createdAt,
      updatedAt: decision.updatedAt,
      learnedAt: decision.createdAt,
      authorityStore: 'decisions',
      sourceRecordId: decision.id,
      meta: {
        options: decision.options,
        criteria: decision.criteria,
        evidence: decision.evidence,
        uncertainties: decision.uncertainties,
        outcome: decision.outcome,
        employeeId: decision.employeeId,
      },
    });
    if (decision.employeeId) {
      const empId = nodeId('employee', decision.employeeId);
      if (!nodes.has(empId)) {
        nodes.set(empId, {
          id: empId,
          kind: 'employee',
          title: `Employee ${decision.employeeId}`,
          authorityStore: 'subject_ref',
          sourceRecordId: decision.employeeId,
        });
      }
      addEdge({
        id: edgeId(id, 'created_through', empId),
        fromId: id,
        toId: empId,
        relation: 'created_through',
        provenance: 'explicit',
        label: 'recorded by',
      });
    }
    for (const [index, evidence] of decision.evidence.entries()) {
      const eid = nodeId('source', `${decision.id}:ev:${index}`);
      nodes.set(eid, {
        id: eid,
        kind: 'source',
        title: evidence.slice(0, 100),
        summary: evidence,
        authorityStore: 'decisions',
        sourceRecordId: decision.id,
        createdAt: decision.createdAt,
      });
      addEdge({
        id: edgeId(id, 'supported_by', eid),
        fromId: id,
        toId: eid,
        relation: 'supported_by',
        provenance: 'explicit',
        label: 'evidence',
      });
    }
  }

  const assumptions = input.assumptions?.assumptions ?? [];
  for (const assumption of assumptions) {
    const id = nodeId('assumption', assumption.id);
    nodes.set(id, {
      id,
      kind: 'assumption',
      title: assumption.statement.slice(0, 120),
      summary: assumption.statement,
      status: assumption.status,
      createdAt: assumption.createdAt,
      updatedAt: assumption.updatedAt,
      learnedAt: assumption.createdAt,
      authorityStore: 'assumptions',
      sourceRecordId: assumption.id,
      tags: [assumption.domain, assumption.origin],
      meta: {
        confidence: assumption.confidence,
        impactIfIncorrect: assumption.impactIfIncorrect,
        validationMethod: assumption.validationMethod,
        supersedesId: assumption.supersedesId,
        supersededById: assumption.supersededById,
      },
    });

    if (assumption.supersedesId) {
      const older = nodeId('assumption', assumption.supersedesId);
      if (!nodes.has(older)) {
        nodes.set(older, {
          id: older,
          kind: 'assumption',
          title: `Superseded assumption ${assumption.supersedesId}`,
          status: 'superseded',
          authorityStore: 'assumptions',
          sourceRecordId: assumption.supersedesId,
        });
      }
      addEdge({
        id: edgeId(id, 'supersedes', older),
        fromId: id,
        toId: older,
        relation: 'supersedes',
        provenance: 'explicit',
      });
    }

    for (const subject of assumption.subjects) {
      const subjectNode = ensureSubjectNode(nodes, subject.kind, subject.id, subject.title);
      addEdge({
        id: edgeId(id, 'subject_of', subjectNode.id),
        fromId: id,
        toId: subjectNode.id,
        relation: 'subject_of',
        provenance: 'explicit',
      });
      if (subject.kind === 'decision' && nodes.has(nodeId('decision', subject.id))) {
        addEdge({
          id: edgeId(nodeId('decision', subject.id), 'depends_on', id),
          fromId: nodeId('decision', subject.id),
          toId: id,
          relation: 'depends_on',
          provenance: 'explicit',
          label: 'assumes',
        });
      }
    }

    for (const dependent of assumption.dependents) {
      const depNode = ensureSubjectNode(nodes, dependent.kind, dependent.id, dependent.title);
      addEdge({
        id: edgeId(depNode.id, 'depends_on', id),
        fromId: depNode.id,
        toId: id,
        relation: 'depends_on',
        provenance: 'explicit',
        label: 'depends on assumption',
      });
    }

    for (const [index, evidence] of assumption.evidence.entries()) {
      const eid = nodeId('source', `${assumption.id}:ev:${index}`);
      nodes.set(eid, {
        id: eid,
        kind: 'source',
        title: evidence.note?.slice(0, 100) || evidence.ref,
        summary: evidence.note ?? evidence.ref,
        createdAt: evidence.at,
        learnedAt: evidence.at,
        authorityStore: 'assumptions',
        sourceRecordId: assumption.id,
        meta: { polarity: evidence.polarity, ref: evidence.ref, kind: evidence.kind },
      });
      const relation: MemoryRelationType = evidence.polarity === 'contradicting' ? 'contradicts' : 'evidence_for';
      addEdge({
        id: edgeId(eid, relation, id),
        fromId: eid,
        toId: id,
        relation,
        provenance: evidence.kind === 'manual' ? 'explicit' : 'extracted',
        label: evidence.polarity,
      });
      if (evidence.polarity === 'contradicting') {
        addEdge({
          id: edgeId(eid, 'invalidated_by', id),
          fromId: id,
          toId: eid,
          relation: 'invalidated_by',
          provenance: 'extracted',
        });
      }
    }
  }

  if (input.research) {
    sources.push('research');
    for (const campaign of input.research.campaigns) {
      const cid = nodeId('research_campaign', campaign.id);
      nodes.set(cid, {
        id: cid,
        kind: 'research_campaign',
        title: campaign.title,
        summary: campaign.researchQuestion,
        status: campaign.stage,
        createdAt: campaign.createdAt,
        updatedAt: campaign.updatedAt,
        authorityStore: 'research',
        sourceRecordId: campaign.id,
      });
      for (const finding of campaign.findings ?? []) {
        const fid = nodeId('claim', finding.id);
        nodes.set(fid, {
          id: fid,
          kind: 'claim',
          title: finding.title,
          summary: finding.summary,
          status: finding.claimStatus,
          createdAt: finding.createdAt,
          authorityStore: 'research',
          sourceRecordId: finding.id,
          meta: {
            businessBenefitProven: finding.businessBenefitProven,
            uncertainties: finding.uncertainties,
            evidenceIds: finding.evidenceIds,
          },
        });
        addEdge({
          id: edgeId(fid, 'derived_from', cid),
          fromId: fid,
          toId: cid,
          relation: 'derived_from',
          provenance: 'explicit',
        });
        if (finding.claimStatus === 'contradicted') {
          addEdge({
            id: edgeId(fid, 'contradicts', cid),
            fromId: fid,
            toId: cid,
            relation: 'contradicts',
            provenance: 'explicit',
            note: 'Claim marked contradicted in research store',
          });
        }
        if (finding.claimStatus === 'unsupported' || finding.claimStatus === 'speculation') {
          // Keep claim visible; Cosner must not treat as institutional fact.
          nodes.get(fid)!.tags = [...(nodes.get(fid)!.tags ?? []), 'not_established_fact'];
        }
      }
      for (const hypothesis of campaign.hypotheses ?? []) {
        const hid = nodeId('claim', hypothesis.id);
        if (!nodes.has(hid)) {
          nodes.set(hid, {
            id: hid,
            kind: 'claim',
            title: hypothesis.statement.slice(0, 120),
            summary: hypothesis.statement,
            status: hypothesis.status,
            createdAt: hypothesis.createdAt,
            authorityStore: 'research',
            sourceRecordId: hypothesis.id,
            tags: hypothesis.status === 'hypothesis' || hypothesis.status === 'speculation'
              ? ['not_established_fact']
              : undefined,
          });
        }
        addEdge({
          id: edgeId(hid, 'derived_from', cid),
          fromId: hid,
          toId: cid,
          relation: 'derived_from',
          provenance: 'explicit',
        });
      }
    }
  }

  const kfNodeIds = new Map<string, string>();
  if (input.knowledgeEntries && input.knowledgeEntries.length > 0) {
    sources.push('knowledge_foundations');
    const mapKind = (type: KnowledgeEntryRecord['type']): MemoryNodeKind => {
      if (type === 'decision') return 'decision';
      if (type === 'standard' || type === 'procedure' || type === 'lesson') return 'document';
      return 'concept';
    };
    const mapRelation = (relType: string): MemoryRelationType => {
      switch (relType) {
        case 'supersedes':
          return 'supersedes';
        case 'requires':
        case 'depends_on':
          return 'depends_on';
        case 'contradicts':
          return 'contradicts';
        case 'supports':
        case 'supported_by':
          return 'supported_by';
        default:
          return 'related_to';
      }
    };
    const firstParagraph = (body: string): string => {
      const stripped = body
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('#') && !line.startsWith('---'))
        .slice(0, 2)
        .join(' ');
      return stripped.length > 220 ? `${stripped.slice(0, 219)}…` : stripped;
    };
    for (const entry of input.knowledgeEntries) {
      const kind = mapKind(entry.type);
      const nid = nodeId(kind, `kf:${entry.id}`);
      kfNodeIds.set(entry.id, nid);
      if (!nodes.has(nid)) {
        const scopeLayer: MemoryScopeLayer = isEngineeringReferencePackage(entry.packageSlug, entry.isOverride)
          ? 'engineering_reference'
          : 'business';
        nodes.set(nid, {
          id: nid,
          kind,
          title: entry.title.slice(0, 120) || entry.id,
          summary: firstParagraph(entry.body) || `${entry.type} (${entry.packageSlug})`,
          status: entry.status,
          authorityStore: 'knowledge_foundations',
          sourceRecordId: entry.id,
          scopeLayer,
          tags: [entry.type, entry.packageSlug, entry.authorityClass, ...entry.tags].slice(0, 8),
          meta: {
            packageId: entry.packageId,
            packageSlug: entry.packageSlug,
            authorityClass: entry.authorityClass,
            relativePath: entry.relativePath,
          },
        });
      }
    }
    for (const entry of input.knowledgeEntries) {
      const fromId = kfNodeIds.get(entry.id);
      if (!fromId) continue;
      for (const rel of entry.relations) {
        const toId = kfNodeIds.get(rel.id);
        if (!toId || toId === fromId) continue;
        const relation = mapRelation(rel.type);
        addEdge({
          id: edgeId(fromId, relation, toId),
          fromId,
          toId,
          relation,
          provenance: 'explicit',
          label: rel.type,
        });
      }
    }
  }

  if (input.operationalMemory && input.operationalMemory.memories.length > 0) {
    sources.push('operational_memory');
    for (const mem of input.operationalMemory.memories) {
      const mid = nodeId('operational_memory', mem.id);
      if (!nodes.has(mid)) {
        nodes.set(mid, {
          id: mid,
          kind: 'operational_memory',
          title: mem.content.slice(0, 120),
          summary: mem.content,
          status: mem.stage,
          createdAt: mem.createdAt,
          updatedAt: mem.updatedAt,
          learnedAt: mem.createdAt,
          authorityStore: 'operational_memory',
          sourceRecordId: mem.id,
          tags: [mem.category, mem.stage, mem.proposedAuthority].slice(0, 6),
          meta: {
            employeeId: mem.employeeId,
            confidence: mem.confidence,
            stage: mem.stage,
            sourceRefs: mem.sourceRefs,
          },
        });
      }
      if (mem.supersededById) {
        const newerId = nodeId('operational_memory', mem.supersededById);
        if (nodes.has(newerId)) {
          addEdge({
            id: edgeId(newerId, 'supersedes', mid),
            fromId: newerId,
            toId: mid,
            relation: 'supersedes',
            provenance: 'explicit',
          });
        }
      }
    }
  }

  const entityNodeIds = new Map<string, string>();
  const ipMatchTokens: Array<{ nodeId: string; tokens: string[] }> = [];
  const assetIpHints: Array<{ ipNodeId: string; assetNodeId: string; titleLower: string; codeRx?: RegExp }> = [];
  const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  if (input.libraryIndex && input.libraryIndex.entities.length > 0) {
    sources.push('ip_library');
    const mapEntityKind = (entityType: string): MemoryNodeKind | null => {
      switch (entityType) {
        case 'ip':
          return 'ip';
        case 'asset':
          return 'asset';
        case 'project':
          return 'project';
        case 'task':
          return 'task';
        case 'journal_article':
          return 'article';
        case 'soe':
          return 'soe';
        case 'campaign':
        case 'promotion':
          return 'campaign';
        case 'employee':
          return 'employee';
        default:
          return null;
      }
    };

    for (const ent of input.libraryIndex.entities) {
      const kind = mapEntityKind(ent.entityType);
      if (!kind) continue;
      const nid = nodeId(kind, ent.id);
      entityNodeIds.set(ent.id, nid);
      const title = ent.title?.trim() || ent.id;
      const summaryParts = [
        ent.assetType || (ent.entityType === 'journal_article' ? 'Article' : ent.entityType.toUpperCase()),
        ent.code,
        ent.status,
        ent.phase,
        ent.nextAction ? `Next: ${ent.nextAction}` : undefined,
      ].filter(Boolean);
      const existing = nodes.get(nid);
      nodes.set(nid, {
        ...(existing ?? {}),
        id: nid,
        kind,
        title: title.slice(0, 120),
        summary: summaryParts.join(' · ') || existing?.summary,
        status: ent.status ?? existing?.status,
        createdAt: ent.publishedAt ?? ent.scheduledAt ?? ent.observedAt ?? existing?.createdAt,
        updatedAt: ent.publishedAt ?? ent.dueAt ?? ent.scheduledAt ?? existing?.updatedAt,
        authorityStore: 'ip_library',
        sourceRecordId: ent.id,
        scopeLayer: 'business',
        tags: ent.tags?.slice(0, 8),
        meta: {
          ...(existing?.meta ?? {}),
          entityType: ent.entityType,
          assetType: ent.assetType,
          code: ent.code,
          ipId: ent.ipId,
          assetId: ent.assetId,
          projectId: ent.projectId,
          campaignId: ent.campaignId,
          path: ent.path,
          priority: ent.priority,
          phase: ent.phase,
          channel: ent.channel,
        },
      });
      if (ent.entityType === 'ip') {
        const tokens = [title, ent.code, ...(ent.tags ?? [])]
          .filter((t): t is string => Boolean(t && t.trim().length >= 3))
          .map((t) => t.trim().toLowerCase());
        if (tokens.length) ipMatchTokens.push({ nodeId: nid, tokens });
      }
    }

    // Explicit canonical structural links: asset/project/task/article/soe/campaign -> ip / asset / project / campaign
    for (const ent of input.libraryIndex.entities) {
      const fromId = entityNodeIds.get(ent.id);
      if (!fromId) continue;
      if (ent.ipId) {
        const toId = entityNodeIds.get(ent.ipId);
        if (toId && toId !== fromId) {
          addEdge({
            id: edgeId(fromId, 'related_to', toId),
            fromId,
            toId,
            relation: 'related_to',
            provenance: 'explicit',
            label: ent.entityType === 'asset' ? 'asset of IP' : ent.entityType === 'task' ? 'task for IP' : 'belongs to IP',
          });
        }
        if (ent.entityType === 'asset' && toId) {
          const titleLower = (ent.title ?? '').trim().toLowerCase();
          const code = (ent.code ?? '').trim();
          assetIpHints.push({
            ipNodeId: toId,
            assetNodeId: fromId,
            titleLower,
            ...(code.length >= 2 ? { codeRx: new RegExp(`\\b${escapeRegex(code)}\\b`, 'i') } : {}),
          });
        }
      }
      if (ent.assetId) {
        const toId = entityNodeIds.get(ent.assetId);
        if (toId && toId !== fromId) {
          addEdge({
            id: edgeId(fromId, 'used_in', toId),
            fromId,
            toId,
            relation: 'used_in',
            provenance: 'explicit',
            label: ent.entityType === 'task' ? 'task for asset' : 'targets asset',
          });
        }
      }
      if (ent.projectId) {
        const toId = entityNodeIds.get(ent.projectId);
        if (toId && toId !== fromId) {
          addEdge({
            id: edgeId(fromId, 'used_in', toId),
            fromId,
            toId,
            relation: 'used_in',
            provenance: 'explicit',
            label: 'in project',
          });
        }
      }
      if (ent.campaignId) {
        const toId = entityNodeIds.get(ent.campaignId);
        if (toId && toId !== fromId) {
          addEdge({
            id: edgeId(fromId, 'related_to', toId),
            fromId,
            toId,
            relation: 'related_to',
            provenance: 'explicit',
            label: 'in campaign',
          });
        }
      }
    }

    // Explicit entity relationships from library index
    for (const rel of input.libraryIndex.relationships ?? []) {
      const fromId = entityNodeIds.get(rel.fromId);
      const toId = entityNodeIds.get(rel.toId);
      if (fromId && toId && fromId !== toId) {
        addEdge({
          id: edgeId(fromId, 'related_to', toId),
          fromId,
          toId,
          relation: 'related_to',
          provenance: 'explicit',
          label: rel.type,
        });
      }
    }

    // Extracted links from Knowledge Foundations entries to matching IPs / Assets
    if (input.knowledgeEntries && input.knowledgeEntries.length > 0 && (ipMatchTokens.length > 0 || assetIpHints.length > 0)) {
      const compiledIps = ipMatchTokens.map((item) => ({
        nodeId: item.nodeId,
        patterns: item.tokens.map((tok) => new RegExp(`\\b${escapeRegex(tok)}\\b`, 'i')),
      }));
      for (const entry of input.knowledgeEntries) {
        const kfId = kfNodeIds.get(entry.id);
        if (!kfId || !nodes.has(kfId)) continue;
        const entryTitleLower = entry.title.trim().toLowerCase();
        const haystack = [entry.title, entry.body, ...entry.tags, ...entry.provenance].join('\n');
        for (const ipItem of compiledIps) {
          if (ipItem.patterns.some((rx) => rx.test(haystack))) {
            addEdge({
              id: edgeId(kfId, 'referenced_by', ipItem.nodeId),
              fromId: kfId,
              toId: ipItem.nodeId,
              relation: 'referenced_by',
              provenance: 'extracted',
              label: 'IP concept',
            });
          }
        }
        for (const hint of assetIpHints) {
          const titleHit = entryTitleLower.length >= 4 && hint.titleLower.includes(entryTitleLower);
          const codeHit = Boolean(hint.codeRx && hint.codeRx.test(haystack));
          if (titleHit || codeHit) {
            addEdge({
              id: edgeId(kfId, 'referenced_by', hint.ipNodeId),
              fromId: kfId,
              toId: hint.ipNodeId,
              relation: 'referenced_by',
              provenance: 'extracted',
              label: 'IP concept',
            });
            addEdge({
              id: edgeId(kfId, 'referenced_by', hint.assetNodeId),
              fromId: kfId,
              toId: hint.assetNodeId,
              relation: 'referenced_by',
              provenance: 'extracted',
              label: 'linked asset',
            });
          }
        }
      }
    }
  }

  // Federate Wiki vault notes & explicit [[wikilinks]]
  if (input.wikiPages && input.wikiPages.length > 0) {
    sources.push('wiki_vault');
    const wikiNodeIds = new Map<string, string>();
    const linkEntries = input.wikiPages.map((p) => ({
      relativePath: p.relativePath,
      title: p.title,
      aliases: p.aliases,
    }));
    const linkIdx = indexLinks(linkEntries);
    const compiledIps = ipMatchTokens.map((item) => ({
      nodeId: item.nodeId,
      patterns: item.tokens.map((tok) => new RegExp(`\\b${escapeRegex(tok)}\\b`, 'i')),
    }));

    const wikiExcerpt = (page: WikiPage): string => {
      if (page.description?.trim()) return page.description.trim().slice(0, 220);
      const stripped = page.body
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('#') && !line.startsWith('---'))
        .slice(0, 2)
        .join(' ');
      return stripped.length > 220 ? `${stripped.slice(0, 219)}…` : stripped;
    };

    for (const page of input.wikiPages) {
      const wid = nodeId('wiki_page', page.relativePath);
      wikiNodeIds.set(page.relativePath, wid);
      nodes.set(wid, {
        id: wid,
        kind: 'wiki_page',
        title: page.title.slice(0, 120) || page.relativePath,
        summary: wikiExcerpt(page) || page.relativePath,
        status: page.status ?? page.verification ?? 'active',
        authorityStore: 'wiki_vault',
        sourceRecordId: page.relativePath,
        scopeLayer: 'business',
        tags: page.tags.slice(0, 8),
        meta: {
          relativePath: page.relativePath,
          aliases: page.aliases,
          headings: page.headings.slice(0, 8),
          scope: page.scope,
          agentRelevance: page.agentRelevance ?? 'normal',
          ...(page.explicitAgentRelevance ? { explicitAgentRelevance: page.explicitAgentRelevance } : {}),
          ...(page.inheritedAgentRelevanceFrom ? { inheritedAgentRelevanceFrom: page.inheritedAgentRelevanceFrom } : {}),
        },
      });
    }

    for (const page of input.wikiPages) {
      const fromId = wikiNodeIds.get(page.relativePath);
      if (!fromId) continue;
      for (const link of parseWikiLinks(page.markdown)) {
        const resolved = resolveIndexed(link.target, linkIdx);
        if (resolved.status === 'resolved' && resolved.kind === 'page') {
          const toId = wikiNodeIds.get(resolved.relativePath);
          if (toId && toId !== fromId) {
            addEdge({
              id: edgeId(fromId, 'related_to', toId),
              fromId,
              toId,
              relation: 'related_to',
              provenance: 'explicit',
              label: 'wikilink',
            });
          }
        }
      }
      if (compiledIps.length > 0) {
        const hay = `${page.title}\n${page.description}\n${page.body.slice(0, 4000)}`;
        for (const ipItem of compiledIps) {
          if (ipItem.patterns.some((rx) => rx.test(hay))) {
            addEdge({
              id: edgeId(fromId, 'referenced_by', ipItem.nodeId),
              fromId,
              toId: ipItem.nodeId,
              relation: 'referenced_by',
              provenance: 'extracted',
              label: 'documents IP',
            });
          }
        }
      }
    }
  }

  // Federate registered Context Seeds
  if (input.contextSeeds && input.contextSeeds.length > 0) {
    sources.push('context_seeds');
    const compiledIps = ipMatchTokens.map((item) => ({
      nodeId: item.nodeId,
      patterns: item.tokens.map((tok) => new RegExp(`\\b${escapeRegex(tok)}\\b`, 'i')),
    }));
    for (const seed of input.contextSeeds) {
      const sid = nodeId('context_seed', seed.id);
      const isEngSeed = seed.id.startsWith('kpkg-software-engineering') || seed.id.startsWith('kpkg-engineering-');
      nodes.set(sid, {
        id: sid,
        kind: 'context_seed',
        title: seed.title.slice(0, 120) || seed.id,
        summary: `${seed.scope} · ${seed.sourceType} · ${seed.sourcePath}`,
        status: seed.enabled === false ? 'disabled' : 'enabled',
        updatedAt: seed.updatedAt,
        authorityStore: 'context_seeds',
        sourceRecordId: seed.id,
        scopeLayer: isEngSeed ? 'engineering_reference' : 'business',
        tags: [seed.scope, seed.sourceType, ...(seed.allowedDomains ?? [])].slice(0, 8),
        meta: {
          sourcePath: seed.sourcePath,
          sourceType: seed.sourceType,
          scope: seed.scope,
          projectIds: seed.projectIds,
          ownerEmployeeId: seed.ownerEmployeeId,
          domains: seed.allowedDomains,
        },
      });
      for (const projId of seed.projectIds ?? []) {
        const projNodeId = entityNodeIds.get(projId);
        if (projNodeId) {
          addEdge({
            id: edgeId(sid, 'used_in', projNodeId),
            fromId: sid,
            toId: projNodeId,
            relation: 'used_in',
            provenance: 'explicit',
            label: 'seed for project',
          });
        }
      }
      if (seed.ownerEmployeeId) {
        const empNodeId = entityNodeIds.get(seed.ownerEmployeeId) ?? nodeId('employee', seed.ownerEmployeeId);
        if (nodes.has(empNodeId)) {
          addEdge({
            id: edgeId(sid, 'created_through', empNodeId),
            fromId: sid,
            toId: empNodeId,
            relation: 'created_through',
            provenance: 'explicit',
            label: 'owned by',
          });
        }
      }
      if (!isEngSeed && compiledIps.length > 0) {
        const hay = `${seed.title} ${seed.sourcePath} ${(seed.allowedDomains ?? []).join(' ')}`;
        for (const ipItem of compiledIps) {
          if (ipItem.patterns.some((rx) => rx.test(hay))) {
            addEdge({
              id: edgeId(sid, 'referenced_by', ipItem.nodeId),
              fromId: sid,
              toId: ipItem.nodeId,
              relation: 'referenced_by',
              provenance: 'extracted',
              label: 'seed covers IP',
            });
          }
        }
      }
    }
  }

  // Link decisions recorded from Memory Explorer back to their referenced node
  const nodeRefRe = /\(([a-z_]+:[^)\s]+)\)\s*$/;
  for (const decision of input.decisions) {
    const did = nodeId('decision', decision.id);
    if (!nodes.has(did)) continue;
    for (const ev of decision.evidence) {
      const targetId = ev.match(nodeRefRe)?.[1];
      if (targetId && nodes.has(targetId) && targetId !== did) {
        addEdge({
          id: edgeId(did, 'subject_of', targetId),
          fromId: did,
          toId: targetId,
          relation: 'subject_of',
          provenance: 'explicit',
          label: 'about',
        });
      }
    }
  }

  return {
    nodes: [...nodes.values()],
    edges: [...edges.values()],
    generatedAt: now,
    sources,
  };
}

export function filterSnapshot(
  snapshot: MemoryGraphSnapshot,
  opts: {
    asOf?: string;
    relationFilters?: readonly MemoryRelationType[];
    kindFilters?: readonly MemoryNodeKind[];
  },
): MemoryGraphSnapshot {
  let nodes = snapshot.nodes;
  if (opts.asOf) {
    const asOf = opts.asOf;
    nodes = nodes.filter((node) => {
      const created = node.createdAt ?? node.learnedAt;
      if (!created) return true; // unknown history kept; never invent certainty either way
      return created <= asOf;
    });
  }
  if (opts.kindFilters?.length) {
    const allow = new Set(opts.kindFilters);
    nodes = nodes.filter((node) => allow.has(node.kind));
  }
  const nodeIds = new Set(nodes.map((n) => n.id));
  let edges = snapshot.edges.filter((e) => nodeIds.has(e.fromId) && nodeIds.has(e.toId));
  if (opts.relationFilters?.length) {
    const allow = new Set(opts.relationFilters);
    edges = edges.filter((e) => allow.has(e.relation));
    const keep = new Set<string>();
    for (const e of edges) {
      keep.add(e.fromId);
      keep.add(e.toId);
    }
    nodes = nodes.filter((n) => keep.has(n.id));
  }
  return { ...snapshot, nodes, edges };
}
