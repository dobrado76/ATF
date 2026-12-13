import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  calendarTimestampOnDay,
  type CalendarEvent,
} from '@mmg/domain/calendar';
import {
  filterPromotions,
  groupPromotions,
  type PromotionGroupBy,
  type PromotionScheduleFilter,
} from '@mmg/domain/marketing/promotionList';
import { campaignOperationsSummary } from '@mmg/domain/marketing/campaignOperations';
import {
  LEGACY_MARKETING_CHANNELS,
  MARKETING_CHANNELS,
  labelForMarketingChannel,
  type CampaignRecord,
} from '@mmg/schemas';
import type {
  EntityDetail,
  MarketingStudioTab,
  TaskRecordDto,
} from '../../../shared/contracts';
import { EntityEditor } from '../../components/EntityEditor';
import { EntityLifecycleActions } from '../../components/EntityLifecycleActions';
import { PageTitle } from '../../components/PageTitle';
import {
  DEFAULT_MARKETING_VIEW,
  usePersistedView,
} from '../../hooks/usePersistedView';
import { formatLabel } from '../../lib/formatLabel';
import { asArray, hasMmg, subscribeDataChanged } from '../../mmg/api';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';
import { SharedCalendarView } from '../calendar/SharedCalendarView';
import { CAMPAIGNS_ROUTE, campaignDetailPath } from './marketingRoutes';
import { CampaignOperationsPanel } from './CampaignOperationsPanel';
import { MarketingComposerDialog } from './MarketingComposerDialog';
import { MarketingIdeaDialog } from './MarketingIdeaDialog';
import { MarketingInsightsPanel } from './MarketingInsightsPanel';
import { MarketingPerformancePanel } from './MarketingPerformancePanel';
import { MarketingProfileDialog } from './MarketingProfileDialog';
import { PromotionEditorDialog } from './PromotionEditorDialog';
import { DistributionCampaignDialog } from './DistributionCampaignDialog';
import { DistributionOpsPanel } from './DistributionOpsPanel';
import { MailingListPanel, MailingListSummary } from './MailingListPanel';
import { MarketingCampaignEnginePanel } from './MarketingCampaignEnginePanel';

const STUDIO_TABS: Array<{ id: MarketingStudioTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'strategy', label: 'Strategy' },
  { id: 'content', label: 'Content' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'opportunities', label: 'Opportunities' },
  { id: 'workforce', label: 'Workforce' },
  { id: 'approvals', label: 'Approvals' },
  { id: 'performance', label: 'Performance' },
  { id: 'insights', label: 'Insights' },
  { id: 'mailing', label: 'Mailing list' },
];

function formatMarketingDate(value: string | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/(^-|-$)/g, '');
}

