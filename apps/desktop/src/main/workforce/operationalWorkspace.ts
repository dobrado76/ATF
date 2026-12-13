import type { OperationalWorkspaceView } from '@mmg/domain/agentSurfaces';
import type { TaskStatus } from '@mmg/domain';
import { assessIpCoverage } from '@mmg/domain/marketingCampaignEngine';
import { buildInitialEditorialDraft, mapContentFormatToReviewType } from '@mmg/domain/editorial';
import {
  folioArticleToDetail,
  listFolioTopicRows,
  mergeNewsFeedRows,
  mergeNewsSearchRows,
  searchFolioArticles,
} from '@mmg/domain/newsFolio';
import { libraryService } from '../libraryService.js';
import { taskService } from '../taskService.js';
import { soeService } from '../soeIpc.js';
import { newsIntelligenceService } from '../newsIntelligenceService.js';
import { newsFolioService } from '../newsFolioService.js';
import { channelIntelligenceService } from '../channelIntelligenceService.js';
import { marketingCampaignEngineService } from '../marketingCampaignEngineService.js';
import { skillsBankService } from './skillsBankService.js';
import { editorialLoopService } from './editorialLoopService.js';

function summaryTitle(record: Record<string, unknown>, fallback: string): string | undefined {
  return typeof record.title === 'string' ? record.title : fallback || undefined;
}

