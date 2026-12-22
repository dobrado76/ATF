import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRightLeft, Briefcase, Building2, Check, ChevronDown, ChevronRight, ClipboardCheck, GripVertical, LayoutList, MessageSquare, Network, PenLine, Play, Plus, RotateCcw, RotateCw, Rows3, ShieldAlert, Trash2, UserRound } from 'lucide-react';
import { asArray, subscribeDataChanged } from '../../mmg/api';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';
import { isExecutingAssignment, openAssignmentsFor, statusBandForAssignment, workRank } from './assignmentQueue';
import { draftPromptAfterSendFailure } from './composerAfterSend';
import {
  DESKTOP_CHAT_QUEUE_CHANGED_EVENT,
  createPerEmployeeQueueDrainer,
  enqueueDesktopChatQueue,
  listDesktopChatQueue,
  newChatQueueRequestId,
  removeDesktopChatQueue,
  reorderDesktopChatQueue,
  updateDesktopChatQueueText,
  waitingQueuedMessagesForEmployee,
  type QueuedChatMessage,
} from './employeeChatQueue';
import { workbenchForEmployee } from '@mmg/domain/workforce/workbench';
import { isAssignmentAmendable } from '@mmg/domain/workforce/amendAssignment';
import { assigneeDefaultsToToolLoop } from '@mmg/domain/workforce/assignmentRouting';
import { getQaLoopStatus, qaAutoMergedTasks } from '@mmg/domain/workforce/qaAutoApproval';
import { QaLoopBadge } from '../../components/QaLoopBadge';
import { DEFAULT_WORKSPACE_VIEW, usePersistedView } from '../../hooks/usePersistedView';
import {
  resolvePersistedSelection,
  resolvePersistedTab,
  useModuleMemory,
} from '../../hooks/useModuleMemory';
import { selectChiefOfStaff } from '@mmg/domain/workforce/chiefOfStaff';
import {
  AssignmentAttachmentChips,
  type AssignmentAttachment,
} from './AssignmentAttachmentChips';
import {
  ChatAttachmentLightbox,
  type LightboxAttachmentItem,
} from './ChatAttachmentLightbox';
import {
  AgentSessionPanel,
  AgentWorkbench,
  SessionTypeFilterBar,
  type SessionFilterKey,
} from './AgentWorkbench';
import { TelegramHeldBanner } from './TelegramHeldBanner';
import { HealthCheckPanel } from './HealthCheckPanel';
import { PlanningReviewPanel } from './PlanningReviewPanel';
import { StrategicScenariosPanel } from './StrategicScenariosPanel';
import { ResearchInnovationPanel } from './ResearchInnovationPanel';
import { ResourceEconomicsPanel } from './ResourceEconomicsPanel';
import { StrategicOpportunitiesPanel } from './StrategicOpportunitiesPanel';
import { InstitutionalEvolutionPanel } from './InstitutionalEvolutionPanel';
import { ExecutiveInboxPanel } from './ExecutiveInboxPanel';
import { HitlApprovalPanel } from './HitlApprovalPanel';
import { CausalExperimentsPanel } from './CausalExperimentsPanel';
import { ExternalIntelligencePanel } from './ExternalIntelligencePanel';
import { ResilienceRecoveryPanel } from './ResilienceRecoveryPanel';
import { AutonomyLabPanel } from './AutonomyLabPanel';
import { BenchmarkSuitePanel } from './BenchmarkSuitePanel';
import { CompetencyReadinessPanel } from './CompetencyReadinessPanel';
import { UnifiedOperationsPanel } from './UnifiedOperationsPanel';
import { ConstitutionPanel } from './ConstitutionPanel';
import { MetacognitionPanel } from './MetacognitionPanel';
import { ImprovementReviewPanel } from './ImprovementReviewPanel';
import { AutonomyDashboard } from './AutonomyDashboard';
import { WorkEnginePanel } from './WorkEnginePanel';
import { WorkLogPanel } from './WorkLogPanel';
import { AttentionPanel } from './AttentionPanel';
import { CapabilityExplorerPanel } from './CapabilityExplorerPanel';
import { AssumptionRegistryPanel } from './AssumptionRegistryPanel';
import { PreferenceExplorerPanel } from './PreferenceExplorerPanel';
import { OrganisationalLearningPanel } from './OrganisationalLearningPanel';
import { OrganizationPanel } from './OrganizationPanel';
import { ReviewDialog, type ReviewTask } from './ReviewDialog';
import { QueueInspectorDialog, extractQueueCounts, type QueuedEngineeringJob } from './QueueInspectorDialog';
import { WorkforceSectionShell } from './WorkforceSectionShell';
import {
  listOwnerBoardReviews,
  softengOwnerReviewStatus,
  softengQaInProgressStatus,
} from './pendingEngineeringReviews';
import { hasVisibleArtifactRef } from '@mmg/domain/workforce/ownerReview';
import {
  employeeLabel,
  formerEmployeeLabel,
  personStatusLine,
  presencePillModifier,
  presenceWord,
  resolvePresencePhase,
} from './workforceLabels';
import {
  RAIL_WIDTH_MAX,
  RAIL_WIDTH_MIN,
  assignmentBadgeTone,
  assignmentBadgeTooltip,
  clampRailWidth,
  compactEmployeeDisplay,
  normalizeSidebarDetail,
  providerModelLine,
  shouldShowPositionHeader,
  sidebarDetailTooltip,
  toggleCollapsedUnit,
  toggleSidebarDetailMode,
} from './compactSidebar';

const INSTITUTION_TABS = [
  { id: 'health', label: 'Health', title: 'Workforce Health Check (simulated or live).' },
  { id: 'capabilities', label: 'Capabilities', title: 'Capability Explorer — chips and titles are not proof.' },
  { id: 'assumptions', label: 'Assumptions', title: 'Assumptions & uncertainty registry.' },
  { id: 'preferences', label: 'Preferences', title: 'Intent & preference intelligence.' },
  { id: 'learning', label: 'Learning', title: 'Organisational learning from verified outcomes.' },
  { id: 'constitution', label: 'Constitution', title: 'Institutional constitution and enforceable clauses.' },
  { id: 'assessment', label: 'Self-assess', title: 'Organisational self-assessment.' },
  { id: 'succession', label: 'Succession', title: 'Succession plans and institutional evolution.' },
] as const;

const WORK_TABS = [
  { id: 'overview', label: 'Overview', title: 'Compact operations view across attention, work and approvals.' },
  { id: 'approvals', label: 'Approvals', title: 'Human-in-the-loop publication approvals.' },
  { id: 'inbox', label: 'Inbox', title: 'Executive inbox — consequential decisions.' },
  { id: 'attention', label: 'Attention', title: 'Needs attention — Attention Engine items.' },
  { id: 'requests', label: 'Requests', title: 'Work requests — specify, run and verify.' },
  { id: 'worklog', label: 'Work Log', title: 'Searchable history of workforce tasks, executions, QA verdicts, and decisions.' },
] as const;

const DASHBOARD_TABS = [
  { id: 'dashboard', label: 'Dashboard', title: 'Test & Autonomy readiness and presets.' },
  { id: 'planning', label: 'Planning', title: 'Organisational review and planning proposals.' },
  { id: 'opportunities', label: 'Opportunities', title: 'Strategic opportunity discovery.' },
  { id: 'scenarios', label: 'Scenarios', title: 'Strategic scenario engine.' },
  { id: 'experiments', label: 'Experiments', title: 'Causal experimentation.' },
  { id: 'external', label: 'External', title: 'External world awareness.' },
  { id: 'resilience', label: 'Resilience', title: 'Institutional resilience and recovery.' },
  { id: 'lab', label: 'Autonomy Lab', title: 'Autonomy Lab campaigns.' },
  { id: 'benchmarks', label: 'Benchmarks', title: 'Organisational Benchmark Suite.' },
  { id: 'competency', label: 'Competency', title: 'Competency passports and mission readiness.' },
  { id: 'research', label: 'Research', title: 'Research & Innovation.' },
  { id: 'resources', label: 'Resources', title: 'Resource economics.' },
  { id: 'improvement', label: 'Improvement', title: 'Workforce improvement and Product Evolution.' },
] as const;

type InstitutionSection = (typeof INSTITUTION_TABS)[number]['id'];
type WorkSection = (typeof WORK_TABS)[number]['id'];
type DashboardSection = (typeof DASHBOARD_TABS)[number]['id'];

type Employee = {
  id: string;
  title: string;
  name?: string;
  actorKind: string;
  unitId: string;
  positionId: string;
  status: string;
  reportsToEmployeeId?: string;
  preferredProviderId?: string;
  preferredModelId?: string;
  modelSelection?: 'fixed' | 'router';
  fallbackProviderId?: string;
  allowedCapabilities?: string[];
  standingAuthority?: string[];
  instructionsDocumentId?: string;
  allowedProjectIds?: string[];
  budgetPolicyId?: string;
  concurrencyLimit?: number;
  maxDelegationDepth?: number;
  operationalBoundaries?: string[];
  executionPolicyId?: string;
  knowledgeScope?: { organization?: boolean; projectIds?: string[]; restricted?: boolean };
};

type BudgetPolicy = {
  id: string;
  title: string;
  scope: string;
  scopeId: string;
  monthlyLimit?: number;
  perAssignmentLimit?: number;
  perExecutionLimit?: number;
  allowPaidFallback?: boolean;
  allowedHighImpact?: string[];
  spent?: number;
  reserved?: number;
};

type OrgProposal = {
  id: string;
  title: string;
  state: string;
  rationale?: string;
  benefit?: string;
  risks?: string;
  failure?: string;
  appliedSummary?: string;
  operations?: Array<{ op: string; title?: string; employeeId?: string }>;
};

type Position = {
  id: string;
  title: string;
  unitId: string;
  status: string;
  templateKey?: string;
  responsibilities?: string[];
  requiredCapabilities?: string[];
};

type Desk = {
  organizationId: string | null;
  company?: { id: string; title: string } | null;
  templates?: Array<{ key: string; title: string; responsibilities: string[]; requiredCapabilities: string[]; defaultUnitTitle?: string; defaultProviderId?: string }>;
  standingAuthority?: Array<{ id: string; label: string }>;
  workload?: Array<{ employeeId: string; openAssignments: Array<{ id: string; title: string }>; recentExecutions: Array<{ id: string; title: string; assignmentTaskId: string }> }>;
  snapshot: {
    units: Array<{ id: string; title: string; parentUnitId?: string; status: string; sortOrder?: number }>;
    positions: Position[];
    employees: Employee[];
    proposals: OrgProposal[];
    policies?: BudgetPolicy[];
    teams?: Array<{ id: string; title: string; objectiveTaskId: string; members: Array<{ employeeId: string; responsibility: string }> }>;
    tasks: Array<{
      id: string;
      title: string;
      status?: string;
      assignee?: string;
      assignment?: {
        lifecycle?: string;
        assigneeEmployeeId?: string;
        routedFromEmployeeId?: string;
        workKind?: string;
        acceptanceCriteria?: string;
        evidence?: Array<{ kind: string; ref: string; note?: string }>;
      };
    }>;
    events: Array<{ id: string; title: string; category: string; at: string; confidentiality?: string; actorEmployeeId?: string; detail?: string; correlationId?: string }>;
    executions: Array<{ id: string; title: string; processState: string; liveVerified?: boolean; providerId: string; assignmentTaskId?: string; employeeId?: string }>;
    gaps: Gap[];
    intents?: Intent[];
  };
  presence: Array<{
    employeeId: string;
    title: string;
    presence: string;
    note: string;
    reason?: string;
    nextAction?: string;
    assignmentCount?: number;
    assignmentTaskId?: string;
    lastActivityAt?: string;
    phase?: string;
    phaseLabel?: string;
  }>;
  copilot?: {
    cliOnPath: boolean;
    version?: string;
    authStatus: 'verified' | 'unknown' | 'configured-via-environment';
    authenticated: boolean;
    blockedReason?: string;
    loginCommand: 'copilot login';
  };
  engineering?: {
    running: string[];
    queued: string[];
    qaReviewing?: string[];
    phases?: Record<string, { phase: string; label: string; qaName?: string }>;
    queuedJobs?: QueuedEngineeringJob[];
    taskAttachments?: Record<string, Array<{ id: string; name: string; kind: string }>>;
    blockedBy?: {
      taskId: string;
      title: string;
      lifecycle: string;
      reason: string;
    };
    branches: Record<string, string>;
    previews?: string[];
    previewPhoneReady?: string[];
    previewPhone?: Record<string, { ready: boolean; path: string }>;
  };
  providers: Array<{ id: string; billing: string; liveVerified: boolean; note: string }>;
  runtime: { interface: string; worker: string; providerProcess: string; cloud: string };
  ctoConversations?: Array<{ id: string; employeeId: string; title: string; origin: 'desktop' | 'telegram'; updatedAt: string }>;
};

