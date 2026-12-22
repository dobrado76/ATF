import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Briefcase, Building2, ChevronDown, ChevronRight, CircleHelp, MessageSquare, Plus, Trash2, UserRound } from 'lucide-react';
import { MCC_CAPABILITIES } from '@mmg/domain/workforce/improvement';
import { POSITION_TEMPLATES, type PositionTemplate } from '@mmg/domain/workforce/templates';
import { nextSuggestedHireName, suggestedRoleCodename } from '@mmg/domain/workforce/roleCodenames';
import {
  DEFAULT_ORGANIZATION_VIEW,
  usePersistedTab,
  usePersistedView,
} from '../../hooks/usePersistedView';
import { OrgGraph, type GraphCard } from './OrgGraph';
import { employeeLabel, formerEmployeeLabel, personStatusLine, presenceWord } from './workforceLabels';
import { providerModelLine } from './compactSidebar';
import {
  COPILOT_MODEL_FALLBACK,
  isCopilotProvider,
  preferredModelFieldHint,
  preferredProviderEmptyOptionLabel,
  preferredProviderFieldHint,
  resolveEditorModels,
  type CopilotModelOption,
} from './employeeModelCatalog';
import { SkillsAssignmentPanel } from '../skills/SkillsAssignmentPanel';

const CHART_HELP = 'Scroll to zoom toward the pointer. Hold the middle mouse button and drag to pan. Right-click a person for Edit, Deactivate, or Delete. Drag a role onto a department to move it. Drag a person onto their supervisor to change who they report to.';
const ORG_SPLIT_MIN = 35;
const ORG_SPLIT_MAX = 75;

function clampOrgSplitPercent(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_ORGANIZATION_VIEW.splitMidPercent;
  return Math.min(ORG_SPLIT_MAX, Math.max(ORG_SPLIT_MIN, value));
}

type Unit = { id: string; title: string; parentUnitId?: string; status: string; sortOrder?: number };

function compareUnits(a: Unit, b: Unit): number {
  const aOrder = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
  const bOrder = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
  if (aOrder !== bOrder) return aOrder - bOrder;
  return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
}
type Position = {
  id: string;
  title: string;
  unitId: string;
  status: string;
  templateKey?: string;
  responsibilities?: string[];
  requiredCapabilities?: string[];
};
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
  allowedCapabilities?: string[];
  allowedBlogIds?: string[];
  standingAuthority?: string[];
  instructionsDocumentId?: string;
  allowedProjectIds?: string[];
  budgetPolicyId?: string;
  fallbackProviderId?: string;
  concurrencyLimit?: number;
  maxDelegationDepth?: number;
  operationalBoundaries?: string[];
  executionPolicyId?: string;
  knowledgeScope?: { organization?: boolean; projectIds?: string[]; restricted?: boolean };
};
type Presence = { employeeId: string; presence: string; note: string; phase?: string; phaseLabel?: string };
type Provider = { id: string; billing: string; liveVerified: boolean; note: string };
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
  costEstimate?: number;
  appliedSummary?: string;
  operations?: Array<{ op: string; title?: string; employeeId?: string }>;
};
type DocOption = { id: string; title: string };

type Selection =
  | { kind: 'unit'; id: string }
  | { kind: 'position'; id: string }
  | { kind: 'employee'; id: string }
  | null;

type Team = { id: string; title: string; objectiveTaskId: string; members: Array<{ employeeId: string; responsibility: string }> };
type TaskRow = { id: string; title: string };

type Props = {
  units: Unit[];
  positions: Position[];
  employees: Employee[];
  presence: Presence[];
  providers: Provider[];
  policies: BudgetPolicy[];
  proposals: OrgProposal[];
  templates: PositionTemplate[];
  standingAuthority: Array<{ id: string; label: string }>;
  tasks: TaskRow[];
  teams: Team[];
  sending: boolean;
  onCommand: (input: Record<string, unknown>) => Promise<boolean>;
  onOpenWorkspace: (employeeId: string) => void;
};

const SKILL_CAPABILITIES = [
  'plan', 'delegate', 'review', 'code', 'tests', 'research', 'writing', 'marketing', 'operations', 'knowledge',
] as const;
const SKILL_CAPABILITY_IDS = new Set<string>(SKILL_CAPABILITIES);

const FALLBACK_STANDING = [
  { id: 'delegate_task', label: 'Delegate tasks' },
  { id: 'prepare_draft', label: 'Prepare draft proposals' },
  { id: 'approve_engineering_qa', label: 'Approve & merge objectively verifiable Engineering work (QA)' },
] as const;

type DirectoryBranch = {
  unit: Unit;
  roles: Array<{ position: Position; holders: Employee[] }>;
  orphans: Employee[];
  children: DirectoryBranch[];
};