/** Adapter from library/task/SOE services into agent operational tools. */
export function buildOperationalWorkspaceView(): OperationalWorkspaceView {
  return {
    listSummaries: (entityType) => {
      const rows = libraryService.query({ entityType });
      return rows.map((row) => {
        const detail = libraryService.get(row.id);
        const record = detail?.record ?? {};
        return {
          id: row.id,
          entityType,
          title: summaryTitle(record, row.title ?? row.id),
          status: typeof record.status === 'string' ? record.status : row.status,
          projectId: typeof record.projectId === 'string' ? record.projectId : undefined,
          path: row.path,
        };
      });
    },
    getRecord: (id) => {
      const detail = libraryService.get(id);
      if (!detail) return null;
      return {
        id: detail.summary.id,
        entityType: detail.summary.entityType,
        revision: detail.revision,
        record: detail.record,
      };
    },
    createEntity: (input) => {
      let ipSlug = input.ipSlug?.trim() || '';
      const record = { ...input.record };
      if (input.entityType === 'project' || (input.entityType === 'task' && !ipSlug)) {
        const ips = libraryService.query({ entityType: 'ip' });
        const preferred =
          typeof record.ipId === 'string' ? ips.find((row) => row.id === record.ipId) : undefined;
        const ip = preferred ?? ips[0];
        if (!ip && input.entityType === 'project') {
          return { ok: false, message: 'No IP collection available to place the project.' };
        }
        if (ip) {
          ipSlug = ip.path.split('/')[1] || ipSlug;
          if (typeof record.ipId !== 'string') record.ipId = ip.id;
        }
      }
      const result = libraryService.create({
        entityType: input.entityType,
        record,
        ...(ipSlug ? { ipSlug } : {}),
      });
      if (!result.ok) return { ok: false, message: result.message };
      return { ok: true, id: result.detail.summary.id };
    },
    saveEntity: (input) => {
      const result = libraryService.save({
        id: input.id,
        record: input.record,
        expectedRevision: input.expectedRevision,
      });
      return { ok: result.ok, message: result.ok ? undefined : result.message };
    },
    transitionTask: (id, status) => {
      const result = taskService.transition(id, status as TaskStatus);
      return { ok: result.ok, message: result.reason };
    },
    listSoe: () =>
      soeService.list().map((row) => ({
        id: row.id,
        title: row.title,
        slug: row.slug,
      })),
    readSoeSection: (id, file) => {
      const section = soeService.section(id, file);
      if (!section.ok) return { ok: false, message: section.message };
      return {
        ok: true,
        sha256: section.sha256,
        records: section.records,
        identityField: section.identityField,
        titleField: section.titleField,
      };
    },
    upsertSoeRecord: (input) => {
      try {
        const result =
          input.create || !input.identity
            ? soeService.createRecord({
                id: input.id,
                file: input.file,
                record: input.record,
                expectedSha: input.expectedSha,
              })
            : soeService.saveRecord({
                id: input.id,
                file: input.file,
                identity: input.identity,
                record: input.record,
                expectedSha: input.expectedSha,
              });
        if (!result.ok) return { ok: false, message: result.message };
        return { ok: true, sha256: result.sha256 };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : 'SOE write failed' };
      }
    },
    listNewsFeeds: () => {
      const folio = newsFolioService.overview();
      const intelligence = newsIntelligenceService.overview();
      const folioSources = folio.ok
        ? folio.vault.sources.map((source) => ({
            id: source.id,
            title: source.name,
            url: source.url,
            enabled: source.enabled,
            health: source.lastStatus,
            origin: 'folio' as const,
            lastFetchedAt: source.lastFetchedAt,
            type: source.type,
          }))
        : [];
      const intelligenceFeeds = intelligence.ok
        ? intelligence.store.feeds.map((feed) => ({
            id: feed.id,
            title: feed.title,
            url: feed.url,
            enabled: feed.enabled,
            health: feed.health,
            lastFetchedAt: feed.lastFetchedAt,
          }))
        : [];
      // Folio sources are primary (same vault the owner sees in News → Folio).
      // Legacy All News / Feeds tabs remain merged when still configured.
      return mergeNewsFeedRows({ folioSources, intelligenceFeeds });
    },
    listNewsTopics: () => {
      const folio = newsFolioService.overview();
      if (!folio.ok) return [];
      return listFolioTopicRows(folio.vault);
    },
    searchNews: (input) => {
      const limit = typeof input.limit === 'number' ? input.limit : 40;
      const folio = newsFolioService.overview();
      const folioItems = folio.ok
        ? searchFolioArticles(folio.vault, {
            query: input.query,
            savedOnly: input.savedOnly,
            limit,
          })
        : [];
      const intelligence = newsIntelligenceService.search({
        query: input.query && !/^(latest|recent|\*|all)$/i.test(input.query.trim()) ? input.query : '',
        savedOnly: input.savedOnly,
        limit,
      });
      const intelligenceItems = intelligence.ok
        ? intelligence.items.map((item) => ({ ...item }) as Record<string, unknown>)
        : [];
      return mergeNewsSearchRows({ folioItems, intelligenceItems, limit });
    },
    getNewsItem: (id) => {
      const folio = newsFolioService.overview();
      if (folio.ok) {
        const article = folio.vault.articles.find((row) => row.id === id);
        if (article) return { ...folioArticleToDetail(article) };
      }
      const overview = newsIntelligenceService.overview();
      if (!overview.ok) return null;
      const item = overview.store.items.find((row) => row.id === id);
      return item ? { ...item, origin: 'intelligence' } : null;
    },
    listNewsProfiles: () => {
      const overview = newsIntelligenceService.overview();
      if (!overview.ok) return [];
      return overview.store.profiles.map((profile) => ({
        id: profile.id,
        title: profile.title,
        enabled: profile.enabled,
        keywords: profile.keywords,
      }));
    },
    createNewsDigest: (input) => {
      const result = newsIntelligenceService.createDigest({
        window: (input.window as '8h' | '12h' | '24h' | '7d' | 'all' | undefined) ?? '12h',
        profileId: input.profileId,
      });
      if (!result.ok) return { ok: false, message: result.message };
      return { ok: true, markdown: result.digest.markdown, message: result.message };
    },
    proposeNewsActions: (id) => {
      const result = newsIntelligenceService.proposeActions(id);
      if (!result.ok) return { ok: false, message: result.message };
      return { ok: true, proposals: result.proposals, message: result.message };
    },
    listChannels: () => {
      const overview = channelIntelligenceService.overview();
      if (!overview.ok) return [];
      return overview.store.channels.map((channel) => ({
        id: channel.id,
        title: channel.title,
        kind: channel.kind,
        platform: channel.platform,
        coverageStatus: channel.coverageStatus,
        topics: channel.topics,
        score: channel.score?.total,
        linkPolicy: channel.rules.linkPolicy,
      }));
    },
    getChannel: (id) => {
      const overview = channelIntelligenceService.overview();
      if (!overview.ok) return null;
      const channel = overview.store.channels.find((row) => row.id === id);
      return channel ? { ...channel } : null;
    },
    listChannelOpportunities: (input) => {
      const overview = channelIntelligenceService.overview();
      if (!overview.ok) return [];
      let rows = overview.store.opportunities;
      if (input?.status) rows = rows.filter((op) => op.status === input.status);
      else rows = rows.filter((op) => !['dismissed', 'completed', 'expired'].includes(op.status));
      return rows
        .slice()
        .sort((a, b) => b.priority - a.priority)
        .slice(0, input?.limit ?? 40)
        .map((op) => ({ ...op }));
    },
    listCoverageGaps: () => {
      const overview = channelIntelligenceService.overview();
      if (!overview.ok) return [];
      return overview.store.gaps.map((gap) => ({ ...gap }));
    },
    analyseChannelGaps: (input) => {
      const result = channelIntelligenceService.analyseGaps(input?.strategicTopics);
      if (!result.ok) return { ok: false, message: result.message };
      return { ok: true, message: result.message, gaps: result.store.gaps };
    },
    prioritiseChannelOpportunity: (input) => {
      const status = (input.status || 'prioritised') as Parameters<
        typeof channelIntelligenceService.setOpportunityStatus
      >[1];
      const result = channelIntelligenceService.setOpportunityStatus(input.id, status, input.note);
      if (!result.ok) return { ok: false, message: result.message };
      return { ok: true, message: result.message };
    },
    listMarketingEngineRuns: () => {
      const overview = marketingCampaignEngineService.overview();
      if (!overview.ok) return [];
      return overview.store.runs.map((run) => ({
        id: run.id,
        title: run.title,
        status: run.status,
        objective: run.objective,
        opportunities: run.rankedOpportunities.length,
        contentItems: run.contentPlan.length,
      }));
    },
    proposeMarketingCampaign: (input) => {
      const result = marketingCampaignEngineService.propose(input);
      if (!result.ok) return { ok: false, message: result.message };
      return {
        ok: true,
        message: result.message,
        workBrief: result.workBrief,
        run: {
          id: result.run.id,
          title: result.run.title,
          status: result.run.status,
          objective: result.run.objective,
        },
      };
    },
    prepareTopMarketingOpportunities: (input) => {
      const result = marketingCampaignEngineService.prepareTopOpportunities(input);
      if (!result.ok) return { ok: false, message: result.message };
      return { ok: true, message: result.message, proposal: result.proposal as unknown as Record<string, unknown> };
    },
    getMarketingProposal: (id) => {
      const overview = marketingCampaignEngineService.overview();
      if (!overview.ok) return null;
      const proposals = overview.store.proposals ?? [];
      const proposal = id ? proposals.find((p) => p.id === id) : proposals[0];
      return proposal ? (proposal as unknown as Record<string, unknown>) : null;
    },
    writeMarketingContent: (input) => {
      const result = marketingCampaignEngineService.writeItem({ ...input, authoredBy: 'employee' });
      return result.ok ? { ok: true, message: result.message } : { ok: false, message: result.message };
    },
    submitMarketingContentForApproval: (input) => {
      const result = marketingCampaignEngineService.submitItemsForApproval(input);
      if (!result.ok) return { ok: false, message: result.message };
      return { ok: true, message: result.message, submitted: result.submitted, skipped: result.skipped };
    },
    listIps: () => {
      const rows = libraryService.query({ entityType: 'ip' });
      return rows.map((row) => {
        const detail = libraryService.get(row.id);
        const record = detail?.record ?? {};
        return {
          id: row.id,
          title: summaryTitle(record, row.title ?? row.id) ?? row.id,
          slug: typeof record.slug === 'string' ? record.slug : undefined,
          status: typeof record.status === 'string' ? record.status : row.status,
          classification: typeof record.classification === 'string' ? record.classification : undefined,
          tags: Array.isArray(record.tags) ? record.tags : [],
          path: row.path,
          updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : undefined,
        };
      });
    },
    getIp: (id) => {
      const detail = libraryService.get(id);
      if (!detail || detail.summary.entityType !== 'ip') return null;
      return {
        id: detail.summary.id,
        entityType: detail.summary.entityType,
        revision: detail.revision,
        path: detail.summary.path,
        record: detail.record,
      };
    },
    assessIpCoverage: (input) => {
      const ipRows = libraryService.query({ entityType: 'ip' }).map((row) => {
        const record = libraryService.get(row.id)?.record ?? {};
        return {
          id: row.id,
          title: summaryTitle(record, row.title ?? row.id) ?? row.id,
          slug: typeof record.slug === 'string' ? record.slug : undefined,
          status: typeof record.status === 'string' ? record.status : row.status,
          classification: typeof record.classification === 'string' ? record.classification : undefined,
          tags: Array.isArray(record.tags) ? record.tags.filter((t): t is string => typeof t === 'string') : undefined,
          createdAt: typeof record.createdAt === 'string' ? record.createdAt : undefined,
          updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : undefined,
        };
      });
      const projectRows = libraryService.query({ entityType: 'project' }).map((row) => {
        const record = libraryService.get(row.id)?.record ?? {};
        return {
          id: row.id,
          title: summaryTitle(record, row.title ?? row.id),
          ipId: typeof record.ipId === 'string' ? record.ipId : undefined,
        };
      });
      const campaignRows = libraryService.query({ entityType: 'campaign' }).map((row) => {
        const record = libraryService.get(row.id)?.record ?? {};
        return {
          id: row.id,
          title: summaryTitle(record, row.title ?? row.id) ?? row.id,
          ipId: typeof record.ipId === 'string' ? record.ipId : undefined,
          status: typeof record.status === 'string' ? record.status : row.status,
          channels: Array.isArray(record.channels) ? record.channels.filter((c): c is string => typeof c === 'string') : [],
          startsAt: typeof record.startsAt === 'string' ? record.startsAt : undefined,
          createdAt: typeof record.createdAt === 'string' ? record.createdAt : undefined,
          updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : undefined,
        };
      });
      const promotionRows = libraryService.query({ entityType: 'promotion' }).map((row) => {
        const record = libraryService.get(row.id)?.record ?? {};
        return {
          id: row.id,
          campaignId: typeof record.campaignId === 'string' ? record.campaignId : undefined,
          ipId: typeof record.ipId === 'string' ? record.ipId : undefined,
          channel: typeof record.channel === 'string' ? record.channel : undefined,
          status: typeof record.status === 'string' ? record.status : row.status,
          approvalState: typeof record.approvalState === 'string' ? record.approvalState : undefined,
          publishedAt: typeof record.publishedAt === 'string' ? record.publishedAt : undefined,
          scheduledAt: typeof record.scheduledAt === 'string' ? record.scheduledAt : undefined,
          updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : undefined,
        };
      });
      const channelOverview = channelIntelligenceService.overview();
      const engineOverview = marketingCampaignEngineService.overview();
      return assessIpCoverage({
        ips: ipRows,
        projects: projectRows,
        campaigns: campaignRows,
        promotions: promotionRows,
        channels: channelOverview.ok ? channelOverview.store.channels : [],
        opportunities: channelOverview.ok ? channelOverview.store.opportunities : [],
        gaps: channelOverview.ok ? channelOverview.store.gaps : [],
        engineRuns: engineOverview.ok ? engineOverview.store.runs : [],
        ...(input?.ipId ? { ipId: input.ipId } : {}),
      }) as unknown as Record<string, unknown>;
    },
    listSkills: () => {
      const listed = skillsBankService.list();
      if (!listed.ok) return [];
      return listed.skills.map((skill) => ({
        id: skill.id,
        title: skill.title,
        description: skill.description,
        currentVersion: skill.currentVersion,
        status: skill.status,
        enabled: skill.enabled,
        tags: skill.tags,
        updatedAt: skill.updatedAt,
      }));
    },
    getSkill: (id) => {
      const found = skillsBankService.get(id);
      if (!found.ok) return null;
      return {
        record: found.record,
        markdown: found.markdown,
        resources: found.resources,
        assignments: found.assignments,
      };
    },
    requestEditorialMaterial: async (input) => {
      const ipRecord = input.ipId ? libraryService.get(input.ipId)?.record : undefined;
      const ipTitle = ipRecord && typeof ipRecord.title === 'string' ? ipRecord.title : undefined;
      const title =
        input.title?.trim() ||
        `${ipTitle ? `${ipTitle} — ` : ''}${input.channel} (${input.format})`;
      const draftText = buildInitialEditorialDraft({
        title,
        brief: input.brief,
        channel: input.channel,
        format: input.format,
        targetAudience: input.targetAudience,
        ipTitle,
      });

      const started = await editorialLoopService.startCycle({
        title,
        text: draftText,
        contentType: mapContentFormatToReviewType(input.format),
        intendedAudience: input.targetAudience,
        objective: input.brief,
        runReviewBoard: input.runReviewBoard !== false,
        requireChiefEditor: true,
        requesterId: input.requestingEmployeeId ?? 'marketing',
        marketingLink: {
          ...(input.campaignId ? { campaignId: input.campaignId } : {}),
          ...(input.proposalId ? { proposalId: input.proposalId } : {}),
          ...(input.ipId ? { ipId: input.ipId } : {}),
          channel: input.channel,
          format: input.format,
          ...(input.requestingEmployeeId ? { requestedByEmployeeId: input.requestingEmployeeId } : {}),
        },
        start: true,
      });
      if (!started.ok) {
        return {
          ok: false,
          ...(started.code ? { code: started.code } : {}),
          message: started.message,
        };
      }

      const attached = marketingCampaignEngineService.attachEditorialMaterial({
        ...(input.campaignId ? { campaignId: input.campaignId } : {}),
        ...(input.proposalId ? { proposalId: input.proposalId } : {}),
        cycle: started.cycle,
        channel: input.channel,
        format: input.format,
        ...(input.requestingEmployeeId ? { requestingEmployeeId: input.requestingEmployeeId } : {}),
      });

      return {
        ok: true,
        cycleId: started.cycle.id,
        workSpecId: started.workSpecId,
        editorialStatus: started.cycle.status,
        handoffId: started.cycle.ownerHandoff?.id,
        finalVersionHash: started.cycle.versions.at(-1)?.versionHash,
        publicationApproved: false,
        requiresHitlApproval: true,
        campaignAttached: attached.ok,
        ...(attached.ok
          ? {
              runId: attached.runId,
              itemId: attached.itemId,
              hitlSubmitted: attached.hitlSubmitted,
              ...(attached.hitlActionId ? { hitlActionId: attached.hitlActionId } : {}),
            }
          : { campaignAttachNote: attached.message }),
        message: attached.ok
          ? `${started.message} ${attached.message}`
          : `${started.message} (${attached.message})`,
      };
    },
  };
}