type Intent = {
  id: string;
  employeeId: string;
  kind: string;
  state: string;
  sortOrder: number;
  text: string;
  mode?: string;
  note?: string;
  providerReceivedAt?: string;
};

type Gap = {
  id: string;
  title: string;
  observedNeed: string;
  status: string;
  reporterEmployeeId?: string;
  reviewerEmployeeId?: string;
  proposedSolution?: string;
  expectedBenefit?: string;
  resolutionKind?: string;
  resolutionJustification?: string;
  capabilityId?: string;
  requiresDevelopment?: boolean;
  touchesGovernance?: boolean;
  operationalEvidence?: string;
};

type LibraryTask = {
  id: string;
  record: {
    title?: string;
    status?: string;
    assignee?: string;
    assignment?: { lifecycle?: string; assigneeEmployeeId?: string; queueOrder?: number };
  };
};

function runtimeLine(runtime: { interface: string; worker: string; providerProcess: string; cloud: string }): string {
  const face = runtime.interface === 'running' ? 'This window is open' : `Window ${runtime.interface}`;
  const worker = runtime.worker === 'not-running' ? 'worker is idle' : `worker ${runtime.worker}`;
  const provider = runtime.providerProcess === 'only-during-an-explicit-dispatch'
    ? 'a provider runs only when you dispatch'
    : `provider ${runtime.providerProcess}`;
  const cloud = runtime.cloud === 'not-claimed' ? 'cloud is not in use' : `cloud ${runtime.cloud}`;
  return `${face}. The ${worker}, ${provider}, and ${cloud}.`;
}

const WORKSPACE_CHAT_MIN = 42;
const WORKSPACE_CHAT_MAX = 78;

function clampChatPercent(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_WORKSPACE_VIEW.chatPercent;
  return Math.min(WORKSPACE_CHAT_MAX, Math.max(WORKSPACE_CHAT_MIN, value));
}

type WorkforceTab = 'workspace' | 'organization' | 'institution' | 'work' | 'dashboard';
const WORKFORCE_TAB_IDS = ['workspace', 'organization', 'institution', 'work', 'dashboard'] as const;
const INSTITUTION_TAB_IDS = INSTITUTION_TABS.map((t) => t.id);
const WORK_TAB_IDS = WORK_TABS.map((t) => t.id);
const DASHBOARD_TAB_IDS = DASHBOARD_TABS.map((t) => t.id);

type WorkforceMemoryState = {
  tab: WorkforceTab;
  institutionSection: InstitutionSection;
  workSection: WorkSection;
  dashboardSection: DashboardSection;
  selectedEmployee: string;
  conversationByEmployee: Record<string, string>;
};

const WORKFORCE_MEMORY_DEFAULTS: WorkforceMemoryState = {
  tab: 'workspace',
  institutionSection: 'health',
  workSection: 'overview',
  dashboardSection: 'dashboard',
  selectedEmployee: '',
  conversationByEmployee: {},
};