function linesToList(value: string): string[] {
  return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function sameList(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  const a = [...left].sort();
  const b = [...right].sort();
  return a.every((item, index) => item === b[index]);
}

function budgetKey(parts: {
  title: string;
  monthly: string;
  perAssignment: string;
  perExecution: string;
  paid: boolean;
  high: string;
}): string {
  const high = parts.high.split(',').map((item) => item.trim()).filter(Boolean).join(',');
  return [
    parts.title.trim(),
    parts.monthly.trim(),
    parts.perAssignment.trim(),
    parts.perExecution.trim(),
    parts.paid ? '1' : '0',
    high,
  ].join('\u0001');
}

/** Display-only title case for ids like cursor, claude_code, mailing-list. */
function titleCaseLabel(value: string): string {
  return value.replace(/[A-Za-z0-9]+/g, (chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1).toLowerCase());
}

function ToggleList({
  options,
  selected,
  onChange,
}: {
  options: readonly string[] | ReadonlyArray<{ id: string; label: string }>;
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <div className="workforce-chip-grid">
      {options.map((option) => {
        const id = typeof option === 'string' ? option : option.id;
        const label = typeof option === 'string' ? titleCaseLabel(option) : option.label;
        const on = selected.includes(id);
        return (
          <button
            key={id}
            type="button"
            className={`btn workforce-chip${on ? ' is-on' : ''}`}
            aria-pressed={on}
            onClick={() => onChange(on ? selected.filter((item) => item !== id) : [...selected, id])}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function Field({ label, children, stack = false, hint }: { label: string; children: ReactNode; stack?: boolean; hint?: string }) {
  return (
    <label className={`form-field${stack ? ' is-stack' : ''}`}>
      <span className="form-field-label">{label}</span>
      <span className="form-field-control">{children}</span>
      {hint ? <span className="form-field-hint">{hint}</span> : null}
    </label>
  );
}

function EditorSection({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="workforce-org-section">
      <header>
        <h4>{title}</h4>
      </header>
      {children}
    </section>
  );
}

function sanitizeWholeNumber(value: string): string {
  return value.replace(/\D/g, '');
}

export function OrganizationPanel({
  units,
  positions,
  employees,
  presence,
  providers,
  policies,
  proposals,
  templates,
  standingAuthority,
  tasks,
  teams,
  sending,
  onCommand,
  onOpenWorkspace,
}: Props) {
  const roleTemplates = templates.length ? templates : POSITION_TEMPLATES;
  const authorityOptions = standingAuthority.length ? standingAuthority : FALLBACK_STANDING;
  const capabilityOptions = useMemo(() => {
    const ids = new Set<string>(SKILL_CAPABILITIES);
    for (const template of roleTemplates) for (const capability of template.requiredCapabilities) ids.add(capability);
    for (const capability of MCC_CAPABILITIES) ids.add(capability.id);
    for (const employee of employees) for (const capability of employee.allowedCapabilities ?? []) ids.add(capability);
    for (const position of positions) for (const capability of position.requiredCapabilities ?? []) ids.add(capability);
    return [...ids];
  }, [employees, positions, roleTemplates]);
  const skillCapabilityOptions = capabilityOptions.filter((id) => SKILL_CAPABILITY_IDS.has(id));
  const productCapabilityOptions = capabilityOptions.filter((id) => !SKILL_CAPABILITY_IDS.has(id));
  const [selection, setSelection] = useState<Selection>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [orgView, setOrgView] = usePersistedTab(
    'workforce.organization',
    'orgView',
    ['departments', 'reporting', 'directory', 'proposals', 'teams', 'templates'] as const,
    'departments',
  );
  const [organizationView, setOrganizationView] = usePersistedView(
    'organizationView',
    DEFAULT_ORGANIZATION_VIEW,
  );
  const splitRef = useRef<HTMLDivElement | null>(null);
  const splitPercentRef = useRef(DEFAULT_ORGANIZATION_VIEW.splitMidPercent);
  const [splitDragging, setSplitDragging] = useState(false);
  const [splitDragPercent, setSplitDragPercent] = useState<number | null>(null);
  const splitMidPercent = clampOrgSplitPercent(
    splitDragPercent ?? organizationView.splitMidPercent ?? DEFAULT_ORGANIZATION_VIEW.splitMidPercent,
  );
  splitPercentRef.current = splitMidPercent;
  const chartMode = orgView === 'reporting' ? 'reporting' : 'structure';
  const chartVisible = orgView === 'departments' || orgView === 'reporting';

  const onSplitPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const splitEl = splitRef.current;
    if (!splitEl) return;
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    setSplitDragging(true);
    const updateFromClientX = (clientX: number) => {
      const rect = splitEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const next = clampOrgSplitPercent(((clientX - rect.left) / rect.width) * 100);
      splitPercentRef.current = next;
      setSplitDragPercent(next);
    };
    updateFromClientX(e.clientX);
    const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = (ev: PointerEvent) => {
      handle.releasePointerCapture(ev.pointerId);
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      setOrganizationView({ splitMidPercent: splitPercentRef.current });
      setSplitDragPercent(null);
      setSplitDragging(false);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };
  const [documents, setDocuments] = useState<DocOption[]>([]);
  const [dragEmployeeId, setDragEmployeeId] = useState('');
  const [dragUnitId, setDragUnitId] = useState('');
  const [dragPositionId, setDragPositionId] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [proposalFilter, setProposalFilter] = usePersistedTab(
    'workforce.organization',
    'proposalFilter',
    ['open', 'applied', 'rejected'] as const,
    'open',
  );

  const activeUnits = units.filter((unit) => unit.status !== 'inactive');
  const activePositions = positions.filter((position) => position.status !== 'inactive');
  const activeEmployees = employees.filter((employee) => employee.status !== 'disabled');
  const personLabel = (employee: { name?: string; title?: string; positionId?: string }) =>
    employeeLabel(employee, positions.find((item) => item.id === employee.positionId)?.title);
  const chartUnits = showInactive ? units : activeUnits;
  const chartPositions = showInactive ? positions : activePositions;
  const chartEmployees = showInactive ? employees : activeEmployees;
  const visibleProposals = proposals.filter((item) => {
    if (proposalFilter === 'applied') return item.state === 'applied';
    if (proposalFilter === 'rejected') return item.state === 'rejected' || item.state === 'failed';
    return !['applied', 'rejected', 'failed'].includes(item.state);
  });
  const approvingHumans = activeEmployees.filter((item) => item.actorKind === 'human' && !item.reportsToEmployeeId);

  const selectedUnit = selection?.kind === 'unit' ? units.find((item) => item.id === selection.id) : undefined;
  const selectedPosition = selection?.kind === 'position' ? positions.find((item) => item.id === selection.id) : undefined;
  const selectedEmployee = selection?.kind === 'employee' ? employees.find((item) => item.id === selection.id) : undefined;
  const selectedBudget = selectedEmployee
    ? policies.find((item) => item.id === selectedEmployee.budgetPolicyId)
      ?? policies.find((item) => item.scope === 'employee' && item.scopeId === selectedEmployee.id)
    : undefined;

  const [unitTitle, setUnitTitle] = useState('');
  const [unitParent, setUnitParent] = useState('');
  const [unitStatus, setUnitStatus] = useState('active');
  const [unitBudgetMonthly, setUnitBudgetMonthly] = useState('');

  const [positionTitle, setPositionTitle] = useState('');
  const [positionTemplateKey, setPositionTemplateKey] = useState('');
  const [positionUnitId, setPositionUnitId] = useState('');
  const [positionStatus, setPositionStatus] = useState('active');
  const [positionResponsibilities, setPositionResponsibilities] = useState('');
  const [positionCapabilities, setPositionCapabilities] = useState<string[]>([]);

  const [employeeName, setEmployeeName] = useState('');
  const [employeeTitle, setEmployeeTitle] = useState('');
  const [employeePositionId, setEmployeePositionId] = useState('');
  const [employeeReportsTo, setEmployeeReportsTo] = useState('');
  const [employeeActor, setEmployeeActor] = useState('virtual');
  const [employeeStatus, setEmployeeStatus] = useState('active');
  const [employeeProvider, setEmployeeProvider] = useState('');
  const [employeeFallback, setEmployeeFallback] = useState('');
  const [employeeModel, setEmployeeModel] = useState('');
  const [employeeModelSelection, setEmployeeModelSelection] = useState<'fixed' | 'router'>('fixed');
  const [providerModels, setProviderModels] = useState<CopilotModelOption[]>(() => [...COPILOT_MODEL_FALLBACK]);
  const [providerModelsLoading, setProviderModelsLoading] = useState(false);
  const [providerModelsError, setProviderModelsError] = useState<string | null>(null);
  const providerModelsRequestIdRef = useRef(0);
  const [employeeConcurrency, setEmployeeConcurrency] = useState('');
  const [employeeDepth, setEmployeeDepth] = useState('');
  const [employeeKnowledgeOrg, setEmployeeKnowledgeOrg] = useState(false);
  const [employeeBoundaries, setEmployeeBoundaries] = useState('');
  const [employeePolicy, setEmployeePolicy] = useState('');
  const [employeeCapabilities, setEmployeeCapabilities] = useState<string[]>([]);
  const [employeeBlogIds, setEmployeeBlogIds] = useState('');
  const [employeeAuthority, setEmployeeAuthority] = useState<string[]>([]);
  const [employeeInstructions, setEmployeeInstructions] = useState('');
  const [budgetTitle, setBudgetTitle] = useState('Monthly budget');
  const [budgetMonthly, setBudgetMonthly] = useState('');
  const [budgetPerAssignment, setBudgetPerAssignment] = useState('');
  const [budgetPerExecution, setBudgetPerExecution] = useState('');
  const [budgetPaidFallback, setBudgetPaidFallback] = useState(false);
  const [budgetHighImpact, setBudgetHighImpact] = useState('');

  const [draftUnitTitle, setDraftUnitTitle] = useState('');
  const [draftUnitParent, setDraftUnitParent] = useState('');
  const [draftPositionTitle, setDraftPositionTitle] = useState('');
  const [draftPositionUnit, setDraftPositionUnit] = useState('');
  const [draftHireName, setDraftHireName] = useState('');
  const [draftHirePosition, setDraftHirePosition] = useState('');
  const [draftHireReportsTo, setDraftHireReportsTo] = useState('');
  const [draftTemplateKey, setDraftTemplateKey] = useState(roleTemplates[0]?.key ?? 'cto');
  const hireNameSuggestionRef = useRef<string | undefined>(undefined);
  const templateNameSuggestionRef = useRef<string | undefined>(undefined);
  const editNameSuggestionRef = useRef<string | undefined>(undefined);
  const [directoryQuery, setDirectoryQuery] = useState('');
  const [directoryUnit, setDirectoryUnit] = useState('');
  const [directoryPosition, setDirectoryPosition] = useState('');
  const [directoryActor, setDirectoryActor] = useState('');
  const [directoryStatus, setDirectoryStatus] = useState('');
  const [teamTitle, setTeamTitle] = useState('');
  const [teamTaskId, setTeamTaskId] = useState('');
  const [teamEmployeeId, setTeamEmployeeId] = useState('');
  const [teamResponsibility, setTeamResponsibility] = useState('implementer');
  const [templateKey, setTemplateKey] = useState('');
  const [templateTitle, setTemplateTitle] = useState('');
  const [templateUnit, setTemplateUnit] = useState('');
  const [templateProvider, setTemplateProvider] = useState('');
  const [templateResponsibilities, setTemplateResponsibilities] = useState('');
  const [templateCapabilities, setTemplateCapabilities] = useState<string[]>([]);
  const [createTab, setCreateTab] = usePersistedTab(
    'workforce.organization',
    'createTab',
    ['department', 'position', 'hire', 'template'] as const,
    'department',
  );
  const [detailMode, setDetailMode] = useState<'create' | 'edit'>('create');
  const [chartMenu, setChartMenu] = useState<{ card: GraphCard; x: number; y: number } | null>(null);

  useEffect(() => {
    void window.mmg.documents.get()
      .then((catalogue) => {
        const docs: DocOption[] = [];
        for (const category of catalogue.categories ?? []) {
          for (const entry of category.entries ?? []) {
            if (entry.kind === 'folder') continue;
            const relativePath = String(entry.relativePath ?? '');
            if (!relativePath || !/\.md$/i.test(relativePath)) continue;
            docs.push({
              id: relativePath,
              title: `${category.title}: ${entry.title ?? relativePath}`,
            });
          }
        }
        setDocuments(docs);
      })
      .catch(() => setDocuments([]));
  }, []);

  useEffect(() => {
    const requestId = ++providerModelsRequestIdRef.current;
    const effectiveProvider = employeeProvider || 'copilot';
    const cursor = isCopilotProvider(effectiveProvider);
    let seeded: CopilotModelOption[] = [];
    if (cursor) {
      setProviderModels((prev) => {
        seeded = prev.length > 0 ? prev : [...COPILOT_MODEL_FALLBACK];
        return seeded;
      });
    } else {
      setProviderModels([]);
    }
    setProviderModelsLoading(true);
    setProviderModelsError(null);
    const request = cursor
      ? window.mmg.workforce.command({ action: 'listCopilotModels' })
      : window.mmg.workforce.command({ action: 'listProviderModels', providerId: effectiveProvider });
    void request
      .then((result) => {
        if (requestId !== providerModelsRequestIdRef.current) return;
        const resolved = resolveEditorModels({
          providerId: effectiveProvider,
          result,
          previous: cursor ? seeded : undefined,
        });
        setProviderModels(resolved.models);
        setProviderModelsError(resolved.loadError);
      })
      .catch((err) => {
        if (requestId !== providerModelsRequestIdRef.current) return;
        const message = err instanceof Error ? err.message : 'Could not load models.';
        const resolved = resolveEditorModels({
          providerId: effectiveProvider,
          errorMessage: message,
          previous: cursor ? seeded : undefined,
        });
        setProviderModels(resolved.models);
        setProviderModelsError(resolved.loadError);
      })
      .finally(() => {
        if (requestId === providerModelsRequestIdRef.current) setProviderModelsLoading(false);
      });
  }, [employeeProvider]);

  const heldSignature = useRef('');
  const loadedEmployeeBudgetKey = useRef('');
  const loadedUnitBudgetKey = useRef('');
  const sentEmployeeBudgetKey = useRef('');
  const sentUnitBudgetKey = useRef('');
  const persistChain = useRef(Promise.resolve(true));
  const employeesRef = useRef(employees);
  employeesRef.current = employees;
  const unitsRef = useRef(units);
  unitsRef.current = units;
  const positionsRef = useRef(positions);
  positionsRef.current = positions;
  const policiesRef = useRef(policies);
  policiesRef.current = policies;

  type OrgDraft = {
    detailMode: 'edit' | 'create';
    selection: Selection;
    unitTitle: string;
    unitParent: string;
    unitStatus: string;
    unitBudgetMonthly: string;
    positionTitle: string;
    positionTemplateKey: string;
    positionUnitId: string;
    positionStatus: string;
    positionResponsibilities: string;
    positionCapabilities: string[];
    employeeName: string;
    employeeTitle: string;
    employeePositionId: string;
    employeeActor: string;
    employeeStatus: string;
    employeeReportsTo: string;
    employeeProvider: string;
    employeeFallback: string;
    employeeInstructions: string;
    employeeAuthority: string[];
    employeeKnowledgeOrg: boolean;
    employeeModel: string;
    employeeModelSelection: 'fixed' | 'router';
    employeeConcurrency: string;
    employeeDepth: string;
    employeeBoundaries: string;
    employeePolicy: string;
    employeeCapabilities: string[];
    employeeBlogIds: string;
    budgetTitle: string;
    budgetMonthly: string;
    budgetPerAssignment: string;
    budgetPerExecution: string;
    budgetPaidFallback: boolean;
    budgetHighImpact: string;
    budgetPolicyId?: string;
  };

  const draftRef = useRef<OrgDraft>({
    detailMode: 'edit',
    selection: null,
    unitTitle: '',
    unitParent: '',
    unitStatus: 'active',
    unitBudgetMonthly: '',
    positionTitle: '',
    positionTemplateKey: '',
    positionUnitId: '',
    positionStatus: 'active',
    positionResponsibilities: '',
    positionCapabilities: [],
    employeeName: '',
    employeeTitle: '',
    employeePositionId: '',
    employeeActor: 'virtual',
    employeeStatus: 'active',
    employeeReportsTo: '',
    employeeProvider: '',
    employeeFallback: '',
    employeeInstructions: '',
    employeeAuthority: [],
    employeeKnowledgeOrg: false,
    employeeModel: '',
    employeeModelSelection: 'fixed',
    employeeConcurrency: '',
    employeeDepth: '',
    employeeBoundaries: '',
    employeePolicy: '',
    employeeCapabilities: [],
    employeeBlogIds: '',
    budgetTitle: '',
    budgetMonthly: '',
    budgetPerAssignment: '',
    budgetPerExecution: '',
    budgetPaidFallback: false,
    budgetHighImpact: '',
  });
  draftRef.current = {
    detailMode,
    selection,
    unitTitle,
    unitParent,
    unitStatus,
    unitBudgetMonthly,
    positionTitle,
    positionTemplateKey,
    positionUnitId,
    positionStatus,
    positionResponsibilities,
    positionCapabilities,
    employeeName,
    employeeTitle,
    employeePositionId,
    employeeActor,
    employeeStatus,
    employeeReportsTo,
    employeeProvider,
    employeeFallback,
    employeeInstructions,
    employeeAuthority,
    employeeKnowledgeOrg,
    employeeModel,
    employeeModelSelection,
    employeeConcurrency,
    employeeDepth,
    employeeBoundaries,
    employeePolicy,
    employeeCapabilities,
    employeeBlogIds,
    budgetTitle,
    budgetMonthly,
    budgetPerAssignment,
    budgetPerExecution,
    budgetPaidFallback,
    budgetHighImpact,
    budgetPolicyId: selectedBudget?.id,
  };

  const persistDraft = async (draft: OrgDraft): Promise<boolean> => {
    if (draft.detailMode !== 'edit' || !draft.selection) return true;
    const liveEmployees = employeesRef.current;
    const livePolicies = policiesRef.current;

    if (draft.selection.kind === 'unit') {
      const unit = unitsRef.current.find((item) => item.id === draft.selection!.id);
      if (!unit || !draft.unitTitle.trim()) return true;
      const fieldsChanged = draft.unitTitle.trim() !== unit.title
        || (draft.unitParent || '') !== (unit.parentUnitId ?? '')
        || draft.unitStatus !== unit.status;
      const budget = draft.unitBudgetMonthly.trim();
      const budgetNumber = Number(budget);
      const budgetChanged = budget !== ''
        && Number.isFinite(budgetNumber)
        && budget !== loadedUnitBudgetKey.current
        && budget !== sentUnitBudgetKey.current;
      if (!fieldsChanged && !budgetChanged) return true;
      if (fieldsChanged) {
        const ok = await onCommand({
          action: 'updateUnit',
          unitId: unit.id,
          title: draft.unitTitle.trim(),
          status: draft.unitStatus,
          parentUnitId: draft.unitParent || null,
        });
        if (!ok) return false;
      }
      if (!budgetChanged) return true;
      sentUnitBudgetKey.current = budget;
      const ok = await onCommand({
        action: 'upsertBudgetPolicy',
        scope: 'unit',
        scopeId: unit.id,
        title: `${draft.unitTitle.trim()} budget`,
        monthlyLimit: budgetNumber,
      });
      if (!ok) {
        sentUnitBudgetKey.current = '';
        return false;
      }
      loadedUnitBudgetKey.current = budget;
      return true;
    }

    if (draft.selection.kind === 'position') {
      const position = positionsRef.current.find((item) => item.id === draft.selection!.id);
      if (!position || !draft.positionTitle.trim()) return true;
      const fieldsChanged = draft.positionTitle.trim() !== position.title
        || draft.positionUnitId !== position.unitId
        || draft.positionStatus !== position.status
        || (draft.positionTemplateKey || '') !== (position.templateKey ?? '')
        || linesToList(draft.positionResponsibilities).join('\n') !== (position.responsibilities ?? []).join('\n')
        || !sameList(draft.positionCapabilities, position.requiredCapabilities ?? []);
      if (!fieldsChanged) return true;
      return onCommand({
        action: 'updatePosition',
        positionId: position.id,
        title: draft.positionTitle.trim(),
        unitId: draft.positionUnitId,
        status: draft.positionStatus,
        responsibilities: linesToList(draft.positionResponsibilities),
        requiredCapabilities: draft.positionCapabilities,
        templateKey: draft.positionTemplateKey,
      });
    }

    const employee = liveEmployees.find((item) => item.id === draft.selection!.id);
    if (!employee) return true;
    const named = draft.employeeName.trim();
    const titled = draft.employeeTitle.trim();
    const fieldsChanged = named !== (employee.name ?? '')
      || titled !== employee.title
      || draft.employeePositionId !== employee.positionId
      || draft.employeeActor !== employee.actorKind
      || draft.employeeStatus !== employee.status
      || (draft.employeeReportsTo || '') !== (employee.reportsToEmployeeId ?? '')
      || (draft.employeeProvider || '') !== (employee.preferredProviderId ?? '')
      || (draft.employeeFallback || '') !== (employee.fallbackProviderId ?? '')
      || draft.employeeInstructions.trim() !== (employee.instructionsDocumentId ?? '')
      || !sameList(draft.employeeAuthority, employee.standingAuthority ?? [])
      || draft.employeeKnowledgeOrg !== (employee.knowledgeScope?.organization === true)
      || draft.employeeModel.trim() !== (employee.preferredModelId ?? '')
      || draft.employeeModelSelection !== (employee.modelSelection === 'router' ? 'router' : 'fixed')
      || !sameList(draft.employeeCapabilities, employee.allowedCapabilities ?? [])
      || linesToList(draft.employeeBlogIds).join('\n') !== (employee.allowedBlogIds ?? []).join('\n')
      || (draft.employeeConcurrency.trim() !== '' && Number.isInteger(Number(draft.employeeConcurrency)) && Number(draft.employeeConcurrency) !== employee.concurrencyLimit)
      || (draft.employeeConcurrency.trim() === '' && employee.concurrencyLimit != null)
      || (draft.employeeDepth.trim() !== '' && Number.isInteger(Number(draft.employeeDepth)) && Number(draft.employeeDepth) !== employee.maxDelegationDepth)
      || (draft.employeeDepth.trim() === '' && employee.maxDelegationDepth != null)
      || linesToList(draft.employeeBoundaries).join('\n') !== (employee.operationalBoundaries ?? []).join('\n')
      || draft.employeePolicy.trim() !== (employee.executionPolicyId ?? '');
    const nextBudgetKey = budgetKey({
      title: draft.budgetTitle,
      monthly: draft.budgetMonthly,
      perAssignment: draft.budgetPerAssignment,
      perExecution: draft.budgetPerExecution,
      paid: draft.budgetPaidFallback,
      high: draft.budgetHighImpact,
    });
    const budgetChanged = nextBudgetKey !== loadedEmployeeBudgetKey.current
      && nextBudgetKey !== sentEmployeeBudgetKey.current;
    if (!fieldsChanged && !budgetChanged) return true;
    if (fieldsChanged) {
      const ok = await onCommand({
        action: 'updateEmployee',
        employeeId: employee.id,
        name: named,
        title: titled,
        positionId: draft.employeePositionId,
        actorKind: draft.employeeActor,
        status: draft.employeeStatus,
        reportsToEmployeeId: draft.employeeReportsTo || null,
        preferredProviderId: draft.employeeProvider || null,
        fallbackProviderId: draft.employeeFallback || null,
        instructionsDocumentId: draft.employeeInstructions.trim() || null,
        standingAuthority: draft.employeeAuthority,
        knowledgeScope: {
          ...(employee.knowledgeScope ?? {}),
          organization: draft.employeeKnowledgeOrg,
        },
        preferredModelId: draft.employeeModel.trim() || null,
        modelSelection: draft.employeeModelSelection,
        allowedCapabilities: draft.employeeCapabilities,
        allowedBlogIds: linesToList(draft.employeeBlogIds),
        ...(draft.employeeConcurrency.trim() === ''
          ? { concurrencyLimit: null }
          : Number.isInteger(Number(draft.employeeConcurrency))
            ? { concurrencyLimit: Number(draft.employeeConcurrency) }
            : {}),
        ...(draft.employeeDepth.trim() === ''
          ? { maxDelegationDepth: null }
          : Number.isInteger(Number(draft.employeeDepth))
            ? { maxDelegationDepth: Number(draft.employeeDepth) }
            : {}),
        operationalBoundaries: linesToList(draft.employeeBoundaries),
        executionPolicyId: draft.employeePolicy.trim() || null,
      });
      if (!ok) return false;
    }
    if (!budgetChanged) return true;
    const monthly = draft.budgetMonthly.trim();
    const perAssignment = draft.budgetPerAssignment.trim();
    const perExecution = draft.budgetPerExecution.trim();
    if (![monthly, perAssignment, perExecution].every((value) => !value || Number.isFinite(Number(value)))) return true;
    sentEmployeeBudgetKey.current = nextBudgetKey;
    const policyId = draft.budgetPolicyId
      ?? livePolicies.find((item) => item.scope === 'employee' && item.scopeId === employee.id)?.id;
    const ok = await onCommand({
      action: 'upsertBudgetPolicy',
      ...(policyId ? { policyId } : {}),
      scope: 'employee',
      scopeId: employee.id,
      title: draft.budgetTitle.trim() || `${titled || employee.title} budget`,
      monthlyLimit: monthly ? Number(monthly) : undefined,
      perAssignmentLimit: perAssignment ? Number(perAssignment) : undefined,
      perExecutionLimit: perExecution ? Number(perExecution) : undefined,
      allowPaidFallback: draft.budgetPaidFallback,
      allowedHighImpact: draft.budgetHighImpact.split(',').map((item) => item.trim()).filter(Boolean),
    });
    if (!ok) {
      sentEmployeeBudgetKey.current = '';
      return false;
    }
    loadedEmployeeBudgetKey.current = nextBudgetKey;
    return true;
  };

  const flushPersist = (draft: OrgDraft = draftRef.current) => {
    // Freeze this draft: selection changes must not rewrite the values we save.
    const frozen = {
      ...draft,
      positionCapabilities: [...draft.positionCapabilities],
      employeeCapabilities: [...draft.employeeCapabilities],
      employeeAuthority: [...draft.employeeAuthority],
    };
    const next = persistChain.current.then(() => persistDraft(frozen));
    persistChain.current = next.then(() => true, () => true);
    return next;
  };

  const loadUnit = async (unit: Unit) => {
    if (selection?.kind === 'unit' && selection.id === unit.id) {
      setDetailMode('edit');
      return;
    }
    await flushPersist();
    heldSignature.current = '';
    setDetailMode('edit');
    setSelection({ kind: 'unit', id: unit.id });
    setUnitTitle(unit.title);
    setUnitParent(unit.parentUnitId ?? '');
    setUnitStatus(unit.status);
    const budget = policies.find((item) => item.scope === 'unit' && item.scopeId === unit.id);
    const monthly = budget?.monthlyLimit != null ? String(budget.monthlyLimit) : '';
    setUnitBudgetMonthly(monthly);
    loadedUnitBudgetKey.current = monthly;
    sentUnitBudgetKey.current = '';
  };

  const loadPosition = async (position: Position) => {
    if (selection?.kind === 'position' && selection.id === position.id) {
      setDetailMode('edit');
      return;
    }
    await flushPersist();
    heldSignature.current = '';
    setDetailMode('edit');
    setSelection({ kind: 'position', id: position.id });
    setPositionTitle(position.title);
    setPositionTemplateKey(position.templateKey ?? '');
    setPositionUnitId(position.unitId);
    setPositionStatus(position.status);
    setPositionResponsibilities((position.responsibilities ?? []).join('\n'));
    setPositionCapabilities([...(position.requiredCapabilities ?? [])]);
  };

  const loadEmployee = async (employee: Employee) => {
    if (selection?.kind === 'employee' && selection.id === employee.id) {
      setDetailMode('edit');
      return;
    }
    await flushPersist();
    heldSignature.current = '';
    setDetailMode('edit');
    setSelection({ kind: 'employee', id: employee.id });
    const position = positions.find((item) => item.id === employee.positionId);
    editNameSuggestionRef.current = suggestedRoleCodename({
      templateKey: position?.templateKey,
      title: employee.title || position?.title,
    });
    setEmployeeName(employee.name ?? '');
    setEmployeeTitle(employee.title);
    setEmployeePositionId(employee.positionId);
    setEmployeeReportsTo(employee.reportsToEmployeeId ?? '');
    setEmployeeActor(employee.actorKind);
    setEmployeeStatus(employee.status);
    setEmployeeProvider(employee.preferredProviderId ?? '');
    setEmployeeFallback(employee.fallbackProviderId ?? '');
    setEmployeeModel(employee.preferredModelId ?? '');
    setEmployeeModelSelection(employee.modelSelection === 'router' ? 'router' : 'fixed');
    setEmployeeConcurrency(employee.concurrencyLimit != null ? sanitizeWholeNumber(String(employee.concurrencyLimit)) : '');
    setEmployeeDepth(employee.maxDelegationDepth != null ? sanitizeWholeNumber(String(employee.maxDelegationDepth)) : '');
    setEmployeeKnowledgeOrg(employee.knowledgeScope?.organization === true);
    setEmployeeBoundaries((employee.operationalBoundaries ?? []).join('\n'));
    setEmployeePolicy(employee.executionPolicyId ?? '');
    setEmployeeCapabilities([...(employee.allowedCapabilities ?? [])]);
    setEmployeeBlogIds((employee.allowedBlogIds ?? []).join('\n'));
    setEmployeeAuthority([...(employee.standingAuthority ?? [])]);
    setEmployeeInstructions(employee.instructionsDocumentId ?? '');
    const budget = policies.find((item) => item.id === employee.budgetPolicyId)
      ?? policies.find((item) => item.scope === 'employee' && item.scopeId === employee.id);
    const title = budget?.title ?? `${employee.title} budget`;
    const monthly = budget?.monthlyLimit != null ? String(budget.monthlyLimit) : '';
    const perAssignment = budget?.perAssignmentLimit != null ? String(budget.perAssignmentLimit) : '';
    const perExecution = budget?.perExecutionLimit != null ? String(budget.perExecutionLimit) : '';
    const paid = budget?.allowPaidFallback === true;
    const high = (budget?.allowedHighImpact ?? []).join(', ');
    setBudgetTitle(title);
    setBudgetMonthly(monthly);
    setBudgetPerAssignment(perAssignment);
    setBudgetPerExecution(perExecution);
    setBudgetPaidFallback(paid);
    setBudgetHighImpact(high);
    loadedEmployeeBudgetKey.current = budgetKey({ title, monthly, perAssignment, perExecution, paid, high });
    sentEmployeeBudgetKey.current = '';
  };

  const editSignature = [
    detailMode,
    selection?.kind ?? '',
    selection?.id ?? '',
    unitTitle,
    unitParent,
    unitStatus,
    unitBudgetMonthly,
    positionTitle,
    positionTemplateKey,
    positionUnitId,
    positionStatus,
    positionResponsibilities,
    positionCapabilities.join('|'),
    employeeName,
    employeeTitle,
    employeePositionId,
    employeeActor,
    employeeStatus,
    employeeReportsTo,
    employeeProvider,
    employeeFallback,
    employeeInstructions,
    employeeAuthority.join('|'),
    employeeKnowledgeOrg ? '1' : '0',
    employeeModel,
    employeeConcurrency,
    employeeDepth,
    employeeBoundaries,
    employeePolicy,
    employeeCapabilities.join('|'),
    budgetTitle,
    budgetMonthly,
    budgetPerAssignment,
    budgetPerExecution,
    budgetPaidFallback ? '1' : '0',
    budgetHighImpact,
  ].join('\u0001');

  useEffect(() => {
    if (detailMode !== 'edit') return;
    if (heldSignature.current === editSignature) return;
    const signature = editSignature;
    const draft = {
      ...draftRef.current,
      positionCapabilities: [...draftRef.current.positionCapabilities],
      employeeCapabilities: [...draftRef.current.employeeCapabilities],
      employeeAuthority: [...draftRef.current.employeeAuthority],
    };
    const timer = window.setTimeout(() => {
      void flushPersist(draft).then((ok) => {
        if (ok) heldSignature.current = signature;
      });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [detailMode, editSignature]);

  useEffect(() => () => {
    void flushPersist(draftRef.current);
  }, []);

  const isOpen = (id: string, fallback = true) => expanded[id] ?? fallback;

  const childrenOf = (parentId?: string) => chartUnits
    .filter((unit) => (unit.parentUnitId ?? '') === (parentId ?? ''))
    .slice()
    .sort(compareUnits);
  const holdersOf = (positionId: string) => chartEmployees.filter((employee) => employee.positionId === positionId);
  const reportsToRoots = useMemo(() => {
    const ids = new Set(activeEmployees.map((item) => item.id));
    return chartEmployees.filter((employee) => !employee.reportsToEmployeeId || !ids.has(employee.reportsToEmployeeId));
  }, [activeEmployees, chartEmployees]);
  const reportsChildren = (supervisorId: string) => chartEmployees.filter((employee) => employee.reportsToEmployeeId === supervisorId);

  const dropEmployeeOn = (supervisorId: string | null) => {
    if (!dragEmployeeId || dragEmployeeId === supervisorId) return;
    const employee = employees.find((item) => item.id === dragEmployeeId);
    if (!employee) return;
    const supervisor = supervisorId ? employees.find((item) => item.id === supervisorId) : undefined;
    void onCommand({
      action: 'updateEmployee',
      employeeId: employee.id,
      reportsToEmployeeId: supervisorId ?? null,
    });
    setDragEmployeeId('');
  };

  const dropPositionOn = (unitId: string) => {
    if (!dragPositionId) return;
    const position = positions.find((item) => item.id === dragPositionId);
    if (!position || position.unitId === unitId) {
      setDragPositionId('');
      return;
    }
    void onCommand({
      action: 'updatePosition',
      positionId: position.id,
      unitId,
      title: position.title,
      status: position.status,
      responsibilities: position.responsibilities ?? [],
      requiredCapabilities: position.requiredCapabilities ?? [],
    });
    setDragPositionId('');
  };

  const dropEmployeeOnPosition = (positionId: string) => {
    if (!dragEmployeeId) return;
    const employee = employees.find((item) => item.id === dragEmployeeId);
    const position = positions.find((item) => item.id === positionId);
    if (!employee || !position || employee.positionId === position.id) {
      setDragEmployeeId('');
      return;
    }
    void onCommand({
      action: 'updateEmployee',
      employeeId: employee.id,
      positionId: position.id,
    });
    setDragEmployeeId('');
  };

  const dropUnitOn = (parentId: string | null) => {
    if (!dragUnitId || dragUnitId === parentId) return;
    void onCommand({
      action: 'updateUnit',
      unitId: dragUnitId,
      parentUnitId: parentId ?? null,
    });
    setDragUnitId('');
  };

  const graphCards = useMemo((): GraphCard[] => {
    const cards: GraphCard[] = [];
    const selectedKey = selection?.kind === 'unit'
      ? `unit:${selection.id}`
      : selection?.kind === 'position'
        ? `pos:${selection.id}`
        : selection?.kind === 'employee'
          ? (chartMode === 'reporting' ? `rep:${selection.id}` : `emp:${selection.id}`)
          : '';
    if (chartMode === 'structure') {
      const walk = (unit: Unit, parentKey: string | null) => {
        const key = `unit:${unit.id}`;
        const positionsHere = chartPositions
          .filter((position) => position.unitId === unit.id)
          .slice()
          .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
        const nested = childrenOf(unit.id);
        const open = isOpen(key);
        cards.push({
          key,
          kind: 'unit',
          title: unit.title,
          meta: unit.status === 'inactive' ? 'Inactive' : nested.length ? `${nested.length} sub-department${nested.length === 1 ? '' : 's'}` : '',
          parentKey,
          hasChildren: positionsHere.length + nested.length > 0,
          open,
          selected: selectedKey === key,
          draggable: true,
        });
        if (!open) return;
        for (const position of positionsHere) {
          const positionKey = `pos:${position.id}`;
          const holders = holdersOf(position.id);
          const positionOpen = isOpen(positionKey);
          cards.push({
            key: positionKey,
            kind: 'position',
            title: position.title,
            meta: position.status === 'inactive' ? 'Inactive' : holders.length ? `${holders.length} seated` : 'Vacant',
            parentKey: key,
            hasChildren: holders.length > 0,
            open: positionOpen,
            selected: selectedKey === positionKey,
            draggable: true,
          });
          if (!positionOpen) continue;
          for (const employee of holders) {
            const row = presence.find((item) => item.employeeId === employee.id);
            const budget = policies.find((item) => item.id === employee.budgetPolicyId)
              ?? policies.find((item) => item.scope === 'employee' && item.scopeId === employee.id);
            const remaining = budget?.monthlyLimit != null ? Math.max(0, budget.monthlyLimit - (budget.spent ?? 0) - (budget.reserved ?? 0)) : null;
            const drafting = detailMode === 'edit' && selection?.kind === 'employee' && selection.id === employee.id;
            cards.push({
              key: `emp:${employee.id}`,
              kind: 'employee',
              title: drafting
                ? employeeLabel({ name: employeeName, title: employeeTitle }, position.title)
                : employeeLabel(employee, position.title),
              meta: '',
              detail: personStatusLine(employee.actorKind, row?.presence, drafting ? employeeStatus : employee.status),
              facts: [
                providerModelLine(employee),
                remaining != null ? `budget ${remaining}` : '',
              ].filter((line) => line && line !== 'No provider').join(' · '),
              parentKey: positionKey,
              hasChildren: false,
              open: false,
              selected: selection?.kind === 'employee' && selection.id === employee.id,
              draggable: true,
            });
          }
        }
        for (const child of nested) walk(child, key);
      };
      for (const unit of childrenOf(undefined)) walk(unit, null);
      return cards;
    }
    const walkReport = (employee: Employee, parentKey: string | null, seen: Set<string>) => {
      if (seen.has(employee.id)) return;
      const next = new Set(seen);
      next.add(employee.id);
      const key = `rep:${employee.id}`;
      const kids = reportsChildren(employee.id).filter((child) => !next.has(child.id));
      const open = isOpen(key, parentKey === null);
      const position = positions.find((item) => item.id === employee.positionId);
      const row = presence.find((item) => item.employeeId === employee.id);
      const budget = policies.find((item) => item.id === employee.budgetPolicyId)
        ?? policies.find((item) => item.scope === 'employee' && item.scopeId === employee.id);
      const remaining = budget?.monthlyLimit != null ? Math.max(0, budget.monthlyLimit - (budget.spent ?? 0) - (budget.reserved ?? 0)) : null;
      const drafting = detailMode === 'edit' && selection?.kind === 'employee' && selection.id === employee.id;
      cards.push({
        key,
        kind: 'employee',
        title: drafting
          ? employeeLabel({ name: employeeName, title: employeeTitle }, position?.title)
          : employeeLabel(employee, position?.title),
        meta: '',
        detail: personStatusLine(employee.actorKind, row?.presence, drafting ? employeeStatus : employee.status),
        facts: [
          providerModelLine(employee),
          remaining != null ? `budget ${remaining}` : '',
        ].filter((line) => line && line !== 'No provider').join(' · '),
        parentKey,
        hasChildren: kids.length > 0,
        open,
        selected: selectedKey === key,
        draggable: true,
      });
      if (!open) return;
      for (const child of kids) walkReport(child, key, next);
    };
    for (const employee of reportsToRoots) walkReport(employee, null, new Set());
    return cards;
  }, [chartEmployees, chartMode, chartPositions, chartUnits, detailMode, employeeName, employeeStatus, employeeTitle, expanded, policies, positions, presence, reportsToRoots, selection]);

  const directoryTree = useMemo(() => {
    const query = directoryQuery.trim().toLowerCase();
    // Respect Show closed the same way the Departments/Reporting charts do.
    const dirUnits = chartUnits;
    const dirPositions = chartPositions;
    const dirEmployees = chartEmployees;
    const unitTitle = (id: string) => dirUnits.find((unit) => unit.id === id)?.title
      ?? units.find((unit) => unit.id === id)?.title
      ?? '';
    const withinUnit = (unitId: string) => {
      if (!directoryUnit) return true;
      let current: string | undefined = unitId;
      const seen = new Set<string>();
      while (current && !seen.has(current)) {
        if (current === directoryUnit) return true;
        seen.add(current);
        current = units.find((unit) => unit.id === current)?.parentUnitId;
      }
      return false;
    };
    const personHit = (employee: Employee) => {
      if (!withinUnit(employee.unitId)) return false;
      if (directoryPosition && employee.positionId !== directoryPosition) return false;
      if (directoryActor && employee.actorKind !== directoryActor) return false;
      if (directoryStatus === 'vacant') return false;
      if (directoryStatus && employee.status !== directoryStatus) return false;
      const role = dirPositions.find((position) => position.id === employee.positionId)?.title ?? employee.title;
      return `${employee.name ?? ''} ${employee.title} ${role} ${unitTitle(employee.unitId)}`.toLowerCase().includes(query);
    };
    const showRole = (position: Position, holders: Employee[]) => {
      if (holders.length) return true;
      if (!withinUnit(position.unitId)) return false;
      if (directoryPosition && position.id !== directoryPosition) return false;
      if (directoryActor) return false;
      if (directoryStatus && directoryStatus !== 'vacant') return false;
      const seated = dirEmployees.some((employee) => employee.positionId === position.id && employee.status !== 'disabled');
      if (directoryStatus === 'vacant' && seated) return false;
      return `${position.title} ${unitTitle(position.unitId)}`.toLowerCase().includes(query);
    };
    const build = (unit: Unit): DirectoryBranch | null => {
      const children = dirUnits
        .filter((item) => item.parentUnitId === unit.id)
        .slice()
        .sort(compareUnits)
        .map((item) => build(item))
        .filter((item): item is NonNullable<typeof item> => item !== null);
      const roles = dirPositions
        .filter((position) => position.unitId === unit.id)
        .slice()
        .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))
        .map((position) => ({
          position,
          holders: dirEmployees
            .filter((employee) => employee.positionId === position.id && personHit(employee))
            .sort((a, b) => personLabel(a).localeCompare(personLabel(b))),
        }))
        .filter((role) => showRole(role.position, role.holders));
      const orphans = dirEmployees.filter((employee) => employee.unitId === unit.id && personHit(employee) && !dirPositions.some((position) => position.id === employee.positionId));
      if (!roles.length && !orphans.length && !children.length) return null;
      return { unit, roles, orphans, children };
    };
    return dirUnits
      .filter((unit) => !unit.parentUnitId || !dirUnits.some((parent) => parent.id === unit.parentUnitId))
      .slice()
      .sort(compareUnits)
      .map((unit) => build(unit))
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [chartEmployees, chartPositions, chartUnits, directoryActor, directoryPosition, directoryQuery, directoryStatus, directoryUnit, units]);

  const selectCard = (card: GraphCard) => {
    if (card.kind === 'unit') {
      const unit = units.find((item) => `unit:${item.id}` === card.key);
      if (unit) loadUnit(unit);
      return;
    }
    if (card.kind === 'position') {
      const position = positions.find((item) => `pos:${item.id}` === card.key);
      if (position) loadPosition(position);
      return;
    }
    const id = card.key.replace(/^(emp|rep):/, '');
    const employee = employees.find((item) => item.id === id);
    if (employee) loadEmployee(employee);
  };

  const showCreate = async (tab: 'department' | 'position' | 'hire' | 'template') => {
    await flushPersist();
    heldSignature.current = '';
    setCreateTab(tab);
    setDetailMode('create');
    setChartMenu(null);
  };

  useEffect(() => {
    if (createTab !== 'hire' || detailMode !== 'create') return;
    const position = positions.find((item) => item.id === draftHirePosition);
    const suggestion = suggestedRoleCodename({
      templateKey: position?.templateKey,
      title: position?.title,
    });
    const previous = hireNameSuggestionRef.current;
    hireNameSuggestionRef.current = suggestion;
    setDraftHireName((current) => nextSuggestedHireName(current, suggestion, previous));
  }, [createTab, detailMode, draftHirePosition, positions]);

  useEffect(() => {
    if (createTab !== 'template' || detailMode !== 'create') return;
    const template = roleTemplates.find((item) => item.key === draftTemplateKey);
    const suggestion = suggestedRoleCodename({
      templateKey: draftTemplateKey,
      title: template?.title,
    });
    const previous = templateNameSuggestionRef.current;
    templateNameSuggestionRef.current = suggestion;
    setDraftHireName((current) => nextSuggestedHireName(current, suggestion, previous));
  }, [createTab, detailMode, draftTemplateKey, roleTemplates]);

  useEffect(() => {
    if (detailMode !== 'edit' || selection?.kind !== 'employee') return;
    const position = positions.find((item) => item.id === employeePositionId);
    const suggestion = suggestedRoleCodename({
      templateKey: position?.templateKey,
      title: employeeTitle || position?.title,
    });
    const previous = editNameSuggestionRef.current;
    editNameSuggestionRef.current = suggestion;
    setEmployeeName((current) => nextSuggestedHireName(current, suggestion, previous));
  }, [detailMode, selection?.kind, employeePositionId, positions]);

  const hireNameSuggestion = useMemo(() => {
    const position = positions.find((item) => item.id === draftHirePosition);
    return suggestedRoleCodename({ templateKey: position?.templateKey, title: position?.title });
  }, [draftHirePosition, positions]);

  const templateNameSuggestion = useMemo(() => {
    const template = roleTemplates.find((item) => item.key === draftTemplateKey);
    return suggestedRoleCodename({ templateKey: draftTemplateKey, title: template?.title });
  }, [draftTemplateKey, roleTemplates]);

  const editNameSuggestion = useMemo(() => {
    const position = positions.find((item) => item.id === employeePositionId);
    return suggestedRoleCodename({
      templateKey: position?.templateKey,
      title: employeeTitle || position?.title,
    });
  }, [employeePositionId, employeeTitle, positions]);

  const entityId = (card: GraphCard) => card.key.replace(/^(unit|pos|emp|rep):/, '');

  /**
   * Clear the editor without writing the open draft. Soft-delete / permanent-remove
   * already mutated the record; flushing the form would revive status=active.
   */
  const leaveIfEditing = (kind: NonNullable<Selection>['kind'], id: string, options?: { skipPersist?: boolean }) => {
    if (selection?.kind !== kind || selection.id !== id) return;
    const finish = () => {
      heldSignature.current = '';
      setSelection(null);
      setDetailMode('create');
    };
    if (options?.skipPersist) {
      finish();
      return;
    }
    void flushPersist().then(finish);
  };

  const openChartMenu = (card: GraphCard, x: number, y: number) => {
    const width = 228;
    // Employee menu includes Deactivate + Remove permanently — keep it on-screen.
    const height = card.kind === 'unit' ? 340 : card.kind === 'employee' ? 320 : 240;
    setChartMenu({
      card,
      x: Math.max(8, Math.min(x, window.innerWidth - width - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - height - 8)),
    });
  };

  const cloneCard = (card: GraphCard) => {
    setChartMenu(null);
    const id = entityId(card);
    if (card.kind === 'unit') {
      const unit = units.find((item) => item.id === id);
      if (!unit) return;
      void onCommand({
        action: 'createUnit',
        title: `${unit.title} copy`,
        ...(unit.parentUnitId ? { parentUnitId: unit.parentUnitId } : {}),
      });
      return;
    }
    if (card.kind === 'position') {
      const position = positions.find((item) => item.id === id);
      if (!position) return;
      void onCommand({
        action: 'createPosition',
        title: `${position.title} copy`,
        unitId: position.unitId,
        responsibilities: position.responsibilities ?? [],
        requiredCapabilities: position.requiredCapabilities ?? [],
        ...(position.templateKey ? { templateKey: position.templateKey } : {}),
      });
      return;
    }
    const employee = employees.find((item) => item.id === id);
    if (!employee) return;
    void onCommand({
      action: 'createEmployee',
      name: `${employee.name?.trim() || 'New hire'} copy`,
      title: employee.title.trim() ? `${employee.title.trim()} copy` : '',
      positionId: employee.positionId,
      actorKind: employee.actorKind,
      ...(employee.reportsToEmployeeId ? { reportsToEmployeeId: employee.reportsToEmployeeId } : {}),
      ...(employee.preferredProviderId ? { preferredProviderId: employee.preferredProviderId } : {}),
      ...(employee.fallbackProviderId ? { fallbackProviderId: employee.fallbackProviderId } : {}),
      ...(employee.preferredModelId ? { preferredModelId: employee.preferredModelId } : {}),
      ...(employee.modelSelection === 'router' ? { modelSelection: 'router' } : {}),
      ...(employee.instructionsDocumentId ? { instructionsDocumentId: employee.instructionsDocumentId } : {}),
      ...(employee.knowledgeScope ? { knowledgeScope: employee.knowledgeScope } : {}),
      allowedCapabilities: employee.allowedCapabilities ?? [],
      standingAuthority: employee.standingAuthority ?? [],
    });
  };

  const deleteCard = (card: GraphCard) => {
    setChartMenu(null);
    const id = entityId(card);
    if (card.kind === 'unit') {
      const unit = units.find((item) => item.id === id);
      if (!unit) return;
      const nested = units.some((item) => item.parentUnitId === unit.id && item.status !== 'inactive')
        || positions.some((item) => item.unitId === unit.id && item.status !== 'inactive');
      const extra = nested ? ' Positions and sub-departments stay in the library and leave the chart with it.' : '';
      if (!window.confirm(`Delete department “${unit.title}”?${extra}`)) return;
      void onCommand({ action: 'updateUnit', unitId: unit.id, status: 'inactive' }).then((ok) => {
        if (ok) leaveIfEditing('unit', unit.id, { skipPersist: true });
      });
      return;
    }
    if (card.kind === 'position') {
      const position = positions.find((item) => item.id === id);
      if (!position) return;
      const seated = employees.some((item) => item.positionId === position.id && item.status !== 'disabled');
      const extra = seated ? ' People seated in it stay in the library.' : '';
      if (!window.confirm(`Delete position “${position.title}”?${extra}`)) return;
      void onCommand({ action: 'updatePosition', positionId: position.id, status: 'inactive' }).then((ok) => {
        if (ok) leaveIfEditing('position', position.id, { skipPersist: true });
      });
      return;
    }
    const employee = employees.find((item) => item.id === id);
    if (!employee) return;
    if (!window.confirm(`Deactivate “${personLabel(employee)}”? They stay in the library. Show closed brings them back onto the chart.`)) return;
    void onCommand({ action: 'updateEmployee', employeeId: employee.id, status: 'disabled' }).then((ok) => {
      if (ok) leaveIfEditing('employee', employee.id, { skipPersist: true });
    });
  };

  const deleteEmployeePermanently = (employee: Employee) => {
    setChartMenu(null);
    if (!window.confirm(
      `Delete “${personLabel(employee)}” permanently? They leave the library. Show closed will not restore them.`,
    )) return;
    void onCommand({ action: 'removeEmployee', employeeId: employee.id }).then((ok) => {
      if (ok) leaveIfEditing('employee', employee.id, { skipPersist: true });
    });
  };

  const chartMenuItems = (card: GraphCard): Array<{ label: string; danger?: boolean; run: () => void }> => {
    const id = entityId(card);
    if (card.kind === 'unit') {
      const unit = units.find((item) => item.id === id);
      const siblings = unit
        ? units
          .filter((item) => item.status !== 'inactive' && (item.parentUnitId ?? '') === (unit.parentUnitId ?? ''))
          .slice()
          .sort(compareUnits)
        : [];
      const index = siblings.findIndex((item) => item.id === id);
      const topLevel = !unit?.parentUnitId;
      return [
        { label: 'Edit', run: () => { setChartMenu(null); if (unit) loadUnit(unit); } },
        {
          label: topLevel ? 'Move left' : 'Move earlier',
          run: () => {
            setChartMenu(null);
            if (index <= 0) return;
            void onCommand({ action: 'reorderUnit', unitId: id, direction: 'earlier' });
          },
        },
        {
          label: topLevel ? 'Move right' : 'Move later',
          run: () => {
            setChartMenu(null);
            if (index < 0 || index >= siblings.length - 1) return;
            void onCommand({ action: 'reorderUnit', unitId: id, direction: 'later' });
          },
        },
        {
          label: 'Sort siblings A–Z',
          run: () => {
            setChartMenu(null);
            void onCommand({ action: 'sortUnitSiblings', unitId: id });
          },
        },
        { label: 'Add sub-department', run: () => { setDraftUnitParent(id); showCreate('department'); } },
        { label: 'Add position', run: () => { setDraftPositionUnit(id); showCreate('position'); } },
        { label: 'Clone', run: () => cloneCard(card) },
        { label: 'Delete', danger: true, run: () => deleteCard(card) },
      ];
    }
    if (card.kind === 'position') {
      const position = positions.find((item) => item.id === id);
      return [
        { label: 'Edit', run: () => { setChartMenu(null); if (position) loadPosition(position); } },
        { label: 'Hire into this position', run: () => { setDraftHirePosition(id); showCreate('hire'); } },
        { label: 'Clone', run: () => cloneCard(card) },
        { label: 'Delete', danger: true, run: () => deleteCard(card) },
      ];
    }
    const employee = employees.find((item) => item.id === id);
    const paused = employee?.status === 'paused';
    return [
      { label: 'Edit', run: () => { setChartMenu(null); if (employee) loadEmployee(employee); } },
      { label: 'Open in Workspace', run: () => { setChartMenu(null); if (employee) onOpenWorkspace(employee.id); } },
      { label: 'Clone', run: () => cloneCard(card) },
      {
        label: paused ? 'Resume' : 'Pause',
        run: () => {
          setChartMenu(null);
          if (!employee) return;
          const next = paused ? 'active' : 'paused';
          void onCommand({ action: 'setStatus', employeeId: employee.id, status: next }).then((ok) => {
            if (!ok) return;
            // Keep the open editor in sync so autosave does not overwrite the new status.
            if (selection?.kind === 'employee' && selection.id === employee.id) {
              setEmployeeStatus(next);
            }
          });
        },
      },
      { label: 'Deactivate', danger: true, run: () => deleteCard(card) },
      {
        label: 'Delete',
        danger: true,
        run: () => {
          if (!employee) return;
          deleteEmployeePermanently(employee);
        },
      },
    ];
  };

  useEffect(() => {
    if (!chartMenu) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setChartMenu(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chartMenu]);

  const renderDirectoryBranch = (node: DirectoryBranch, depth = 0): ReactNode => (
    <section key={node.unit.id} className="workforce-department" style={depth ? { marginLeft: 12 } : undefined}>
      <button
        type="button"
        className={`workforce-kind is-unit workforce-directory-unit${selectedUnit?.id === node.unit.id ? ' is-selected' : ''}`}
        onClick={() => loadUnit(node.unit)}
      >
        <Building2 aria-hidden="true" />
        {node.unit.title}
      </button>
      {node.roles.length === 0 && node.orphans.length === 0 && node.children.length === 0 ? <p className="page-sub">No positions in this department.</p> : null}
      {node.roles.map(({ position, holders }) => (
        <div key={position.id} className="workforce-role">
          <button type="button" className={`workforce-kind is-position workforce-role-title workforce-directory-role${selectedPosition?.id === position.id ? ' is-selected' : ''}`} onClick={() => loadPosition(position)}>
            <Briefcase aria-hidden="true" />
            {position.title}
          </button>
          {holders.length === 0 ? <p className="page-sub workforce-role-vacant">Vacant</p> : null}
          {holders.map((employee) => {
            const row = presence.find((item) => item.employeeId === employee.id);
            const boss = employee.reportsToEmployeeId ? employees.find((item) => item.id === employee.reportsToEmployeeId) : undefined;
            const current = selectedEmployee?.id === employee.id;
            return (
              <button
                key={employee.id}
                type="button"
                className={`workforce-person workforce-kind is-employee${current ? ' is-selected' : ''}`}
                title={`${personLabel(employee)}. ${personStatusLine(employee.actorKind, row?.presence, employee.status, row?.phaseLabel)}.${boss ? ` Reports to ${personLabel(boss)}.` : ''}`}
                onClick={() => loadEmployee(employee)}
              >
                <UserRound aria-hidden="true" />
                <span className="workforce-person-copy">
                  <span>{personLabel(employee)}</span>
                  <small>{providerModelLine(employee)}</small>
                </span>
                <small>{presenceWord(row?.presence, row?.phaseLabel)}</small>
              </button>
            );
          })}
        </div>
      ))}
      {node.orphans.map((employee) => {
        const row = presence.find((item) => item.employeeId === employee.id);
        const current = selectedEmployee?.id === employee.id;
        return (
          <button
            key={employee.id}
            type="button"
            className={`workforce-person workforce-kind is-employee${current ? ' is-selected' : ''}`}
            onClick={() => loadEmployee(employee)}
          >
            <UserRound aria-hidden="true" />
            <span className="workforce-person-copy">
              <span>{personLabel(employee)}</span>
              <small>{providerModelLine(employee)}</small>
            </span>
            <small>{presenceWord(row?.presence, row?.phaseLabel)}</small>
          </button>
        );
      })}
      {node.children.map((child) => renderDirectoryBranch(child, depth + 1))}
    </section>
  );

  const editingLabel = selectedUnit ? 'Department' : selectedPosition ? 'Position' : selectedEmployee ? 'Employee' : 'Edit';

  return (
    <div
      ref={splitRef}
      className={`workforce-org${splitDragging ? ' is-resizing' : ''}`}
      style={{
        gridTemplateColumns: `minmax(280px, ${splitMidPercent}%) 16px minmax(280px, 1fr)`,
      }}
    >
      <aside className="workforce-org-tree" aria-label="Organization chart">
        <div className="workforce-org-toolbar">
          <div className="documents-view-toggle workforce-org-views" role="tablist" aria-label="Organization">
            {([
              ['departments', 'Departments'],
              ['reporting', 'Reporting'],
              ['directory', 'Directory'],
              ['proposals', 'Proposals'],
              ['teams', 'Teams'],
              ['templates', 'Templates'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                className={`documents-view-toggle-btn${orgView === id ? ' is-active' : ''}`}
                aria-selected={orgView === id}
                onClick={() => setOrgView(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {chartVisible || orgView === 'directory' ? (
            <span className="workforce-org-chart-tools">
              <label className="workforce-check" title="Closed departments, removed roles, and deactivated people stay in the library. Turn this on to see them on the chart or in Directory. Permanently removed people are gone and will not appear here.">
                <input type="checkbox" checked={showInactive} onChange={(event) => setShowInactive(event.target.checked)} />
                Show closed
              </label>
              {chartVisible ? (
                <button type="button" className="btn icon" title={CHART_HELP} aria-label="Chart help">
                  <CircleHelp size={15} strokeWidth={1.75} aria-hidden />
                </button>
              ) : null}
            </span>
          ) : null}
        </div>
        {chartVisible ? (
        <div className="workforce-org-chart">
        <div className="org-graph-clear">
          <button
            type="button"
            className="workforce-org-dropzone"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (chartMode === 'structure') dropUnitOn(null);
              else dropEmployeeOn(null);
            }}
          >
            {chartMode === 'structure' ? 'Drop here for a top-level department' : 'Drop here to clear reporting'}
          </button>
        </div>
        <OrgGraph
          cards={graphCards}
          empty={chartMode === 'structure' ? 'No departments yet. Create one on the right.' : 'No employees yet. Hire someone into a position.'}
          onSelect={selectCard}
          onToggle={(card) => setExpanded((current) => ({ ...current, [card.key]: !card.open }))}
          onDragStart={(card) => {
            setDragUnitId(card.kind === 'unit' ? card.key.replace('unit:', '') : '');
            setDragPositionId(card.kind === 'position' ? card.key.replace('pos:', '') : '');
            setDragEmployeeId(card.kind === 'employee' ? card.key.replace(/^(emp|rep):/, '') : '');
          }}
          onDragEnd={() => { setDragUnitId(''); setDragPositionId(''); setDragEmployeeId(''); }}
          onDropOn={(card) => {
            if (chartMode === 'structure' && card.kind === 'position' && dragEmployeeId) {
              dropEmployeeOnPosition(card.key.replace('pos:', ''));
              return;
            }
            if (chartMode === 'structure' && card.kind === 'unit') {
              if (dragPositionId) dropPositionOn(card.key.replace('unit:', ''));
              else dropUnitOn(card.key.replace('unit:', ''));
            }
            if (chartMode === 'reporting' && card.kind === 'employee') dropEmployeeOn(card.key.replace('rep:', ''));
          }}
          onContextMenu={openChartMenu}
        />
        </div>
        ) : null}

        {orgView === 'directory' ? (
        <section className="workforce-org-directory workforce-org-panel">
          <h3>Directory</h3>
          <div className="workforce-org-directory-bar">
            <input value={directoryQuery} onChange={(event) => setDirectoryQuery(event.target.value)} placeholder="Search people and roles" aria-label="Search people and roles" />
            <div className="workforce-org-directory-filters">
              <select value={directoryUnit} onChange={(event) => setDirectoryUnit(event.target.value)} aria-label="Filter by department">
                <option value="">Departments</option>
                {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.title}</option>)}
              </select>
              <select value={directoryPosition} onChange={(event) => setDirectoryPosition(event.target.value)} aria-label="Filter by position">
                <option value="">Roles</option>
                {positions.filter((position) => !directoryUnit || position.unitId === directoryUnit).map((position) => (
                  <option key={position.id} value={position.id}>{position.title}</option>
                ))}
              </select>
              <select value={directoryActor} onChange={(event) => setDirectoryActor(event.target.value)} aria-label="Filter by actor">
                <option value="">Actors</option>
                <option value="human">Human</option>
                <option value="virtual">Virtual</option>
                <option value="service">Service</option>
              </select>
              <select value={directoryStatus} onChange={(event) => setDirectoryStatus(event.target.value)} aria-label="Filter by status">
                <option value="">Status</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="disabled">Disabled</option>
                <option value="vacant">Vacant roles</option>
              </select>
            </div>
          </div>
          {directoryTree.length === 0 ? <p className="page-sub">Nothing matches.</p> : null}
          {directoryTree.map((node) => renderDirectoryBranch(node))}
        </section>

        ) : null}

        {orgView === 'proposals' ? (
        <section className="workforce-org-proposals workforce-org-panel">
          <h3>Proposals</h3>
          <p className="page-sub">Changes an employee asked you to approve. Your own edits save immediately and do not appear here.</p>
          <div className="documents-view-toggle" role="tablist" aria-label="Proposal filter">
            {(['open', 'applied', 'rejected'] as const).map((filter) => (
              <button key={filter} type="button" role="tab" className={`documents-view-toggle-btn${proposalFilter === filter ? ' is-active' : ''}`} aria-selected={proposalFilter === filter} onClick={() => setProposalFilter(filter)}>
                {filter === 'open' ? 'Open' : filter === 'applied' ? 'Applied' : 'Rejected'}
              </button>
            ))}
          </div>
          {visibleProposals.length === 0 ? <p className="page-sub">No proposals in this filter.</p> : null}
          {visibleProposals.map((proposal) => (
            <article key={proposal.id} className="workforce-org-proposal">
              <header>
                <strong>{proposal.title}</strong>
                <small>{proposal.state}</small>
              </header>
              {proposal.rationale ? <p>{proposal.rationale}</p> : null}
              {proposal.operations?.length ? (
                <p className="page-sub">{proposal.operations.map((operation) => operation.op).join(', ')}</p>
              ) : null}
              {proposal.failure ? <p className="page-sub">{proposal.failure}</p> : null}
              {proposal.appliedSummary ? <p className="page-sub">{proposal.appliedSummary}</p> : null}
              {proposal.state === 'draft' || proposal.state === 'revision_requested' ? (
                <form
                  className="workforce-org-editor"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    const cost = Number(data.get('cost'));
                    void onCommand({
                      action: 'editProposal',
                      proposalId: proposal.id,
                      title: String(data.get('title') ?? ''),
                      rationale: String(data.get('rationale') ?? ''),
                      benefit: String(data.get('benefit') ?? ''),
                      risks: String(data.get('risks') ?? ''),
                      ...(Number.isFinite(cost) ? { costEstimate: cost } : {}),
                    });
                  }}
                >
                  <Field label="Title"><input name="title" defaultValue={proposal.title} /></Field>
                  <Field label="Rationale"><input name="rationale" defaultValue={proposal.rationale ?? ''} /></Field>
                  <Field label="Benefit"><input name="benefit" defaultValue={proposal.benefit ?? ''} /></Field>
                  <Field label="Risks"><input name="risks" defaultValue={proposal.risks ?? ''} /></Field>
                  <Field label="Cost estimate"><input name="cost" defaultValue={proposal.costEstimate ?? ''} inputMode="decimal" /></Field>
                  <button className="btn" type="submit" disabled={sending}>Save proposal</button>
                </form>
              ) : null}
              <div className="workforce-templates">
                {proposal.state === 'draft' || proposal.state === 'revision_requested' ? (
                  <button type="button" className="btn" disabled={sending} onClick={() => void onCommand({ action: 'transitionProposal', proposalId: proposal.id, to: 'awaiting_approval' })}>
                    Submit
                  </button>
                ) : null}
                {proposal.state === 'awaiting_approval' ? (
                  <>
                    <button
                      type="button"
                      className="btn primary"
                      disabled={sending}
                      onClick={() => {
                        void onCommand({
                          action: 'transitionProposal',
                          proposalId: proposal.id,
                          to: 'approved',
                          ...(approvingHumans[0] ? { approverEmployeeId: approvingHumans[0].id } : { asOwner: true }),
                        }).then((ok) => {
                          if (ok) return onCommand({ action: 'applyProposal', proposalId: proposal.id });
                        });
                      }}
                    >
                      Approve and apply
                    </button>
                    <button type="button" className="btn" disabled={sending} onClick={() => void onCommand({ action: 'transitionProposal', proposalId: proposal.id, to: 'revision_requested' })}>
                      Request changes
                    </button>
                    <button type="button" className="btn" disabled={sending} onClick={() => void onCommand({ action: 'transitionProposal', proposalId: proposal.id, to: 'rejected' })}>
                      Reject
                    </button>
                  </>
                ) : null}
                {proposal.state === 'approved' ? (
                  <button type="button" className="btn primary" disabled={sending} onClick={() => void onCommand({ action: 'applyProposal', proposalId: proposal.id })}>
                    Apply
                  </button>
                ) : null}
              </div>
            </article>
          ))}
          {!approvingHumans.length ? (
            <p className="page-sub">No approving human yet. Approvals use the library owner override until you add a human employee with no supervisor.</p>
          ) : null}
        </section>

        ) : null}

        {orgView === 'teams' ? (
        <section className="workforce-org-proposals workforce-org-panel">
          <h3>Assignment teams</h3>
          <p className="page-sub">A team shares an objective. It does not change who reports to whom.</p>
          <form
            className="workforce-org-editor"
            onSubmit={(event) => {
              event.preventDefault();
              if (!teamTitle.trim() || !teamTaskId) return;
              void onCommand({ action: 'createTeam', title: teamTitle.trim(), objectiveTaskId: teamTaskId, members: [] });
            }}
          >
            <Field label="Team name"><input value={teamTitle} onChange={(event) => setTeamTitle(event.target.value)} /></Field>
            <Field label="Objective">
              <select value={teamTaskId} onChange={(event) => setTeamTaskId(event.target.value)}>
                <option value="">Select…</option>
                {tasks.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
              </select>
            </Field>
            <button className="btn" type="submit" disabled={sending || !teamTitle.trim() || !teamTaskId}>Create team</button>
          </form>
          {teams.map((team) => (
            <article key={team.id} className="workforce-org-proposal">
              <strong>{team.title}</strong>
              <p className="page-sub">{tasks.find((task) => task.id === team.objectiveTaskId)?.title ?? team.objectiveTaskId}</p>
              <ul>
                {team.members.map((member) => {
                  const person = employees.find((employee) => employee.id === member.employeeId);
                  return (
                    <li key={member.employeeId}>
                      {person ? personLabel(person) : formerEmployeeLabel(member.employeeId)} · {member.responsibility}
                      <button type="button" className="btn" disabled={sending} onClick={() => void onCommand({ action: 'removeTeamMember', teamId: team.id, employeeId: member.employeeId })}>Remove</button>
                    </li>
                  );
                })}
              </ul>
              <Field label="Add member">
                <select value={teamEmployeeId} onChange={(event) => setTeamEmployeeId(event.target.value)}>
                  <option value="">Select…</option>
                  {employees.map((employee) => <option key={employee.id} value={employee.id}>{personLabel(employee)}</option>)}
                </select>
              </Field>
              <Field label="Responsibility">
                <select value={teamResponsibility} onChange={(event) => setTeamResponsibility(event.target.value)}>
                  {['author', 'implementer', 'reviewer', 'approver', 'coordinator', 'other'].map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </Field>
              <button type="button" className="btn" disabled={sending || !teamEmployeeId} onClick={() => void onCommand({ action: 'addTeamMember', teamId: team.id, employeeId: teamEmployeeId, responsibility: teamResponsibility })}>Add member</button>
            </article>
          ))}
        </section>

        ) : null}

        {orgView === 'templates' ? (
        <section className="workforce-org-proposals workforce-org-panel">
          <h3>Role templates</h3>
          <form
            className="workforce-org-editor"
            onSubmit={(event) => {
              event.preventDefault();
              void onCommand({
                action: 'saveTemplate',
                key: templateKey.trim(),
                title: templateTitle.trim(),
                defaultUnitTitle: templateUnit.trim(),
                defaultProviderId: templateProvider.trim(),
                responsibilities: linesToList(templateResponsibilities),
                requiredCapabilities: templateCapabilities,
              }).then((ok) => {
                if (ok) {
                  setTemplateKey('');
                  setTemplateTitle('');
                  setTemplateUnit('');
                  setTemplateProvider('');
                  setTemplateResponsibilities('');
                  setTemplateCapabilities([]);
                }
              });
            }}
          >
            <Field label="Key"><input value={templateKey} onChange={(event) => setTemplateKey(event.target.value)} placeholder="software_engineer" /></Field>
            <Field label="Title"><input value={templateTitle} onChange={(event) => setTemplateTitle(event.target.value)} /></Field>
            <Field label="Department"><input value={templateUnit} onChange={(event) => setTemplateUnit(event.target.value)} placeholder="Default department" /></Field>
            <Field label="Provider"><input value={templateProvider} onChange={(event) => setTemplateProvider(event.target.value)} placeholder="Default provider" /></Field>
            <Field label="Responsibilities" stack>
              <textarea rows={3} value={templateResponsibilities} onChange={(event) => setTemplateResponsibilities(event.target.value)} placeholder="One per line" />
            </Field>
            <Field label="Capabilities" stack>
              <ToggleList options={capabilityOptions} selected={templateCapabilities} onChange={setTemplateCapabilities} />
            </Field>
            <button className="btn primary workforce-template-save" type="submit" disabled={sending || !templateKey.trim() || !templateTitle.trim()}>Save template</button>
          </form>
          <ul className="workforce-template-list">
            {roleTemplates.map((template) => (
              <li key={template.key}>
                <button
                  type="button"
                  className="workforce-template-row"
                  onClick={() => {
                    setTemplateKey(template.key);
                    setTemplateTitle(template.title);
                    setTemplateUnit(template.defaultUnitTitle ?? '');
                    setTemplateProvider(template.defaultProviderId ?? '');
                    setTemplateResponsibilities(template.responsibilities.join('\n'));
                    setTemplateCapabilities([...(template.requiredCapabilities ?? [])]);
                  }}
                >
                  <span className="workforce-template-title">{template.title}</span>
                  <span className="workforce-template-meta">
                    {[template.key, template.defaultUnitTitle].filter(Boolean).join(' · ')}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn icon danger"
                  title={`Delete ${template.title}`}
                  aria-label={`Delete ${template.title}`}
                  disabled={sending}
                  onClick={() => void onCommand({ action: 'deleteTemplate', key: template.key })}
                >
                  <Trash2 size={14} strokeWidth={1.75} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
        ) : null}
      </aside>

      <div
        className="workforce-org-split-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize organization panes"
        aria-valuemin={ORG_SPLIT_MIN}
        aria-valuemax={ORG_SPLIT_MAX}
        aria-valuenow={Math.round(splitMidPercent)}
        tabIndex={0}
        onPointerDown={onSplitPointerDown}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          const delta = e.key === 'ArrowLeft' ? -2 : 2;
          const next = clampOrgSplitPercent(splitPercentRef.current + delta);
          splitPercentRef.current = next;
          setOrganizationView({ splitMidPercent: next });
        }}
      />

      <section className="workforce-org-detail" aria-label="Organization detail">
        <header className="workforce-org-pane-head">
          <h3>{detailMode === 'edit' ? editingLabel : 'Create'}</h3>
          {detailMode === 'edit' ? (
            <div className="workforce-org-pane-actions">
              {selectedEmployee ? (
                <>
                  <button
                    type="button"
                    className="btn icon"
                    title="Open in Workspace"
                    aria-label="Open in Workspace"
                    disabled={sending}
                    onClick={() => onOpenWorkspace(selectedEmployee.id)}
                  >
                    <MessageSquare size={16} strokeWidth={1.75} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="btn icon danger"
                    title="Delete permanently — leaves the library; Show closed will not restore them"
                    aria-label="Delete permanently"
                    disabled={sending}
                    onClick={() => deleteEmployeePermanently(selectedEmployee)}
                  >
                    <Trash2 size={16} strokeWidth={1.75} aria-hidden />
                  </button>
                </>
              ) : null}
              {(selectedUnit || selectedPosition) ? (
                <button
                  type="button"
                  className="btn icon danger"
                  title={selectedUnit ? 'Delete department (soft-close)' : 'Delete position (soft-close)'}
                  aria-label={selectedUnit ? 'Delete department' : 'Delete position'}
                  disabled={sending}
                  onClick={() => {
                    if (selectedUnit) {
                      deleteCard({
                        key: `unit:${selectedUnit.id}`,
                        kind: 'unit',
                        title: selectedUnit.title,
                        meta: '',
                        parentKey: null,
                        hasChildren: false,
                        open: false,
                        selected: true,
                        draggable: false,
                      });
                      return;
                    }
                    if (selectedPosition) {
                      deleteCard({
                        key: `pos:${selectedPosition.id}`,
                        kind: 'position',
                        title: selectedPosition.title,
                        meta: '',
                        parentKey: null,
                        hasChildren: false,
                        open: false,
                        selected: true,
                        draggable: false,
                      });
                    }
                  }}
                >
                  <Trash2 size={16} strokeWidth={1.75} aria-hidden />
                </button>
              ) : null}
              <button
                type="button"
                className="btn icon"
                title="Create"
                aria-label="Create"
                onClick={() => {
                  void flushPersist().then(() => {
                    heldSignature.current = '';
                    setDetailMode('create');
                  });
                }}
              >
                <Plus size={16} strokeWidth={1.75} aria-hidden />
              </button>
            </div>
          ) : null}
        </header>
        {detailMode === 'create' ? (
        <div className="workforce-org-create">
          <div className="workforce-org-create-tabs" role="tablist" aria-label="What to create">
            {([
              ['department', 'Department'],
              ['position', 'Position'],
              ['hire', 'Hire'],
              ['template', 'Template'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={createTab === id}
                className={`workforce-org-create-tab${createTab === id ? ' is-active' : ''}`}
                onClick={() => setCreateTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {createTab === 'department' ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!draftUnitTitle.trim()) return;
                void onCommand({
                  action: 'createUnit',
                  title: draftUnitTitle.trim(),
                  ...(draftUnitParent ? { parentUnitId: draftUnitParent } : {}),
                }).then((ok) => { if (ok) { setDraftUnitTitle(''); setDraftUnitParent(''); } });
              }}
            >
              <Field label="New department">
                <input value={draftUnitTitle} onChange={(event) => setDraftUnitTitle(event.target.value)} placeholder="Engineering" />
              </Field>
              <Field label="Parent department">
                <select value={draftUnitParent} onChange={(event) => setDraftUnitParent(event.target.value)}>
                  <option value="">None (top level)</option>
                  {activeUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.title}</option>)}
                </select>
              </Field>
              <button className="btn" type="submit" disabled={sending || !draftUnitTitle.trim()}>Add department</button>
            </form>
          ) : null}
          {createTab === 'position' ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!draftPositionTitle.trim() || !draftPositionUnit) return;
                void onCommand({
                  action: 'createPosition',
                  title: draftPositionTitle.trim(),
                  unitId: draftPositionUnit,
                }).then((ok) => { if (ok) setDraftPositionTitle(''); });
              }}
            >
              <Field label="New position (role)">
                <input value={draftPositionTitle} onChange={(event) => setDraftPositionTitle(event.target.value)} placeholder="Software Engineer" />
              </Field>
              <Field label="Department">
                <select value={draftPositionUnit} onChange={(event) => setDraftPositionUnit(event.target.value)}>
                  <option value="">Select…</option>
                  {activeUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.title}</option>)}
                </select>
              </Field>
              <button className="btn" type="submit" disabled={sending || !draftPositionTitle.trim() || !draftPositionUnit}>Add vacant position</button>
            </form>
          ) : null}
          {createTab === 'hire' ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const position = positions.find((item) => item.id === draftHirePosition);
                if (!position) return;
                void onCommand({
                  action: 'createEmployee',
                  name: draftHireName.trim(),
                  title: position.title,
                  positionId: position.id,
                  actorKind: 'virtual',
                  ...(draftHireReportsTo ? { reportsToEmployeeId: draftHireReportsTo } : {}),
                  allowedCapabilities: position.requiredCapabilities ?? [],
                }).then((ok) => {
                  if (ok) {
                    hireNameSuggestionRef.current = undefined;
                    setDraftHireName('');
                  }
                });
              }}
            >
              <Field label="Display name (handle)">
                <input
                  value={draftHireName}
                  onChange={(event) => setDraftHireName(event.target.value)}
                  placeholder={hireNameSuggestion ? `Suggested: ${hireNameSuggestion}` : 'Optional short handle'}
                />
              </Field>
              <p className="page-sub">Job title stays formal. Override the suggested MMG codename (Cosner, Softeng, …) if you want a custom handle.</p>
              <Field label="Position">
                <select value={draftHirePosition} onChange={(event) => setDraftHirePosition(event.target.value)}>
                  <option value="">Select…</option>
                  {activePositions.map((position) => {
                    const unit = units.find((item) => item.id === position.unitId);
                    return <option key={position.id} value={position.id}>{position.title}{unit ? ` · ${unit.title}` : ''}</option>;
                  })}
                </select>
              </Field>
              <Field label="Reports to">
                <select value={draftHireReportsTo} onChange={(event) => setDraftHireReportsTo(event.target.value)}>
                  <option value="">None</option>
                  {activeEmployees.map((employee) => <option key={employee.id} value={employee.id}>{personLabel(employee)}</option>)}
                </select>
              </Field>
              <button className="btn" type="submit" disabled={sending || !draftHirePosition}>Hire</button>
            </form>
          ) : null}
          {createTab === 'template' ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void onCommand({
                  action: 'applyTemplate',
                  templateKey: draftTemplateKey,
                  staff: true,
                  name: draftHireName.trim(),
                });
              }}
            >
              <Field label="Quick-start from template">
                <select value={draftTemplateKey} onChange={(event) => setDraftTemplateKey(event.target.value)}>
                  {roleTemplates.map((template) => (
                    <option key={template.key} value={template.key}>{template.title}</option>
                  ))}
                </select>
              </Field>
              <Field label="Display name (handle)">
                <input
                  value={draftHireName}
                  onChange={(event) => setDraftHireName(event.target.value)}
                  placeholder={templateNameSuggestion ? `Suggested: ${templateNameSuggestion}` : 'Optional short handle'}
                />
              </Field>
              <p className="page-sub">Creates the usual department (if missing), the formal position title, and a virtual employee with the suggested handle. Editable afterward.</p>
              <button className="btn" type="submit" disabled={sending}>Apply template</button>
            </form>
          ) : null}
        </div>
        ) : (
        <>
        {selectedUnit ? (
          <form
            className="workforce-org-editor"
            onSubmit={(event) => event.preventDefault()}
          >
            <Field label="Name"><input value={unitTitle} onChange={(event) => setUnitTitle(event.target.value)} /></Field>
            <Field label="Parent">
              <select value={unitParent} onChange={(event) => setUnitParent(event.target.value)}>
                <option value="">None (top level)</option>
                {activeUnits.filter((unit) => unit.id !== selectedUnit.id).slice().sort(compareUnits).map((unit) => (
                  <option key={unit.id} value={unit.id}>{unit.title}</option>
                ))}
              </select>
            </Field>
            <Field label="Status">
              <select value={unitStatus} onChange={(event) => setUnitStatus(event.target.value)}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </Field>
            <Field label="Order among siblings">
              <div className="toolbar" style={{ marginBottom: 0 }}>
                <button
                  type="button"
                  className="btn icon"
                  title={selectedUnit.parentUnitId ? 'Move earlier' : 'Move left'}
                  aria-label={selectedUnit.parentUnitId ? 'Move earlier' : 'Move left'}
                  disabled={sending}
                  onClick={() => void onCommand({ action: 'reorderUnit', unitId: selectedUnit.id, direction: 'earlier' })}
                >
                  <ArrowUp size={14} strokeWidth={1.75} aria-hidden />
                </button>
                <button
                  type="button"
                  className="btn icon"
                  title={selectedUnit.parentUnitId ? 'Move later' : 'Move right'}
                  aria-label={selectedUnit.parentUnitId ? 'Move later' : 'Move right'}
                  disabled={sending}
                  onClick={() => void onCommand({ action: 'reorderUnit', unitId: selectedUnit.id, direction: 'later' })}
                >
                  <ArrowDown size={14} strokeWidth={1.75} aria-hidden />
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={sending}
                  title="Clear custom order so siblings sort by name"
                  onClick={() => void onCommand({ action: 'sortUnitSiblings', unitId: selectedUnit.id })}
                >
                  Sort A–Z
                </button>
              </div>
            </Field>
            <Field label="Monthly budget">
              <input inputMode="decimal" value={unitBudgetMonthly} onChange={(event) => setUnitBudgetMonthly(event.target.value)} placeholder="Optional" />
            </Field>
            <p className="page-sub">Changes save automatically. Without a custom order, departments sort A–Z by name.</p>
          </form>
        ) : null}

        {selectedPosition ? (
          <form
            className="workforce-org-editor"
            onSubmit={(event) => event.preventDefault()}
          >
            <Field label="Title"><input value={positionTitle} onChange={(event) => setPositionTitle(event.target.value)} /></Field>
            <Field label="Template">
              <select value={positionTemplateKey} onChange={(event) => setPositionTemplateKey(event.target.value)}>
                <option value="">None</option>
                {roleTemplates.map((template) => <option key={template.key} value={template.key}>{template.title}</option>)}
              </select>
            </Field>
            <Field label="Department">
              <select value={positionUnitId} onChange={(event) => setPositionUnitId(event.target.value)}>
                {activeUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.title}</option>)}
              </select>
            </Field>
            <Field label="Status">
              <select value={positionStatus} onChange={(event) => setPositionStatus(event.target.value)}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </Field>
            <Field label="Responsibilities" stack>
              <textarea rows={4} value={positionResponsibilities} onChange={(event) => setPositionResponsibilities(event.target.value)} placeholder="One per line" />
            </Field>
            <Field label="Capabilities" stack>
              <ToggleList options={capabilityOptions} selected={positionCapabilities} onChange={setPositionCapabilities} />
            </Field>
            <EditorSection title="Skills (bank)">
              <SkillsAssignmentPanel
                mode="position"
                positionId={selectedPosition.id}
                positionTitle={positionTitle || selectedPosition.title}
                responsibilities={positionResponsibilities.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)}
                requiredCapabilities={positionCapabilities}
              />
            </EditorSection>
            <p className="page-sub">Changes save automatically.</p>
          </form>
        ) : null}

        {selectedEmployee ? (
          <form
            className="workforce-org-editor"
            onSubmit={(event) => event.preventDefault()}
          >
            <Field label="Display name (handle)">
              <input
                value={employeeName}
                onChange={(event) => setEmployeeName(event.target.value)}
                onBlur={() => { void flushPersist(); }}
                placeholder={editNameSuggestion ? `Suggested: ${editNameSuggestion}` : 'Leave empty to show the role'}
              />
            </Field>
            <Field label="Role title">
              <input
                value={employeeTitle}
                onChange={(event) => setEmployeeTitle(event.target.value)}
                onBlur={() => { void flushPersist(); }}
                placeholder="Formal job title (empty = attached role)"
              />
            </Field>
            <Field label="Position">
              <select value={employeePositionId} onChange={(event) => setEmployeePositionId(event.target.value)}>
                {activePositions.map((position) => {
                  const unit = units.find((item) => item.id === position.unitId);
                  return <option key={position.id} value={position.id}>{position.title}{unit ? ` · ${unit.title}` : ''}</option>;
                })}
              </select>
            </Field>
            <Field label="Reports to">
              <select value={employeeReportsTo} onChange={(event) => setEmployeeReportsTo(event.target.value)}>
                <option value="">None</option>
                {activeEmployees.filter((employee) => employee.id !== selectedEmployee.id).map((employee) => (
                  <option key={employee.id} value={employee.id}>{personLabel(employee)}</option>
                ))}
              </select>
            </Field>
            <Field label="Actor kind">
              <select value={employeeActor} onChange={(event) => setEmployeeActor(event.target.value)}>
                <option value="virtual">Virtual (AI)</option>
                <option value="human">Human</option>
                <option value="service">Service / automation</option>
              </select>
            </Field>
            <Field label="Status">
              <select value={employeeStatus} onChange={(event) => setEmployeeStatus(event.target.value)}>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="disabled">Deactivated</option>
              </select>
            </Field>
            <p className="page-sub">
              Status → Deactivated keeps them in the library (Show closed restores). Use the trash Delete control in the header (or right-click → Delete) to remove them from the library.
            </p>
            <Field
              label="Preferred provider"
              hint={preferredProviderFieldHint(employeeModelSelection)}
            >
              <select
                value={employeeProvider}
                onChange={(event) => {
                  const next = event.target.value;
                  setEmployeeProvider(next);
                  if (next !== 'copilot' && next !== employeeProvider) {
                    // Keep a typed model id when switching API providers; clear Copilot-only ids on leave.
                    if (employeeProvider === 'copilot') setEmployeeModel('');
                  }
                }}
              >
                <option value="">{preferredProviderEmptyOptionLabel(employeeModelSelection)}</option>
                {providers.map((provider) => (
                  <option key={provider.id} value={provider.id}>{titleCaseLabel(provider.id)} · {titleCaseLabel(provider.billing)}</option>
                ))}
              </select>
            </Field>
            <Field label="Fallback provider">
              <select value={employeeFallback} onChange={(event) => setEmployeeFallback(event.target.value)}>
                <option value="">None</option>
                {providers.map((provider) => (
                  <option key={provider.id} value={provider.id}>{titleCaseLabel(provider.id)}</option>
                ))}
              </select>
            </Field>
            <Field
              label="Model selection"
              hint="Model Router matches task complexity to model strength and known token cost, and asks JEV to choose when it is configured. Weak cheap models stay off routine work. Fixed pins one model (or GitHub Copilot auto)."
            >
              <select
                value={employeeModelSelection}
                onChange={(event) => setEmployeeModelSelection(event.target.value === 'router' ? 'router' : 'fixed')}
                aria-label="Model selection mode"
              >
                <option value="fixed">Fixed preferred model</option>
                <option value="router">Model Router</option>
              </select>
            </Field>
            <Field
              label={employeeModelSelection === 'router' ? 'Fallback / preferred model' : 'Preferred model'}
              hint={preferredModelFieldHint({
                providerId: employeeProvider,
                modelsLoading: providerModelsLoading,
                modelCount: providerModels.filter((model) => model.id !== 'auto').length,
                loadError: providerModelsError,
                modelSelection: employeeModelSelection,
                titleCaseLabel,
              })}
            >
              {isCopilotProvider(employeeProvider) || providerModels.length > 0 ? (
                <select
                  value={employeeModel}
                  onChange={(event) => setEmployeeModel(event.target.value)}
                  aria-label={isCopilotProvider(employeeProvider) ? 'Preferred GitHub Copilot model' : 'Preferred model'}
                >
                  <option value="">Account default (auto)</option>
                  {employeeModel
                    && employeeModel !== 'auto'
                    && !providerModels.some((model) => model.id === employeeModel) ? (
                      <option value={employeeModel}>{employeeModel} (saved)</option>
                    ) : null}
                  {providerModels
                    .filter((model) => model.id !== 'auto')
                    .map((model) => (
                      <option key={model.id} value={model.id}>{model.label}</option>
                    ))}
                </select>
              ) : (
                <input value={employeeModel} onChange={(event) => setEmployeeModel(event.target.value)} placeholder="Optional model id" />
              )}
            </Field>
            <Field label="Concurrency">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={employeeConcurrency}
                onChange={(event) => setEmployeeConcurrency(sanitizeWholeNumber(event.target.value))}
                placeholder="Whole number"
              />
            </Field>
            <Field label="Delegation depth">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={employeeDepth}
                onChange={(event) => setEmployeeDepth(sanitizeWholeNumber(event.target.value))}
                placeholder="Whole number"
              />
            </Field>
            <label className="workforce-check">
              <input type="checkbox" checked={employeeKnowledgeOrg} onChange={(event) => setEmployeeKnowledgeOrg(event.target.checked)} />
              Organization-wide knowledge
            </label>
            <Field label="Boundaries" stack>
              <textarea rows={3} value={employeeBoundaries} onChange={(event) => setEmployeeBoundaries(event.target.value)} placeholder="One per line" />
            </Field>
            <Field label="Execution policy"><input value={employeePolicy} onChange={(event) => setEmployeePolicy(event.target.value)} /></Field>
            <Field label="Instructions">
              <span className="form-field-inline">
                <input
                  list="workforce-instruction-docs"
                  value={employeeInstructions}
                  onChange={(event) => setEmployeeInstructions(event.target.value)}
                  placeholder="Document id or markdown path"
                />
                <datalist id="workforce-instruction-docs">
                  {documents.map((doc) => <option key={doc.id} value={doc.id}>{doc.title}</option>)}
                </datalist>
                {employeeInstructions ? <Link to="/documents">Open</Link> : null}
              </span>
            </Field>
            <Field label="Allowed blogs" stack>
              <textarea
                rows={3}
                value={employeeBlogIds}
                onChange={(event) => setEmployeeBlogIds(event.target.value)}
                placeholder="One blog id per line. Empty means this employee cannot use blogs."
              />
            </Field>
            <EditorSection title="Capabilities">
              <div className="workforce-chip-groups">
                {skillCapabilityOptions.length ? (
                  <div className="workforce-chip-group">
                    <span className="workforce-chip-caption">Capabilities</span>
                    <ToggleList options={skillCapabilityOptions} selected={employeeCapabilities} onChange={setEmployeeCapabilities} />
                  </div>
                ) : null}
                {productCapabilityOptions.length ? (
                  <div className="workforce-chip-group">
                    <span className="workforce-chip-caption">Product</span>
                    <ToggleList options={productCapabilityOptions} selected={employeeCapabilities} onChange={setEmployeeCapabilities} />
                  </div>
                ) : null}
              </div>
            </EditorSection>
            <EditorSection title="Skills (bank)">
              <SkillsAssignmentPanel
                mode="employee"
                employeeId={selectedEmployee.id}
                positionId={selectedEmployee.positionId}
                unitId={selectedEmployee.unitId}
                providerId={selectedEmployee.preferredProviderId || employeeProvider || undefined}
              />
            </EditorSection>
            <EditorSection title="Authority">
              <ToggleList options={authorityOptions} selected={employeeAuthority} onChange={setEmployeeAuthority} />
              {positions.find((item) => item.id === selectedEmployee.positionId)?.templateKey === 'qa_engineer' ? (
                <p className="page-sub" data-testid="qa-approval-authority-hint">
                  Granting “Approve &amp; merge objectively verifiable Engineering work (QA)” lets this QA Engineer auto-merge objectively verifiable branches into local main when QA proves completion with high confidence and passing tests. It never pushes. Qualitative/subjective UX or design work, medium/low QA confidence, and hard owner-required boundaries (security, schema, packaging, external actions, large changes, repeated failures) still come to you with what QA proved vs what needs Owner judgment. Off until you turn it on.
                </p>
              ) : null}
            </EditorSection>
            <section className="workforce-budget">
              <button
                type="button"
                className="workforce-budget-toggle"
                aria-expanded={organizationView.employeeBudgetOpen}
                onClick={() => setOrganizationView({ employeeBudgetOpen: !organizationView.employeeBudgetOpen })}
              >
                {organizationView.employeeBudgetOpen
                  ? <ChevronDown size={14} strokeWidth={1.75} aria-hidden />
                  : <ChevronRight size={14} strokeWidth={1.75} aria-hidden />}
                Budget
              </button>
              {organizationView.employeeBudgetOpen ? (
                <>
                  <Field label="Budget title"><input value={budgetTitle} onChange={(event) => setBudgetTitle(event.target.value)} /></Field>
                  <Field label="Monthly limit">
                    <input inputMode="decimal" value={budgetMonthly} onChange={(event) => setBudgetMonthly(event.target.value)} placeholder="e.g. 50" />
                  </Field>
                  <Field label="Per assignment">
                    <input inputMode="decimal" value={budgetPerAssignment} onChange={(event) => setBudgetPerAssignment(event.target.value)} placeholder="Optional" />
                  </Field>
                  <Field label="Per execution">
                    <input inputMode="decimal" value={budgetPerExecution} onChange={(event) => setBudgetPerExecution(event.target.value)} placeholder="Optional" />
                  </Field>
                  <Field label="High-impact">
                    <input value={budgetHighImpact} onChange={(event) => setBudgetHighImpact(event.target.value)} placeholder="Comma-separated" />
                  </Field>
                  <label className="workforce-check">
                    <input type="checkbox" checked={budgetPaidFallback} onChange={(event) => setBudgetPaidFallback(event.target.checked)} />
                    Allow paid API fallback
                  </label>
                  {selectedBudget?.spent != null || selectedBudget?.reserved != null ? (
                    <p className="page-sub">Spent {selectedBudget.spent ?? 0} · reserved {selectedBudget.reserved ?? 0}</p>
                  ) : null}
                </>
              ) : null}
            </section>
          </form>
        ) : null}
        {!selectedUnit && !selectedPosition && !selectedEmployee ? (
          <p className="page-sub">That item is no longer on the chart.</p>
        ) : null}
        </>
        )}
      </section>
      {chartMenu ? (
        <div
          className="org-graph-menu-layer"
          onMouseDown={() => setChartMenu(null)}
          onContextMenu={(event) => { event.preventDefault(); setChartMenu(null); }}
        >
          <div
            className="org-graph-menu"
            role="menu"
            style={{ top: chartMenu.y, left: chartMenu.x }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            {chartMenuItems(chartMenu.card).map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className={item.danger ? 'is-danger' : undefined}
                onClick={item.run}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
