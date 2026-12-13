export type { AgentRelevance, KnowledgePrincipal, KnowledgeScope, ScopedResource } from './access.js';
export { canReadScoped, canReadSource, principalFromEmployee, rootPrincipal } from './access.js';
export type { Citation, CitationLocator } from './citations.js';
export { citationFootnote, parseCitations } from './citations.js';
export type { ExtractedDocument } from './extract.js';
export { extractDocument, isUnreadable } from './extract.js';
export { absenceStatus, coverageReport, inventoryFromSources, itemsTouchedBy, scanRepository, unsupportedClaims } from './inventory.js';
export type { CoverageReport, InterfaceInventory, InventoryItem } from './inventory.js';
export { classifyWikiProposal, mayAutoApply } from './policy.js';
export type { WikiChangeClass } from './policy.js';
export { citingPages, documentationComplete, documentationPages, maintenanceTargets } from './selfKnowledge.js';
export { lintVault } from './lint.js';
export type { LintFinding } from './lint.js';
export { canonicalTarget, headingsIn, inspectWikiLink, noteMarkdown, obsidianSpans, parseWikiLinks, potentialNotePath, potentialPages, preprocessWikiMarkdown, relativeMarkdownLinks, renderWikiLink, resolveWikiTarget, rewriteLinksForRename, unresolvedLinks, wikiResolutions } from './links.js';
export type { LinkIndexEntry, ObsidianSpan, ObsidianSpanKind, PotentialPage, ResolvedTarget, WikiLink, WikiLinkCandidate, WikiLinkInspection, WikiResolution } from './links.js';
export { AGENT_RELEVANCE_VALUES, AGENTS_MD, applyFolderRelevance, compileIndex, normalizeFolderKey, parseAgentRelevance, parsePage, resolveFolderRelevance } from './pages.js';
export type { SourceEntry, WikiPage } from './pages.js';
export {
  defaultAuthorityForType,
  isValidKnowledgeStatusTransition,
  KNOWLEDGE_AUTHORITIES,
  KNOWLEDGE_ENTRY_TYPES,
  KNOWLEDGE_PROVENANCE_KINDS,
  KNOWLEDGE_RELATION_TYPES,
  KNOWLEDGE_STATUSES,
  parseKnowledgeAuthority,
  parseKnowledgeProvenance,
  parseKnowledgeRelations,
  parseKnowledgeStatus,
  parseKnowledgeType,
  parseRawRelationTypes,
  validateKnowledgeMetadata,
} from './knowledgeTypes.js';
export type {
  KnowledgeAuthority,
  KnowledgeEntryType,
  KnowledgeMetadataFinding,
  KnowledgeProvenance,
  KnowledgeProvenanceKind,
  KnowledgeRelation,
  KnowledgeRelationType,
  KnowledgeStatus,
} from './knowledgeTypes.js';
export { hashBytes, isCuratorWritable, newId, sha256, writeAtomic } from './paths.js';
export { executeWikiTool, WIKI_TOOL_NAMES } from './toolAdapter.js';
export type { WikiToolName, WikiToolRequest } from './toolAdapter.js';
export { backlinksByPage, catalogueFor, getBacklinks, readablePages, searchPages, selectPages } from './tools.js';
export { applyTransaction, pageStatePath, recoverTransactions, stageTransaction } from './transaction.js';
export type { TransactionJournal } from './transaction.js';
export { fetchPublicHttp, isBlockedHostname, isPublicAddress } from './urlSafety.js';
export {
  commitProposal,
  defaultVaultPath,
  initVault,
  listProposals,
  loadPages,
  loadVaultPages,
  readConfig,
  readFolderRelevance,
  readManifest,
  readPageState,
  createHumanPage,
  createVaultFolder,
  deleteVaultEntry,
  listVaultFolders,
  moveVaultEntry,
  resolveVault,
  saveHumanPage,
  saveProposal,
  setFolderRelevance,
  setPageRelevance,
  textFile,
  writeConfig,
} from './vault.js';
export type { ProposedPage, VaultConfig, WikiProposal } from './vault.js';
export {
  countWikiReadState,
  filterWikiPagesByReadState,
  normalizeWikiPagePath,
  parseWikiReadFilter,
  WIKI_READ_FILTERS,
  wikiPageReadKey,
} from './readFilter.js';
export type { WikiReadFilter } from './readFilter.js';
export {
  isWikiPageRead,
  ownerReadStatePath,
  pruneOwnerReadState,
  readOwnerReadState,
  retargetOwnerReadState,
  setWikiPageRead,
  writeOwnerReadState,
} from './readState.js';
export type { WikiOwnerReadEntry, WikiOwnerReadState } from './readState.js';
export { seedAtfSoftwareWiki } from './atfSoftwareWiki.js';