export function WorkforcePage() {
  const [desk, setDesk] = useState<Desk | null>(null);
  const [libraryTasks, setLibraryTasks] = useState<LibraryTask[]>([]);
  const [projects, setProjects] = useState<Array<{ id: string; title: string }>>([]);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const focusWorkId = searchParams.get('work') ?? undefined;
  const focusAttention = searchParams.get('attention') ?? undefined;
  const focusWorkLogTaskId = searchParams.get('worklog') ?? undefined;
  const queryTab = searchParams.get('tab')?.toLowerCase() ?? undefined;
  const querySub = searchParams.get('sub')?.toLowerCase() ?? undefined;
  const deepLinkEmployee = searchParams.get('employee') ?? '';
  const deepLinkDraft = searchParams.get('draft') ?? '';
  const deepLinkReview = searchParams.get('review') ?? '';

  const [workforceMemory, updateWorkforceMemory] = useModuleMemory<WorkforceMemoryState>(
    'workforce',
    WORKFORCE_MEMORY_DEFAULTS,
  );

  const clearWorkforceQueryKeys = useCallback((keys: readonly string[]) => {
    setSearchParams((prev) => {
      if (!keys.some((k) => prev.has(k))) return prev;
      const next = new URLSearchParams(prev);
      for (const k of keys) next.delete(k);
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const explicitQueryTab = (): WorkforceTab | null => {
    if (queryTab === 'workspace' || queryTab === 'organization' || queryTab === 'institution' || queryTab === 'work' || queryTab === 'dashboard') {
      return queryTab;
    }
    if (focusWorkId || focusAttention || focusWorkLogTaskId || querySub === 'worklog') {
      return 'work';
    }
    if (deepLinkEmployee || deepLinkDraft || deepLinkReview) {
      return 'workspace';
    }
    return null;
  };
  const explicitWorkSection = (): WorkSection | null => {
    if (querySub === 'worklog' || focusWorkLogTaskId) return 'worklog';
    if (querySub === 'attention' || focusAttention) return 'attention';
    if (querySub === 'requests' || focusWorkId) return 'requests';
    if (querySub === 'overview' || querySub === 'approvals' || querySub === 'inbox') return querySub;
    return null;
  };

  // Apply URL deep-link params once per unique deep-link signature so initial paint is
  // synchronous while subsequent user clicks are never trapped by unchanged URL params.
  const deepLinkSig = `${queryTab ?? ''}|${querySub ?? ''}|${focusWorkId ?? ''}|${focusAttention ?? ''}|${focusWorkLogTaskId ?? ''}|${deepLinkEmployee}|${deepLinkDraft}|${deepLinkReview}`;
  const consumedDeepLinkSigRef = useRef<string | null>(null);
  const pendingDeepLink = consumedDeepLinkSigRef.current !== deepLinkSig;

  const tab: WorkforceTab = resolvePersistedTab({
    queryValue: pendingDeepLink ? explicitQueryTab() : null,
    persistedValue: workforceMemory.tab,
    allowed: WORKFORCE_TAB_IDS,
    fallback: 'workspace',
  });
  const setTab = useCallback((next: WorkforceTab) => {
    consumedDeepLinkSigRef.current = deepLinkSig;
    updateWorkforceMemory({ tab: next });
    clearWorkforceQueryKeys(['tab', 'sub', 'work', 'attention', 'worklog', 'review']);
  }, [deepLinkSig, updateWorkforceMemory, clearWorkforceQueryKeys]);

  const institutionSection: InstitutionSection = resolvePersistedTab({
    queryValue: pendingDeepLink && queryTab === 'institution' ? querySub : null,
    persistedValue: workforceMemory.institutionSection,
    allowed: INSTITUTION_TAB_IDS,
    fallback: 'health',
  });
  const setInstitutionSection = useCallback((next: InstitutionSection) => {
    consumedDeepLinkSigRef.current = deepLinkSig;
    updateWorkforceMemory({ institutionSection: next });
    clearWorkforceQueryKeys(['sub']);
  }, [deepLinkSig, updateWorkforceMemory, clearWorkforceQueryKeys]);

  const workSection: WorkSection = resolvePersistedTab({
    queryValue: pendingDeepLink ? explicitWorkSection() : null,
    persistedValue: workforceMemory.workSection,
    allowed: WORK_TAB_IDS,
    fallback: 'overview',
  });
  const setWorkSection = useCallback((next: WorkSection) => {
    consumedDeepLinkSigRef.current = deepLinkSig;
    updateWorkforceMemory({ workSection: next });
    clearWorkforceQueryKeys(['sub', 'work', 'attention', 'worklog']);
  }, [deepLinkSig, updateWorkforceMemory, clearWorkforceQueryKeys]);

  const dashboardSection: DashboardSection = resolvePersistedTab({
    queryValue: pendingDeepLink && queryTab === 'dashboard' ? querySub : null,
    persistedValue: workforceMemory.dashboardSection,
    allowed: DASHBOARD_TAB_IDS,
    fallback: 'dashboard',
  });
  const setDashboardSection = useCallback((next: DashboardSection) => {
    consumedDeepLinkSigRef.current = deepLinkSig;
    updateWorkforceMemory({ dashboardSection: next });
    clearWorkforceQueryKeys(['sub']);
  }, [deepLinkSig, updateWorkforceMemory, clearWorkforceQueryKeys]);

  const selectedEmployee = (pendingDeepLink && deepLinkEmployee)
    ? deepLinkEmployee
    : workforceMemory.selectedEmployee;
  const setSelectedEmployee = useCallback((next: string) => {
    consumedDeepLinkSigRef.current = deepLinkSig;
    updateWorkforceMemory({ selectedEmployee: next });
    clearWorkforceQueryKeys(['employee', 'draft']);
  }, [deepLinkSig, updateWorkforceMemory, clearWorkforceQueryKeys]);
  const [draftsByEmployee, setDraftsByEmployee] = useState<Record<string, string>>(() =>
    (deepLinkEmployee && deepLinkDraft ? { [deepLinkEmployee]: deepLinkDraft } : {}),
  );
  const draft = selectedEmployee ? (draftsByEmployee[selectedEmployee] ?? '') : '';
  const setDraft = useCallback((next: string | ((current: string) => string)) => {
    if (!selectedEmployee) return;
    setDraftsByEmployee((prev) => {
      const current = prev[selectedEmployee] ?? '';
      const value = typeof next === 'function' ? next(current) : next;
      if (current === value) return prev;
      return { ...prev, [selectedEmployee]: value };
    });
  }, [selectedEmployee]);
  useEffect(() => {
    if (consumedDeepLinkSigRef.current === deepLinkSig) return;
    consumedDeepLinkSigRef.current = deepLinkSig;
    const patch: Partial<WorkforceMemoryState> = {};
    const nextTab = explicitQueryTab();
    if (nextTab) patch.tab = nextTab;
    const nextWork = explicitWorkSection();
    if (nextWork) patch.workSection = nextWork;
    if (queryTab === 'institution' && querySub && (INSTITUTION_TAB_IDS as readonly string[]).includes(querySub)) {
      patch.institutionSection = querySub as InstitutionSection;
    }
    if (queryTab === 'dashboard' && querySub && (DASHBOARD_TAB_IDS as readonly string[]).includes(querySub)) {
      patch.dashboardSection = querySub as DashboardSection;
    }
    if (deepLinkEmployee) {
      patch.selectedEmployee = deepLinkEmployee;
    }
    if (Object.keys(patch).length > 0) {
      updateWorkforceMemory(patch);
    }
    if (deepLinkDraft && deepLinkEmployee) {
      setDraftsByEmployee((prev) => ({ ...prev, [deepLinkEmployee]: deepLinkDraft }));
    }
  }, [deepLinkSig, focusWorkId, focusAttention, focusWorkLogTaskId, queryTab, querySub, deepLinkEmployee, deepLinkDraft, updateWorkforceMemory]);
  const [outcome, setOutcome] = useState('');
  const [selectedGap, setSelectedGap] = useState('');
  const [sending, setSending] = useState(false);
  const [chatQueue, setChatQueue] = useState<QueuedChatMessage[]>(() => listDesktopChatQueue());
  const [inFlightByEmployee, setInFlightByEmployee] = useState<Record<string, QueuedChatMessage>>({});
  const desktopDrainerRef = useRef<ReturnType<typeof createPerEmployeeQueueDrainer<QueuedChatMessage>> | null>(null);
  const resumedQueueRef = useRef(false);
  const [editingAssignment, setEditingAssignment] = useState<{ id: string; title: string } | null>(null);
  const [reassigningTaskId, setReassigningTaskId] = useState<string | null>(null);
  const [dragAssignmentId, setDragAssignmentId] = useState<string | null>(null);
  const [dropAssignmentId, setDropAssignmentId] = useState<string | null>(null);
  const [stopAndAmendOffer, setStopAndAmendOffer] = useState<{ taskId: string; nextText: string; message: string } | null>(null);

  useEffect(() => {
    setEditingAssignment(null);
    setStopAndAmendOffer(null);
  }, [selectedEmployee]);
  const [reviewId, setReviewId] = useState(deepLinkReview);
  const [queueOpen, setQueueOpen] = useState(false);
  useEffect(() => {
    if (!deepLinkReview) return;
    setTab('workspace');
    setReviewId(deepLinkReview);
  }, [deepLinkReview]);
  const [lightboxItem, setLightboxItem] = useState<LightboxAttachmentItem | null>(null);
  const handleOpenExternalAttachment = useCallback((attachmentId: string) => {
    void window.mmg.workforce.chatAttachmentsOpenPreview({ attachmentId }).then((res) => {
      if (!res.ok) flashStatus(String(res.message ?? 'Could not open attachment.'), 'warning');
    });
  }, []);
  const handleOpenAssignmentAttachment = useCallback((item: AssignmentAttachment, isImage: boolean) => {
    if (isImage) {
      setLightboxItem({
        id: item.id,
        name: item.name,
        kind: item.kind,
        byteSize: item.byteSize,
      });
      return;
    }
    handleOpenExternalAttachment(item.id);
  }, [handleOpenExternalAttachment]);
  const [workspaceView, setWorkspaceView] = usePersistedView('workspaceView', DEFAULT_WORKSPACE_VIEW);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const railWidthRef = useRef(clampRailWidth(DEFAULT_WORKSPACE_VIEW.railWidthPx));
  const [railDragging, setRailDragging] = useState(false);
  const [railDragWidth, setRailDragWidth] = useState<number | null>(null);
  const railWidthPx = clampRailWidth(railDragWidth ?? workspaceView.railWidthPx);
  railWidthRef.current = railWidthPx;
  const collapsedUnitIds = useMemo(
    () => (Array.isArray(workspaceView.collapsedUnitIds) ? workspaceView.collapsedUnitIds : []),
    [workspaceView.collapsedUnitIds],
  );
  const collapsedUnitSet = useMemo(() => new Set(collapsedUnitIds), [collapsedUnitIds]);
  const toggleDepartmentCollapsed = (unitId: string) => {
    setWorkspaceView({ collapsedUnitIds: toggleCollapsedUnit(collapsedUnitIds, unitId) });
  };
  const sidebarDetail = normalizeSidebarDetail(workspaceView.sidebarDetail);
  const toggleSidebarDetail = () => {
    setWorkspaceView({ sidebarDetail: toggleSidebarDetailMode(sidebarDetail) });
  };
  const sidebarDetailTitle = sidebarDetailTooltip(sidebarDetail);
  const onRailResizerPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const workspaceEl = workspaceRef.current;
    if (!workspaceEl) return;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    setRailDragging(true);
    const updateFromClientX = (clientX: number) => {
      const rect = workspaceEl.getBoundingClientRect();
      const next = clampRailWidth(clientX - rect.left);
      railWidthRef.current = next;
      setRailDragWidth(next);
    };
    updateFromClientX(event.clientX);
    const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = (ev: PointerEvent) => {
      handle.releasePointerCapture(ev.pointerId);
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      setWorkspaceView({ railWidthPx: railWidthRef.current });
      setRailDragWidth(null);
      setRailDragging(false);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };
  const splitRef = useRef<HTMLDivElement | null>(null);
  const chatPercentRef = useRef(DEFAULT_WORKSPACE_VIEW.chatPercent);
  const [splitDragging, setSplitDragging] = useState(false);
  const [splitDragPercent, setSplitDragPercent] = useState<number | null>(null);
  const chatPercent = clampChatPercent(
    splitDragPercent ?? workspaceView.chatPercent ?? DEFAULT_WORKSPACE_VIEW.chatPercent,
  );
  chatPercentRef.current = chatPercent;
  const sideTab = workspaceView.sideTab === 'assignments' || workspaceView.sideTab === 'projects'
    ? workspaceView.sideTab
    : 'session';
  const sessionHiddenTypes = useMemo((): SessionFilterKey[] => {
    const raw = workspaceView.sessionHiddenTypes ?? [];
    const allowed = new Set<SessionFilterKey>(['file', 'diff', 'shell', 'check', 'note', 'tool']);
    return raw.filter((key): key is SessionFilterKey => allowed.has(key as SessionFilterKey));
  }, [workspaceView.sessionHiddenTypes]);
  const toggleSessionFilter = (key: SessionFilterKey) => {
    const hidden = new Set(sessionHiddenTypes);
    if (hidden.has(key)) hidden.delete(key);
    else hidden.add(key);
    setWorkspaceView({ sessionHiddenTypes: [...hidden] });
  };
  const onChatSplitPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const splitEl = splitRef.current;
    if (!splitEl) return;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    setSplitDragging(true);
    const updateFromClientX = (clientX: number) => {
      const rect = splitEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const next = clampChatPercent(((clientX - rect.left) / rect.width) * 100);
      chatPercentRef.current = next;
      setSplitDragPercent(next);
    };
    updateFromClientX(event.clientX);
    const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = (ev: PointerEvent) => {
      handle.releasePointerCapture(ev.pointerId);
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      setWorkspaceView({ chatPercent: chatPercentRef.current });
      setSplitDragPercent(null);
      setSplitDragging(false);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };
  const [restarting, setRestarting] = useState(false);
  const [lifecycle, setLifecycle] = useState<{
    running: boolean;
    canRestart: boolean;
    restartRequired: boolean;
    restartPaths: string[];
    message: string;
  } | null>(null);

  const loadInFlightRef = useRef(false);
  const loadPendingModeRef = useRef<'full' | 'workforce' | null>(null);
  const loadTimerRef = useRef<number | null>(null);

  const load = async (mode: 'full' | 'workforce' = 'full') => {
    if (loadInFlightRef.current) {
      loadPendingModeRef.current = loadPendingModeRef.current === 'full' || mode === 'full' ? 'full' : 'workforce';
      return;
    }
    loadInFlightRef.current = true;
    try {
      if (mode === 'workforce') {
        const result = await window.mmg.workforce.snapshot();
        if (!result.ok) {
          flashStatus(result.message, 'warning');
          return;
        }
        setDesk(result.desk as unknown as Desk);
        return;
      }
      const [result, lifecycleResult, listed, projectRows] = await Promise.all([
        window.mmg.workforce.snapshot(),
        window.mmg.supervisor.status(),
        window.mmg.tasks.list().catch(() => []),
        window.mmg.entities.query({ entityType: 'project' }).catch(() => []),
      ]);
      setLifecycle(lifecycleResult);
      setLibraryTasks(asArray<LibraryTask>(listed));
      setProjects(asArray<{ id: string; title?: string }>(projectRows).map((row) => ({
        id: row.id,
        title: row.title?.trim() || 'Untitled project',
      })));
      if (!result.ok) {
        flashStatus(result.message, 'warning');
        return;
      }
      setDesk(result.desk as unknown as Desk);
    } finally {
      loadInFlightRef.current = false;
      const nextMode = loadPendingModeRef.current;
      if (nextMode) {
        loadPendingModeRef.current = null;
        if (loadTimerRef.current !== null) window.clearTimeout(loadTimerRef.current);
        loadTimerRef.current = window.setTimeout(() => {
          loadTimerRef.current = null;
          void load(nextMode);
        }, 200);
      }
    }
  };

  const libraryOpen = useAppStore((s) => Boolean(s.status?.open));
  const appReady = useAppStore((s) => s.ready);

  useEffect(() => {
    if (!appReady || !libraryOpen) return;
    void load('full');
    const stop = subscribeDataChanged((payload) => {
      void load(payload?.reason === 'workforce' ? 'workforce' : 'full');
    });
    return () => {
      stop();
      if (loadTimerRef.current !== null) window.clearTimeout(loadTimerRef.current);
    };
  }, [appReady, libraryOpen]);

  const run = async (input: Record<string, unknown>) => {
    setSending(true);
    try {
      const result = await window.mmg.workforce.command(input);
      const text = result.ok ? result.message ?? 'Saved.' : result.message;
      flashStatus(text, result.ok ? 'success' : 'warning');
      if (result.ok) {
        setDesk(result.desk as unknown as Desk);
        void window.mmg.tasks.list().then((listed) => setLibraryTasks(asArray<LibraryTask>(listed))).catch(() => undefined);
        if (input.action === 'stopAndAmend' || input.action === 'amendAssignment') {
          setStopAndAmendOffer(null);
        }
        if (result.focusEmployeeId && input.action !== 'rerouteAssignment') {
          setSelectedEmployee(result.focusEmployeeId);
        }
        if (result.focusGapId) setSelectedGap(result.focusGapId);
      } else if (result.offerStopAndAmend && result.taskId) {
        setStopAndAmendOffer({
          taskId: result.taskId,
          nextText: String(input.title ?? draft).trim(),
          message: result.message,
        });
      }
      return result.ok;
    } finally {
      setSending(false);
    }
  };

  const units = desk?.snapshot.units ?? [];
  const positions = desk?.snapshot.positions ?? [];
  const employees = desk?.snapshot.employees ?? [];
  const activeEmployees = useMemo(
    () => employees.filter((employee) => employee.status !== 'disabled'),
    [employees],
  );

  // Gracefully fall back if persisted employee ID is empty or no longer exists,
  // while never overwriting a valid user selection during background refreshes.
  useEffect(() => {
    if (!desk || activeEmployees.length === 0) return;
    const chief = selectChiefOfStaff(activeEmployees);
    const resolved = resolvePersistedSelection({
      queryId: deepLinkEmployee,
      persistedId: workforceMemory.selectedEmployee,
      items: activeEmployees,
      fallback: chief?.id ?? activeEmployees[0]?.id ?? '',
    });
    if (resolved && resolved !== workforceMemory.selectedEmployee) {
      updateWorkforceMemory({ selectedEmployee: resolved });
    }
  }, [desk, activeEmployees, deepLinkEmployee, workforceMemory.selectedEmployee, updateWorkforceMemory]);

  const selected = employees.find((employee) => employee.id === selectedEmployee);
  const selectedPosition = positions.find((position) => position.id === selected?.positionId);
  const presence = desk?.presence.find((row) => row.employeeId === selectedEmployee);
  const compareUnits = (
    a: { title: string; sortOrder?: number },
    b: { title: string; sortOrder?: number },
  ) => {
    const aOrder = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
    const bOrder = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
    if (aOrder !== bOrder) return aOrder - bOrder;
    return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
  };
  const activeUnits = useMemo(() => units.filter((unit) => unit.status !== 'inactive'), [units]);
  const groups = useMemo(() => activeUnits
    .filter((unit) => !unit.parentUnitId || !activeUnits.some((parent) => parent.id === unit.parentUnitId))
    .slice()
    .sort(compareUnits)
    .map((unit) => {
      const unitPositions = positions
        .filter((position) => position.unitId === unit.id && position.status !== 'inactive')
        .slice()
        .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
      const roles = unitPositions.map((position) => ({
        position,
        holders: employees
          .filter((employee) => employee.positionId === position.id && employee.status !== 'disabled')
          .sort((a, b) => {
            if (!a.reportsToEmployeeId && b.reportsToEmployeeId) return -1;
            if (a.reportsToEmployeeId && !b.reportsToEmployeeId) return 1;
            return employeeLabel(a, position.title).localeCompare(employeeLabel(b, position.title));
          }),
      }));
      const orphanPeople = employees.filter(
        (employee) => employee.unitId === unit.id
          && employee.status !== 'disabled'
          && !unitPositions.some((position) => position.id === employee.positionId),
      );
      return { unit, roles, orphanPeople };
    }), [activeUnits, positions, employees]);
  const bench = useMemo(() => (desk ? workbenchForEmployee({
    events: desk.snapshot.events,
    intents: desk.snapshot.intents ?? [],
    tasks: desk.snapshot.tasks,
    executions: desk.snapshot.executions,
  }, selectedEmployee) : undefined), [desk, selectedEmployee]);
  const ctoConversations = useMemo(
    () => (desk?.ctoConversations ?? []).filter((item) => item.employeeId === selectedEmployee),
    [desk, selectedEmployee],
  );
  const savedConversationId = selectedEmployee
    ? workforceMemory.conversationByEmployee?.[selectedEmployee] ?? ''
    : '';
  const chosenConversation = useMemo(
    () => ctoConversations.find((item) => item.id === savedConversationId)
      ?? ctoConversations.find((item) => item.origin === 'desktop')
      ?? ctoConversations[0],
    [ctoConversations, savedConversationId],
  );
  useEffect(() => {
    if (!selectedEmployee || !chosenConversation?.id) return;
    if (workforceMemory.conversationByEmployee?.[selectedEmployee] === chosenConversation.id) return;
    updateWorkforceMemory((prev) => ({
      conversationByEmployee: {
        ...(prev.conversationByEmployee ?? {}),
        [selectedEmployee]: chosenConversation.id,
      },
    }));
  }, [selectedEmployee, chosenConversation?.id, workforceMemory.conversationByEmployee, updateWorkforceMemory]);
  const thread = useMemo(
    () => [...(bench?.events ?? [])].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)),
    [bench],
  );
  const gaps = useMemo(() => (desk?.snapshot.gaps ?? []).filter((gap) => !['closed', 'rejected'].includes(gap.status)), [desk]);
  const visibleGap = gaps.find((gap) => gap.id === selectedGap)
    ?? gaps.find((gap) => gap.reporterEmployeeId === selectedEmployee)
    ?? gaps.find((gap) => gap.status === 'proposed')
    ?? gaps[0];
  const personName = (id?: string) => {
    const employee = id ? employees.find((item) => item.id === id) : undefined;
    if (!employee) return id ? formerEmployeeLabel(id) : 'Not assigned';
    return employeeLabel(employee, positions.find((item) => item.id === employee.positionId)?.title);
  };
  const engineering = useMemo(() => desk?.engineering ?? { running: [], queued: [], branches: {} }, [desk]);
  const openTask = useMemo(() => (desk?.snapshot.tasks ?? [])
    .filter((task) => task.assignment?.assigneeEmployeeId === selectedEmployee
      && task.assignment.lifecycle
      && !['completed', 'canceled'].includes(task.assignment.lifecycle))
    .sort((a, b) => workRank(a, engineering) - workRank(b, engineering))[0] ?? bench?.assignment, [desk, selectedEmployee, engineering, bench]);

  const openAssignments = useMemo(() => openAssignmentsFor({
    employeeId: selectedEmployee,
    libraryTasks,
    deskTasks: desk?.snapshot.tasks ?? [],
    engineering,
  }), [selectedEmployee, libraryTasks, desk, engineering]);

  const restoreDraftAfterSendFailure = async (
    fallbackText: string,
    targetEmployeeId = selected?.id,
    targetConversationId = chosenConversation?.id,
  ) => {
    if (!targetEmployeeId || !targetConversationId) {
      setDraft((current) => (current.trim() ? current : fallbackText));
      return;
    }
    try {
      const draftResult = await window.mmg.workforce.chatAttachmentsGetDraft({
        employeeId: targetEmployeeId,
        conversationId: targetConversationId,
      });
      if (draftResult.ok) {
        const row = draftResult.draft as { prompt?: string } | undefined;
        // Prefer server draft: do not resurrect text when say already clearDraft'd after a timeout.
        const nextText = draftPromptAfterSendFailure(row?.prompt);
        setDraft((current) => (current.trim() ? current : nextText));
        return;
      }
    } catch {
      /* fall through */
    }
    setDraft((current) => (current.trim() ? current : ''));
  };

  const send = async (attachmentIds: string[] = [], mode?: 'agent' | 'plan' | 'ask'): Promise<boolean> => {
    const text = draft.trim();
    if ((!text && !attachmentIds.length) || !selected) return false;
    const messageText = text || '(See attached files.)';
    setDraft('');
    const item = enqueueDesktopChatQueue({
      id: newChatQueueRequestId('desk'),
      employeeId: selected.id,
      conversationId: chosenConversation?.id,
      text: messageText,
      attachmentIds,
      mode,
    });
    setChatQueue(listDesktopChatQueue());
    void drainEmployeeChatQueue(item.employeeId);
    return true;
  };

  const getDesktopDrainer = () => {
    if (!desktopDrainerRef.current) {
      desktopDrainerRef.current = createPerEmployeeQueueDrainer<QueuedChatMessage>({
        listForEmployee: (employeeId) => listDesktopChatQueue(employeeId),
        remove: (id) => {
          removeDesktopChatQueue(id);
          setChatQueue(listDesktopChatQueue());
        },
        onInFlightChange: (employeeId, item) => {
          setInFlightByEmployee((prev) => {
            if (!item) {
              if (!(employeeId in prev)) return prev;
              const next = { ...prev };
              delete next[employeeId];
              return next;
            }
            return { ...prev, [employeeId]: item };
          });
        },
        dispatch: async (item) => {
          try {
            const result = await window.mmg.workforce.command({
              action: 'say',
              employeeId: item.employeeId,
              text: item.text,
              clientRequestId: item.id,
              ...(item.conversationId ? { conversationId: item.conversationId } : {}),
              attachmentIds: item.attachmentIds,
              ...(item.mode ? { mode: item.mode } : {}),
            });
            const message = result.ok ? result.message ?? 'Saved.' : result.message;
            flashStatus(message, result.ok ? 'success' : 'warning');
            if (result.ok) {
              setDesk(result.desk as unknown as Desk);
              void window.mmg.tasks.list().then((listed) => setLibraryTasks(asArray<LibraryTask>(listed))).catch(() => undefined);
              return 'delivered';
            }
            if (listDesktopChatQueue(item.employeeId).length <= 1) {
              await restoreDraftAfterSendFailure(item.text, item.employeeId, item.conversationId);
            }
            return 'drop';
          } catch {
            if (listDesktopChatQueue(item.employeeId).length <= 1) {
              await restoreDraftAfterSendFailure(item.text, item.employeeId, item.conversationId);
            }
            return 'drop';
          }
        },
      });
    }
    return desktopDrainerRef.current;
  };

  const drainEmployeeChatQueue = (employeeId: string) => getDesktopDrainer().drain(employeeId);

  useEffect(() => {
    const sync = () => setChatQueue(listDesktopChatQueue());
    window.addEventListener(DESKTOP_CHAT_QUEUE_CHANGED_EVENT, sync);
    sync();
    return () => window.removeEventListener(DESKTOP_CHAT_QUEUE_CHANGED_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!desk || resumedQueueRef.current) return;
    resumedQueueRef.current = true;
    const queued = listDesktopChatQueue();
    const employeeIds = Array.from(new Set(queued.map((item) => item.employeeId)));
    for (const empId of employeeIds) {
      void drainEmployeeChatQueue(empId);
    }
  }, [desk]);

  const activeInFlight = selected ? (inFlightByEmployee[selected.id] ?? null) : null;
  const waitingQueueForSelected = selected
    ? waitingQueuedMessagesForEmployee(chatQueue, selected.id, activeInFlight?.id)
    : [];

  const reviews: ReviewTask[] = listOwnerBoardReviews(desk?.snapshot.tasks ?? [], {
    branches: engineering.branches,
    running: engineering.running,
    queued: engineering.queued,
    qaReviewing: engineering.qaReviewing,
  }).map((item) => ({
    id: item.id,
    title: item.title,
    lifecycle: item.lifecycle,
    engineer: personName(item.assigneeEmployeeId),
    engineerEmployeeId: item.assigneeEmployeeId,
    branch: item.artifactLabel,
    criteria: item.criteria,
    evidence: item.evidence,
    reviewKind: item.kind,
    artifactRefs: item.artifactRefs,
  }));
  const reviewing = reviews.find((task) => task.id === reviewId);
  const qaMergedRecently = selected ? qaAutoMergedTasks(desk?.snapshot.tasks ?? [], selected.id, 3) : [];
  const openRunning = openTask ? engineering.running.includes(openTask.id) : false;
  const openQueued = openTask ? engineering.queued.includes(openTask.id) : false;
  const openQaReviewing = openTask ? (engineering.qaReviewing ?? []).includes(openTask.id) : false;
  const selectedToolLoop = selected
    ? assigneeDefaultsToToolLoop({
        allowedCapabilities: selected.allowedCapabilities,
        workKind: openTask?.assignment?.workKind,
      })
    : false;

  return (
    <div className="workforce-page" data-testid="workforce-page">
      <header className="workforce-page-title">
        <h1 title="Define the organization, then talk to people in Workspace. Structural changes do not call a provider.">Workforce</h1>
        <div className="documents-view-toggle workforce-tabs" role="tablist" aria-label="Workforce views">
          <button
            type="button"
            role="tab"
            data-testid="workforce-tab-workspace"
            className={`documents-view-toggle-btn${tab === 'workspace' ? ' is-active' : ''}`}
            aria-selected={tab === 'workspace'}
            onClick={() => setTab('workspace')}
          >
            <MessageSquare aria-hidden="true" />
            Workspace
          </button>
          <button
            type="button"
            role="tab"
            data-testid="workforce-tab-organization"
            className={`documents-view-toggle-btn${tab === 'organization' ? ' is-active' : ''}`}
            aria-selected={tab === 'organization'}
            onClick={() => setTab('organization')}
            title="Departments, reporting lines, directory, proposals, teams, and templates."
          >
            <Network aria-hidden="true" />
            Organization
          </button>
          <button
            type="button"
            role="tab"
            data-testid="workforce-tab-institution"
            className={`documents-view-toggle-btn${tab === 'institution' ? ' is-active' : ''}`}
            aria-selected={tab === 'institution'}
            onClick={() => setTab('institution')}
            title="Capability, assumptions, preferences, learning, constitution, self-assessment, and succession."
          >
            <Building2 aria-hidden="true" />
            Institution
          </button>
          <button
            type="button"
            role="tab"
            data-testid="workforce-tab-work"
            className={`documents-view-toggle-btn${tab === 'work' ? ' is-active' : ''}`}
            aria-selected={tab === 'work'}
            onClick={() => setTab('work')}
            title="What needs attention, and work requests: describe an outcome and MCC specifies, runs and verifies it within policy."
          >
            <ClipboardCheck aria-hidden="true" />
            Work
          </button>
          <button
            type="button"
            role="tab"
            data-testid="workforce-tab-dashboard"
            className={`documents-view-toggle-btn${tab === 'dashboard' ? ' is-active' : ''}`}
            aria-selected={tab === 'dashboard'}
            onClick={() => setTab('dashboard')}
          >
            <Briefcase aria-hidden="true" />
            Test & Autonomy
          </button>
        </div>
        <div className="kf-toolbar-actions" style={{ marginLeft: 'auto' }}>
          {(() => {
            const runningCount = desk?.engineering?.running.length ?? 0;
            const queueCounts = extractQueueCounts(desk);
            const queuedCount = queueCounts.total;
            const reviewCount = reviews.length;
            const runtimeTip = `${lifecycle?.message ?? 'Checking the supervisor.'}${desk ? ` ${runtimeLine(desk.runtime)}` : ''}`;
            return (
              <>
                {runningCount > 0 ? (
                  <span className="kf-badge is-ok" title={runtimeTip}>
                    {runningCount} working
                  </span>
                ) : null}
                {queuedCount > 0 ? (
                  <button
                    type="button"
                    className="kf-badge is-warn workforce-queue-pill"
                    data-testid="workforce-queue-pill"
                    title="Inspect, reorder, edit, or remove queued items"
                    onClick={() => setQueueOpen(true)}
                  >
                    {queuedCount} queued
                  </button>
                ) : null}
                {reviewCount > 0 ? (
                  <span className="kf-badge is-accent" title="Items waiting for your review in the left rail.">
                    {reviewCount} waiting
                  </span>
                ) : null}
                {lifecycle?.restartRequired && lifecycle?.canRestart ? (
                  <button
                    type="button"
                    className="kf-icon-btn is-warn"
                    disabled={restarting}
                    aria-label="Restart development instance"
                    title={`Restart development instance — Main-process files changed${lifecycle.restartPaths.length ? ` (${lifecycle.restartPaths.join(', ')})` : ''}. Click to restart now. ${runtimeTip}`}
                    onClick={() => {
                      if (desk?.engineering?.running.length && !window.confirm('The engineer is working right now. Restarting stops that run; its work so far stays on its branch, and Dispatch continues it. Restart anyway?')) return;
                      setRestarting(true);
                      void window.mmg.supervisor.restart()
                        .then((result) => {
                          flashStatus(result.message, result.ok ? 'success' : 'warning');
                          return load('full');
                        })
                        .finally(() => setRestarting(false));
                    }}
                  >
                    <RotateCw size={14} />
                  </button>
                ) : null}
              </>
            );
          })()}
        </div>
      </header>
      {tab === 'organization' ? (
        <OrganizationPanel
          units={desk?.snapshot.units ?? []}
          positions={desk?.snapshot.positions ?? []}
          employees={desk?.snapshot.employees ?? []}
          presence={desk?.presence ?? []}
          providers={desk?.providers ?? []}
          policies={desk?.snapshot.policies ?? []}
          proposals={desk?.snapshot.proposals ?? []}
          templates={desk?.templates ?? []}
          standingAuthority={desk?.standingAuthority ?? []}
          tasks={desk?.snapshot.tasks ?? []}
          teams={desk?.snapshot.teams ?? []}
          sending={sending}
          onCommand={run}
          onOpenWorkspace={(employeeId) => {
            setSelectedEmployee(employeeId);
            setTab('workspace');
          }}
        />
      ) : tab === 'institution' ? (
        <WorkforceSectionShell
          ariaLabel="Institution sections"
          testId="workforce-institution"
          tabs={INSTITUTION_TABS}
          active={institutionSection}
          onChange={(id) => setInstitutionSection(id as InstitutionSection)}
        >
          {institutionSection === 'health' ? <HealthCheckPanel selectedEmployeeId={selectedEmployee || undefined} /> : null}
          {institutionSection === 'capabilities' ? <CapabilityExplorerPanel /> : null}
          {institutionSection === 'assumptions' ? <AssumptionRegistryPanel /> : null}
          {institutionSection === 'preferences' ? <PreferenceExplorerPanel /> : null}
          {institutionSection === 'learning' ? <OrganisationalLearningPanel /> : null}
          {institutionSection === 'constitution' ? <ConstitutionPanel /> : null}
          {institutionSection === 'assessment' ? <MetacognitionPanel /> : null}
          {institutionSection === 'succession' ? (
            <InstitutionalEvolutionPanel
              positions={(desk?.snapshot.positions ?? []).map((item) => ({ id: item.id, title: item.title }))}
              employees={(desk?.snapshot.employees ?? []).map((item) => ({
                id: item.id,
                title: item.title,
                name: item.name,
                positionId: item.positionId,
                status: item.status,
                preferredProviderId: item.preferredProviderId,
                preferredModelId: item.preferredModelId,
              }))}
            />
          ) : null}
        </WorkforceSectionShell>
      ) : tab === 'work' ? (
        <WorkforceSectionShell
          ariaLabel="Work sections"
          testId="workforce-work"
          tabs={WORK_TABS}
          active={workSection}
          onChange={(id) => setWorkSection(id as WorkSection)}
        >
          {workSection === 'overview' ? <UnifiedOperationsPanel /> : null}
          {workSection === 'approvals' ? <HitlApprovalPanel /> : null}
          {workSection === 'inbox' ? <ExecutiveInboxPanel /> : null}
          {workSection === 'attention' ? (
            <AttentionPanel
              focusItemId={focusAttention && focusAttention !== '1' ? focusAttention : undefined}
              employees={employees.filter((item) => item.status === 'active').map((item) => ({ id: item.id, label: personName(item.id) }))}
              onChanged={() => void load()}
            />
          ) : null}
          {workSection === 'requests' ? (
            <WorkEnginePanel
              focusSpecId={focusWorkId}
              employees={employees.filter((item) => item.status === 'active').map((item) => ({ id: item.id, label: personName(item.id) }))}
              onChanged={() => void load()}
            />
          ) : null}
          {workSection === 'worklog' ? (
            <WorkLogPanel
              focusTaskId={focusWorkLogTaskId}
              onOpenEmployeeDesk={(empId) => {
                setSelectedEmployee(empId);
                setTab('workspace');
              }}
              onOpenWorkRequest={(specId) => {
                navigate(`/workforce?work=${encodeURIComponent(specId)}`);
                setWorkSection('requests');
              }}
            />
          ) : null}
        </WorkforceSectionShell>
      ) : tab === 'dashboard' ? (
        <WorkforceSectionShell
          ariaLabel="Test and Autonomy sections"
          testId="workforce-dashboard"
          tabs={DASHBOARD_TABS}
          active={dashboardSection}
          onChange={(id) => setDashboardSection(id as DashboardSection)}
        >
          {dashboardSection === 'dashboard' ? (
            <AutonomyDashboard selectedEmployeeId={selectedEmployee || undefined} onAssigned={() => void load()} />
          ) : null}
          {dashboardSection === 'planning' ? <PlanningReviewPanel onAssigned={() => void load()} /> : null}
          {dashboardSection === 'opportunities' ? <StrategicOpportunitiesPanel /> : null}
          {dashboardSection === 'scenarios' ? <StrategicScenariosPanel /> : null}
          {dashboardSection === 'experiments' ? <CausalExperimentsPanel /> : null}
          {dashboardSection === 'external' ? <ExternalIntelligencePanel /> : null}
          {dashboardSection === 'resilience' ? <ResilienceRecoveryPanel /> : null}
          {dashboardSection === 'lab' ? <AutonomyLabPanel /> : null}
          {dashboardSection === 'benchmarks' ? <BenchmarkSuitePanel /> : null}
          {dashboardSection === 'competency' ? <CompetencyReadinessPanel /> : null}
          {dashboardSection === 'research' ? <ResearchInnovationPanel /> : null}
          {dashboardSection === 'resources' ? <ResourceEconomicsPanel /> : null}
          {dashboardSection === 'improvement' ? <ImprovementReviewPanel onChanged={() => void load()} /> : null}
        </WorkforceSectionShell>
      ) : (
      <div
        className={`workforce-workspace${railDragging ? ' is-resizing' : ''}`}
        data-testid="workforce-workspace"
        ref={workspaceRef}
        style={{ gridTemplateColumns: `${railWidthPx}px 12px minmax(0, 1fr)` }}
      >
        <aside className="workforce-rail" data-testid="workforce-people" aria-label="People">
          {reviews.length ? (
            <section className="workforce-department workforce-reviews">
              <h2>Waiting for you</h2>
              {reviews.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  className="workforce-person"
                  title={`${task.title}. ${
                    task.reviewKind === 'departmental'
                      ? 'Departmental deliverable ready for Approve, Suggest, or Discard.'
                      : task.lifecycle === 'awaiting_review'
                        ? 'Checks pass. Review the changes.'
                        : 'Checks failed. Request changes or discard.'
                  }`}
                  onClick={() => setReviewId(task.id)}
                >
                  <span className="workforce-person-title">{task.title}</span>
                  <small>
                    {task.reviewKind === 'departmental'
                      ? 'Dept review'
                      : task.lifecycle === 'awaiting_review'
                        ? 'Review'
                        : 'Failed'}
                  </small>
                  <QaLoopBadge evidence={task.evidence} testId={`workforce-review-qa-${task.id}`} />
                </button>
              ))}
            </section>
          ) : null}
          <div className="workforce-rail-header">
            <h2
              className="workforce-rail-title"
              title="Talk to people here. Create departments, roles, and hires under Organization."
            >
              Organization
            </h2>
            <button
              type="button"
              className={`kf-icon-btn${sidebarDetail === 'full' ? ' is-accent' : ''}`}
              data-testid="workforce-sidebar-detail-toggle"
              aria-pressed={sidebarDetail === 'full'}
              aria-label={sidebarDetailTitle}
              title={sidebarDetailTitle}
              onClick={toggleSidebarDetail}
            >
              {sidebarDetail === 'full' ? <LayoutList size={15} aria-hidden="true" /> : <Rows3 size={15} aria-hidden="true" />}
            </button>
          </div>
          {gaps.length ? (
            <section className="workforce-department">
              <h2>Capability gaps</h2>
              {gaps.map((gap) => (
                <button key={gap.id} type="button" className={`workforce-person${gap.id === visibleGap?.id ? ' is-selected' : ''}`} title={`${gap.title}. ${gap.status}. Open this limitation.`} onClick={() => setSelectedGap(gap.id)}>
                  <span className="workforce-person-title">{gap.title}</span>
                  <small>{gap.status}</small>
                </button>
              ))}
            </section>
          ) : null}
          {groups.length === 0 ? <p className="page-sub">No departments yet. Hire someone and their department appears here.</p> : null}
          {groups.map(({ unit, roles, orphanPeople }) => {
            const collapsed = collapsedUnitSet.has(unit.id);
            const memberCount = roles.reduce((sum, item) => sum + item.holders.length, 0) + orphanPeople.length;
            return (
              <section key={unit.id} className={`workforce-department${collapsed ? ' is-collapsed' : ''}`} data-testid={`workforce-dept-${unit.id}`}>
                <button
                  type="button"
                  className="workforce-dept-toggle workforce-kind is-unit"
                  data-testid={`workforce-dept-toggle-${unit.id}`}
                  aria-expanded={!collapsed}
                  title={`${unit.title} (${memberCount} ${memberCount === 1 ? 'person' : 'people'}) — click to ${collapsed ? 'expand' : 'collapse'}`}
                  onClick={() => toggleDepartmentCollapsed(unit.id)}
                >
                  {collapsed ? <ChevronRight size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
                  <Building2 aria-hidden="true" />
                  <span className="workforce-dept-title">{unit.title}</span>
                  {collapsed ? <small className="workforce-dept-count">{memberCount}</small> : null}
                </button>
                {collapsed ? null : (
                  <>
                    {roles.length === 0 && orphanPeople.length === 0 ? <p className="page-sub">No positions in this department.</p> : null}
                    {roles.map(({ position, holders }) => {
                      const showPosHeader = shouldShowPositionHeader(position.title, holders, sidebarDetail);
                      return (
                        <div key={position.id} className={`workforce-role${showPosHeader ? '' : ' is-compact'}`}>
                          {showPosHeader ? (
                            <p className="workforce-kind is-position workforce-role-title" title={`Role: ${position.title}`}>
                              <Briefcase aria-hidden="true" />
                              <span className="workforce-role-title-text">{position.title}</span>
                            </p>
                          ) : null}
                          {holders.length === 0 ? <p className="page-sub workforce-role-vacant">Vacant</p> : null}
                          {holders.map((employee) => {
                            const row = desk?.presence.find((item) => item.employeeId === employee.id);
                            const openCount =
                              typeof row?.assignmentCount === 'number'
                                ? row.assignmentCount
                                : (desk?.workload?.find((item) => item.employeeId === employee.id)?.openAssignments.length ?? 0);
                            const badgeTone = assignmentBadgeTone(row?.presence);
                            const badgeTitle = assignmentBadgeTooltip(openCount, row?.presence, row?.note);
                            const current = employee.id === selectedEmployee;
                            const boss = employee.reportsToEmployeeId
                              ? employees.find((item) => item.id === employee.reportsToEmployeeId)
                              : undefined;
                            const { display, full } = compactEmployeeDisplay(employee, position.title);
                            const { phase: rowPhase, phaseLabel: rowPhaseLabel } = resolvePresencePhase(row, desk?.engineering?.phases);
                            const pillModifier = presencePillModifier(row?.presence, rowPhase);
                            return (
                              <button
                                key={employee.id}
                                type="button"
                                data-testid={`workforce-person-${employee.id}`}
                                data-employee-id={employee.id}
                                className={`workforce-person workforce-kind is-employee${current ? ' is-selected' : ''}`}
                                title={`${full} (${position.title}). ${personStatusLine(employee.actorKind, row?.presence, employee.status, rowPhaseLabel)}.${boss ? ` Reports to ${personName(boss.id)}.` : ''} ${row?.note ?? 'Open this thread.'}`}
                                onClick={() => setSelectedEmployee(employee.id)}
                              >
                                <UserRound aria-hidden="true" />
                                <span className="workforce-person-copy">
                                  <span className="workforce-person-title" title={full}>{display}</span>
                                  {sidebarDetail === 'full' ? (
                                    <small>{providerModelLine(employee)}</small>
                                  ) : null}
                                </span>
                                <span className="workforce-person-status">
                                  {openCount > 0 ? (
                                    <span
                                      className={`workforce-open-badge is-${badgeTone}`}
                                      data-testid={`workforce-open-badge-${employee.id}`}
                                      title={badgeTitle}
                                      aria-label={badgeTitle}
                                    >
                                      {openCount}
                                    </span>
                                  ) : null}
                                  <small className={`workforce-presence-tag${pillModifier ? ` ${pillModifier}` : ''}`}>
                                    {presenceWord(row?.presence, rowPhaseLabel)}
                                  </small>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                    {orphanPeople.map((employee) => {
                      const row = desk?.presence.find((item) => item.employeeId === employee.id);
                      const openCount =
                        typeof row?.assignmentCount === 'number'
                          ? row.assignmentCount
                          : (desk?.workload?.find((item) => item.employeeId === employee.id)?.openAssignments.length ?? 0);
                      const badgeTone = assignmentBadgeTone(row?.presence);
                      const badgeTitle = assignmentBadgeTooltip(openCount, row?.presence, row?.note);
                      const current = employee.id === selectedEmployee;
                      const boss = employee.reportsToEmployeeId
                        ? employees.find((item) => item.id === employee.reportsToEmployeeId)
                        : undefined;
                      const full = personName(employee.id);
                      const { phase: rowPhase, phaseLabel: rowPhaseLabel } = resolvePresencePhase(row, desk?.engineering?.phases);
                      const pillModifier = presencePillModifier(row?.presence, rowPhase);
                      return (
                        <button
                          key={employee.id}
                          type="button"
                          data-testid={`workforce-person-${employee.id}`}
                          data-employee-id={employee.id}
                          className={`workforce-person workforce-kind is-employee${current ? ' is-selected' : ''}`}
                          title={`${full}. ${personStatusLine(employee.actorKind, row?.presence, employee.status, rowPhaseLabel)}.${boss ? ` Reports to ${personName(boss.id)}.` : ''} ${row?.note ?? 'Open this thread.'}`}
                          onClick={() => setSelectedEmployee(employee.id)}
                        >
                          <UserRound aria-hidden="true" />
                          <span className="workforce-person-copy">
                            <span className="workforce-person-title" title={full}>{full}</span>
                            {sidebarDetail === 'full' ? (
                              <small>{providerModelLine(employee)}</small>
                            ) : null}
                          </span>
                          <span className="workforce-person-status">
                            {openCount > 0 ? (
                              <span
                                className={`workforce-open-badge is-${badgeTone}`}
                                data-testid={`workforce-open-badge-${employee.id}`}
                                title={badgeTitle}
                                aria-label={badgeTitle}
                              >
                                {openCount}
                              </span>
                            ) : null}
                            <small className={`workforce-presence-tag${pillModifier ? ` ${pillModifier}` : ''}`}>{presenceWord(row?.presence, rowPhaseLabel)}</small>
                          </span>
                        </button>
                      );
                    })}
                  </>
                )}
              </section>
            );
          })}
        </aside>
        <div
          className="workforce-rail-resizer"
          data-testid="workforce-rail-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize people sidebar"
          aria-valuemin={RAIL_WIDTH_MIN}
          aria-valuemax={RAIL_WIDTH_MAX}
          aria-valuenow={railWidthPx}
          tabIndex={0}
          onPointerDown={onRailResizerPointerDown}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const next = clampRailWidth(railWidthRef.current + (event.key === 'ArrowLeft' ? -12 : 12));
            railWidthRef.current = next;
            setWorkspaceView({ railWidthPx: next });
          }}
        />
        <div
          className={`workforce-stage${selected ? ' has-detail' : ''}${splitDragging ? ' is-resizing' : ''}`}
          ref={splitRef}
          style={selected ? { gridTemplateColumns: `minmax(280px, ${chatPercent}%) 16px minmax(240px, 1fr)` } : undefined}
        >
        <section className="workforce-thread" aria-label="Employee thread">
          {visibleGap ? (
            <article className="workforce-gap">
              <p className="workforce-rail-label">{visibleGap.requiresDevelopment ? 'Capability improvement proposal' : 'Existing capability'}</p>
              <h2>{visibleGap.title}</h2>
              <p>{visibleGap.status === 'proposed' ? 'Awaiting review' : visibleGap.status}</p>
              <p className="page-sub">Raised by {personName(visibleGap.reporterEmployeeId)} · Reviewed by {personName(visibleGap.reviewerEmployeeId)}</p>
              <h3>Observed problem</h3>
              <p>{visibleGap.observedNeed}</p>
              <h3>{visibleGap.requiresDevelopment ? 'Proposed solution' : 'CTO assessment'}</h3>
              <p>{visibleGap.resolutionJustification}</p>
              {visibleGap.expectedBenefit ? <p className="page-sub">Expected benefit: {visibleGap.expectedBenefit}</p> : null}
              {visibleGap.requiresDevelopment && (visibleGap.status === 'proposed' || visibleGap.status === 'deferred') ? (
                <div className="workforce-templates">
                  <span className="workforce-tip" title="Accept this proposal. The running app does not change."><button className="btn primary" type="button" disabled={sending} onClick={() => void run({ action: 'reviewGap', gapId: visibleGap.id, decision: 'approve' })}>Approve</button></span>
                  <span className="workforce-tip" title="Leave this proposal for later."><button className="btn" type="button" disabled={sending} onClick={() => void run({ action: 'reviewGap', gapId: visibleGap.id, decision: 'defer' })}>Defer</button></span>
                  <span className="workforce-tip" title="Turn this proposal down."><button className="btn" type="button" disabled={sending} onClick={() => void run({ action: 'reviewGap', gapId: visibleGap.id, decision: 'reject' })}>Reject</button></span>
                </div>
              ) : null}
              {!visibleGap.requiresDevelopment && visibleGap.status === 'assessed' ? (
                <form
                  className="workforce-composer"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void run({ action: 'verifyOutcome', gapId: visibleGap.id, operationalEvidence: outcome });
                  }}
                >
                  <label className="form-field">
                    <span>What improved in the actual work?</span>
                    <input value={outcome} onChange={(event) => setOutcome(event.target.value)} />
                  </label>
                  <span className="workforce-tip" title="Write what improved in the actual work. The gap stays open until you record that."><button className="btn" type="submit" disabled={sending || !outcome.trim()}>Record outcome</button></span>
                </form>
              ) : null}
              {visibleGap.status === 'verified' ? (
                <span className="workforce-tip" title="Close this limitation. The recorded outcome stays on the record."><button className="btn" type="button" disabled={sending} onClick={() => void run({ action: 'closeGap', gapId: visibleGap.id })}>Close gap</button></span>
              ) : null}
              <p className="page-sub">The running app does not replace its own files. A code change stays a proposal until you approve it.</p>
            </article>
          ) : null}
          {selected ? (
            <>
              <header className="workforce-thread-head" data-testid="workforce-thread">
                <h2 className="workforce-thread-head-left">{employeeLabel(selected, selectedPosition?.title)}</h2>
                <p className="workforce-thread-head-center">
                  {personStatusLine(
                    selected.actorKind,
                    presence?.presence,
                    selected.status,
                    resolvePresencePhase(presence, desk?.engineering?.phases).phaseLabel,
                  )}
                  {selected.reportsToEmployeeId ? ` · reports to ${personName(selected.reportsToEmployeeId)}` : ''}
                </p>
                <div className="workforce-thread-head-right">
                  <button
                    type="button"
                    className="kf-icon-btn"
                    title="Fresh context — start a clean AI session while keeping message history above"
                    aria-label="Fresh context"
                    data-testid="workforce-fresh-context"
                    disabled={sending}
                    onClick={() => void run({ action: 'resetContext', employeeId: selected.id })}
                  >
                    <RotateCcw size={14} strokeWidth={1.75} aria-hidden />
                  </button>
                  {openTask && (openRunning || openQueued) ? (
                    <span className="workforce-tip" title={openRunning ? 'Stop the GitHub Copilot agent. The work so far stays on its branch, and Dispatch continues it.' : 'Take this assignment out of the queue.'}>
                      <button className="btn" type="button" disabled={sending} onClick={() => void run({ action: 'stopRun', taskId: openTask.id })}>
                        {openRunning ? 'Stop' : 'Unqueue'}
                      </button>
                    </span>
                  ) : openTask && reviews.some((task) => task.id === openTask.id) ? (
                    <>
                      {['failed', 'paused', 'revision_required'].includes(openTask.assignment?.lifecycle ?? '') ? (
                        <span className="workforce-tip" title="Resume this interrupted or failed run on its existing branch.">
                          <button className="btn primary" type="button" disabled={sending} onClick={() => void run({ action: 'dispatch', taskId: openTask.id, toolLoop: selectedToolLoop })}>
                            Resume
                          </button>
                        </span>
                      ) : null}
                      <span className="workforce-tip" title="See the changes, then approve, request changes, or discard.">
                        <button
                          className={['failed', 'paused', 'revision_required'].includes(openTask.assignment?.lifecycle ?? '') ? 'btn' : 'btn primary'}
                          type="button"
                          onClick={() => setReviewId(openTask.id)}
                        >
                          Review
                        </button>
                      </span>
                    </>
                  ) : openTask ? (
                    <span className="workforce-tip" title="Start this assignment. Software work runs through the GitHub Copilot agent in a separate copy of the code.">
                      <button className="btn primary" type="button" disabled={sending} onClick={() => void run({ action: 'dispatch', taskId: openTask.id, toolLoop: selectedToolLoop })}>
                        {['failed', 'paused'].includes(openTask.assignment?.lifecycle ?? '') ? 'Resume' : 'Dispatch'}
                      </button>
                    </span>
                  ) : null}
                  {openTask && !openRunning && openTask.assignment?.lifecycle !== 'awaiting_review' ? (
                    <div className="workforce-open-assignment-actions">
                      <button
                        type="button"
                        className="kf-icon-btn is-ok"
                        title="Mark completed and clear from the desk (work already done or already in your copy)."
                        aria-label="Mark assignment completed"
                        disabled={sending}
                        data-testid="workforce-clear-assignment-done"
                        onClick={() => void run({ action: 'discardRun', taskId: openTask.id, asCompleted: true })}
                      >
                        <Check size={14} strokeWidth={1.75} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="kf-icon-btn is-danger"
                        title="Discard this assignment and delete its temporary branch."
                        aria-label="Discard assignment"
                        disabled={sending}
                        data-testid="workforce-clear-assignment-discard"
                        onClick={() => {
                          if (!window.confirm(`Discard “${openTask.title}”? Its temporary branch is deleted and nothing new reaches your working copy.`)) return;
                          void run({ action: 'discardRun', taskId: openTask.id });
                        }}
                      >
                        <Trash2 size={14} strokeWidth={1.75} aria-hidden />
                      </button>
                    </div>
                  ) : null}
                </div>
              </header>
              {desk?.snapshot.tasks.filter(({ id, assignment }) =>
                assignment?.routedFromEmployeeId === selected.id
                && ['accepted', 'failed', 'blocked'].includes(assignment.lifecycle ?? '')
                && !engineering.running.includes(id) && !engineering.queued.includes(id)
              ).map((task) => (
                <div key={task.id} className="queue-blocker-banner">
                  <span>{personName(task.assignment?.assigneeEmployeeId)} · {task.title}</span>
                  <button type="button" className="btn primary" disabled={sending}
                    onClick={() => void run({ action: 'dispatch', taskId: task.id })}>
                    <Play size={13} aria-hidden /> Dispatch
                  </button>
                </div>
              ))}
              {engineering.blockedBy ? (
                <div className="queue-blocker-banner" data-testid="workforce-presence-blocker-banner" role="status">
                  <ShieldAlert size={14} aria-hidden="true" />
                  <span className="queue-blocker-reason">{engineering.blockedBy.reason}</span>
                  <button
                    type="button"
                    className="kf-icon-btn is-warn"
                    title={`Open Verify for ${engineering.blockedBy.title}`}
                    aria-label={`Open Verify for ${engineering.blockedBy.title}`}
                    onClick={() => setReviewId(engineering.blockedBy!.taskId)}
                  >
                    <ShieldAlert size={13} aria-hidden="true" />
                  </button>
                </div>
              ) : null}
              <TelegramHeldBanner />
              <AgentWorkbench
                employeeTitle={employeeLabel(selected, selectedPosition?.title)}
                employeeId={selected.id}
                conversationId={chosenConversation?.id}
                modelId={selected.preferredModelId}
                modelSelection={selected.modelSelection}
                events={thread}
                intents={bench?.intents ?? []}
                openTask={openTask}
                peers={(desk?.presence ?? [])
                  .filter((row) => row.presence === 'working' && row.employeeId !== selected.id)
                  .map((row) => ({ id: row.employeeId, title: row.title, presence: row.presence }))}
                copilot={desk?.copilot}
                sending={sending}
                thinking={activeInFlight !== null}
                pendingMessage={activeInFlight?.text}
                queuedMessages={waitingQueueForSelected}
                onEditQueuedMessage={(id, nextText) => {
                  updateDesktopChatQueueText(id, nextText, getDesktopDrainer().getInFlightIds());
                  setChatQueue(listDesktopChatQueue());
                }}
                onReorderQueuedMessage={(id, direction) => {
                  reorderDesktopChatQueue(id, direction, getDesktopDrainer().getInFlightIds());
                  setChatQueue(listDesktopChatQueue());
                }}
                onRemoveQueuedMessage={(id) => {
                  removeDesktopChatQueue(id, getDesktopDrainer().getInFlightIds());
                  setChatQueue(listDesktopChatQueue());
                }}
                liveRun={openRunning}
                currentStatus={(() => {
                  const qa = openTask ? getQaLoopStatus(openTask.assignment?.evidence) : null;
                  if (openTask && openQaReviewing) {
                    return softengQaInProgressStatus(openTask.title, qa?.label);
                  }
                  if (openTask && qa && !openRunning && ['verifying', 'iterating', 'escalated'].includes(qa.state)) {
                    return `“${openTask.title}”: ${qa.label}.`;
                  }
                  if (openRunning && openTask) return `Working on “${openTask.title}”.`;
                  if (openQueued && openTask) return `Queued: “${openTask.title}”. Starts after the current run finishes.`;
                  if (openTask?.assignment?.lifecycle === 'awaiting_review') {
                    const claim = softengOwnerReviewStatus(openTask, {
                      branches: engineering.branches,
                      running: engineering.running,
                      queued: engineering.queued,
                      qaReviewing: engineering.qaReviewing,
                    });
                    if (claim) return claim;
                    if (!hasVisibleArtifactRef(openTask)) {
                      return `“${openTask.title}” is awaiting review but has no deliverable yet — Suggest or Discard.`;
                    }
                    return `Open assignment: “${openTask.title}”.`;
                  }
                  if (openTask?.assignment?.lifecycle === 'revision_required') return `Changes requested on “${openTask.title}”. Dispatch to continue.`;
                  if (openTask) return `Open assignment: “${openTask.title}”. Dispatch when you want it to start.`;
                  return presence?.note ?? 'No open assignment.';
                })()}
                draft={draft}
                onDraft={setDraft}
                onSend={(attachmentIds, mode) => send(attachmentIds, mode)}
                onReport={() => void run({
                  action: 'reportGap',
                  title: draft.trim().slice(0, 80),
                  observedNeed: draft.trim(),
                  reporterEmployeeId: selected.id,
                  affectedAssignmentIds: openTask ? [openTask.id] : [],
                })}
                onSelectPeer={(id) => { setEditingAssignment(null); setStopAndAmendOffer(null); setSelectedEmployee(id); }}
                onCommand={(input) => run(input)}
                editingAssignment={editingAssignment}
                onCancelEditAssignment={() => { setEditingAssignment(null); setStopAndAmendOffer(null); }}
                stopAndAmendOffer={stopAndAmendOffer}
                onStopAndAmend={stopAndAmendOffer ? () => {
                  const offer = stopAndAmendOffer;
                  void run({ action: 'stopAndAmend', taskId: offer.taskId, title: offer.nextText }).then((ok) => {
                    if (ok) {
                      setEditingAssignment(null);
                      setStopAndAmendOffer(null);
                      setDraft('');
                    }
                  });
                } : undefined}
                onDismissStopAndAmend={() => setStopAndAmendOffer(null)}
              />
            </>
          ) : (
            <div className="workforce-empty">
              <h2>Choose someone</h2>
              <p>Pick someone on the left, or hire them under Organization. Their thread is where you talk to them.</p>
            </div>
          )}
        </section>
        {selected ? (
          <>
            <div
              className="workforce-org-split-resizer"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize chat and detail"
              aria-valuemin={WORKSPACE_CHAT_MIN}
              aria-valuemax={WORKSPACE_CHAT_MAX}
              aria-valuenow={Math.round(chatPercent)}
              tabIndex={0}
              onPointerDown={onChatSplitPointerDown}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                event.preventDefault();
                const next = clampChatPercent(chatPercentRef.current + (event.key === 'ArrowLeft' ? -2 : 2));
                chatPercentRef.current = next;
                setWorkspaceView({ chatPercent: next });
              }}
            />
            <aside className="workforce-side" aria-label="Workspace detail">
              <div className="workforce-side-toolbar">
                <div className="documents-view-toggle workforce-side-tabs" role="tablist" aria-label="Workspace detail">
                  {([
                    ['session', 'Session'],
                    ['assignments', 'Assignments'],
                    ['projects', 'Projects'],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      data-testid={`workforce-side-${id}`}
                      className={`documents-view-toggle-btn${sideTab === id ? ' is-active' : ''}`}
                      aria-selected={sideTab === id}
                      onClick={() => setWorkspaceView({ sideTab: id })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {sideTab === 'session' ? (
                  <SessionTypeFilterBar
                    hiddenTypes={sessionHiddenTypes}
                    onToggle={toggleSessionFilter}
                  />
                ) : null}
              </div>
              <div className="workforce-side-body">
                {sideTab === 'session' ? (
                  <AgentSessionPanel
                    employeeId={selected.id}
                    modelId={selected.preferredModelId}
                    modelSelection={selected.modelSelection}
                    events={thread}
                    copilot={desk?.copilot}
                    liveRun={openRunning}
                    hiddenTypes={sessionHiddenTypes}
                  />
                ) : null}
                {sideTab === 'assignments' ? (
                  <section className="workforce-assignments" data-testid="workforce-assignments" aria-label="Assignments">
                    {engineering.blockedBy ? (
                      <div className="queue-blocker-banner" data-testid="workforce-assignments-blocker-banner" role="status">
                        <ShieldAlert size={14} aria-hidden="true" />
                        <span className="queue-blocker-reason">{engineering.blockedBy.reason}</span>
                        <button
                          type="button"
                          className="kf-icon-btn is-warn"
                          title={`Open Verify for ${engineering.blockedBy.title}`}
                          aria-label={`Open Verify for ${engineering.blockedBy.title}`}
                          onClick={() => setReviewId(engineering.blockedBy!.taskId)}
                        >
                          <ShieldAlert size={13} aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                    {openAssignments.length ? (
                      <ul className="workforce-assignment-list">
                        {openAssignments.map((task) => {
                          const taskAttachments = desk?.engineering?.taskAttachments?.[task.id] ?? [];
                          const snapshotTask = desk?.snapshot.tasks.find((item) => item.id === task.id);
                          const isRunning = isExecutingAssignment(
                            { id: task.id, assignment: snapshotTask?.assignment },
                            engineering,
                          );
                          const isQueued = Boolean(desk?.engineering?.queued.includes(task.id));
                          const canAmend = isAssignmentAmendable(snapshotTask?.assignment?.lifecycle, { isRunning, isQueued });
                          const canDrag = !sending;
                          const dragSnap = dragAssignmentId
                            ? desk?.snapshot.tasks.find((item) => item.id === dragAssignmentId)
                            : undefined;
                          const sameBandDrop = Boolean(
                            dragAssignmentId
                            && dragAssignmentId !== task.id
                            && statusBandForAssignment(
                              { id: dragAssignmentId, status: dragSnap?.status, assignment: dragSnap?.assignment },
                              engineering,
                            ) === statusBandForAssignment(
                              { id: task.id, status: snapshotTask?.status, assignment: snapshotTask?.assignment },
                              engineering,
                            ),
                          );
                          const isDropTarget = Boolean(
                            dropAssignmentId === task.id
                            && sameBandDrop
                            && canDrag,
                          );
                          return (
                          <li
                            key={task.id}
                            className={[
                              'workforce-assignment-row',
                              dragAssignmentId === task.id ? 'is-dragging' : '',
                              isDropTarget ? 'is-drag-over' : '',
                            ].filter(Boolean).join(' ')}
                            data-testid={`workforce-assignment-${task.id}`}
                            data-assignment-lifecycle={task.state}
                            onDragOver={(event) => {
                              if (!canDrag || !dragAssignmentId || dragAssignmentId === task.id || !sameBandDrop) return;
                              event.preventDefault();
                              event.dataTransfer.dropEffect = 'move';
                              if (dropAssignmentId !== task.id) setDropAssignmentId(task.id);
                            }}
                            onDragLeave={() => {
                              if (dropAssignmentId === task.id) setDropAssignmentId(null);
                            }}
                            onDrop={(event) => {
                              event.preventDefault();
                              const sourceId = dragAssignmentId || event.dataTransfer.getData('text/plain');
                              setDragAssignmentId(null);
                              setDropAssignmentId(null);
                              if (!sourceId || sourceId === task.id || !selected?.id) return;
                              const sourceRow = openAssignments.find((item) => item.id === sourceId);
                              const sourceSnap = desk?.snapshot.tasks.find((item) => item.id === sourceId);
                              const targetSnap = snapshotTask;
                              if (!sourceRow) return;
                              const sourceBand = statusBandForAssignment(
                                { id: sourceId, status: sourceSnap?.status, assignment: sourceSnap?.assignment },
                                engineering,
                              );
                              const targetBand = statusBandForAssignment(
                                { id: task.id, status: targetSnap?.status, assignment: targetSnap?.assignment },
                                engineering,
                              );
                              // Drag reorder only within the same status band; domain also clamps.
                              if (sourceBand !== targetBand) return;
                              const order = openAssignments.map((item) => item.id);
                              if (!order.includes(sourceId) || !order.includes(task.id)) return;
                              const without = order.filter((id) => id !== sourceId);
                              const targetIndex = without.indexOf(task.id);
                              if (targetIndex < 0) return;
                              without.splice(targetIndex, 0, sourceId);
                              void run({
                                action: 'reorderAssignments',
                                employeeId: selected.id,
                                orderedTaskIds: without,
                              });
                            }}
                          >
                            {canDrag ? (
                              <button
                                type="button"
                                className="kf-icon-btn workforce-assignment-drag-handle"
                                title="Drag to reorder within this status band"
                                aria-label="Drag to reorder within this status band"
                                data-testid={`workforce-assignment-drag-${task.id}`}
                                draggable
                                disabled={sending}
                                onDragStart={(event) => {
                                  event.dataTransfer.effectAllowed = 'move';
                                  event.dataTransfer.setData('text/plain', task.id);
                                  setDragAssignmentId(task.id);
                                  setDropAssignmentId(null);
                                }}
                                onDragEnd={() => {
                                  setDragAssignmentId(null);
                                  setDropAssignmentId(null);
                                }}
                              >
                                <GripVertical size={13} strokeWidth={1.75} aria-hidden />
                              </button>
                            ) : (
                              <span className="workforce-assignment-drag-spacer" aria-hidden="true" />
                            )}
                            <div className="workforce-assignment-row-main">
                              <Link
                                to={`/tasks/${task.id}`}
                                className="workforce-assignment-row-title"
                                title={task.title}
                              >
                                {task.title}
                              </Link>
                              <QaLoopBadge
                                evidence={snapshotTask?.assignment?.evidence}
                                testId={`workforce-assignment-qa-${task.id}`}
                              />
                              {taskAttachments.length ? (
                                <AssignmentAttachmentChips
                                  taskId={task.id}
                                  attachments={taskAttachments}
                                  onOpen={handleOpenAssignmentAttachment}
                                />
                              ) : null}
                            </div>
                            <div className="workforce-assignment-row-actions">
                              <div className="workforce-assignment-row-actions-primary">
                                {!isRunning && !isQueued && task.state !== 'Awaiting review' ? (
                                  <button
                                    type="button"
                                    className="btn primary"
                                    title={task.state === 'Failed' || task.state === 'Paused' ? 'Resume on existing branch' : 'Dispatch assignment'}
                                    aria-label={`Resume or dispatch: ${task.title}`}
                                    disabled={sending}
                                    onClick={() => void run({
                                      action: 'dispatch',
                                      taskId: task.id,
                                      toolLoop: assigneeDefaultsToToolLoop({
                                        allowedCapabilities: selected.allowedCapabilities,
                                        workKind: snapshotTask?.assignment?.workKind ?? openTask?.assignment?.workKind,
                                      }),
                                    })}
                                  >
                                    <Play size={13} strokeWidth={1.75} aria-hidden />
                                    {task.state === 'Paused' ? 'Resume' : 'Dispatch'}
                                  </button>
                                ) : null}
                                {task.state === 'Awaiting review' || reviews.some((item) => item.id === task.id) ? (
                                  <button
                                    type="button"
                                    className="kf-icon-btn is-warn"
                                    title="Approve, Suggest, or Discard this review"
                                    aria-label={`Review: ${task.title}`}
                                    disabled={sending}
                                    data-testid={`workforce-assignment-review-${task.id}`}
                                    onClick={() => setReviewId(task.id)}
                                  >
                                    <ShieldAlert size={13} strokeWidth={1.75} aria-hidden />
                                  </button>
                                ) : null}
                                {task.state !== 'Awaiting review' ? (
                                  <button
                                    type="button"
                                    className="kf-icon-btn is-ok"
                                    title="Mark completed and clear from the desk"
                                    aria-label={`Mark completed: ${task.title}`}
                                    disabled={sending}
                                    onClick={() => void run({ action: 'discardRun', taskId: task.id, asCompleted: true })}
                                  >
                                    <Check size={13} strokeWidth={1.75} aria-hidden />
                                  </button>
                                ) : null}
                                {task.state !== 'Awaiting review' ? (
                                  <button
                                    type="button"
                                    className="kf-icon-btn is-danger"
                                    title="Discard assignment and delete its temporary branch"
                                    aria-label={`Discard: ${task.title}`}
                                    disabled={sending}
                                    onClick={() => {
                                      if (!window.confirm(`Discard “${task.title}”? Its temporary branch is deleted.`)) return;
                                      void run({ action: 'discardRun', taskId: task.id });
                                    }}
                                  >
                                    <Trash2 size={13} strokeWidth={1.75} aria-hidden />
                                  </button>
                                ) : null}
                              </div>
                              <div className="workforce-assignment-row-actions-secondary">
                                <small>{task.state}</small>
                                {canAmend ? (
                                  <button
                                    type="button"
                                    className="kf-icon-btn"
                                    title="Amend assignment"
                                    aria-label="Amend assignment"
                                    data-testid={`workforce-assignment-amend-${task.id}`}
                                    disabled={sending}
                                    onClick={() => {
                                      setEditingAssignment({ id: task.id, title: task.title });
                                      setDraft(task.title);
                                    }}
                                  >
                                    <PenLine size={13} strokeWidth={1.75} aria-hidden />
                                  </button>
                                ) : null}
                                {!isRunning && !isQueued ? (
                                  reassigningTaskId === task.id ? (
                                    <select
                                      className="kf-select"
                                      aria-label={`Reassign ${task.title} to`}
                                      autoFocus
                                      defaultValue=""
                                      disabled={sending}
                                      onBlur={() => setReassigningTaskId(null)}
                                      onChange={(event) => {
                                        const targetEmployeeId = event.target.value;
                                        setReassigningTaskId(null);
                                        if (!targetEmployeeId) return;
                                        void run({
                                          action: 'rerouteAssignment',
                                          taskId: task.id,
                                          targetEmployeeId,
                                          reason: 'Reassigned by owner from queue.',
                                        });
                                      }}
                                    >
                                      <option value="">Reassign to…</option>
                                      {employees
                                        .filter((person) =>
                                          person.status === 'active'
                                          && person.id !== selected.id
                                          && (!person.unitId || activeUnits.some((unit) => unit.id === person.unitId)),
                                        )
                                        .map((person) => (
                                          <option key={person.id} value={person.id}>
                                            {personName(person.id)}
                                          </option>
                                        ))}
                                    </select>
                                  ) : (
                                    <button
                                      type="button"
                                      className="kf-icon-btn"
                                      title="Reassign to another person"
                                      aria-label={`Reassign: ${task.title}`}
                                      disabled={sending}
                                      onClick={() => setReassigningTaskId(task.id)}
                                    >
                                      <ArrowRightLeft size={13} strokeWidth={1.75} aria-hidden />
                                    </button>
                                  )
                                ) : null}
                              </div>
                            </div>
                          </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="workforce-assignment-empty" data-testid="workforce-assignments-empty">No open assignments.</p>
                    )}
                    {qaMergedRecently.length ? (
                      <ul className="workforce-assignment-list" data-testid="workforce-qa-merged" aria-label="Recently QA auto-merged">
                        {qaMergedRecently.map((task) => (
                          <li key={task.id} className="workforce-assignment-row" data-testid={`workforce-qa-merged-${task.id}`}>
                            <Link
                              to={`/tasks/${task.id}`}
                              className="workforce-assignment-row-title"
                              title={task.title}
                            >
                              {task.title}
                            </Link>
                            <div className="workforce-assignment-row-meta">
                              <QaLoopBadge evidence={task.assignment?.evidence} />
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </section>
                ) : null}
                {sideTab === 'projects' ? (
                  <section className="workforce-assignments" aria-label="Projects">
                    <p className="workforce-assignment-empty">
                      {projects.length ? 'None selected means every project.' : 'No projects yet. Add one in Projects.'}
                    </p>
                    {projects.length ? (
                      <ul className="workforce-assignment-list">
                        {projects.map((project) => {
                          const included = (selected.allowedProjectIds ?? []).includes(project.id);
                          return (
                            <li key={project.id} className="workforce-assignment-row">
                              <Link to={`/projects/${encodeURIComponent(project.id)}`}>{project.title}</Link>
                              <button
                                type="button"
                                className={`btn workforce-chip${included ? ' is-on' : ''}`}
                                aria-pressed={included}
                                disabled={sending}
                                title={included ? 'This person is limited to this project.' : 'Limit this person to this project.'}
                                onClick={() => {
                                  const current = selected.allowedProjectIds ?? [];
                                  const next = included ? current.filter((id) => id !== project.id) : [...current, project.id];
                                  void run({
                                    action: 'updateEmployee',
                                    employeeId: selected.id,
                                    allowedProjectIds: next,
                                    knowledgeScope: {
                                      ...(selected.knowledgeScope ?? {}),
                                      projectIds: next,
                                    },
                                  });
                                }}
                              >
                                {included ? 'Included' : 'Include'}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </section>
                ) : null}
              </div>
            </aside>
          </>
        ) : null}
        </div>
      </div>
      )}
      {reviewing ? (
        <ReviewDialog
          task={reviewing}
          previewing={Boolean(engineering.previews?.includes(reviewing.id))}
          onClose={() => setReviewId('')}
          onSettled={(result) => {
            if (result.desk) setDesk(result.desk as unknown as Desk);
          }}
        />
      ) : null}
      {queueOpen && desk ? (
        <QueueInspectorDialog
          desk={desk}
          onClose={() => setQueueOpen(false)}
          onCommand={run}
          onOpenReview={(taskId) => setReviewId(taskId)}
        />
      ) : null}
      <ChatAttachmentLightbox
        item={lightboxItem}
        onClose={() => setLightboxItem(null)}
        onOpenExternal={handleOpenExternalAttachment}
      />
    </div>
  );
}