export function CampaignsPage() {
  const navigate = useNavigate();
  const { campaignId } = useParams<{ campaignId: string }>();
  const campaigns = useAppStore((s) => s.campaigns);
  const publications = useAppStore((s) => s.publications);
  const assets = useAppStore((s) => s.assets);
  const projects = useAppStore((s) => s.projects);
  const promotions = useAppStore((s) => s.promotions);
  const tasks = useAppStore((s) => s.tasks);
  const ips = useAppStore((s) => s.ips);
  const refresh = useAppStore((s) => s.refresh);
  const [detail, setDetail] = useState<EntityDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [createIpId, setCreateIpId] = useState('');
  const [newIpTitle, setNewIpTitle] = useState('');
  const [title, setTitle] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [promotionEditor, setPromotionEditor] = useState<{ id: string | null } | null>(
    null,
  );
  const [ideas, setIdeas] = useState<EntityDetail[]>([]);
  const [profiles, setProfiles] = useState<EntityDetail[]>([]);
  const [metricObservations, setMetricObservations] = useState<EntityDetail[]>([]);
  const [campaignDetails, setCampaignDetails] = useState<EntityDetail[]>([]);
  const [ideaEditor, setIdeaEditor] = useState<EntityDetail | null | undefined>(undefined);
  const [profileEditor, setProfileEditor] = useState<
    EntityDetail | null | undefined
  >(undefined);
  const [calendarTasks, setCalendarTasks] = useState<TaskRecordDto[]>([]);
  const autoReconciledCampaigns = useRef(new Set<string>());
  const [marketingView, setMarketingView] = usePersistedView(
    'marketingView',
    DEFAULT_MARKETING_VIEW,
  );
  const tab =
    campaignId && marketingView.tab === 'overview' ? 'strategy' : marketingView.tab;

  useEffect(() => {
    if (ips.length > 0 && !ips.some((ip) => ip.id === createIpId)) {
      setCreateIpId(ips[0]!.id);
    }
  }, [createIpId, ips]);

  useEffect(() => {
    let cancelled = false;
    if (!campaignId) {
      setDetail(null);
      return () => {
        cancelled = true;
      };
    }
    void window.mmg.entities.get(campaignId).then((next) => {
      if (cancelled) return;
      setDetail(next);
      if (!next) flashStatus('Campaign not found.');
    });
    return () => {
      cancelled = true;
    };
  }, [campaignId]);

  useEffect(() => {
    if (
      campaignId &&
      marketingView.lastCampaignId !== campaignId
    ) {
      setMarketingView({ lastCampaignId: campaignId });
    }
  }, [campaignId, marketingView.lastCampaignId, setMarketingView]);

  useEffect(() => {
    if (campaignId || marketingView.tab !== 'strategy') return;
    const remembered = campaigns.find(
      (campaign) => campaign.id === marketingView.lastCampaignId,
    );
    if (remembered) {
      navigate(campaignDetailPath(remembered.id), { replace: true });
    }
  }, [
    campaignId,
    campaigns,
    marketingView.lastCampaignId,
    marketingView.tab,
    navigate,
  ]);

  useEffect(() => {
    if (!detail || autoReconciledCampaigns.current.has(detail.summary.id)) return;
    autoReconciledCampaigns.current.add(detail.summary.id);
    void window.mmg.marketing.bufferStatus().then(async (status) => {
      if (!status.connected) return;
      if (
        status.rateLimit?.pausedUntil &&
        Date.parse(status.rateLimit.pausedUntil) > Date.now()
      ) {
        return;
      }
      const result = await window.mmg.marketing.reconcileCampaign(detail.summary.id);
      if (result.updated > 0) await refresh();
      if (result.failures.length > 0) {
        flashStatus(
          `Buffer reconciliation completed with ${result.failures.length} issue(s).`,
          'warning',
        );
      }
    });
  }, [detail?.summary.id, refresh]);

  useEffect(() => {
    if (tab !== 'calendar') return;
    const loadTasks = async () => {
      if (!hasMmg()) {
        setCalendarTasks([]);
        return;
      }
      setCalendarTasks(asArray<TaskRecordDto>(await window.mmg.tasks.list()));
    };
    void loadTasks();
    return subscribeDataChanged(() => void loadTasks());
  }, [tab]);

  useEffect(() => {
    if (!hasMmg()) return;
    let cancelled = false;
    const loadKnowledge = async () => {
      const [ideaRows, profileRows, observationRows] = await Promise.all([
        window.mmg.entities.query({ entityType: 'marketing_idea' }),
        window.mmg.entities.query({ entityType: 'marketing_profile' }),
        window.mmg.entities.query({ entityType: 'metric_observation' }),
      ]);
      const loadDetails = async (rows: typeof ideaRows) =>
        (await Promise.all(rows.map((row) => window.mmg.entities.get(row.id)))).filter(
          (row): row is EntityDetail => Boolean(row),
        );
      const [nextIdeas, nextProfiles, nextObservations] = await Promise.all([
        loadDetails(ideaRows),
        loadDetails(profileRows),
        loadDetails(observationRows),
      ]);
      if (cancelled) return;
      setIdeas(nextIdeas);
      setProfiles(nextProfiles);
      setMetricObservations(nextObservations);
    };
    void loadKnowledge();
    const unsubscribe = subscribeDataChanged(() => void loadKnowledge());
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!hasMmg()) return;
    let cancelled = false;
    void Promise.all(
      campaigns.map((campaign) => window.mmg.entities.get(campaign.id)),
    ).then((rows) => {
      if (cancelled) return;
      setCampaignDetails(
        rows.filter((row): row is EntityDetail => Boolean(row)),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [campaigns]);

  const overview = useMemo(() => {
    const now = Date.now();
    const campaignById = new Map(campaigns.map((campaign) => [campaign.id, campaign]));
    const projectById = new Map(projects.map((project) => [project.id, project]));
    return {
      activeCampaigns: campaigns.filter((campaign) => campaign.status === 'active'),
      pendingReviews: promotions
        .filter((promotion) => promotion.approvalState === 'pending_review')
        .sort((a, b) => (a.title ?? a.id).localeCompare(b.title ?? b.id)),
      upcoming: promotions
        .filter((promotion) => {
          const scheduled = Date.parse(promotion.scheduledAt ?? '');
          return Number.isFinite(scheduled) && scheduled >= now && promotion.status !== 'cancelled';
        })
        .sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? ''))
        .slice(0, 5),
      recentPublished: promotions
        .filter((promotion) => promotion.status === 'published' && promotion.publishedAt)
        .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
        .slice(0, 5),
      campaignById,
      projectById,
    };
  }, [campaigns, projects, promotions]);

  const visibleCampaigns = useMemo(() => {
    const filter = marketingView.campaignStatusFilter;
    if (filter === 'all') return campaigns;
    if (filter === 'current') {
      return campaigns.filter((campaign) => campaign.status !== 'archived');
    }
    return campaigns.filter((campaign) => campaign.status === filter);
  }, [campaigns, marketingView.campaignStatusFilter]);

  const filteredPromotions = useMemo(
    () =>
      filterPromotions(promotions, {
        campaignId: detail?.summary.id ?? marketingView.promotionCampaignFilter,
        approvalState: marketingView.promotionApprovalFilter,
        deliveryState: marketingView.promotionDeliveryFilter,
        channel: marketingView.promotionChannelFilter,
        assetId: marketingView.promotionAssetFilter,
        schedule: marketingView.promotionScheduleFilter,
      }).filter((promotion) => {
        const tag = marketingView.promotionTagFilter.trim().toLowerCase();
        return !tag || promotion.tags?.some((value) => value.toLowerCase().includes(tag));
      }),
    [detail?.summary.id, marketingView, promotions],
  );
  const promotionGroups = useMemo(
    () => groupPromotions(filteredPromotions, marketingView.promotionGroupBy),
    [filteredPromotions, marketingView.promotionGroupBy],
  );
  const linkedCampaignAssets = Array.isArray(detail?.record.assetIds)
    ? (detail.record.assetIds as string[])
    : [];
  const campaignProjectId =
    typeof detail?.record.projectId === 'string' ? detail.record.projectId : '';
  const campaignProject = projects.find((project) => project.id === campaignProjectId);
  const campaignTasks = campaignProjectId
    ? tasks.filter((task) => task.projectId === campaignProjectId)
    : [];
  const defaultPromotionAssetId =
    marketingView.promotionAssetFilter || linkedCampaignAssets[0] || '';
  const activeProfileId =
    typeof detail?.record.marketingProfileId === 'string'
      ? detail.record.marketingProfileId
      : '';
  const activeProfile = profiles.find(
    (profile) => profile.summary.id === activeProfileId,
  );
  const visibleIdeas = useMemo(() => {
    const tag = marketingView.ideaTagFilter.trim().toLowerCase();
    const campaignFilter =
      detail?.summary.id ?? marketingView.ideaCampaignFilter;
    return ideas
      .filter((idea) => {
        const status = String(idea.record.status ?? 'backlog');
        if (marketingView.contentView === 'library') return status === 'library';
        if (marketingView.contentView === 'ideas') {
          if (marketingView.ideaStatusFilter === 'all') return status !== 'library';
          if (marketingView.ideaStatusFilter === 'current') {
            return status === 'backlog' || status === 'promoted';
          }
          return status === marketingView.ideaStatusFilter;
        }
        return true;
      })
      .filter(
        (idea) =>
          !campaignFilter || idea.record.campaignId === campaignFilter,
      )
      .filter((idea) => {
        if (!tag) return true;
        return Array.isArray(idea.record.tags) &&
          idea.record.tags.some(
            (value) =>
              typeof value === 'string' && value.toLowerCase().includes(tag),
          );
      })
      .sort((a, b) =>
        String(a.record.title ?? a.summary.id).localeCompare(
          String(b.record.title ?? b.summary.id),
        ),
      );
  }, [
    detail?.summary.id,
    ideas,
    marketingView.contentView,
    marketingView.ideaCampaignFilter,
    marketingView.ideaStatusFilter,
    marketingView.ideaTagFilter,
  ]);
  const operations = useMemo(() => {
    if (!detail) return null;
    const campaignPromotions = promotions.filter(
      (promotion) => promotion.campaignId === detail.summary.id,
    );
    return campaignOperationsSummary({
      campaign: detail.record as unknown as CampaignRecord,
      ...(campaignProject
        ? { project: { id: campaignProject.id, status: campaignProject.status } }
        : {}),
      tasks: campaignTasks,
      assets,
      promotions: campaignPromotions,
      metricObservedAt: metricObservations.flatMap((observation) =>
        observation.record.campaignId === detail.summary.id &&
        typeof observation.record.observedAt === 'string'
          ? [observation.record.observedAt]
          : [],
      ),
    });
  }, [
    assets,
    campaignProject,
    campaignTasks,
    detail,
    metricObservations,
    promotions,
  ]);
  const overviewCampaignDetail = campaignDetails.find(
    (campaign) => campaign.summary.id === marketingView.lastCampaignId,
  );
  const overviewProjectId =
    typeof overviewCampaignDetail?.record.projectId === 'string'
      ? overviewCampaignDetail.record.projectId
      : '';
  const overviewProject = projects.find(
    (project) => project.id === overviewProjectId,
  );
  const overviewOperations = overviewCampaignDetail
    ? campaignOperationsSummary({
        campaign: overviewCampaignDetail.record as unknown as CampaignRecord,
        ...(overviewProject
          ? { project: { id: overviewProject.id, status: overviewProject.status } }
          : {}),
        tasks: overviewProjectId
          ? tasks.filter((task) => task.projectId === overviewProjectId)
          : [],
        assets,
        promotions: promotions.filter(
          (promotion) =>
            promotion.campaignId === overviewCampaignDetail.summary.id,
        ),
        metricObservedAt: metricObservations.flatMap((observation) =>
          observation.record.campaignId === overviewCampaignDetail.summary.id &&
          typeof observation.record.observedAt === 'string'
            ? [observation.record.observedAt]
            : [],
        ),
      })
    : null;

  const open = async (id: string, nextTab: MarketingStudioTab = 'strategy') => {
    const nextDetail = await window.mmg.entities.get(id);
    if (!nextDetail || nextDetail.summary.entityType !== 'campaign') {
      flashStatus('Campaign not found.', 'error');
      return;
    }
    setDetail(nextDetail);
    setMarketingView({
      tab: nextTab,
      lastCampaignId: id,
      ...(nextTab === 'content' ? { promotionCampaignFilter: id } : {}),
    });
    navigate(campaignDetailPath(id));
  };

  const closeDetail = () => {
    setDetail(null);
    setMarketingView({ tab: 'overview' });
    navigate(CAMPAIGNS_ROUTE);
  };

  const selectTab = (nextTab: MarketingStudioTab) => {
    setMarketingView({ tab: nextTab });
    if (nextTab === 'overview' && campaignId) {
      setDetail(null);
      navigate(CAMPAIGNS_ROUTE);
    }
  };

  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentTab: MarketingStudioTab,
  ) => {
    const currentIndex = STUDIO_TABS.findIndex((item) => item.id === currentTab);
    const nextIndex =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? STUDIO_TABS.length - 1
          : event.key === 'ArrowRight'
            ? (currentIndex + 1) % STUDIO_TABS.length
            : event.key === 'ArrowLeft'
              ? (currentIndex - 1 + STUDIO_TABS.length) % STUDIO_TABS.length
              : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const nextTab = STUDIO_TABS[nextIndex]!.id;
    selectTab(nextTab);
    requestAnimationFrame(() => {
      document.getElementById(`marketing-tab-${nextTab}`)?.focus();
    });
  };

  const selectContentCampaign = (nextCampaignId: string) => {
    setMarketingView({
      tab: 'content',
      promotionCampaignFilter: nextCampaignId,
    });
    if (nextCampaignId) {
      void open(nextCampaignId, 'content');
    } else {
      setDetail(null);
      navigate(CAMPAIGNS_ROUTE);
    }
  };

  const clearPromotionFilters = () => {
    setMarketingView({
      promotionCampaignFilter: detail?.summary.id ?? '',
      promotionApprovalFilter: '',
      promotionDeliveryFilter: '',
      promotionChannelFilter: '',
      promotionAssetFilter: '',
      promotionScheduleFilter: 'all',
      promotionTagFilter: '',
    });
  };

  const openCalendarEvent = (event: CalendarEvent) => {
    if (event.entityType === 'task') {
      navigate(`/tasks/${encodeURIComponent(event.entityId)}`);
      return;
    }
    if (event.entityType === 'campaign') {
      void open(event.entityId, 'calendar');
      return;
    }
    if (event.entityType === 'sprint') {
      navigate(`/sprints?sprintId=${encodeURIComponent(event.entityId)}`);
      return;
    }
    setPromotionEditor({ id: event.entityId });
  };

  const reschedulePromotion = async (event: CalendarEvent, day: string) => {
    const promotion = await window.mmg.entities.get(event.entityId);
    if (!promotion || promotion.summary.entityType !== 'promotion') {
      flashStatus('Promotion not found.', 'error');
      return;
    }
    const result = await window.mmg.entities.save({
      id: promotion.summary.id,
      record: {
        scheduledAt: calendarTimestampOnDay(
          typeof promotion.record.scheduledAt === 'string'
            ? promotion.record.scheduledAt
            : undefined,
          day,
        ),
      },
      expectedRevision: promotion.revision,
    });
    if (!result.ok) {
      flashStatus(result.message ?? 'Promotion schedule could not be saved.', 'error');
      return;
    }
    flashStatus('Canonical Promotion schedule updated. Publishing was not triggered.', 'success');
    await refresh();
  };

  const promotionGroupLabel = (groupBy: PromotionGroupBy, key: string): string => {
    if (groupBy === 'campaign') return overview.campaignById.get(key)?.title ?? formatLabel(key);
    if (groupBy === 'asset') {
      return assets.find((asset) => asset.id === key)?.title ?? formatLabel(key);
    }
    if (groupBy === 'channel') return labelForMarketingChannel(key);
    return formatLabel(key);
  };

  const create = async () => {
    const campaignTitle = title.trim();
    if (!campaignTitle) {
      setCreateError('Enter a Campaign title.');
      return;
    }
    setBusy(true);
    setCreateError(null);
    try {
      let ip = ips.find((row) => row.id === createIpId);
      if (!ip) {
        const ipTitle = newIpTitle.trim();
        const ipSlug = slugify(ipTitle);
        if (!ipTitle || !ipSlug) {
          setCreateError('Enter a name for the first IP collection.');
          return;
        }
        const createdIp = await window.mmg.entities.create({
          entityType: 'ip',
          record: {
            title: ipTitle,
            slug: ipSlug,
            status: 'active',
            displayOrder: 0,
          },
        });
        if (!createdIp.ok) {
          setCreateError(createdIp.message ?? 'The IP collection could not be created.');
          return;
        }
        ip = createdIp.detail.summary;
        setCreateIpId(ip.id);
      }

      const result = await window.mmg.entities.create({
        entityType: 'campaign',
        ipSlug: ip.path.split('/')[1],
        record: {
          title: campaignTitle,
          slug: slugify(campaignTitle),
          status: 'planned',
          approvalState: 'draft',
          ipId: ip.id,
          assetIds: [],
          channels: [],
          deliverables: [],
        },
      });
      if (!result.ok) {
        setCreateError(result.message ?? 'The Campaign could not be created.');
        return;
      }
      await refresh();
      setDetail(result.detail);
      setMarketingView({
        tab: 'strategy',
        lastCampaignId: result.detail.summary.id,
      });
      navigate(campaignDetailPath(result.detail.summary.id));
      flashStatus(`Created campaign ${result.detail.summary.id}`);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const upsertIdea = (next: EntityDetail) => {
    setIdeas((current) => [
      next,
      ...current.filter((idea) => idea.summary.id !== next.summary.id),
    ]);
    void refresh();
  };

  const upsertProfile = (next: EntityDetail) => {
    setProfiles((current) => [
      next,
      ...current.filter((profile) => profile.summary.id !== next.summary.id),
    ]);
    void refresh();
  };

  const setIdeaStatus = async (
    idea: EntityDetail,
    status: 'backlog' | 'library' | 'promoted' | 'archived',
  ) => {
    const result = await window.mmg.entities.save({
      id: idea.summary.id,
      expectedRevision: idea.revision,
      record: { status },
    });
    if (!result.ok) {
      flashStatus(result.message ?? 'Idea status could not be updated.', 'error');
      return;
    }
    upsertIdea(result.detail);
    flashStatus(
      status === 'archived'
        ? 'Idea archived.'
        : status === 'library'
          ? 'Idea moved to the evergreen Library.'
          : 'Idea status updated.',
      'success',
    );
  };

  const promoteIdea = async (idea: EntityDetail) => {
    const campaignId =
      typeof idea.record.campaignId === 'string' ? idea.record.campaignId : '';
    const assetId =
      typeof idea.record.assetId === 'string' ? idea.record.assetId : '';
    const campaign = campaigns.find((row) => row.id === campaignId);
    const asset = assets.find((row) => row.id === assetId);
    const channels = Array.isArray(idea.record.channels)
      ? idea.record.channels.filter(
          (value): value is string =>
            typeof value === 'string' &&
            (MARKETING_CHANNELS as readonly string[]).includes(value),
        )
      : [];
    const profileChannels = Array.isArray(activeProfile?.record.defaultChannels)
      ? activeProfile.record.defaultChannels.filter(
          (value): value is string =>
            typeof value === 'string' &&
            (MARKETING_CHANNELS as readonly string[]).includes(value),
        )
      : [];
    const channel = channels[0] ?? profileChannels[0];
    if (!campaign || !asset || typeof channel !== 'string') {
      flashStatus(
        'Link the Idea to a Campaign, source Asset, and channel before creating a Promotion.',
        'warning',
      );
      return;
    }
    const sourceRecordIds = [
      idea.summary.id,
      campaign.id,
      asset.id,
      ...(Array.isArray(idea.record.sourceRecordIds)
        ? idea.record.sourceRecordIds.filter(
            (value): value is string => typeof value === 'string',
          )
        : []),
    ];
    const created = await window.mmg.entities.create({
      entityType: 'promotion',
      assetDir: asset.path.replace(/\/asset\.json$/i, ''),
      record: {
        title: String(idea.record.title ?? 'Promotion draft'),
        assetId: asset.id,
        campaignId: campaign.id,
        channel,
        status: 'planned',
        approvalState: 'draft',
        body: String(idea.record.content ?? ''),
        ...(typeof idea.record.callToAction === 'string'
          ? { callToAction: idea.record.callToAction }
          : {}),
        ...(typeof idea.record.targetUrl === 'string'
          ? { targetUrl: idea.record.targetUrl }
          : {}),
        ...(Array.isArray(idea.record.tags) ? { tags: idea.record.tags } : {}),
        sourceIdeaId: idea.summary.id,
        ...(Array.isArray(idea.record.claims)
          ? { claimLineage: idea.record.claims }
          : {}),
        provenance: {
          sourceKind: 'human',
          sourceRecordIds: [...new Set(sourceRecordIds)],
        },
      },
    });
    if (!created.ok) {
      flashStatus(created.message ?? 'Draft Promotion could not be created.', 'error');
      return;
    }
    const promotedPromotionIds = [
      ...(Array.isArray(idea.record.promotedPromotionIds)
        ? idea.record.promotedPromotionIds.filter(
            (value): value is string => typeof value === 'string',
          )
        : []),
      created.detail.summary.id,
    ];
    const updatedIdea = await window.mmg.entities.save({
      id: idea.summary.id,
      expectedRevision: idea.revision,
      record: {
        status: 'promoted',
        promotedPromotionIds: [...new Set(promotedPromotionIds)],
      },
    });
    if (updatedIdea.ok) upsertIdea(updatedIdea.detail);
    await refresh();
    setPromotionEditor({ id: created.detail.summary.id });
    flashStatus(
      updatedIdea.ok
        ? 'Idea converted into a draft Promotion.'
        : 'Draft Promotion created; the Idea status needs refreshing.',
      updatedIdea.ok ? 'success' : 'warning',
    );
  };

  const linkMarketingProfile = async (profileId: string) => {
    if (!detail) return;
    const result = await window.mmg.entities.save({
      id: detail.summary.id,
      expectedRevision: detail.revision,
      record: { marketingProfileId: profileId || null },
    });
    if (!result.ok) {
      flashStatus(result.message ?? 'Campaign profile could not be linked.', 'error');
      return;
    }
    setDetail(result.detail);
    await refresh();
    flashStatus(profileId ? 'Campaign marketing profile linked.' : 'Campaign profile cleared.', 'success');
  };

  return (
    <div>
      <PageTitle hint="Plan, review, schedule, and learn from MMG campaigns.">
        Marketing Studio
      </PageTitle>

      <div className="toolbar" role="tablist" aria-label="Marketing Studio views">
        {STUDIO_TABS.map((item) => (
          <button
            key={item.id}
            id={`marketing-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            aria-controls={`marketing-panel-${item.id}`}
            tabIndex={tab === item.id ? 0 : -1}
            className={`btn ${tab === item.id ? 'primary' : ''}`}
            onClick={() => selectTab(item.id)}
            onKeyDown={(event) => handleTabKeyDown(event, item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'overview' ? (
        <div
          id="marketing-panel-overview"
          role="tabpanel"
          aria-labelledby="marketing-tab-overview"
        >
          <div className="panel-grid" style={{ marginBottom: 16 }}>
            <section className="panel">
              <h3>Active campaigns</h3>
              <div className="metric">{overview.activeCampaigns.length}</div>
              <div className="topbar-meta">MMG strategy currently in market</div>
            </section>
            <section className="panel">
              <h3>Awaiting review</h3>
              <div className="metric">{overview.pendingReviews.length}</div>
              <div className="topbar-meta">Promotions requiring a human decision</div>
            </section>
            <section className="panel">
              <h3>Upcoming</h3>
              <div className="metric">{overview.upcoming.length}</div>
              <div className="topbar-meta">Future canonical Promotion schedules</div>
            </section>
            <section className="panel">
              <h3>Recently published</h3>
              <div className="metric">{overview.recentPublished.length}</div>
              <div className="topbar-meta">Latest retained delivery results</div>
            </section>
          </div>

          <MailingListSummary onOpen={() => selectTab('mailing')} />

          <section className="panel" style={{ marginBottom: 16 }}>
            <h3>Create campaign</h3>
            {ips.length === 0 ? (
              <p className="topbar-meta">
                This library has no IP collections yet. Name the first collection and Marketing
                Studio will create it together with the Campaign.
              </p>
            ) : null}
            <div className="form-grid">
              {ips.length > 0 ? (
                <label className="form-field">
                  <span>IP collection</span>
                  <select
                    value={createIpId}
                    onChange={(event) => setCreateIpId(event.target.value)}
                  >
                    {ips.map((ip) => (
                      <option key={ip.id} value={ip.id}>
                        {ip.title ?? ip.id}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="form-field">
                  <span>New IP collection</span>
                  <input
                    value={newIpTitle}
                    placeholder="e.g. Harborlight"
                    onChange={(event) => {
                      setNewIpTitle(event.target.value);
                      setCreateError(null);
                    }}
                  />
                </label>
              )}
              <label className="form-field">
                <span>Campaign title</span>
                <input
                  value={title}
                  placeholder="e.g. Book launch"
                  onChange={(event) => {
                    setTitle(event.target.value);
                    setCreateError(null);
                  }}
                />
              </label>
            </div>
            {createError ? (
              <p className="inline-error" role="alert">
                {createError}
              </p>
            ) : null}
            <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
              <button
                type="button"
                className="btn primary"
                disabled={
                  busy ||
                  !title.trim() ||
                  (ips.length === 0 && !newIpTitle.trim())
                }
                onClick={() => void create()}
              >
                {busy
                  ? 'Creating…'
                  : ips.length === 0
                    ? 'Create IP & Campaign'
                    : 'Create Campaign'}
              </button>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header-row" style={{ marginBottom: 12 }}>
              <h3>
                Campaigns ({visibleCampaigns.length}
                {visibleCampaigns.length !== campaigns.length ? ` of ${campaigns.length}` : ''})
              </h3>
              <div className="filters" style={{ marginBottom: 0 }}>
                <select
                  aria-label="Campaign status"
                  value={marketingView.campaignStatusFilter}
                  onChange={(event) =>
                    setMarketingView({
                      campaignStatusFilter: event.target
                        .value as typeof marketingView.campaignStatusFilter,
                    })
                  }
                >
                  <option value="current">Current (not archived)</option>
                  <option value="planned">Planned</option>
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="archived">Archived</option>
                  <option value="all">All campaigns</option>
                </select>
              </div>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Status</th>
                  <th>Approval</th>
                  <th>Operation</th>
                  <th>Starts</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visibleCampaigns.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="empty">
                      No Campaigns match this status.
                    </td>
                  </tr>
                ) : null}
                {visibleCampaigns.map((campaign) => (
                  <tr
                    key={campaign.id}
                    className="marketing-campaign-row"
                    tabIndex={0}
                    aria-label={`Open Campaign ${campaign.title ?? campaign.id}`}
                    onClick={() => void open(campaign.id)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      void open(campaign.id);
                    }}
                  >
                    <td>{campaign.title}</td>
                    <td>{campaign.status}</td>
                    <td>{campaign.approvalState ?? 'draft'}</td>
                    <td>
                      {campaign.projectId
                        ? `${overview.projectById.get(campaign.projectId)?.title ?? campaign.projectId} · ${
                            overview.projectById.get(campaign.projectId)?.status ?? 'unavailable'
                          }`
                        : '—'}
                    </td>
                    <td>{formatMarketingDate(campaign.startsAt)}</td>
                    <td
                      onClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      <EntityLifecycleActions
                        id={campaign.id}
                        onEdit={() => void open(campaign.id)}
                        onDone={() => {
                          closeDetail();
                          void refresh();
                        }}
                        compact
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {overviewCampaignDetail && overviewOperations ? (
            <div style={{ marginTop: 16 }}>
              <CampaignOperationsPanel
                summary={overviewOperations}
                campaignId={overviewCampaignDetail.summary.id}
                projectId={overviewProjectId || undefined}
                onOpenContent={() =>
                  void open(overviewCampaignDetail.summary.id, 'content')
                }
                onOpenPerformance={() =>
                  void open(overviewCampaignDetail.summary.id, 'performance')
                }
              />
            </div>
          ) : null}

          <div style={{ marginTop: 16 }}>
            <DistributionOpsPanel />
          </div>

          <div className="panel-grid" style={{ marginTop: 16 }}>
            <section className="panel">
              <h3>Needs review</h3>
              {overview.pendingReviews.length === 0 ? (
                <div className="empty">No Promotions are awaiting review.</div>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Content</th>
                      <th>Channel</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {overview.pendingReviews.slice(0, 5).map((promotion) => (
                      <tr key={promotion.id}>
                        <td>{promotion.title}</td>
                        <td>{promotion.channel ?? '—'}</td>
                        <td>
                          {promotion.campaignId ? (
                            <button
                              type="button"
                              className="btn"
                              onClick={() => void open(promotion.campaignId!, 'content')}
                            >
                              Review
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="panel">
              <h3>Upcoming schedules</h3>
              {overview.upcoming.length === 0 ? (
                <div className="empty">No future Promotions are scheduled.</div>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Content</th>
                      <th>Campaign</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.upcoming.map((promotion) => (
                      <tr key={promotion.id}>
                        <td>{formatMarketingDate(promotion.scheduledAt)}</td>
                        <td>{promotion.title}</td>
                        <td>
                          {promotion.campaignId
                            ? overview.campaignById.get(promotion.campaignId)?.title ??
                              promotion.campaignId
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="panel">
              <h3>Recent publishing results</h3>
              {overview.recentPublished.length === 0 ? (
                <div className="empty">No published Promotion results yet.</div>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Published</th>
                      <th>Content</th>
                      <th>Channel</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.recentPublished.map((promotion) => (
                      <tr key={promotion.id}>
                        <td>{formatMarketingDate(promotion.publishedAt)}</td>
                        <td>{promotion.title}</td>
                        <td>{promotion.channel ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        </div>
      ) : null}

      {tab === 'strategy' ? (
        <div
          id="marketing-panel-strategy"
          role="tabpanel"
          aria-labelledby="marketing-tab-strategy"
        >
          {detail ? (
            <>
              <section className="panel" style={{ marginBottom: 16 }}>
                <div className="panel-header-row">
                  <div>
                    <h3>Marketing profile</h3>
                    <p className="topbar-meta">
                      Reusable voice, exclusions, channels, and brand-document grounding.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setProfileEditor(null)}
                  >
                    New profile
                  </button>
                </div>
                <label className="form-field">
                  <span>Campaign profile</span>
                  <select
                    value={activeProfileId}
                    onChange={(event) =>
                      void linkMarketingProfile(event.target.value)
                    }
                  >
                    <option value="">No linked profile</option>
                    {profiles.map((profile) => (
                      <option
                        key={profile.summary.id}
                        value={profile.summary.id}
                      >
                        {String(profile.record.title ?? profile.summary.id)}
                        {profile.record.status === 'archived' ? ' · archived' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                {activeProfile ? (
                  <div className="button-row">
                    <span className="badge">{String(activeProfile.record.status ?? 'active')}</span>
                    <span className="topbar-meta">
                      {Array.isArray(activeProfile.record.voiceRules)
                        ? `${activeProfile.record.voiceRules.length} voice rule(s)`
                        : 'No voice rules'}
                    </span>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setProfileEditor(activeProfile)}
                    >
                      Edit linked profile
                    </button>
                  </div>
                ) : null}
              </section>
              <EntityEditor
                detail={detail}
                closeAfterSave
                onCancel={closeDetail}
                onSaved={() => {
                  closeDetail();
                  void refresh();
                }}
                onRemoved={() => {
                  closeDetail();
                  void refresh();
                }}
              />
              <section className="panel" style={{ marginTop: 16 }}>
                <h3>Linked assets</h3>
                {(Array.isArray(detail.record.assetIds)
                  ? (detail.record.assetIds as string[])
                  : []
                ).length === 0 ? (
                  <div className="empty">No source assets linked yet.</div>
                ) : (
                  <ul>
                    {(detail.record.assetIds as string[]).map((id) => (
                      <li key={id}>
                        <Link to={`/assets/${id}`}>
                          {assets.find((asset) => asset.id === id)?.title ?? id}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="panel" style={{ marginTop: 16 }}>
                <div className="panel-header-row">
                  <h3>Connected work</h3>
                  <span className="topbar-meta">Canonical records</span>
                </div>
                {campaignProject ? (
                  <p>
                    Project:{' '}
                    <Link to={`/projects/${encodeURIComponent(campaignProject.id)}`}>
                      {campaignProject.title ?? campaignProject.id}
                    </Link>
                  </p>
                ) : (
                  <p className="empty">This Campaign is not linked to a Project.</p>
                )}
                {campaignTasks.length > 0 ? (
                  <ul className="media-list">
                    {campaignTasks.map((task) => (
                      <li key={task.id}>
                        <Link to={`/tasks/${encodeURIComponent(task.id)}`}>
                          {task.title ?? task.id}
                        </Link>
                        <span className={`badge ${task.status ?? ''}`}>
                          {formatLabel(task.status)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="empty">
                    No existing Tasks are linked through this Campaign&apos;s Project.
                  </p>
                )}
              </section>
              {operations ? (
                <div style={{ marginTop: 16 }}>
                  <CampaignOperationsPanel
                    summary={operations}
                    campaignId={detail.summary.id}
                    projectId={campaignProjectId || undefined}
                    onOpenContent={() => selectTab('content')}
                    onOpenPerformance={() => selectTab('performance')}
                  />
                </div>
              ) : null}
            </>
          ) : (
            <section className="panel empty">
              Select a campaign from Overview to edit its strategy.
            </section>
          )}
        </div>
      ) : null}

      {tab === 'content' ? (
        <div
          id="marketing-panel-content"
          role="tabpanel"
          aria-labelledby="marketing-tab-content"
        >
          <div className="toolbar" aria-label="Marketing content stages">
            {([
              ['ideas', 'Ideas'],
              ['library', 'Evergreen Library'],
              ['promotions', 'Promotions'],
              ['profiles', 'Profiles'],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`btn ${marketingView.contentView === value ? 'primary' : ''}`}
                onClick={() => setMarketingView({ contentView: value })}
              >
                {label}
              </button>
            ))}
          </div>

          {marketingView.contentView === 'promotions' && assets.length === 0 ? (
            <section className="panel" style={{ marginBottom: 16 }}>
              <h3>Add a source Asset first</h3>
              <p className="topbar-meta">
                Every Promotion keeps a canonical link to the work it promotes.
              </p>
              <Link
                className="btn primary"
                to={`/assets/new${
                  detail?.summary.ipId
                    ? `?ipId=${encodeURIComponent(detail.summary.ipId)}`
                    : ''
                }`}
              >
                Create source Asset
              </Link>
            </section>
          ) : null}

          {marketingView.contentView === 'ideas' ||
          marketingView.contentView === 'library' ? (
            <section className="panel" style={{ marginBottom: 16 }}>
              <div className="panel-header-row">
                <div>
                  <h3>
                    {marketingView.contentView === 'library'
                      ? 'Evergreen Library'
                      : 'Marketing Ideas'}
                  </h3>
                  <p className="topbar-meta">
                    Canonical ideas become draft Promotions only through an explicit action.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => setIdeaEditor(null)}
                >
                  New Idea
                </button>
              </div>
              <div className="filters" aria-label="Idea filters">
                <select
                  aria-label="Idea Campaign"
                  value={detail?.summary.id ?? marketingView.ideaCampaignFilter}
                  onChange={(event) => {
                    setMarketingView({ ideaCampaignFilter: event.target.value });
                    if (detail) {
                      setDetail(null);
                      navigate(CAMPAIGNS_ROUTE);
                    }
                  }}
                >
                  <option value="">All campaigns</option>
                  {campaigns.map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>
                      {campaign.title ?? campaign.id}
                    </option>
                  ))}
                </select>
                <input
                  aria-label="Idea tag"
                  placeholder="Filter by tag"
                  value={marketingView.ideaTagFilter}
                  onChange={(event) =>
                    setMarketingView({ ideaTagFilter: event.target.value })
                  }
                />
                {marketingView.contentView === 'ideas' ? (
                  <select
                    aria-label="Idea lifecycle"
                    value={marketingView.ideaStatusFilter}
                    onChange={(event) =>
                      setMarketingView({
                        ideaStatusFilter: event.target
                          .value as typeof marketingView.ideaStatusFilter,
                      })
                    }
                  >
                    <option value="current">Current Ideas</option>
                    <option value="backlog">Backlog</option>
                    <option value="promoted">Promoted</option>
                    <option value="archived">Archived</option>
                    <option value="all">All Ideas</option>
                  </select>
                ) : null}
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    setMarketingView({
                      ideaCampaignFilter: detail?.summary.id ?? '',
                      ideaTagFilter: '',
                      ideaStatusFilter: 'current',
                    })
                  }
                >
                  Clear filters
                </button>
              </div>
              {visibleIdeas.length === 0 ? (
                <div className="empty">No Ideas match this view and filters.</div>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Idea</th>
                      <th>Lifecycle</th>
                      <th>Tags</th>
                      <th>Channels</th>
                      <th>Lineage</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {visibleIdeas.map((idea) => {
                      const ideaTags = Array.isArray(idea.record.tags)
                        ? idea.record.tags.filter(
                            (value): value is string => typeof value === 'string',
                          )
                        : [];
                      const ideaChannels = Array.isArray(idea.record.channels)
                        ? idea.record.channels.filter(
                            (value): value is string => typeof value === 'string',
                          )
                        : [];
                      const canPromote =
                        typeof idea.record.campaignId === 'string' &&
                        typeof idea.record.assetId === 'string' &&
                        ideaChannels.length > 0;
                      return (
                        <tr key={idea.summary.id}>
                          <td>
                            <strong>{String(idea.record.title ?? idea.summary.id)}</strong>
                            <div className="topbar-meta">
                              {String(idea.record.content ?? '').slice(0, 160)}
                            </div>
                          </td>
                          <td>{formatLabel(String(idea.record.status ?? 'backlog'))}</td>
                          <td>{ideaTags.join(', ') || '—'}</td>
                          <td>
                            {ideaChannels.map(labelForMarketingChannel).join(', ') || '—'}
                          </td>
                          <td>
                            {Array.isArray(idea.record.claims)
                              ? `${idea.record.claims.length} claim(s)`
                              : 'No claims'}
                          </td>
                          <td>
                            <div className="button-row">
                              <button
                                type="button"
                                className="btn"
                                onClick={() => setIdeaEditor(idea)}
                              >
                                Edit
                              </button>
                              {marketingView.contentView === 'ideas' ? (
                                <button
                                  type="button"
                                  className="btn"
                                  onClick={() => void setIdeaStatus(idea, 'library')}
                                >
                                  Add to Library
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn"
                                  onClick={() => void setIdeaStatus(idea, 'backlog')}
                                >
                                  Move to backlog
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn primary"
                                disabled={!canPromote}
                                title={
                                  canPromote
                                    ? 'Create a canonical draft Promotion'
                                    : 'Link a Campaign, source Asset, and channel first'
                                }
                                onClick={() => void promoteIdea(idea)}
                              >
                                Create Promotion
                              </button>
                              <button
                                type="button"
                                className="btn danger"
                                onClick={() => void setIdeaStatus(idea, 'archived')}
                              >
                                Archive
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </section>
          ) : null}

          {marketingView.contentView === 'profiles' ? (
            <section className="panel" style={{ marginBottom: 16 }}>
              <div className="panel-header-row">
                <div>
                  <h3>Reusable marketing profiles</h3>
                  <p className="topbar-meta">
                    Voice rules and exclusions are disclosed and included in grounded Composer context.
                  </p>
                </div>
                <button type="button" className="btn primary" onClick={() => setProfileEditor(null)}>
                  New profile
                </button>
              </div>
              {profiles.length === 0 ? (
                <div className="empty">No marketing profiles have been created.</div>
              ) : (
                <table className="table">
                  <thead>
                    <tr><th>Profile</th><th>Status</th><th>Voice</th><th>Exclusions</th><th /></tr>
                  </thead>
                  <tbody>
                    {profiles.map((profile) => (
                      <tr key={profile.summary.id}>
                        <td>{String(profile.record.title ?? profile.summary.id)}</td>
                        <td>{formatLabel(String(profile.record.status ?? 'active'))}</td>
                        <td>{Array.isArray(profile.record.voiceRules) ? profile.record.voiceRules.length : 0}</td>
                        <td>{Array.isArray(profile.record.exclusions) ? profile.record.exclusions.length : 0}</td>
                        <td>
                          <button type="button" className="btn" onClick={() => setProfileEditor(profile)}>
                            Edit
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          ) : null}

          {marketingView.contentView === 'promotions' ? (
          <>
          <div className="filters" aria-label="Promotion filters">
            <button
              type="button"
              className="btn primary"
              disabled={assets.length === 0}
              onClick={() => setPromotionEditor({ id: null })}
            >
              New Promotion
            </button>
            <DistributionCampaignDialog
              campaignId={detail?.summary.id}
              sources={[...publications, ...assets].map((item) => ({ id: item.id, title: item.title ?? item.id }))}
              campaigns={campaigns.map((campaign) => ({ id: campaign.id, title: campaign.title }))}
              onChanged={() => void refresh()}
            />
            {detail ? (
              <MarketingComposerDialog
                campaign={detail}
                assets={assets}
                ideas={ideas}
                profile={activeProfile}
                defaultAssetId={defaultPromotionAssetId || assets[0]?.id || ''}
                onChanged={async () => {
                  await refresh();
                  const next = await window.mmg.entities.get(detail.summary.id);
                  if (next) setDetail(next);
                }}
              />
            ) : (
              <button
                type="button"
                className="btn"
                disabled
                title="Select a Campaign before using the grounded AI composer."
              >
                Compose with AI
              </button>
            )}
            <select
              aria-label="Campaign"
              value={detail?.summary.id ?? marketingView.promotionCampaignFilter}
              onChange={(event) => selectContentCampaign(event.target.value)}
            >
              <option value="">All campaigns</option>
              {campaigns.map((campaign) => (
                <option key={campaign.id} value={campaign.id}>
                  {campaign.title ?? campaign.id}
                </option>
              ))}
            </select>
            <select
              aria-label="Approval state"
              value={marketingView.promotionApprovalFilter}
              onChange={(event) =>
                setMarketingView({ promotionApprovalFilter: event.target.value })
              }
            >
              <option value="">All approval states</option>
              {['draft', 'pending_review', 'approved', 'rejected'].map((state) => (
                <option key={state} value={state}>
                  {formatLabel(state)}
                </option>
              ))}
            </select>
            <select
              aria-label="Delivery state"
              value={marketingView.promotionDeliveryFilter}
              onChange={(event) =>
                setMarketingView({ promotionDeliveryFilter: event.target.value })
              }
            >
              <option value="">All delivery states</option>
              {['planned', 'scheduled', 'published', 'failed', 'cancelled'].map((state) => (
                <option key={state} value={state}>
                  {formatLabel(state)}
                </option>
              ))}
            </select>
            <select
              aria-label="Channel"
              value={marketingView.promotionChannelFilter}
              onChange={(event) =>
                setMarketingView({ promotionChannelFilter: event.target.value })
              }
            >
              <option value="">All channels</option>
              {[...MARKETING_CHANNELS, ...LEGACY_MARKETING_CHANNELS].map((channel) => (
                <option key={channel} value={channel}>
                  {labelForMarketingChannel(channel)}
                </option>
              ))}
            </select>
            <select
              aria-label="Source asset"
              value={marketingView.promotionAssetFilter}
              onChange={(event) =>
                setMarketingView({ promotionAssetFilter: event.target.value })
              }
            >
              <option value="">All assets</option>
              {assets.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.title ?? asset.id}
                </option>
              ))}
            </select>
            <select
              aria-label="Schedule"
              value={marketingView.promotionScheduleFilter}
              onChange={(event) =>
                setMarketingView({
                  promotionScheduleFilter: event.target.value as PromotionScheduleFilter,
                })
              }
            >
              <option value="all">Any schedule</option>
              <option value="upcoming">Upcoming</option>
              <option value="past">Past</option>
              <option value="unscheduled">Unscheduled</option>
            </select>
            <input
              aria-label="Promotion tag"
              placeholder="Filter by tag"
              value={marketingView.promotionTagFilter}
              onChange={(event) =>
                setMarketingView({ promotionTagFilter: event.target.value })
              }
            />
            <select
              aria-label="Group Promotions by"
              value={marketingView.promotionGroupBy}
              onChange={(event) =>
                setMarketingView({ promotionGroupBy: event.target.value as PromotionGroupBy })
              }
            >
              <option value="campaign">Group by campaign</option>
              <option value="approval">Group by approval</option>
              <option value="delivery">Group by delivery</option>
              <option value="channel">Group by channel</option>
              <option value="asset">Group by asset</option>
              <option value="scheduled_date">Group by scheduled date</option>
            </select>
            <button type="button" className="btn" onClick={clearPromotionFilters}>
              Clear filters
            </button>
          </div>

          {promotionGroups.length === 0 ? (
            <section className="panel empty">No Promotions match these filters.</section>
          ) : (
            promotionGroups.map((group) => (
              <section className="panel" style={{ marginBottom: 16 }} key={group.key}>
                <h3>
                  {promotionGroupLabel(marketingView.promotionGroupBy, group.key)} (
                  {group.items.length})
                </h3>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Campaign</th>
                      <th>Channel</th>
                      <th>Approval</th>
                      <th>Delivery</th>
                      <th>Asset</th>
                      <th>Scheduled</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.items.map((promotion) => (
                      <tr key={promotion.id}>
                        <td>
                          <button
                            type="button"
                            className="btn"
                            onClick={() => setPromotionEditor({ id: promotion.id })}
                          >
                            {promotion.title ?? promotion.id}
                          </button>
                        </td>
                        <td>
                          {promotion.campaignId ? (
                            <button
                              type="button"
                              className="btn"
                              onClick={() => void open(promotion.campaignId!, 'content')}
                            >
                              {overview.campaignById.get(promotion.campaignId)?.title ??
                                promotion.campaignId}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>{labelForMarketingChannel(promotion.channel ?? 'unknown')}</td>
                        <td>{formatLabel(promotion.approvalState ?? 'draft')}</td>
                        <td>{formatLabel(promotion.status ?? 'unknown')}</td>
                        <td>
                          {promotion.assetId ? (
                            <Link to={`/assets/${promotion.assetId}`}>
                              {assets.find((asset) => asset.id === promotion.assetId)?.title ??
                                promotion.assetId}
                            </Link>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>{formatMarketingDate(promotion.scheduledAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ))
          )}
          </>
          ) : null}
        </div>
      ) : null}

      {tab === 'calendar' ? (
        <div
          id="marketing-panel-calendar"
          role="tabpanel"
          aria-labelledby="marketing-tab-calendar"
        >
          {detail ? (
            <p className="topbar-meta">
              Showing this Campaign, its Promotions, and Tasks from its linked Project.
            </p>
          ) : (
            <p className="topbar-meta">
              Showing all Campaign and Promotion calendar activity. Open a Campaign to focus it.
            </p>
          )}
          <SharedCalendarView
            tasks={calendarTasks}
            campaigns={campaigns}
            promotions={promotions}
            scope={
              detail
                ? {
                    campaignId: detail.summary.id,
                    ...(campaignProjectId ? { projectId: campaignProjectId } : {}),
                  }
                : undefined
            }
            onOpenEvent={openCalendarEvent}
            onReschedule={reschedulePromotion}
            emptyMessage="No Campaign, Promotion, publication, or linked Task dates match these filters."
          />
        </div>
      ) : null}

      {tab === 'opportunities' ? (
        <div id="marketing-panel-opportunities" role="tabpanel" aria-labelledby="marketing-tab-opportunities">
          <MarketingCampaignEnginePanel mode="opportunities" />
        </div>
      ) : null}

      {tab === 'workforce' ? (
        <div id="marketing-panel-workforce" role="tabpanel" aria-labelledby="marketing-tab-workforce">
          <MarketingCampaignEnginePanel mode="workforce" />
        </div>
      ) : null}

      {tab === 'approvals' ? (
        <div id="marketing-panel-approvals" role="tabpanel" aria-labelledby="marketing-tab-approvals">
          <MarketingCampaignEnginePanel mode="approvals" />
        </div>
      ) : null}

      {tab === 'performance' ? (
        <div
          id="marketing-panel-performance"
          role="tabpanel"
          aria-labelledby="marketing-tab-performance"
        >
          <MarketingPerformancePanel
            campaignId={detail?.summary.id}
            onOpenPromotion={(promotionId) =>
              setPromotionEditor({ id: promotionId })
            }
          />
        </div>
      ) : null}

      {tab === 'mailing' ? (
        <div
          id="marketing-panel-mailing"
          role="tabpanel"
          aria-labelledby="marketing-tab-mailing"
        >
          <MailingListPanel />
        </div>
      ) : null}

      {tab === 'insights' ? (
        <div
          id="marketing-panel-insights"
          role="tabpanel"
          aria-labelledby="marketing-tab-insights"
        >
          {detail ? (
            <MarketingInsightsPanel
              campaignId={detail.summary.id}
              campaignTitle={detail.summary.title ?? detail.summary.id}
              onOpenPromotion={(promotionId) =>
                setPromotionEditor({ id: promotionId })
              }
              onReportSaved={() => void refresh()}
            />
          ) : (
            <section className="panel empty">
              <h2>Select a Campaign</h2>
              <p>Open a Campaign to compare its canonical marketing observations.</p>
            </section>
          )}
        </div>
      ) : null}

      <PromotionEditorDialog
        open={promotionEditor !== null}
        promotionId={promotionEditor?.id ?? null}
        defaultCampaignId={detail?.summary.id ?? marketingView.promotionCampaignFilter}
        defaultAssetId={defaultPromotionAssetId}
        onClose={() => setPromotionEditor(null)}
        onChanged={() => {
          void refresh();
        }}
      />
      <MarketingIdeaDialog
        open={ideaEditor !== undefined}
        detail={ideaEditor ?? null}
        campaigns={campaigns}
        assets={assets}
        profiles={profiles}
        defaultCampaignId={detail?.summary.id ?? marketingView.ideaCampaignFilter}
        defaultAssetId={defaultPromotionAssetId || assets[0]?.id || ''}
        onClose={() => setIdeaEditor(undefined)}
        onChanged={upsertIdea}
      />
      <MarketingProfileDialog
        open={profileEditor !== undefined}
        detail={profileEditor ?? null}
        onClose={() => setProfileEditor(undefined)}
        onChanged={upsertProfile}
      />
    </div>
  );
}
