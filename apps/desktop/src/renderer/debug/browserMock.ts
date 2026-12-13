import { externalLinksFromRecord, primaryOpenLinkFromRecord } from '@mmg/domain/externalLinks';
import { employeeLabel } from '@mmg/domain/workforce/labels';
import { suggestedRoleCodename } from '@mmg/domain/workforce/roleCodenames';
import { appendOrGrowStatusEvent } from '@mmg/domain/workforce/statusBubbleAggregation';
import type { CapsLockStatePayload, EntitySummary, MmgDesktopApi, TaskAnalyticsDto } from '../../shared/contracts';
import { DEFAULT_EDITOR_SAVE_DELAY_MS, DEFAULT_JOURNAL_REMIX_TARGETS, DEFAULT_JOURNAL_TIME_OFFSET, DEFAULT_JOURNAL_TOPICS } from '../../shared/contracts';

/**
 * Stub preload API for running the renderer in a plain browser (outside Electron).
 * Returns empty/neutral data so screens render without filesystem or IPC work.
 */

const LIBRARY_STATUS = {
  open: false,
  root: null,
  name: null,
  entityCount: 0,
  isFixture: false,
};

const DEFAULT_SETTINGS = {
  theme: 'dark' as const,
  libraryRoot: null,
  librariesHome: null,
  demoLibrariesHome: null,
  recentLibraries: [] as string[],
  trackedLibraryRoots: [] as string[],
  trackedRemoteLibraryIds: null as string[] | null,
  documentsDropboxRoot: null as string | null,
  lsmStudioRoot: null,
  density: 'comfortable' as const,
  aiEnabled: false,
  aiConnections: [] as [],
  aiActiveConnectionId: null as string | null,
  aiProvider: 'openai_compatible' as const,
  aiBaseUrl: '',
  aiModel: '',
  aiApiKey: '',
  jarvisConnectionId: null,
  jarvisModel: '',
  jarvisVoice: {
    duplex: 'full' as const,
    interactionMode: 'live' as const,
    sttProvider: 'openai' as const,
    ttsProvider: 'openai' as const,
    sttModel: 'whisper-1',
    ttsModel: 'gpt-4o-mini-tts',
    realtimeModel: 'gpt-realtime-2.1' as const,
    voice: 'cedar' as const,
    browserVoiceName: '',
    speechRate: 1,
    autoSpeak: true,
    vadSilenceMs: 800,
    vadThreshold: 0.005,
    minTranscriptChars: 2,
    minSpeechMs: 400,
    pauseWhileCapsLock: true,
    capsLockGateMode: 'hold_or_toggle' as const,
    autoScreenCapture: true,
    autoNavigate: true,
  },
  safeMode: false,
  pathAliases: {},
  dailyChecksScoreGreenAtPct: 100,
  dailyChecksActivityFontPx: 16,
  dailyChecksResonanceDomains: ['Physical', 'Creative', 'Connected', 'Cognitive'],
  dailyChecksStrainDomains: [],
  marketingMetricsScheduler: {
    enabled: false,
    intervalMinutes: 60,
    state: 'disabled' as const,
    lastRunAt: null,
    nextRunAt: null,
    lastError: null,
    lastCampaignCount: 0,
  },
  updateSource: '',
  helpUrl: '',
  journalTopics: [...DEFAULT_JOURNAL_TOPICS],
  journalRemixTargets: DEFAULT_JOURNAL_REMIX_TARGETS.map((target) => ({ ...target })),
  journalTimeOffset: DEFAULT_JOURNAL_TIME_OFFSET,
  editorSaveDelayMs: DEFAULT_EDITOR_SAVE_DELAY_MS,
  mediumTokenConfigured: false,
  newsletterAdminTokenConfigured: false,
};

const EMPTY_TASK_ANALYTICS: TaskAnalyticsDto = {
  conflicts: [],
  flow: { throughput: 0, avgCycleTimeDays: null, wipByStatus: {} },
};

const EMPTY_RECOMMENDATIONS = {
  items: [] as unknown[],
  summary: {
    total: 0,
    bySeverity: { critical: 0, urgent: 0, attention: 0, info: 0 },
    byCategory: {} as Record<string, number>,
  },
};

const MOCK_FAIL = { ok: false as const, message: 'Browser mock: no Electron backend available.' };

const PREVIEW_TEMPLATES: Record<string, { title: string; department: string; provider: string }> = {
  cto: { title: 'Chief Technology Officer', department: 'Engineering', provider: 'cursor' },
  software_engineer: { title: 'Software Engineer', department: 'Engineering', provider: 'cursor' },
  qa_engineer: { title: 'Quality Assurance Engineer', department: 'Engineering', provider: 'cursor' },
  technical_researcher: { title: 'Technical Researcher', department: 'Engineering', provider: 'gemini' },
  writing_partner: { title: 'Writing Partner', department: 'Editorial', provider: 'anthropic' },
  critical_reviewer: { title: 'Critical Reviewer', department: 'Editorial', provider: 'anthropic' },
  independent_reviewer: { title: 'Independent Reviewer', department: 'Editorial', provider: 'anthropic' },
  marketing_coordinator: { title: 'Marketing Coordinator', department: 'Marketing', provider: 'openai' },
  research_analyst: { title: 'Research Analyst', department: 'Research', provider: 'gemini' },
  operations_assistant: { title: 'Operations Assistant', department: 'Operations', provider: 'lm_studio' },
  knowledge_curator: { title: 'Knowledge Curator', department: 'Research', provider: '' },
};

type PreviewTask = {
  id: string;
  title: string;
  status?: string;
  assignee?: string;
  assignment?: { lifecycle?: string; assigneeEmployeeId?: string };
};

const previewTasks: PreviewTask[] = [];

function previewTaskRecords() {
  return previewTasks.map((task) => ({
    id: task.id,
    path: `tasks/${task.id}.json`,
    revision: '1',
    record: {
      title: task.title,
      status: task.status ?? 'inbox',
      assignee: task.assignee ?? task.assignment?.assigneeEmployeeId,
      assignment: task.assignment,
    },
  }));
}

function createWorkforcePreview() {
  let seq = 0;
  const nextId = (prefix: string) => `${prefix}-${++seq}`;
  const units: Array<{ id: string; title: string; status: string; parentUnitId?: string }> = [];
  const positions: Array<{ id: string; title: string; unitId: string; status: string; templateKey?: string; responsibilities?: string[]; requiredCapabilities?: string[] }> = [];
  const employees: Array<{ id: string; title: string; name?: string; actorKind: string; unitId: string; positionId?: string; status: string; preferredProviderId?: string; preferredModelId?: string; reportsToEmployeeId?: string; allowedCapabilities?: string[]; standingAuthority?: string[]; instructionsDocumentId?: string; allowedProjectIds?: string[]; knowledgeScope?: { organization?: boolean; projectIds?: string[]; restricted?: boolean }; concurrencyLimit?: number; maxDelegationDepth?: number; operationalBoundaries?: string[]; executionPolicyId?: string }> = [];
  const proposals: Array<{ id: string; title: string; state: string; rationale?: string; benefit?: string; risks?: string; costEstimate?: number; failure?: string; appliedSummary?: string; operations: Array<Record<string, unknown>> }> = [];
  const policies: Array<{ id: string; title: string; scope: string; scopeId: string; monthlyLimit?: number; perAssignmentLimit?: number; perExecutionLimit?: number; allowPaidFallback?: boolean; allowedHighImpact?: string[]; spent?: number; reserved?: number }> = [];
  const teams: Array<{ id: string; title: string; objectiveTaskId: string; members: Array<{ employeeId: string; responsibility: string }> }> = [];
  let templates: Array<{ key: string; title: string; responsibilities: string[]; requiredCapabilities: string[]; defaultUnitTitle?: string; defaultProviderId?: string }> = [
    { key: 'cto', title: 'Chief Technology Officer', responsibilities: ['Lead engineering'], requiredCapabilities: ['plan'], defaultUnitTitle: 'Engineering', defaultProviderId: 'cursor' },
  ];
  const standingAuthority = [
    { id: 'delegate_task', label: 'Delegate tasks' },
    { id: 'prepare_draft', label: 'Prepare draft proposals' },
    { id: 'approve_engineering_qa', label: 'Approve & merge objectively verifiable Engineering work (QA)' },
  ];
  const tasks = previewTasks;
  const events: Array<{ id: string; title: string; category: string; at: string; actorEmployeeId?: string; confidentiality?: string }> = [];
  const intents: Array<{
    id: string;
    employeeId: string;
    kind: string;
    state: string;
    sortOrder: number;
    text: string;
    mode?: string;
    note?: string;
  }> = [];
  const gaps: Array<{
    id: string;
    title: string;
    observedNeed: string;
    status: string;
    reporterEmployeeId?: string;
    resolutionKind?: string;
    resolutionJustification?: string;
    capabilityId?: string;
    requiresDevelopment?: boolean;
    operationalEvidence?: string;
  }> = [];

  const personLabel = (employee: { name?: string; title?: string; positionId?: string }) =>
    employeeLabel(employee, positions.find((item) => item.id === employee.positionId)?.title);

  const desk = () => ({
    organizationId: 'preview-org',
    company: { id: 'preview-org', title: 'Sample company' },
    templates: templates.map((template) => ({ ...template, responsibilities: [...template.responsibilities], requiredCapabilities: [...template.requiredCapabilities] })),
    standingAuthority: standingAuthority.map((item) => ({ ...item })),
    workload: employees.map((employee) => ({
      employeeId: employee.id,
      openAssignments: tasks
        .filter((task) => task.assignment?.assigneeEmployeeId === employee.id && task.assignment.lifecycle && !['completed', 'canceled'].includes(task.assignment.lifecycle))
        .map((task) => ({ id: task.id, title: task.title })),
      recentExecutions: [] as Array<{ id: string; title: string; assignmentTaskId: string }>,
    })),
    snapshot: {
      units: units.map((unit) => ({ ...unit })),
      positions: positions.map((position) => ({ ...position })),
      employees: employees.map((employee) => ({ ...employee })),
      teams: teams.map((team) => ({ ...team, members: team.members.map((member) => ({ ...member })) })),
      proposals: proposals.map((proposal) => ({ ...proposal, operations: proposal.operations.map((operation) => ({ ...operation })) })),
      plans: [],
      executions: [],
      events: events.map((event) => ({ ...event })),
      policies: policies.map((policy) => ({ ...policy })),
      tasks: tasks.map((task) => ({ ...task, assignment: task.assignment ? { ...task.assignment } : undefined })),
      gaps: gaps.map((gap) => ({ ...gap })),
      intents: intents.map((intent) => ({ ...intent })),
    },
    presence: employees.map((employee) => {
      const open = tasks.find((task) => task.assignment?.assigneeEmployeeId === employee.id && task.assignment.lifecycle && !['completed', 'canceled'].includes(task.assignment.lifecycle));
      const executing = open?.assignment?.lifecycle === 'executing';
      return {
        employeeId: employee.id,
        title: personLabel(employee),
        presence: executing ? 'working' : 'idle',
        note: executing ? 'Mock dispatch recorded. Not live-verified.' : open ? 'Assigned, with no execution yet.' : 'No open assignment.',
      };
    }),
    providers: [
      {
        id: 'cursor',
        billing: 'subscription',
        capabilities: ['code'],
        available: true,
        liveVerified: false,
        missingTelemetry: [],
        note: 'Browser preview. Not live verified.',
        runtime: 'coding',
      },
    ],
    runtime: {
      interface: 'running',
      worker: 'not-running',
      providerProcess: 'only-during-an-explicit-dispatch',
      cloud: 'not-claimed',
    },
    criticalPath: [],
    orphans: [],
    cursor: {
      agentCliOnPath: false,
      sdkInstalledInApp: false,
      apiKeyPresent: false,
      liveSession: false,
      unavailable: ['Live assistant stream', 'Tool calls from Cursor', 'File diffs from Cursor', 'Terminal output from Cursor'],
    },
  });

  return {
    snapshot: () => Promise.resolve({ ok: true as const, desk: desk() }),
    command: (input: Record<string, unknown>) => {
      const action = String(input.action ?? '');
      if (action === 'applyTemplate' && input.staff === true) {
        const templateKey = String(input.templateKey ?? '');
        const template = PREVIEW_TEMPLATES[templateKey];
        if (!template) return Promise.resolve({ ok: false as const, message: 'Unknown template.' });
        let unit = units.find((item) => item.title === template.department);
        if (!unit) {
          unit = { id: nextId('unit'), title: template.department, status: 'active' };
          units.push(unit);
        }
        const existing = employees.find((item) => item.title === template.title && item.unitId === unit?.id);
        if (existing) {
          return Promise.resolve({
            ok: true as const,
            desk: desk(),
            focusEmployeeId: existing.id,
            message: `${personLabel(existing)} is already in the organization. No provider was called.`,
          });
        }
        const position = {
          id: nextId('position'),
          title: template.title,
          unitId: unit.id,
          status: 'active',
          templateKey,
          responsibilities: [] as string[],
          requiredCapabilities: [] as string[],
        };
        positions.push(position);
        const nameProvided = Object.prototype.hasOwnProperty.call(input, 'name')
          || Object.prototype.hasOwnProperty.call(input, 'employeeTitle');
        const requestedName = String(input.name ?? input.employeeTitle ?? '').trim();
        const displayName = nameProvided
          ? requestedName
          : (suggestedRoleCodename({ templateKey, title: template.title }) ?? '');
        const employee = {
          id: nextId('employee'),
          title: template.title,
          ...(displayName ? { name: displayName } : {}),
          actorKind: 'virtual',
          unitId: unit.id,
          positionId: position.id,
          status: 'active',
          preferredProviderId: template.provider,
        };
        employees.push(employee);
        const label = employeeLabel({ name: displayName, title: template.title }, template.title);
        appendOrGrowStatusEvent(events, {
          id: nextId('event'),
          title: `${label} joined ${template.department}. Waiting for an instruction. No provider was called.`,
          category: 'status',
          at: new Date().toISOString(),
          actorEmployeeId: employee.id,
          confidentiality: 'business',
        });
        return Promise.resolve({
          ok: true as const,
          desk: desk(),
          focusEmployeeId: employee.id,
          message: `${label} is in ${template.department}. Write to them in the thread. No provider was called.`,
        });
      }
      if (action === 'say') {
        const employee = employees.find((item) => item.id === input.employeeId);
        if (!employee) return Promise.resolve({ ok: false as const, message: 'Select a person first.' });
        const text = String(input.text ?? '').trim();
        if (!text) return Promise.resolve({ ok: false as const, message: 'Write a message first.' });
        const at = new Date().toISOString();
        events.push({ id: nextId('event'), title: text, category: 'instruction', at, actorEmployeeId: employee.id, confidentiality: 'business' });
        const open = tasks.find((task) => task.assignment?.assigneeEmployeeId === employee.id && task.assignment.lifecycle && !['completed', 'canceled'].includes(task.assignment.lifecycle ?? ''));
        let reply = `I already have “${open?.title ?? 'work'}”. No provider was called.`;
        if (text.endsWith('?')) {
          reply = `${personLabel(employee)} is idle. ${open ? `Open assignment: ${open.title}.` : 'No open assignment.'} Taken from the records, not a live model.`;
        } else if (!open) {
          tasks.push({
            id: nextId('task'),
            title: text,
            status: 'inbox',
            assignee: employee.id,
            assignment: { lifecycle: 'accepted', assigneeEmployeeId: employee.id },
          });
          appendOrGrowStatusEvent(events, { id: nextId('event'), title: `Assignment recorded: ${text}`, category: 'status', at, actorEmployeeId: employee.id, confidentiality: 'business' });
          reply = 'Recorded. I am idle with that assignment. Nothing has been sent to a provider. Dispatch when you want it to start.';
        }
        events.push({ id: nextId('event'), title: reply, category: 'reply', at, actorEmployeeId: employee.id, confidentiality: 'business' });
        return Promise.resolve({ ok: true as const, desk: desk(), focusEmployeeId: employee.id, message: reply });
      }
      if (action === 'reportGap') {
        const observedNeed = String(input.observedNeed ?? '').trim();
        if (!observedNeed) return Promise.resolve({ ok: false as const, message: 'Describe the limitation first.' });
        const existing = /subscriber|mailing|newsletter/i.test(observedNeed);
        const prior = gaps.find((gap) => gap.capabilityId === 'mailing-list' && existing);
        if (prior) {
          return Promise.resolve({ ok: true as const, desk: desk(), focusGapId: prior.id, message: 'That limitation is already recorded. No second development effort was opened.' });
        }
        const gap = {
          id: nextId('gap'),
          title: String(input.title ?? observedNeed).slice(0, 80),
          observedNeed,
          status: existing ? 'assessed' : 'proposed',
          reporterEmployeeId: typeof input.reporterEmployeeId === 'string' ? input.reporterEmployeeId : undefined,
          resolutionKind: existing ? 'existing' : 'extension',
          capabilityId: existing ? 'mailing-list' : undefined,
          requiresDevelopment: !existing,
          resolutionJustification: existing
            ? 'Existing capability “Mailing list visibility” covers this. No new code.'
            : 'No existing capability matches. Extend MCC rather than adding a subsystem. No code was changed.',
        };
        gaps.push(gap);
        return Promise.resolve({
          ok: true as const,
          desk: desk(),
          focusGapId: gap.id,
          message: existing
            ? 'Existing capability “Mailing list visibility” covers this. No new code.'
            : 'Capability proposal is awaiting your review. No code was changed.',
        });
      }
      if (action === 'reviewGap') {
        const gap = gaps.find((item) => item.id === input.gapId);
        if (!gap) return Promise.resolve({ ok: false as const, message: 'Capability gap not found.' });
        if (input.decision === 'approve' && gap.requiresDevelopment) gap.status = 'approved';
        if (input.decision === 'reject') gap.status = 'rejected';
        if (input.decision === 'defer') gap.status = 'deferred';
        return Promise.resolve({ ok: true as const, desk: desk(), message: 'Review recorded. The running app was not modified.' });
      }
      if (action === 'verifyOutcome') {
        const gap = gaps.find((item) => item.id === input.gapId);
        if (!gap) return Promise.resolve({ ok: false as const, message: 'Capability gap not found.' });
        const evidence = String(input.operationalEvidence ?? '').trim();
        if (!evidence) return Promise.resolve({ ok: false as const, message: 'Operational evidence is required.' });
        gap.status = 'verified';
        gap.operationalEvidence = evidence;
        return Promise.resolve({ ok: true as const, desk: desk(), message: 'Operational outcome recorded.' });
      }
      if (action === 'closeGap') {
        const gap = gaps.find((item) => item.id === input.gapId);
        if (!gap || gap.status !== 'verified') return Promise.resolve({ ok: false as const, message: 'Close the gap only after operational verification.' });
        gap.status = 'closed';
        return Promise.resolve({ ok: true as const, desk: desk(), message: 'Capability gap closed.' });
      }
      if (action === 'queueIntent' || action === 'editIntent' || action === 'withdrawIntent' || action === 'reorderIntent') {
        const employee = employees.find((item) => item.id === input.employeeId) ?? employees.find((item) => intents.some((intent) => intent.id === input.intentId && intent.employeeId === item.id));
        if (action === 'editIntent' || action === 'withdrawIntent' || action === 'reorderIntent') {
          const intent = intents.find((item) => item.id === input.intentId);
          if (!intent || intent.state !== 'pending') {
            return Promise.resolve({ ok: false as const, message: 'Only a pending instruction can be changed.' });
          }
          if (action === 'withdrawIntent') {
            intent.state = 'withdrawn';
            intent.note = 'Withdrawn before dispatch.';
            return Promise.resolve({ ok: true as const, desk: desk(), focusEmployeeId: intent.employeeId, message: 'Pending instruction withdrawn. The provider never received it.' });
          }
          if (action === 'editIntent') {
            const text = String(input.text ?? '').trim();
            if (!text) return Promise.resolve({ ok: false as const, message: 'Write the instruction first.' });
            intent.text = text;
            intent.note = 'Pending. The provider has not received this follow-up.';
            return Promise.resolve({ ok: true as const, desk: desk(), focusEmployeeId: intent.employeeId, message: 'Pending instruction updated. The provider has not received it.' });
          }
          const pending = intents.filter((item) => item.employeeId === intent.employeeId && item.state === 'pending').sort((a, b) => a.sortOrder - b.sortOrder);
          const index = pending.findIndex((item) => item.id === intent.id);
          const swap = input.direction === 'down' ? pending[index + 1] : pending[index - 1];
          if (swap) {
            const order = intent.sortOrder;
            intent.sortOrder = swap.sortOrder;
            swap.sortOrder = order;
          }
          return Promise.resolve({ ok: true as const, desk: desk(), focusEmployeeId: intent.employeeId, message: 'Queue order updated. Nothing was sent to a provider.' });
        }
        if (!employee) return Promise.resolve({ ok: false as const, message: 'Select a person first.' });
        const text = String(input.text ?? '').trim();
        if (!text) return Promise.resolve({ ok: false as const, message: 'Write the instruction first.' });
        const executing = tasks.some((task) => task.assignment?.assigneeEmployeeId === employee.id && task.assignment.lifecycle === 'executing');
        if (input.kind === 'intervene' && !executing) {
          return Promise.resolve({ ok: false as const, message: 'Nothing is executing, so there is nothing to interrupt. Queue a follow-up, or create a separate assignment.' });
        }
        const order = intents.filter((item) => item.employeeId === employee.id).reduce((max, item) => Math.max(max, item.sortOrder), 0) + 1;
        const pendingDuplicate = intents.some((item) => item.employeeId === employee.id && item.kind === input.kind && item.text === text && item.state === 'pending');
        if (pendingDuplicate) return Promise.resolve({ ok: false as const, message: 'That instruction is already pending. It was not queued twice.' });
        const state = input.kind === 'future_assignment' || (input.kind === 'amendment' && !executing) ? 'delivered' : 'pending';
        if (input.kind === 'future_assignment') {
          tasks.push({
            id: nextId('task'),
            title: text,
            status: 'inbox',
            assignee: employee.id,
            assignment: { lifecycle: 'accepted', assigneeEmployeeId: employee.id },
          });
        }
        if (input.kind === 'amendment' && !executing) {
          const open = tasks.find((task) => task.assignment?.assigneeEmployeeId === employee.id && task.assignment.lifecycle && !['completed', 'canceled'].includes(task.assignment.lifecycle));
          if (!open) return Promise.resolve({ ok: false as const, message: 'There is no open assignment to amend.' });
          open.title = text;
        }
        if (input.kind === 'amendment' && executing) {
          const open = tasks.find((task) => task.assignment?.assigneeEmployeeId === employee.id && task.assignment.lifecycle === 'executing');
          if (!open) return Promise.resolve({ ok: false as const, message: 'There is no open assignment to amend.' });
        }
        intents.push({
          id: nextId('intent'),
          employeeId: employee.id,
          kind: String(input.kind ?? 'follow_up'),
          state,
          sortOrder: order,
          text,
          mode: typeof input.mode === 'string' ? input.mode : 'agent',
          note: state === 'pending' ? 'Pending. The provider has not received this.' : 'On the record. The provider has not received it.',
        });
        const message = input.kind === 'intervene'
          ? 'Intervention is stored. No provider session is attached, so the running execution was not steered and the provider has not received this.'
          : input.kind === 'future_assignment'
            ? 'A separate assignment was created. Nothing was sent to a provider.'
            : input.kind === 'amendment'
              ? (executing
                ? 'Amendment is pending. The running execution still uses the current assignment, and the provider has not received this change.'
                : 'Assignment revised. Nothing was executing, so the change is on the record and was not sent to a provider.')
              : 'Follow-up is queued. The provider has not received it.';
        appendOrGrowStatusEvent(events, { id: nextId('event'), title: message, category: 'status', at: new Date().toISOString(), actorEmployeeId: employee.id, confidentiality: 'business' });
        return Promise.resolve({ ok: true as const, desk: desk(), focusEmployeeId: employee.id, message });
      }
      if (action === 'dispatch') {
        const task = tasks.find((item) => item.id === input.taskId);
        const employee = employees.find((item) => item.id === task?.assignment?.assigneeEmployeeId);
        if (!task || !employee) return Promise.resolve({ ok: false as const, message: 'Assignment or assignee is missing.' });
        if (task.assignment) task.assignment.lifecycle = 'executing';
        appendOrGrowStatusEvent(events, {
          id: nextId('event'),
          title: `${employee.preferredProviderId ?? 'provider'} started “${task.title}”. This preview did not call a network, and it is not live-verified.`,
          category: 'status',
          at: new Date().toISOString(),
          actorEmployeeId: employee.id,
          confidentiality: 'business',
        });
        return Promise.resolve({ ok: true as const, desk: desk(), message: 'Dispatched through the mock provider. This is not a live verification.' });
      }
      const saved = (message: string) => Promise.resolve({ ok: true as const, desk: desk(), message });
      if (action === 'createUnit') {
        const title = String(input.title ?? '').trim();
        if (!title) return Promise.resolve({ ok: false as const, message: 'A department needs a name.' });
        units.push({ id: nextId('unit'), title, status: 'active', ...(typeof input.parentUnitId === 'string' && input.parentUnitId ? { parentUnitId: input.parentUnitId } : {}) });
        return saved(`Department “${title}” created.`);
      }
      if (action === 'updateUnit') {
        const unit = units.find((item) => item.id === input.unitId);
        if (!unit) return Promise.resolve({ ok: false as const, message: 'Department not found.' });
        if (typeof input.title === 'string' && input.title.trim()) unit.title = input.title.trim();
        if (input.status === 'active' || input.status === 'inactive') unit.status = input.status;
        unit.parentUnitId = typeof input.parentUnitId === 'string' && input.parentUnitId ? input.parentUnitId : undefined;
        return saved(`Department “${unit.title}” updated.`);
      }
      if (action === 'createPosition') {
        const title = String(input.title ?? '').trim();
        const unit = units.find((item) => item.id === input.unitId);
        if (!title || !unit) return Promise.resolve({ ok: false as const, message: 'A position needs a title and a department.' });
        positions.push({ id: nextId('position'), title, unitId: unit.id, status: 'active' });
        return saved(`Position “${title}” created. It is vacant until you hire someone into it.`);
      }
      if (action === 'updatePosition') {
        const position = positions.find((item) => item.id === input.positionId);
        if (!position) return Promise.resolve({ ok: false as const, message: 'Position not found.' });
        if (typeof input.title === 'string' && input.title.trim()) position.title = input.title.trim();
        if (typeof input.unitId === 'string' && units.some((item) => item.id === input.unitId)) position.unitId = input.unitId;
        if (input.status === 'active' || input.status === 'inactive') position.status = input.status;
        if (typeof input.templateKey === 'string') position.templateKey = input.templateKey || undefined;
        return saved(`Position “${position.title}” updated.`);
      }
      if (action === 'createEmployee') {
        const position = positions.find((item) => item.id === input.positionId);
        if (!position) return Promise.resolve({ ok: false as const, message: 'Pick an active position for this employee.' });
        const named = typeof input.name === 'string' ? input.name.trim() : '';
        const title = String(input.title ?? '').trim() || position.title;
        employees.push({
          id: nextId('employee'),
          title,
          ...(named ? { name: named } : {}),
          actorKind: input.actorKind === 'human' || input.actorKind === 'service' ? input.actorKind : 'virtual',
          unitId: position.unitId,
          positionId: position.id,
          status: 'active',
          ...(typeof input.reportsToEmployeeId === 'string' && input.reportsToEmployeeId ? { reportsToEmployeeId: input.reportsToEmployeeId } : {}),
          ...(typeof input.preferredProviderId === 'string' && input.preferredProviderId ? { preferredProviderId: input.preferredProviderId } : {}),
        });
        return saved(`${employeeLabel({ name: named, title }, position.title)} hired into “${position.title}”.`);
      }
      if (action === 'draftOrgProposal') {
        const operations = Array.isArray(input.operations) ? input.operations as Array<Record<string, unknown>> : [];
        if (!operations.length) return Promise.resolve({ ok: false as const, message: 'Add at least one structural operation to the proposal.' });
        const proposal = {
          id: nextId('proposal'),
          title: String(input.title ?? 'Organization change'),
          state: 'draft',
          rationale: typeof input.rationale === 'string' ? input.rationale : undefined,
          operations: operations.map((operation) => ({
            ...operation,
            ...(operation.op === 'hire' && !operation.employeeId ? { employeeId: nextId('employee') } : {}),
          })),
        };
        proposals.push(proposal);
        return saved(`Proposal “${proposal.title}” drafted. Submit it for approval when ready.`);
      }
      if (action === 'editProposal') {
        const proposal = proposals.find((item) => item.id === input.proposalId);
        if (!proposal) return Promise.resolve({ ok: false as const, message: 'Proposal not found.' });
        if (typeof input.title === 'string' && input.title.trim()) proposal.title = input.title.trim();
        if (typeof input.rationale === 'string') proposal.rationale = input.rationale;
        if (typeof input.benefit === 'string') proposal.benefit = input.benefit;
        if (typeof input.risks === 'string') proposal.risks = input.risks;
        if (typeof input.costEstimate === 'number') proposal.costEstimate = input.costEstimate;
        return saved('Proposal updated.');
      }
      if (action === 'transitionProposal') {
        const proposal = proposals.find((item) => item.id === input.proposalId);
        if (!proposal) return Promise.resolve({ ok: false as const, message: 'Proposal not found.' });
        const to = String(input.to ?? '');
        if (to === 'approved' && input.asOwner !== true && !employees.some((item) => item.actorKind === 'human' && !item.reportsToEmployeeId && item.status === 'active')) {
          return Promise.resolve({ ok: false as const, message: 'Add yourself as a human employee with no supervisor to approve, or pass asOwner to approve as the library owner.' });
        }
        proposal.state = to;
        return saved(`Proposal is now ${to}.`);
      }
      if (action === 'applyProposal') {
        const proposal = proposals.find((item) => item.id === input.proposalId);
        if (!proposal || proposal.state !== 'approved') return Promise.resolve({ ok: false as const, message: 'Only an approved proposal can be applied.' });
        for (const operation of proposal.operations) {
          if (operation.op === 'hire') {
            employees.push({
              id: String(operation.employeeId ?? nextId('employee')),
              title: String(operation.title ?? 'Employee'),
              ...(typeof operation.name === 'string' ? { name: operation.name } : {}),
              actorKind: operation.actorKind === 'human' || operation.actorKind === 'service' ? operation.actorKind : 'virtual',
              unitId: String(operation.unitId ?? ''),
              positionId: String(operation.positionId ?? ''),
              status: 'active',
              ...(typeof operation.reportsToEmployeeId === 'string' ? { reportsToEmployeeId: operation.reportsToEmployeeId } : {}),
              ...(typeof operation.providerId === 'string' ? { preferredProviderId: operation.providerId } : {}),
            });
          }
          if (operation.op === 'deactivate') {
            const employee = employees.find((item) => item.id === operation.employeeId);
            if (employee) employee.status = 'disabled';
          }
          if (operation.op === 'reparent') {
            const employee = employees.find((item) => item.id === operation.employeeId);
            if (employee) employee.reportsToEmployeeId = typeof operation.reportsToEmployeeId === 'string' ? operation.reportsToEmployeeId : undefined;
          }
          if (operation.op === 'increase_budget') {
            const policy = policies.find((item) => item.id === operation.policyId) ?? policies.find((item) => item.scope === operation.scope && item.scopeId === operation.scopeId);
            if (policy && typeof operation.amount === 'number') policy.monthlyLimit = (policy.monthlyLimit ?? 0) + operation.amount;
          }
        }
        proposal.state = 'applied';
        proposal.appliedSummary = proposal.operations.map((operation) => String(operation.op)).join(', ');
        return saved(`Applied: ${proposal.appliedSummary}.`);
      }
      if (action === 'updateEmployee') {
        const employee = employees.find((item) => item.id === input.employeeId);
        if (!employee) return Promise.resolve({ ok: false as const, message: 'Employee not found.' });
        if (typeof input.name === 'string') {
          const named = input.name.trim();
          if (named) employee.name = named;
          else delete employee.name;
        }
        if (typeof input.title === 'string') employee.title = input.title.trim();
        if (input.actorKind === 'human' || input.actorKind === 'virtual' || input.actorKind === 'service') employee.actorKind = input.actorKind;
        if (input.status === 'active' || input.status === 'paused' || input.status === 'disabled') employee.status = input.status;
        if (input.reportsToEmployeeId === null || input.reportsToEmployeeId === '') delete employee.reportsToEmployeeId;
        else if (typeof input.reportsToEmployeeId === 'string') employee.reportsToEmployeeId = input.reportsToEmployeeId;
        if (input.preferredProviderId === null || input.preferredProviderId === '') delete employee.preferredProviderId;
        else if (typeof input.preferredProviderId === 'string') employee.preferredProviderId = input.preferredProviderId;
        if (typeof input.instructionsDocumentId === 'string') employee.instructionsDocumentId = input.instructionsDocumentId;
        if (Array.isArray(input.standingAuthority)) employee.standingAuthority = input.standingAuthority.map(String);
        if (Array.isArray(input.allowedProjectIds)) employee.allowedProjectIds = input.allowedProjectIds.map(String);
        if (input.knowledgeScope && typeof input.knowledgeScope === 'object') employee.knowledgeScope = input.knowledgeScope as typeof employee.knowledgeScope;
        if (typeof input.positionId === 'string') {
          const position = positions.find((item) => item.id === input.positionId);
          if (position) {
            employee.positionId = position.id;
            employee.unitId = position.unitId;
          }
        }
        if (typeof input.preferredModelId === 'string') employee.preferredModelId = input.preferredModelId;
        return saved(`${personLabel(employee)} updated.`);
      }
      if (action === 'setStatus') {
        const employee = employees.find((item) => item.id === input.employeeId);
        if (!employee) return Promise.resolve({ ok: false as const, message: 'Employee not found.' });
        employee.status = input.status === 'paused' || input.status === 'disabled' ? input.status : 'active';
        return saved(`${personLabel(employee)} is now ${employee.status}.`);
      }
      if (action === 'removeEmployee') {
        const index = employees.findIndex((item) => item.id === input.employeeId);
        if (index < 0) return Promise.resolve({ ok: false as const, message: 'Employee not found.' });
        const [removed] = employees.splice(index, 1);
        for (const other of employees) {
          if (other.reportsToEmployeeId === removed?.id) delete other.reportsToEmployeeId;
        }
        for (const team of teams) {
          team.members = team.members.filter((member) => member.employeeId !== removed?.id);
        }
        return saved(`${personLabel(removed)} was permanently removed from the library.`);
      }
      if (action === 'upsertBudgetPolicy') {
        const scope = typeof input.scope === 'string' ? input.scope : 'employee';
        const scopeId = String(input.scopeId ?? '');
        let policy = policies.find((item) => item.scope === scope && item.scopeId === scopeId);
        const monthly = Number(input.monthlyLimit);
        if (!policy) {
          policy = { id: nextId('policy'), title: String(input.title ?? 'Budget'), scope, scopeId, spent: 0, reserved: 0 };
          policies.push(policy);
        }
        const askedByEmployee = typeof input.actorEmployeeId === 'string' && input.actorEmployeeId.length > 0;
        if (askedByEmployee && Number.isFinite(monthly) && monthly > (policy.monthlyLimit ?? 0)) {
          proposals.push({
            id: nextId('proposal'),
            title: `Budget change for ${policy.title}`,
            state: 'draft',
            operations: [{ op: 'increase_budget', policyId: policy.id, scope, scopeId, amount: monthly - (policy.monthlyLimit ?? 0) }],
          });
          return saved(`Budget increase for “${policy.title}” was drafted as a proposal.`);
        }
        if (Number.isFinite(monthly)) policy.monthlyLimit = monthly;
        return saved(`Budget “${policy.title}” saved.`);
      }
      if (action === 'createTeam') {
        const title = String(input.title ?? '').trim();
        if (!title || !input.objectiveTaskId) return Promise.resolve({ ok: false as const, message: 'A team needs a name and an objective.' });
        teams.push({ id: nextId('team'), title, objectiveTaskId: String(input.objectiveTaskId), members: [] });
        return saved('Assignment team created. Reporting lines are unchanged.');
      }
      if (action === 'addTeamMember') {
        const team = teams.find((item) => item.id === input.teamId);
        if (!team || typeof input.employeeId !== 'string') return Promise.resolve({ ok: false as const, message: 'Pick a team member.' });
        team.members = team.members.filter((item) => item.employeeId !== input.employeeId).concat({ employeeId: input.employeeId, responsibility: String(input.responsibility ?? 'other') });
        return saved('Team member added. Reporting lines are unchanged.');
      }
      if (action === 'removeTeamMember') {
        const team = teams.find((item) => item.id === input.teamId);
        if (!team) return Promise.resolve({ ok: false as const, message: 'Assignment team not found.' });
        team.members = team.members.filter((item) => item.employeeId !== input.employeeId);
        return saved('Team member removed. Reporting lines are unchanged.');
      }
      if (action === 'saveTemplate') {
        const key = String(input.key ?? '').trim();
        const title = String(input.title ?? '').trim();
        if (!key || !title) return Promise.resolve({ ok: false as const, message: 'A template needs a key and a title.' });
        templates = templates.filter((item) => item.key !== key).concat({
          key,
          title,
          responsibilities: Array.isArray(input.responsibilities) ? input.responsibilities.map(String) : [],
          requiredCapabilities: Array.isArray(input.requiredCapabilities) ? input.requiredCapabilities.map(String) : [],
          ...(typeof input.defaultUnitTitle === 'string' ? { defaultUnitTitle: input.defaultUnitTitle } : {}),
          ...(typeof input.defaultProviderId === 'string' ? { defaultProviderId: input.defaultProviderId } : {}),
        });
        return saved(`Template “${title}” saved.`);
      }
      if (action === 'deleteTemplate') {
        templates = templates.filter((item) => item.key !== input.key);
        return saved('Template removed.');
      }
      if (action === 'complete') {
        const task = tasks.find((item) => item.id === input.taskId);
        if (!task?.assignment) return Promise.resolve({ ok: false as const, message: 'Assignment not found.' });
        task.assignment.lifecycle = 'completed';
        task.status = 'completed';
        return saved('Completed from recorded evidence.');
      }
      return Promise.resolve({ ok: false as const, message: 'Browser preview cannot change the library for that action.' });
    },
    saveCredential: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot store credentials.' }),
    capabilityPreview: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run Health Check.' }),
    capabilityRunSimulated: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run Health Check.' }),
    capabilityListRuns: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot list Health Check runs.' }),
    capabilityGetRun: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot open Health Check runs.' }),
    planningList: () => Promise.resolve({ ok: true as const, proposals: [], schedule: { enabled: false } }),
    planningRunReview: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run organisational review.' }),
    planningTransition: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot transition planning proposals.' }),
    planningApprove: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot approve planning proposals.' }),
    planningAdvisorChallenge: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot record advisor challenges.' }),
    planningSetSchedule: () => Promise.resolve({ ok: true as const, schedule: { enabled: false }, message: 'Scheduled review disabled.' }),
    improvementList: () => Promise.resolve({ ok: true as const, cycles: [] }),
    improvementRunReview: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run improvement review.' }),
    improvementTransition: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot transition improvement cycles.' }),
    improvementEvaluate: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot evaluate improvement cycles.' }),
    improvementRollback: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot roll back improvement cycles.' }),
    improvementAdvisorChallenge: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot record advisor challenges.' }),
    dashboardSummary: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot load dashboard summary.' }),
    dashboardRunPreset: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run test presets.' }),
    dashboardStop: () => Promise.resolve({ ok: true as const, message: 'Nothing running in browser preview.' }),
    dashboardSetAutonomy: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot modify autonomy policies.' }),
    evolutionList: () => Promise.resolve({ ok: true as const, proposals: [], supervisorRunning: false, supervisorOwned: false, supervisorMode: 'development' }),
    evolutionDiscover: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run product discovery.' }),
    evolutionApprove: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot approve product proposals.' }),
    evolutionTransition: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot transition product proposals.' }),
    evolutionSync: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot sync supervisor state.' }),
    evolutionEvaluate: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot evaluate product outcomes.' }),
    workList: () => Promise.resolve({ ok: true as const, specs: [] }),
    workGet: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no Work Engine.' }),
    workPreview: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no Work Engine.' }),
    workSubmit: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run work.' }),
    attentionList: () => Promise.resolve({ ok: true as const, items: [], analyses: [], preferences: {}, counts: { open: 0, critical: 0, watching: 0, snoozed: 0, resolved: 0 } }),
    attentionScan: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot scan.' }),
    attentionAct: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot change attention items.' }),
    attentionPropose: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot raise proposals.' }),
    attentionAssign: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot assign work.' }),
    attentionAnalyse: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run analysis.' }),
    attentionCancelAnalysis: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run analysis.' }),
    attentionSetPreferences: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save preferences.' }),
    attentionVerifyReplay: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot verify replay.' }),
    capabilityGraphInventory: () => Promise.resolve({ ok: true as const, graph: { inventory: [], nodes: [], edges: [], capabilities: [], builtAt: '' }, message: 'Browser preview.' }),
    capabilityGraphReadiness: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot assess readiness.' }),
    capabilityGraphResolve: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot resolve capabilities.' }),
    capabilityGraphPlan: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot plan capabilities.' }),
    capabilityGraphUpsert: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save capabilities.' }),
    assumptionsList: () => Promise.resolve({ ok: true as const, assumptions: [], counts: { critical: 0, unverified: 0, contradicted: 0, open: 0 } }),
    assumptionsCreate: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot record assumptions.' }),
    assumptionsExtract: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot extract assumptions.' }),
    assumptionsEvidence: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot attach evidence.' }),
    assumptionsSetStatus: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot change assumptions.' }),
    assumptionsLink: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot link assumptions.' }),
    assumptionsImpact: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot assess impact.' }),
    assumptionsAdvisorBrief: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot brief the Advisor.' }),
    assumptionsForWork: () => Promise.resolve({ ok: true as const, assumptions: [], message: 'Browser preview.' }),
    assumptionsSupersede: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot supersede assumptions.' }),
    preferencesList: () => Promise.resolve({ ok: true as const, preferences: [], latentNeeds: [], counts: { confirmed: 0, inferred: 0, negatives: 0, latent: 0 } }),
    preferencesUpsert: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save preferences.' }),
    preferencesDerive: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot derive preferences.' }),
    preferencesConfirm: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot confirm preferences.' }),
    preferencesOverride: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot override preferences.' }),
    preferencesSetStatus: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot change preferences.' }),
    preferencesSetScope: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot change preference scope.' }),
    preferencesResolveNeed: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot resolve latent needs.' }),
    preferencesBrief: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot brief preferences.' }),
    learningList: () => Promise.resolve({
      ok: true as const,
      observations: [],
      lessons: [],
      experiments: [],
      proposals: [],
      policy: { mode: 'recommend', minSamplesForSupport: 5, maxExperimentCostUsd: 2, cannotExpandPermissions: true },
      dashboard: {
        trends: [],
        evidenceCoverage: { observations: 0, lessons: 0, experimentsCompleted: 0, proposalsOpen: 0 },
        hypotheses: [],
        completedExperiments: [],
        retainedOrReverted: [],
        recommendedNext: [],
        uncertaintyNote: 'Browser preview has no learning evidence.',
      },
    }),
    learningDashboard: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot load learning dashboard.' }),
    learningIngest: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot ingest learning observations.' }),
    learningDerive: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot derive lessons.' }),
    learningSetPolicy: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot change learning policy.' }),
    learningSetLessonStatus: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot change lessons.' }),
    learningDraftExperiment: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot draft experiments.' }),
    learningTransitionExperiment: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot transition experiments.' }),
    learningAttachObservations: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot attach observations.' }),
    learningCompleteExperiment: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot complete experiments.' }),
    learningPromoteProposal: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot promote proposals.' }),
    learningBrief: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot brief organisational learning.' }),
    capabilityPackagesList: () => Promise.resolve({ ok: true as const, packages: [], installs: [] }),
    capabilityPackagesInspect: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot inspect capability packages.' }),
    capabilityPackagesReadiness: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot assess package readiness.' }),
    capabilityPackagesInstall: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot install capability packages.' }),
    capabilityPackagesSetMappings: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot map package roles.' }),
    capabilityPackagesGrantPermission: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot grant package permissions.' }),
    capabilityPackagesUninstall: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot uninstall capability packages.' }),
    capabilityPackagesUninstallImpact: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot assess uninstall impact.' }),
    capabilityPackagesUpgradePreview: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot preview upgrades.' }),
    capabilityPackagesRollback: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot roll back packages.' }),
    capabilityPackagesMaterialiseWorkflow: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot materialise workflows.' }),
    strategicScenariosList: () => Promise.resolve({ ok: true as const, twins: [], scenarios: [], runs: [] }),
    strategicScenariosCaptureTwin: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot capture strategic twins.' }),
    strategicScenariosPropose: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot propose strategic scenarios.' }),
    strategicScenariosSimulate: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot simulate strategic scenarios.' }),
    strategicScenariosSetStatus: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot change scenario status.' }),
    strategicScenariosPromote: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot promote scenario recommendations.' }),
    strategicScenariosAdvisorBrief: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot brief strategic scenarios.' }),
    intelligenceOverview: () => Promise.resolve({
      ok: true as const,
      overview: {
        generatedAt: new Date().toISOString(),
        needsAttention: [],
        inProgress: [],
        blocked: [],
        awaitingApproval: [],
        recentlyCompleted: [],
        recommendations: ['Browser preview — open the desktop app for live operations.'],
        reliability: {
          verifiedDeliveries: 0,
          failedOrBlockedSpecs: 0,
          openAttentionCritical: 0,
          humanInterventionsOpen: 0,
          learningObservations: 0,
          note: 'Browser preview has no live workforce signals.',
        },
        performance: {
          objectiveProgressNotes: [],
          verifiedTaskCompletion: 0,
          openWorkSpecs: 0,
          awaitingApproval: 0,
          attentionOpen: 0,
          learningLessons: 0,
          productProposalsOpen: 0,
          modelCostUsdRecent: 0,
          humanInterventionRequired: 0,
          note: 'Multiple measures — not a single opaque score.',
        },
        unsupported: [],
      },
      trails: [],
      message: 'Browser preview overview.',
    }),
    intelligenceExecutive: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot route executive requests.' }),
    intelligenceScan: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot scan attention.' }),
    intelligenceInvestigate: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot investigate.' }),
    intelligencePropose: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot raise proposals.' }),
    intelligenceResolveCapabilities: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot resolve capabilities.' }),
    intelligenceRecordLearning: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot record learning.' }),
    intelligenceFixtureDemo: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run the fixture demo.' }),
    constitutionGet: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot load the Constitution.' }),
    constitutionBrief: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot brief the Constitution.' }),
    constitutionProposeAmendment: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot propose amendments.' }),
    constitutionDecideAmendment: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot decide amendments.' }),
    constitutionTestPolicy: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot test constitutional policy.' }),
    metacognitionLatest: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot load organisational metacognition.' }),
    metacognitionAssess: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run self-assessment.' }),
    metacognitionPromoteProposal: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot promote metacognition proposals.' }),
    researchList: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot list research campaigns.' }),
    researchGet: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot load research campaigns.' }),
    researchCreate: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create research campaigns.' }),
    researchRetrieveKnowledge: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot retrieve research knowledge.' }),
    researchAddEvidence: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot add research evidence.' }),
    researchMarkConflict: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot mark evidence conflicts.' }),
    researchAddHypothesis: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot add hypotheses.' }),
    researchRecordFinding: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot record findings.' }),
    researchPlanExperiment: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot plan experiments.' }),
    researchCompleteExperiment: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot complete experiments.' }),
    researchPreviewInvestigation: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot preview investigations.' }),
    researchSubmitInvestigation: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot submit investigations.' }),
    researchPreviewPrototype: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot preview prototypes.' }),
    researchSubmitPrototype: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot submit prototypes.' }),
    researchPromoteProposal: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot promote research proposals.' }),
    researchConclude: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot conclude research.' }),
    researchFixtureDemo: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run research fixtures.' }),
    creativeList: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot list media projects.' }),
    creativeGet: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot load media projects.' }),
    creativeTemplates: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot list creative templates.' }),
    creativeCapabilities: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot probe media capabilities.' }),
    creativeCreate: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create media projects.' }),
    creativeAdvance: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot advance media projects.' }),
    creativeRevise: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot revise media projects.' }),
    mediaSubmitImage: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot generate images.' }),
    mediaListJobs: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot list media jobs.' }),
    mediaGetJob: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot load media jobs.' }),
    mediaListAssets: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot list media assets.' }),
    mediaPrepareMeeting: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare meeting notes.' }),
    mediaImportMeeting: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot import meetings.' }),
    mediaListMeetings: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot list meetings.' }),
    resourceOverview: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot load resource economics.' }),
    resourceSyncDemands: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot sync resource demand.' }),
    resourcePlan: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot plan resource allocation.' }),
    resourceApplyPlan: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot apply resource plans.' }),
    resourceRelease: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot release resources.' }),
    resourceRecordActual: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot record resource actuals.' }),
    resourceSetStrategy: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot set resource strategy.' }),
    opportunitiesList: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot list opportunities.' }),
    opportunitiesScan: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot scan opportunities.' }),
    opportunitiesAdvance: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot advance opportunities.' }),
    opportunitiesDecide: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot decide opportunities.' }),
    opportunitiesPromotePlanning: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot promote opportunities.' }),
    opportunitiesPromoteProduct: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot promote product opportunities.' }),
    opportunitiesFixtureDemo: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run opportunity fixtures.' }),
    evolutionOverview: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot load institutional evolution.' }),
    evolutionUpsertSuccession: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save succession plans.' }),
    evolutionActivateBackup: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot activate backups.' }),
    evolutionPreviewHandoff: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot preview handoffs.' }),
    evolutionVerifyHandoff: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot verify handoffs.' }),
    evolutionStartHandoff: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot start handoffs.' }),
    evolutionInterruptHandoff: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot interrupt handoffs.' }),
    evolutionResumeHandoff: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot resume handoffs.' }),
    evolutionCompleteHandoff: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot complete handoffs.' }),
    evolutionReplaceModel: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot replace models.' }),
    evolutionScan: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot scan evolution.' }),
    evolutionDecide: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot decide evolution.' }),
    evolutionApply: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot apply evolution.' }),
    humanAttentionOverview: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot load executive inbox.' }),
    humanAttentionRebuild: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot rebuild executive inbox.' }),
    humanAttentionSetPolicy: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot set interruption policy.' }),
    humanAttentionGroup: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot group approvals.' }),
    humanAttentionDecideBundle: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot decide bundles.' }),
    humanAttentionFeedback: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot record attention feedback.' }),
    causalList: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot list causal experiments.' }),
    causalCreate: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create causal experiments.' }),
    causalTransition: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot transition experiments.' }),
    causalRecordOutcomes: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot record outcomes.' }),
    causalAnalyse: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot analyse experiments.' }),
    causalDecide: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot decide experiments.' }),
    causalFixtureDemo: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run causal fixtures.' }),
    externalWorldOverview: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot load external intelligence.' }),
    externalWorldSetPolicy: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot set monitoring policy.' }),
    externalWorldCancelMonitoring: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot cancel monitoring.' }),
    externalWorldSuggestInterests: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot suggest watches.' }),
    externalWorldAddInterest: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot add watches.' }),
    externalWorldConfirmCostly: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot confirm costly watches.' }),
    externalWorldToggleInterest: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot toggle watches.' }),
    externalWorldUpsertSource: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save sources.' }),
    externalWorldRefreshFixtures: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot refresh fixtures.' }),
    externalWorldPropose: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot propose responses.' }),
    externalWorldDismiss: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot dismiss developments.' }),
    externalWorldExplain: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot explain relevance.' }),
    hitlListPending: () => Promise.resolve({ ok: true as const, actions: [], message: 'Browser preview — no HITL actions.' }),
    hitlDecide: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot decide HITL actions.' }),
    hitlSubmit: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot submit HITL actions.' }),
    computerUseList: () => Promise.resolve({ ok: true, sessions: [] }),
    computerUseGet: () => Promise.resolve({ ok: true }),
    computerUseRequest: () => Promise.resolve({ ok: false, message: 'Browser preview cannot request Computer Use sessions.' }),
    computerUseApprove: () => Promise.resolve({ ok: false, message: 'Browser preview cannot approve Computer Use sessions.' }),
    computerUseReject: () => Promise.resolve({ ok: false, message: 'Browser preview cannot reject Computer Use sessions.' }),
    computerUseAction: () => Promise.resolve({ ok: false, message: 'Browser preview cannot execute Computer Use actions.' }),
    computerUseClose: () => Promise.resolve({ ok: true }),
    computerUseEmergencyStop: () => Promise.resolve({ ok: true, stoppedCount: 0 }),
    newsOverview: () => Promise.resolve({
      ok: true as const,
      store: { config: { refreshInterval: '12h', aiMode: 'filtered', aiBudgetPerRefresh: 12, interestKeywords: [] }, feeds: [], items: [], updatedAt: new Date().toISOString() },
      scheduleSummary: 'Check feeds approximately 2 times per day. Only relevant candidates enter AI analysis.',
      message: 'Browser preview — news is local to Electron.',
    }),
    newsSetConfig: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot change news config.' }),
    newsUpsertFeed: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save feeds.' }),
    newsRemoveFeed: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot remove feeds.' }),
    newsUpsertFolder: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save folders.' }),
    newsUpsertProfile: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save profiles.' }),
    newsRemoveProfile: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot remove profiles.' }),
    newsImportOpml: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot import OPML.' }),
    newsExportOpml: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot export OPML.' }),
    newsDiscover: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot discover feeds.' }),
    newsRefresh: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot refresh feeds.' }),
    newsSetItemFlags: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot flag items.' }),
    newsSearch: () => Promise.resolve({ ok: true as const, items: [], message: 'Browser preview.' }),
    newsCreateDigest: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create digests.' }),
    newsProposeActions: () => Promise.resolve({ ok: true as const, proposals: [], message: 'Browser preview.' }),
    newsFolioOverview: () => Promise.resolve({
      ok: true as const,
      vaultDir: 'workforce/news-folio',
      vault: { topics: [], sources: [], articles: [] },
      message: 'Browser preview — the Folio vault is on the home library.',
    }),
    newsFolioSaveTopic: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save Folio topics.' }),
    newsFolioDeleteTopic: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot delete Folio topics.' }),
    newsFolioReorderTopics: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot reorder Folio topics.' }),
    newsFolioSaveSource: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save Folio sources.' }),
    newsFolioRemoveSource: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot remove Folio sources.' }),
    newsFolioTestSource: () => Promise.resolve({ ok: false as const, error: 'Browser preview cannot test feeds.' }),
    newsFolioSetArticle: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot update Folio articles.' }),
    newsFolioMarkAllRead: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot archive Folio articles.' }),
    newsFolioGetMarkdown: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot read vault Markdown.' }),
    newsFolioSummarizeArticle: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot summarize articles.' }),
    newsFolioRecategorize: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot recategorize the vault.' }),
    newsFolioRefresh: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot refresh the Folio vault.' }),
    newsFolioSeedDefaults: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot seed starter feeds.' }),
    newsFolioImportVault: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot import a vault folder.' }),
    newsFolioGenerateTopic: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot generate topics with AI.' }),
    newsFolioCreateTopicFromAi: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create AI topics.' }),
    newsFolioFetchFullArticle: () => Promise.resolve({ ok: true as const, updated: false, message: '' }),
    channelsOverview: () => Promise.resolve({
      ok: true as const,
      store: { channels: [], opportunities: [], gaps: [], config: {}, updatedAt: new Date().toISOString() },
      prioritised: [],
      lowHanging: [],
      message: 'Browser preview — channel intelligence is local to Electron.',
    }),
    channelsUpsert: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save channels.' }),
    channelsRemove: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot remove channels.' }),
    channelsRescore: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot rescore.' }),
    channelsAnalyseGaps: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot analyse gaps.' }),
    channelsUpsertOpportunity: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save opportunities.' }),
    channelsSetOpportunityStatus: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot update opportunities.' }),
    channelsLinkCampaign: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot link campaigns.' }),
    channelsIngestNews: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot ingest news.' }),
    reviewBoardState: () => Promise.resolve({ ok: false as const, message: 'The Review Board needs the desktop app.' }),
    reviewBoardGet: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no reviews.' }),
    reviewBoardExample: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no demonstration reviews.' }),
    reviewBoardSuggest: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot suggest panels.' }),
    reviewBoardEstimate: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot estimate reviews.' }),
    reviewBoardSubmit: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run reviews.' }),
    reviewBoardCancel: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot cancel reviews.' }),
    reviewBoardRerun: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run reviews.' }),
    reviewBoardCompare: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot compare reviews.' }),
    reviewBoardSaveHat: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save hats.' }),
    reviewBoardCreateHat: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create hats.' }),
    reviewBoardDuplicateHat: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save hats.' }),
    reviewBoardSetHatStatus: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save hats.' }),
    reviewBoardDeleteHat: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot delete hats.' }),
    reviewBoardSavePersonality: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save personalities.' }),
    reviewBoardDeletePersonality: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot delete personalities.' }),
    reviewBoardSavePreset: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save presets.' }),
    reviewBoardDecideRecommendation: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot record decisions.' }),
    reviewBoardRecordFeedback: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot record feedback.' }),
    reviewBoardCalibration: () => Promise.resolve({ ok: true as const, calibration: [] }),
    reviewBoardUpdateSettings: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save settings.' }),
    editorialLoopState: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no Editorial cycles.' }),
    editorialLoopGet: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no Editorial cycles.' }),
    editorialLoopStart: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run Editorial cycles.' }),
    marketingEngineOverview: () =>
      Promise.resolve({
        ok: true as const,
        store: { runs: [], config: {}, updatedAt: new Date().toISOString() },
        message: 'Browser preview — marketing engine is local to Electron.',
      }),
    marketingEnginePropose: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot propose campaigns.' }),
    marketingEngineApprovePrep: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot approve preparation.' }),
    marketingEngineSubmitHitl: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot submit HITL.' }),
    marketingEngineDecideItem: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot decide items.' }),
    marketingEngineAcceptanceDemo: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run acceptance demo.' }),
    marketingEnginePrepareTop: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare campaigns.' }),
    marketingEngineWriteItem: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save drafts.' }),
    marketingEngineSubmitItems: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot submit for approval.' }),
    marketingEngineRecordResult: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot record results.' }),
    marketingEngineRecommendNext: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot recommend campaigns.' }),
    resilienceOverview: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot load resilience.' }),
    resilienceReportIncident: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot report incidents.' }),
    resilienceRecoverIncident: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot recover incidents.' }),
    resilienceIntegrityCheck: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run integrity checks.' }),
    resilienceRecordBackup: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot record backups.' }),
    resilienceStartDeployPlan: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot start deploy plans.' }),
    resilienceAdvanceGate: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot advance deploy gates.' }),
    resilienceProviderFailover: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot failover providers.' }),
    resilienceEnqueueWork: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot enqueue recovery jobs.' }),
    resilienceFaultDemo: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run fault demos.' }),
    autonomyLabOverview: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot load Autonomy Lab.' }),
    autonomyLabCreate: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create campaigns.' }),
    autonomyLabStart: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot start campaigns.' }),
    autonomyLabPause: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot pause campaigns.' }),
    autonomyLabResume: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot resume campaigns.' }),
    autonomyLabCancel: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot cancel campaigns.' }),
    autonomyLabAcceptanceDemo: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run acceptance demos.' }),
    autonomyLabCompare: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot compare campaigns.' }),
    benchmarkSuiteOverview: () =>
      Promise.resolve({ ok: false as const, message: 'Browser preview cannot load the Benchmark Suite.' }),
    benchmarkSuiteListScenarios: () =>
      Promise.resolve({ ok: false as const, message: 'Browser preview cannot list benchmark scenarios.' }),
    benchmarkSuiteRunDeterministic: () =>
      Promise.resolve({ ok: false as const, message: 'Browser preview cannot run benchmarks.' }),
    benchmarkSuiteCompare: () =>
      Promise.resolve({ ok: false as const, message: 'Browser preview cannot compare benchmark runs.' }),
    competencyReadinessOverview: () =>
      Promise.resolve({ ok: false as const, message: 'Browser preview cannot load competency readiness.' }),
    competencyReadinessPassport: () =>
      Promise.resolve({ ok: false as const, message: 'Browser preview cannot load passports.' }),
    competencyReadinessAssess: () =>
      Promise.resolve({ ok: false as const, message: 'Browser preview cannot assess missions.' }),
    competencyReadinessListAssessments: () =>
      Promise.resolve({ ok: false as const, message: 'Browser preview cannot list assessments.' }),
    chatAttachmentsGetDraft: () =>
      Promise.resolve({
        ok: true as const,
        draft: { prompt: '', attachments: [], mode: 'agent' },
        summary: { count: 0, totalBytes: 0, label: '0 attachments' },
      }),
    transcribeAudio: () =>
      Promise.resolve({ ok: false as const, message: 'Desktop audio transcription requires the Electron app.' }),
    chatAttachmentsUpdatePrompt: () => Promise.resolve({ ok: true as const, draft: { prompt: '', attachments: [] } }),
    chatAttachmentsStagePaths: () =>
      Promise.resolve({
        ok: true as const,
        draft: { prompt: '', attachments: [] },
        summary: { count: 0, totalBytes: 0, label: '0 attachments' },
        added: 0,
      }),
    chatAttachmentsStageClipboard: () =>
      Promise.resolve({
        ok: true as const,
        draft: { prompt: '', attachments: [] },
        summary: { count: 0, totalBytes: 0, label: '0 attachments' },
      }),
    chatAttachmentsRemove: () =>
      Promise.resolve({
        ok: true as const,
        draft: { prompt: '', attachments: [] },
        summary: { count: 0, totalBytes: 0, label: '0 attachments' },
      }),
    chatAttachmentsReorder: () =>
      Promise.resolve({
        ok: true as const,
        draft: { prompt: '', attachments: [] },
        summary: { count: 0, totalBytes: 0, label: '0 attachments' },
      }),
    chatAttachmentsClear: () => Promise.resolve({ ok: true as const, cleared: true }),
    chatAttachmentsOpenPreview: () => Promise.resolve({ ok: true as const, opened: true }),
    chatAttachmentsReadPreview: () => Promise.resolve({ ok: false as const, message: 'Preview unavailable in browser mock.' }),
    workAdvance: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run work.' }),
    workDecide: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run work.' }),
    workCancel: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run work.' }),
    workRetry: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run work.' }),
    workReassign: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run work.' }),
    workReviewRecordFinding: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot record review findings.' }),
    workReviewResolveFinding: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot resolve review findings.' }),
    workRevise: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run work.' }),
    modelsGetState: () => Promise.resolve({
      ok: true as const,
      store: { version: '1.0.0', entries: [], defaultPolicy: { preference: 'balanced', maxRetries: 2, maxEscalationDepth: 2 }, routingHistory: [], outcomes: [], lifecycleEvents: [] },
      evaluations: [],
      evaluationProposals: [],
      advisorRecommendations: [],
    }),
    modelsRefresh: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot refresh model discovery.' }),
    modelsSetPolicy: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save routing policy.' }),
    modelsSetEmployeeConstraints: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save employee constraints.' }),
    modelsSetPricing: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot override model pricing.' }),
    modelsSetAvailability: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot update model availability.' }),
    modelsRoutePreview: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot preview adaptive routing.' }),
    modelsRunEvaluation: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run model evaluations.' }),
    modelsProposeLifecycle: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot propose lifecycle updates.' }),
  };
}

const MOCK_LIBRARY: EntitySummary[] = [
  { id: 'MMG-IP-01ARZ3NDEKTSV4RRFFQ69G5FAV', entityType: 'ip', path: 'ip/harborlight', title: 'Harborlight Press', status: 'active' },
  { id: 'MMG-IP-01ARZ3NDEKTSV4RRFFQ69G5FAW', entityType: 'ip', path: 'ip/frameworks', title: 'Frameworks', status: 'active' },
  { id: 'MMG-ASSET-01ARZ3NDEKTSV4RRFFQ69G5FAV', entityType: 'asset', path: 'assets/diagram', title: 'Sample diagram', status: 'active', ipId: 'MMG-IP-01ARZ3NDEKTSV4RRFFQ69G5FAV' },
  { id: 'MMG-ASSET-01ARZ3NDEKTSV4RRFFQ69G5FAX', entityType: 'asset', path: 'assets/cover', title: 'Cover photo', status: 'active', ipId: 'MMG-IP-01ARZ3NDEKTSV4RRFFQ69G5FAV' },
  {
    id: 'MMG-ASSET-01ARZ3NDEKTSV4RRFFQ69G5FAW',
    entityType: 'asset',
    path: 'assets/framework-notes',
    title: 'Framework notes',
    status: 'active',
    assetType: 'documentation',
    ipId: 'MMG-IP-01ARZ3NDEKTSV4RRFFQ69G5FAW',
    openLink: { id: 'notes', kind: 'document', value: 'mmg://documents/preview/notes' },
  },
  { id: 'MMG-ASSET-01ARZ3NDEKTSV4RRFFQ69G5FB0', entityType: 'asset', path: 'ip/harborlight/assets/paper', title: 'Sample field note', status: 'active', assetType: 'scientific_paper', ipId: 'MMG-IP-01ARZ3NDEKTSV4RRFFQ69G5FAV' },
  { id: 'MMG-PUB-01ARZ3NDEKTSV4RRFFQ69G5FAV', entityType: 'publication', path: 'publications/agency', title: 'Agency paper', status: 'active' },
  {
    id: 'MMG-SOURCE-01ARZ3NDEKTSV4RRFFQ69G5FB0',
    entityType: 'source',
    path: 'ip/harborlight/assets/paper/sources/field-note.json',
    title: 'Field note repository',
    assetId: 'MMG-ASSET-01ARZ3NDEKTSV4RRFFQ69G5FB0',
  },
  { id: 'MMG-PUB-01ARZ3NDEKTSV4RRFFQ69G5FB0', entityType: 'publication', path: 'ip/harborlight/assets/paper/publications/archive', title: 'Sample field note — archive', status: 'draft', assetId: 'MMG-ASSET-01ARZ3NDEKTSV4RRFFQ69G5FB0' },
  { id: 'MMG-CAMP-01ARZ3NDEKTSV4RRFFQ69G5FAV', entityType: 'campaign', path: 'campaigns/spring', title: 'Spring launch', status: 'active' },
];

const MOCK_DETAILS: Record<string, { summary: EntitySummary; record: Record<string, unknown>; absolutePath: string; revision: string }> = {
  'MMG-ASSET-01ARZ3NDEKTSV4RRFFQ69G5FAW': {
    summary: MOCK_LIBRARY.find((row) => row.id === 'MMG-ASSET-01ARZ3NDEKTSV4RRFFQ69G5FAW')!,
    record: {
      entityType: 'asset',
      title: 'Framework notes',
      assetType: 'documentation',
      ipId: 'MMG-IP-01ARZ3NDEKTSV4RRFFQ69G5FAW',
      status: 'active',
      links: [{ id: 'notes', kind: 'document', value: 'mmg://documents/preview/notes' }],
    },
    absolutePath: 'C:/library/assets/framework-notes/asset.json',
    revision: '1',
  },
  'MMG-SOURCE-01ARZ3NDEKTSV4RRFFQ69G5FB0': {
    summary: MOCK_LIBRARY.find((row) => row.id === 'MMG-SOURCE-01ARZ3NDEKTSV4RRFFQ69G5FB0')!,
    record: {
      entityType: 'source',
      title: 'Field note repository',
      sourceType: 'git_repository',
      managementMode: 'external_reference',
      assetId: 'MMG-ASSET-01ARZ3NDEKTSV4RRFFQ69G5FB0',
      remote: { url: 'https://example.com/field-note' },
    },
    absolutePath: 'C:/library/ip/harborlight/assets/paper/sources/field-note.json',
    revision: '1',
  },
  'MMG-ASSET-01ARZ3NDEKTSV4RRFFQ69G5FB0': {
    summary: MOCK_LIBRARY.find((row) => row.id === 'MMG-ASSET-01ARZ3NDEKTSV4RRFFQ69G5FB0')!,
    record: {
      entityType: 'asset',
      title: 'Sample field note',
      assetType: 'scientific_paper',
      ipId: 'MMG-IP-01ARZ3NDEKTSV4RRFFQ69G5FAV',
      status: 'active',
    },
    absolutePath: 'C:/library/ip/harborlight/assets/paper/asset.json',
    revision: '1',
  },
  'MMG-PUB-01ARZ3NDEKTSV4RRFFQ69G5FB0': {
    summary: MOCK_LIBRARY.find((row) => row.id === 'MMG-PUB-01ARZ3NDEKTSV4RRFFQ69G5FB0')!,
    record: {
      entityType: 'publication',
      title: 'Sample field note — archive',
      assetId: 'MMG-ASSET-01ARZ3NDEKTSV4RRFFQ69G5FB0',
      platform: 'researchgate',
      status: 'draft',
    },
    absolutePath: 'C:/library/ip/harborlight/assets/paper/publications/archive.json',
    revision: '1',
  },
};

function defaultForMethod(method: string): unknown {
  const m = method.toLowerCase();
  if (m === 'readmailinglist') {
    return {
      configured: false,
      ok: false,
      message: 'This browser preview cannot reach a website.',
    };
  }
  if (
    m === 'metricsschedulerstatus' ||
    m === 'configuremetricsscheduler' ||
    m === 'runmetricsschedulernow'
  ) {
    return {
      ...DEFAULT_SETTINGS.marketingMetricsScheduler,
      queueLimit: 10,
      runningCampaignId: null,
    };
  }
  if (m === 'syncpromotionmetrics' || m === 'synccampaignmetrics') {
    return {
      ok: false,
      operationId: 'browser-mock',
      scope:
        m === 'syncpromotionmetrics'
          ? { kind: 'promotion', promotionId: '' }
          : {
              kind: 'campaign',
              campaignId: '',
              promotionIds: [],
              totalPromotionCount: 0,
              omittedPromotionCount: 0,
            },
      state: 'failed',
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      counts: {
        promotionsRequested: 0,
        promotionsSucceeded: 0,
        promotionsPartial: 0,
        promotionsFailed: 0,
        postsFetched: 0,
        definitionsCreated: 0,
        observationsCreated: 0,
        observationsUnchanged: 0,
        observationsCorrected: 0,
        unknownMetrics: 0,
        writeFailures: 0,
      },
      unknownKeys: [],
      promotions: [],
      warnings: [],
      error: { code: 'unavailable', message: MOCK_FAIL.message },
    };
  }
  if (m === 'getcampaignperformancesummary') {
    return {
      ok: true,
      summary: {
        campaignId: '',
        generatedAt: new Date().toISOString(),
        promotionCount: 0,
        metrics: [],
        attributionPreparation: {
          state: 'not_prepared',
          analyticsSourceConfigured: false,
          observedVisits: false,
          observedConversions: false,
          promotions: [],
          webObservations: [],
          notice:
            'Tracking parameters prepare future attribution; no analytics source is available in the browser mock.',
        },
      },
    };
  }
  if (m === 'getcampaigninsightssummary') {
    return {
      ok: true,
      summary: {
        taskVersion: 'marketing-analysis-v1',
        campaignId: '',
        generatedAt: new Date().toISOString(),
        reviewBacklog: [],
        freshness: {
          fresh: 0,
          stale: 0,
          unavailable: 0,
          staleAfterMs: 86_400_000,
        },
        metrics: [],
        warnings: ['Browser mock: no canonical marketing observations are available.'],
      },
    };
  }
  if (m === 'bufferstatus') {
    return {
      connected: false,
      encryptionAvailable: true,
      organizations: [],
      channels: [],
      mappings: [],
      usage: {
        sessionRequests: 0,
        sessionSuppressed: 0,
        byOperation: [],
      },
    };
  }
  if (m.includes('status') || m === 'safemode' || m === 'setsafemode') {
    return { safeMode: false, reasons: [] };
  }
  if (
    m.startsWith('list') ||
    m.endsWith('list') ||
    m.includes('universes') ||
    m.includes('bindings') ||
    m === 'query' ||
    m === 'analyse' ||
    m === 'timeline' ||
    m === 'availability' ||
    m === 'audit'
  ) {
    return [];
  }
  if (m.includes('diagnostics')) {
    return { entityCount: 0, byType: [], relationshipCount: 0, findingCount: 0, rebuildMs: 0 };
  }
  if (m === 'get') return null;
  if (m === 'generate') return { title: 'Report', markdown: '_Browser mock — no data._' };
  if (m === 'providerperformance') {
    return { providerId: '', completedJobs: 0, avgScore: null, onTimeRate: null };
  }
  return MOCK_FAIL;
}

function proxyMethods(implemented: Record<string, unknown>): unknown {
  return new Proxy(implemented, {
    get(target, prop: string) {
      if (prop in target) return target[prop as keyof typeof target];
      if (prop === 'then') return undefined;
      return (..._args: unknown[]) => Promise.resolve(defaultForMethod(prop));
    },
  });
}

const MOCK_DOCUMENTS: Record<string, { name: string; kind: 'markdown' | 'json' | 'html' | 'css' | 'xml' | 'csv' | 'javascript' | 'text'; text: string }> = {
  'browser-preview://docs/notes.md': { name: 'notes.md', kind: 'markdown', text: '# Notes\n\nHello\n' },
  'browser-preview://docs/data.json': { name: 'data.json', kind: 'json', text: '{\n  "ok": true\n}\n' },
  'browser-preview://docs/page.html': { name: 'page.html', kind: 'html', text: '<!doctype html>\n<html><body><p>Hello</p></body></html>\n' },
  'browser-preview://docs/style.css': { name: 'style.css', kind: 'css', text: 'body {\n  color: #222;\n}\n' },
  'browser-preview://docs/feed.xml': { name: 'feed.xml', kind: 'xml', text: '<feed>\n  <title>Notes</title>\n</feed>\n' },
  'browser-preview://docs/table.csv': { name: 'table.csv', kind: 'csv', text: 'name,role\nAda,curator\n' },
  'browser-preview://docs/app.js': { name: 'app.js', kind: 'javascript', text: 'export const ready = true;\n' },
  'browser-preview://docs/description.txt': { name: 'description.txt', kind: 'text', text: 'A short description.\n' },
};

function mockDocumentCatalogue() {
  return {
    $schema: 'mmg://schemas/documents-catalogue/2.0.0',
    schemaVersion: '2.0.0' as const,
    categories: [{ id: 'preview', title: 'Preview', rootFolder: 'browser-preview://docs', entries: [] as [] }],
  };
}

const MOCK_DOCUMENT_ENTRY_IDS: Record<string, string> = {
  'notes.md': 'notes',
  'data.json': 'data',
};

function mockDocumentTree() {
  return Object.entries(MOCK_DOCUMENTS).map(([absolutePath, file]) => ({
    name: file.name,
    relativePath: file.name,
    kind: 'file' as const,
    absolutePath,
    ...(MOCK_DOCUMENT_ENTRY_IDS[file.name] ? { entryId: MOCK_DOCUMENT_ENTRY_IDS[file.name] } : {}),
  }));
}

function mockDocumentDataUrl(text: string, mime: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `data:${mime};base64,${btoa(binary)}`;
}

function makeNamespace(): unknown {
  return new Proxy(
    {},
    {
      get(_target, prop: string) {
        if (prop === 'then') return undefined;
        return (..._args: unknown[]) => Promise.resolve(defaultForMethod(prop));
      },
    },
  );
}

const MEANINGFULNESS_BLOG = 'MMG-BLOG-01ARZ3NDEKTSV4RRFFQ69G5FB1';

const JOURNAL_STATUS = {
  blogId: MEANINGFULNESS_BLOG,
  blogTitle: 'Meaningfulness — Journal',
  blogStatus: 'enabled' as const,
  description: '',
  configured: false,
  encryptionAvailable: true,
  endpoint: '',
  publicationBucket: '',
  mediaBucket: '',
  prefix: 'journal',
  mediaPrefix: 'journal/media',
  publicBaseUrl: '',
  siteOrigin: '',
  publicPathPattern: '/blog/f/{slug}',
  articleApiPattern: '/api/journal/article/{slug}',
  topics: ['Field notes'],
  remixTargets: [] as Array<{ id: string; label: string }>,
  timeOffset: '+00:00',
  guidanceDocumentId: '',
  defaultIpId: '',
  defaultAssetIds: [] as string[],
  writesEnabled: false,
  lastTestAt: null,
  lastTestResult: 'untested' as const,
  lastTestMessage: 'Browser mock does not connect to R2.',
};

function mockCoverUrl(featuredImage: string | undefined): string | null {
  if (!featuredImage?.trim()) return null;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect fill="#3d6b8a" width="64" height="64"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function mockMedia(syncState: 'synced' | 'modified' | 'local_only') {
  const color = syncState === 'modified' ? '#8f3d3d' : syncState === 'local_only' ? '#8a6a22' : '#2f5870';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="440"><rect fill="${color}" width="100%" height="100%"/></svg>`;
  return {
    key: syncState === 'local_only' ? '' : `validation/media/${syncState}.jpg`,
    localName: `${syncState}.jpg`,
    fileName: `${syncState}.jpg`,
    publicUrl: syncState === 'local_only' ? '' : `https://example.com/${syncState}.jpg`,
    previewUrl: `data:image/svg+xml,${encodeURIComponent(svg)}`,
    contentType: 'image/jpeg',
    size: 1200,
    lastModified: null,
    referencedBy: [] as string[],
    syncState,
  };
}

function mockRecordIdentity(record: Record<string, unknown>, field: string, index: number): string {
  const primary = record[field];
  if (typeof primary === 'string' && primary.trim()) return primary;
  if (typeof primary === 'number' && Number.isFinite(primary)) return String(primary);
  if (typeof record.id === 'string' && record.id.trim()) return record.id;
  if (typeof record.group === 'string' && record.group.trim()) return `group:${record.group}`;
  return `index:${index}`;
}

function createSoeMock() {
  const northId = 'MMG-SOE-01ARZ3NDEKTSV4RRFFQ69G5FC1';
  const southId = 'MMG-SOE-01ARZ3NDEKTSV4RRFFQ69G5FC2';
  const sections: Record<string, Record<string, { sha: string; records: Array<Record<string, unknown>> }>> = {
    [northId]: {
      'characters.en.json': {
        sha: 'north-characters',
        records: [{
          id: 'ada',
          name: 'Ada',
          role: 'protagonist',
          description: 'Keeps an unknown field through the editor.',
          affiliation: ['North'],
          extra: { keep: true },
          firstMention: 0,
        }, {
          id: 'ada',
          name: 'Ada (Later)',
          role: 'protagonist',
          description: 'Revealed after book two.',
          affiliation: ['North'],
          firstMention: 2,
        }],
      },
      'factions.en.json': {
        sha: 'north-factions',
        records: [{ id: 'house', name: 'House', description: 'A faction card.', document: '/docs/charter.html' }],
      },
      'glossary.en.json': {
        sha: 'north-glossary',
        records: [{ id: 'term', term: 'Codex', definition: 'A published snapshot.' }],
      },
      'timeline.en.json': {
        sha: 'north-timeline',
        records: [{ id: 'founding', title: 'Founding', description: 'The record begins.', dateDecimal: 0 }],
      },
      'magocracy.en.json': {
        sha: 'north-magocracy',
        records: [{
          id: 'gilded-syndicate',
          name: 'The Gilded Syndicate',
          description: 'The masters of the Diabolic Arts (Contracts & Space). They run the Gilded Spire, the banks, and the trade routes.',
        }],
      },
      'artifacts.en.json': {
        sha: 'north-artifacts',
        records: [{
          id: 'eternals',
          name: 'Eternals (Class IV)',
          description: 'Regalia that outlasts the wearer. Class IV items are traded, never merely owned.',
        }],
      },
      'document-categories.en.json': {
        sha: 'north-categories',
        records: [
          { group: 'Governance', subgroups: ['Council Decrees'] },
          { group: 'Economy', subgroups: ['Luxury'] },
        ],
      },
      'archives.en.json': {
        sha: 'north-archives',
        records: [{
          id: 'auction-catalog-gilded',
          title: "Auction Lot 774: 'Pre-Collapse' Curios",
          classification: 'Commercial Catalog',
          origin: 'Gilded Spire Auction House',
          date: 'Current Season',
          documentType: 'Sales Catalog',
          clearanceLevel: 'Invitation Only',
          status: 'Sold',
          summary: 'A page from a high-end auction catalog listing powerful artifacts for sale to the highest bidder. It contrasts sharply with the Memory Market ledger, showing the immense wealth of the elite.',
          provisions: [
            { title: 'Lot A: The Singing Sword', details: ['Class: Ancient (Purple).', 'Effect: Blade vibrates at a frequency that shatters glass.', 'Starting Bid: 50,000 M-Creds.'] },
            { title: "Lot B: Vial of 'Emperor's Breath'", details: ['Class: Volatile (Blue).', 'Effect: Cures any poison.', 'Starting Bid: 10,000 M-Creds.'] },
          ],
          notes: ['All items certified by the Magistratum.', 'No refunds on cursed items.'],
          annotation: { content: 'They sell history to decorate their mantles. We sell history to survive.', attribution: 'Lyra' },
          relatedDocuments: [
            { type: 'magocracy', id: 'gilded-syndicate' },
            { type: 'artifacts', id: 'eternals' },
          ],
          category: { group: 'Economy', subgroup: 'Luxury' },
        }],
      },
    },
    [southId]: {
      'glossary.en.json': {
        sha: 'south-glossary',
        records: [{ id: 'south', term: 'South', definition: 'A second SOE with a different section list.' }],
      },
    },
  };
  const summaries = [
    {
      id: northId,
      title: 'North Codex',
      slug: 'north',
      description: '',
      siteOrigin: 'https://north.example',
      endpoint: 'https://example.r2.cloudflarestorage.com',
      bucket: 'codex-north',
      namespace: 'north',
      datasetFiles: Object.keys(sections[northId]!),
      sourceGeneration: 4,
      isolatedGeneration: null,
    },
    {
      id: southId,
      title: 'South Codex',
      slug: 'south',
      description: '',
      siteOrigin: 'https://south.example',
      endpoint: 'https://example.r2.cloudflarestorage.com',
      bucket: 'codex-south',
      namespace: 'south',
      datasetFiles: Object.keys(sections[southId]!),
      sourceGeneration: null,
      isolatedGeneration: null,
    },
  ];
  const assets: Record<string, Array<{ publicPath: string; absolutePath: string; cached: boolean; bytes: number }>> = {
    [northId]: [
      { publicPath: '/docs/note.html', absolutePath: '', cached: true, bytes: 12 },
      { publicPath: '/pdfs/brief.pdf', absolutePath: '', cached: true, bytes: 8 },
    ],
  };
  const previewFor = (publicPath: string) => {
    if (publicPath.endsWith('.html')) {
      return Promise.resolve({
        ok: true as const,
        kind: 'html' as const,
        mime: 'text/html',
        dataUrl: 'data:text/html;base64,PHA+Tm90ZTwvcD4=',
        fileName: 'note.html',
        sizeBytes: 12,
      });
    }
    return Promise.resolve({
      ok: true as const,
      kind: 'pdf' as const,
      mime: 'application/pdf',
      dataUrl: 'data:application/pdf;base64,JVBERi0xLjQ=',
      fileName: 'brief.pdf',
      sizeBytes: 8,
    });
  };
  return {
    list: () => Promise.resolve({ ok: true as const, soes: summaries }),
    section: (id: string, file: string) => {
      const found = sections[id]?.[file];
      if (!found) return Promise.resolve({ ok: false as const, message: 'That section is not in this SOE.' });
      return Promise.resolve({
        ok: true as const,
        file,
        identityField: file.includes('categories') ? 'group' : file.startsWith('saga') ? 'number' : 'id',
        titleField: file.startsWith('glossary') ? 'term' : file.includes('categories') ? 'group' : file.startsWith('timeline') || file.startsWith('archives') ? 'title' : 'name',
        kind: file.includes('categories') ? 'categories' as const : 'records' as const,
        sha256: found.sha,
        records: found.records,
      });
    },
    saveRecord: (input: { id: string; file: string; identity: string; record: Record<string, unknown>; expectedSha: string; occurrence?: number }) => {
      const found = sections[input.id]?.[input.file];
      if (!found || found.sha !== input.expectedSha) {
        return Promise.resolve({ ok: false as const, message: 'This dataset changed on disk. Reload it before saving. Neither copy was discarded.' });
      }
      const field = input.file.includes('categories') ? 'group' : input.file.startsWith('saga') ? 'number' : 'id';
      const occurrence = input.occurrence ?? 0;
      let seen = 0;
      const index = found.records.findIndex((record, recordIndex) => {
        if (mockRecordIdentity(record, field, recordIndex) !== input.identity) return false;
        const match = seen === occurrence;
        seen += 1;
        return match;
      });
      if (index < 0) return Promise.resolve({ ok: false as const, message: 'Record was not found' });
      if (mockRecordIdentity(input.record, field, index) !== input.identity) return Promise.resolve({ ok: false as const, message: 'The stable id cannot change' });
      found.records[index] = input.record;
      found.sha = `${found.sha}-saved`;
      return Promise.resolve({ ok: true as const, sha256: found.sha, records: found.records });
    },
    createRecord: (input: { id: string; file: string; record: Record<string, unknown>; expectedSha: string }) => {
      const found = sections[input.id]?.[input.file];
      if (!found || found.sha !== input.expectedSha) {
        return Promise.resolve({ ok: false as const, message: 'This dataset changed on disk. Reload it before saving. Neither copy was discarded.' });
      }
      const field = input.file.includes('categories') ? 'group' : input.file.startsWith('saga') ? 'number' : 'id';
      const identity = mockRecordIdentity(input.record, field, found.records.length);
      if (identity.startsWith('index:') || identity.startsWith('group:')) {
        return Promise.resolve({ ok: false as const, message: `Enter ${field} before saving this new record.` });
      }
      found.records.push(input.record);
      found.sha = `${found.sha}-new`;
      return Promise.resolve({ ok: true as const, sha256: found.sha, records: found.records });
    },
    deleteRecord: (input: { id: string; file: string; identity: string; expectedSha: string; occurrence?: number }) => {
      const found = sections[input.id]?.[input.file];
      if (!found || found.sha !== input.expectedSha) {
        return Promise.resolve({ ok: false as const, message: 'This dataset changed on disk. Reload it before saving. Neither copy was discarded.' });
      }
      const field = input.file.includes('categories') ? 'group' : input.file.startsWith('saga') ? 'number' : 'id';
      const occurrence = input.occurrence ?? 0;
      let seen = 0;
      const index = found.records.findIndex((record, recordIndex) => {
        if (mockRecordIdentity(record, field, recordIndex) !== input.identity) return false;
        const match = seen === occurrence;
        seen += 1;
        return match;
      });
      if (index < 0) return Promise.resolve({ ok: false as const, message: 'Record was not found' });
      found.records.splice(index, 1);
      found.sha = `${found.sha}-gone`;
      return Promise.resolve({ ok: true as const, sha256: found.sha, records: found.records });
    },
    assets: (id: string) => Promise.resolve({ ok: true as const, assets: assets[id] ?? [] }),
    importAsset: (input: { id: string; publicPath: string }) => {
      const list = assets[input.id] ?? [];
      list.push({ publicPath: input.publicPath, absolutePath: '', cached: true, bytes: 1 });
      assets[input.id] = list;
      return Promise.resolve({ ok: true as const, publicPath: input.publicPath, absolutePath: '' });
    },
    materializeAsset: (_id: string, publicPath: string) => Promise.resolve({ ok: true as const, absolutePath: publicPath, publicPath }),
    refresh: () => Promise.resolve({ ok: true as const, message: 'Loaded generation 4.', generation: 4, siteOrigin: 'https://north.example' }),
    publish: () => Promise.resolve({
      ok: true as const,
      message: 'Nothing changed. No objects were uploaded.',
      unchanged: true,
      examinedDatasets: 4,
      changedDatasets: [],
      uploadedObjects: 0,
      uploadedBytes: 0,
      reusedObjects: 4,
      generation: 4,
      siteOrigin: 'https://north.example',
    }),
    config: (id: string) => {
      const summary = summaries.find((item) => item.id === id);
      if (!summary) return Promise.resolve({ ok: false as const, message: 'That SOE is not in the open library.' });
      return Promise.resolve({
        ok: true as const,
        config: {
          id: summary.id,
          title: summary.title,
          slug: summary.slug,
          status: 'enabled' as const,
          siteOrigin: summary.siteOrigin,
          endpoint: summary.endpoint,
          bucket: summary.bucket,
          namespace: summary.namespace,
          assetRoots: ['/docs', '/images'],
          datasets: summary.datasetFiles.map((file) => ({
            file,
            identityField: 'id',
            titleField: file.startsWith('glossary') ? 'term' : file.startsWith('timeline') ? 'title' : 'name',
            kind: 'records' as const,
            localRecords: sections[id]?.[file]?.records.length ?? null,
          })),
          relationships: { character: 'characters.en.json' },
          sourceGeneration: summary.sourceGeneration,
          isolatedGeneration: summary.isolatedGeneration,
        },
      });
    },
    saveConfig: (input: { id: string; title: string; namespace: string; bucket: string; datasets: Array<{ file: string }> }) => {
      const summary = summaries.find((item) => item.id === input.id);
      if (!summary) return Promise.resolve({ ok: false as const, message: 'That SOE is not in the open library.' });
      summary.title = input.title;
      summary.namespace = input.namespace;
      summary.bucket = input.bucket;
      summary.datasetFiles = input.datasets.map((item) => item.file);
      return Promise.resolve({
        ok: true as const,
        config: {
          id: summary.id,
          title: summary.title,
          slug: summary.slug,
          status: 'enabled' as const,
          siteOrigin: summary.siteOrigin,
          endpoint: summary.endpoint,
          bucket: summary.bucket,
          namespace: summary.namespace,
          assetRoots: ['/docs', '/images'],
          datasets: summary.datasetFiles.map((file) => ({
            file,
            identityField: 'id',
            titleField: 'name',
            kind: 'records' as const,
            localRecords: sections[input.id]?.[file]?.records.length ?? null,
          })),
          relationships: {},
          sourceGeneration: summary.sourceGeneration,
          isolatedGeneration: summary.isolatedGeneration,
        },
      });
    },
    test: (id: string) => {
      const summary = summaries.find((item) => item.id === id);
      const files = Object.keys(sections[id] ?? {});
      return Promise.resolve({
        ok: true as const,
        aligned: true,
        message: `Generation 4 has ${files.length} datasets in ${summary?.bucket ?? 'the bucket'}.`,
        generation: 4,
        published: files.map((file) => ({ file, records: sections[id]?.[file]?.records.length ?? 0 })),
        missingFromPublication: [],
        missingFromConfiguration: [],
        suggested: files.map((file) => ({ file, identityField: 'id', titleField: 'name', kind: 'records' as const })),
      });
    },
    create: (input: { title: string; files: string[] }) => {
      const id = `MMG-SOE-01ARZ3NDEKTSV4RRFFQ69G5F${summaries.length}`;
      sections[id] = Object.fromEntries(input.files.map((file) => [file, { sha: 'new', records: [] }]));
      const soe = {
        id,
        title: input.title,
        slug: input.title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        description: '',
        siteOrigin: '',
        endpoint: '',
        bucket: 'codex-fifth',
        namespace: 'fifth',
        datasetFiles: input.files,
        sourceGeneration: null,
        isolatedGeneration: null,
      };
      summaries.push(soe);
      return Promise.resolve({ ok: true as const, soe });
    },
  };
}

function createJournalMock() {
  const records = new Map<string, { revision: string; record: Record<string, unknown> }>();
  records.set('MMG-JOURNAL-MOCKCOVER', {
    revision: '1',
    record: {
      $schema: 'mmg://schemas/journal_article/1.0.0',
      schemaVersion: '1.0.0',
      id: 'MMG-JOURNAL-MOCKCOVER',
      entityType: 'journal_article',
      blogId: MEANINGFULNESS_BLOG,
      title: 'Cover sample',
      editorialStatus: 'ready',
      article: {
        postId: 'cover-sample',
        slug: 'cover-sample',
        title: 'Cover sample',
        publishedAt: '2026-11-07T00:00:00.000Z',
        description: '',
        markdown: '',
        migrated: false,
        categories: ['Field notes'],
        tags: [],
        featuredImage: 'cover.jpg',
        coverAlt: '',
        imageSources: [],
        author: '',
      },
      identity: { slugLocked: false, publishedAtLocked: false },
      sync: { state: 'local_draft' },
      createdAt: '2026-11-07T00:00:00.000Z',
      updatedAt: '2026-11-07T00:00:00.000Z',
    },
  });
  let sequence = 1;
  const blogs: Array<{
    id: string;
    title: string;
    description: string;
    status: 'enabled' | 'disabled' | 'unavailable';
    siteOrigin: string;
    publicPathPattern: string;
    articleApiPattern: string;
    endpoint: string;
    publicationBucket: string;
    mediaBucket: string;
    prefix: string;
    mediaPrefix: string;
    publicBaseUrl: string;
    guidanceDocumentId: string;
    defaultIpId: string;
    defaultAssetIds: string[];
    topics: string[];
    remixTargets: Array<{ id: string; label: string }>;
    timeOffset: string;
    configured: boolean;
    writesEnabled: boolean;
  }> = [{
    id: MEANINGFULNESS_BLOG,
    title: 'Meaningfulness — Journal',
    description: '',
    status: 'enabled',
    siteOrigin: '',
    publicPathPattern: '/blog/f/{slug}',
    articleApiPattern: '/api/journal/article/{slug}',
    endpoint: '',
    publicationBucket: '',
    mediaBucket: '',
    prefix: 'journal',
    mediaPrefix: 'journal/media',
    publicBaseUrl: '',
    guidanceDocumentId: '',
    defaultIpId: '',
    defaultAssetIds: [],
    topics: ['Field notes'],
    remixTargets: [] as Array<{ id: string; label: string }>,
    timeOffset: '+00:00',
    configured: false,
    writesEnabled: false,
  }];
  const detailOf = (localId: string) => {
    const stored = records.get(localId);
    if (!stored) return null;
    return {
      localId,
      revision: stored.revision,
      record: stored.record,
      remoteArticle: null,
      observedManifestEtag: null,
      remoteChanged: false,
    };
  };
  const journal = {
    status: (blogId?: string) => {
      const blog = blogs.find((item) => item.id === (blogId || MEANINGFULNESS_BLOG)) ?? blogs[0]!;
      return Promise.resolve({
        ...JOURNAL_STATUS,
        blogId: blog.id,
        blogTitle: blog.title,
        blogStatus: blog.status,
        description: blog.description,
        endpoint: blog.endpoint,
        publicationBucket: blog.publicationBucket,
        mediaBucket: blog.mediaBucket,
        prefix: blog.prefix,
        mediaPrefix: blog.mediaPrefix,
        publicBaseUrl: blog.publicBaseUrl,
        siteOrigin: blog.siteOrigin,
        publicPathPattern: blog.publicPathPattern,
        articleApiPattern: blog.articleApiPattern,
        topics: blog.topics,
        remixTargets: blog.remixTargets,
        timeOffset: blog.timeOffset,
        guidanceDocumentId: blog.guidanceDocumentId,
        defaultIpId: blog.defaultIpId,
        defaultAssetIds: blog.defaultAssetIds,
        configured: blog.configured,
        writesEnabled: blog.writesEnabled,
      });
    },
    connect: () => Promise.resolve({ ok: false, status: JOURNAL_STATUS, message: 'Browser mock cannot store R2 credentials.' }),
    disconnect: () => Promise.resolve({ ok: true, status: JOURNAL_STATUS, message: 'Disconnected.' }),
    test: () => Promise.resolve({ ok: false, status: JOURNAL_STATUS, message: 'Browser mock cannot reach R2.' }),
    setWritesEnabled: () => Promise.resolve({ ok: false, status: JOURNAL_STATUS, message: 'Publication writes stay disabled in the browser mock.' }),
    listBlogs: () => Promise.resolve({ ok: true, blogs: [...blogs] }),
    createBlog: (input: { title?: string }) => {
      sequence += 1;
      const blog = {
        id: `MMG-BLOG-MOCK${String(sequence).padStart(4, '0')}`,
        title: input.title?.trim() || 'New blog',
        description: '',
        status: 'disabled' as const,
        siteOrigin: '',
        publicPathPattern: '/blog/f/{slug}',
        articleApiPattern: '/api/journal/article/{slug}',
        endpoint: '',
        publicationBucket: '',
        mediaBucket: '',
        prefix: '',
        mediaPrefix: '',
        publicBaseUrl: '',
        guidanceDocumentId: '',
        defaultIpId: '',
        defaultAssetIds: [] as string[],
        topics: [] as string[],
        remixTargets: [] as Array<{ id: string; label: string }>,
        timeOffset: '',
        configured: false,
        writesEnabled: false,
      };
      blogs.push(blog);
      return Promise.resolve({ ok: true, message: 'Blog added in the browser mock. It is not connected.', blog });
    },
    saveBlog: (input: {
      id: string;
      title?: string;
      status?: 'enabled' | 'disabled' | 'unavailable';
      endpoint?: string;
      publicationBucket?: string;
      mediaBucket?: string;
      prefix?: string;
      mediaPrefix?: string;
      publicBaseUrl?: string;
      siteOrigin?: string;
      publicPathPattern?: string;
      articleApiPattern?: string;
      topics?: string[];
      timeOffset?: string;
      guidanceDocumentId?: string;
      defaultIpId?: string;
      defaultAssetIds?: string[];
    }) => {
      const blog = blogs.find((item) => item.id === input.id);
      if (!blog) return Promise.resolve({ ok: false, message: 'That blog is not in the open library.' });
      if (input.title?.trim()) blog.title = input.title.trim();
      if (input.status) blog.status = input.status;
      if (input.endpoint !== undefined) blog.endpoint = input.endpoint;
      if (input.publicationBucket !== undefined) blog.publicationBucket = input.publicationBucket;
      if (input.mediaBucket !== undefined) blog.mediaBucket = input.mediaBucket;
      if (input.prefix !== undefined) blog.prefix = input.prefix;
      if (input.mediaPrefix !== undefined) blog.mediaPrefix = input.mediaPrefix;
      if (input.publicBaseUrl !== undefined) blog.publicBaseUrl = input.publicBaseUrl;
      if (input.siteOrigin !== undefined) blog.siteOrigin = input.siteOrigin;
      if (input.publicPathPattern !== undefined) blog.publicPathPattern = input.publicPathPattern;
      if (input.articleApiPattern !== undefined) blog.articleApiPattern = input.articleApiPattern;
      if (input.topics) blog.topics = input.topics;
      if (input.timeOffset !== undefined) blog.timeOffset = input.timeOffset;
      if (input.guidanceDocumentId !== undefined) blog.guidanceDocumentId = input.guidanceDocumentId;
      if (input.defaultIpId !== undefined) blog.defaultIpId = input.defaultIpId;
      if (input.defaultAssetIds !== undefined) blog.defaultAssetIds = input.defaultAssetIds;
      return Promise.resolve({ ok: true, blog: { ...blog }, message: 'Blog configuration saved. Credentials were not changed.' });
    },
    deleteBlog: (id: string) => {
      if (id === MEANINGFULNESS_BLOG) {
        return Promise.resolve({ ok: false, message: 'Meaningfulness stays in the library. Disable it from its configuration page.' });
      }
      const index = blogs.findIndex((item) => item.id === id);
      if (index < 0) return Promise.resolve({ ok: false, message: 'That blog is not in the open library.' });
      const hasArticles = [...records.values()].some((item) => {
        const record = item.record as { blogId?: string };
        return (record.blogId || MEANINGFULNESS_BLOG) === id;
      });
      if (hasArticles) {
        return Promise.resolve({ ok: false, message: 'This blog still has local articles. Remove those articles before deleting the blog.' });
      }
      const [blog] = blogs.splice(index, 1);
      return Promise.resolve({ ok: true, blog, message: 'Blog removed.' });
    },
    list: (blogId?: string) => Promise.resolve({
      ok: true,
      articles: [...records.values()].flatMap((item) => {
        const record = item.record as { id: string; blogId?: string; title: string; editorialStatus: 'draft'; remixes?: unknown[]; article: { postId: string; slug: string; publishedAt: string; updatedAt?: string; categories: string[]; tags: string[]; featuredImage?: string }; sync: { state: string } };
        const owner = record.blogId || MEANINGFULNESS_BLOG;
        if ((blogId || MEANINGFULNESS_BLOG) !== owner) return [];
        return [{
          localId: record.id,
          postId: record.article.postId,
          title: record.title,
          slug: record.article.slug,
          publishedAt: record.article.publishedAt,
          updatedAt: record.article.updatedAt ?? null,
          categories: record.article.categories,
          tags: record.article.tags,
          remixCount: record.remixes?.length ?? 0,
          editorialStatus: record.editorialStatus,
          publicationState: 'local_only' as const,
          syncState: record.sync.state,
          publicUrl: '',
          revision: item.revision,
          coverUrl: mockCoverUrl(record.article.featuredImage),
        }];
      }),
      manifestEtag: null,
      manifestGeneration: null,
    }),
    refresh: () => Promise.resolve({ ok: true, articles: [], manifestEtag: null, manifestGeneration: null, message: 'Browser mock has no remote inventory.' }),
    open: (localId: string, blogId?: string) => {
      const stored = records.get(localId);
      const owner = (stored?.record.blogId as string | undefined) || MEANINGFULNESS_BLOG;
      if (!stored || owner !== (blogId || MEANINGFULNESS_BLOG)) return Promise.resolve(null);
      return Promise.resolve(detailOf(localId));
    },
    openRemote: () => Promise.resolve({ ok: false, message: 'Browser mock has no remote articles.' }),
    syncRemote: async (blogId?: string) => {
      const listed = await journal.list(blogId);
      return { ...listed, message: 'Browser mock has no remote articles.' };
    },
    create: (input: { title?: string; slug?: string; blogId?: string }) => {
      const localId = `MMG-JOURNAL-MOCK${String(sequence).padStart(4, '0')}`;
      sequence += 1;
      const postId = crypto.randomUUID();
      const now = new Date().toISOString();
      const owner = input.blogId || MEANINGFULNESS_BLOG;
      const blog = blogs.find((item) => item.id === owner);
      const links: { ipId?: string; assetIds?: string[] } = {};
      if (blog?.defaultIpId) links.ipId = blog.defaultIpId;
      if (blog?.defaultAssetIds.length) links.assetIds = [...blog.defaultAssetIds];
      const record = {
        $schema: 'mmg://schemas/journal_article/1.0.0',
        schemaVersion: '1.0.0',
        id: localId,
        entityType: 'journal_article',
        blogId: owner,
        title: input.title?.trim() || 'Untitled article',
        editorialStatus: 'draft',
        article: {
          postId,
          slug: input.slug?.trim() || `draft-${postId.slice(0, 8)}`,
          title: input.title?.trim() || 'Untitled article',
          publishedAt: now,
          description: '',
          markdown: '',
          migrated: false,
          categories: [],
          tags: [],
          featuredImage: '',
          coverAlt: '',
          imageSources: [],
          author: '',
          updatedAt: now,
        },
        identity: { slugLocked: false, publishedAtLocked: false },
        sync: { state: 'local_draft' },
        ...(Object.keys(links).length ? { links } : {}),
        createdAt: now,
        updatedAt: now,
      };
      records.set(localId, { revision: '1', record });
      return Promise.resolve({ ok: true, detail: detailOf(localId) });
    },
    save: (input: { localId: string; expectedRevision: string; editorialStatus: string; notes?: string; article: Record<string, unknown>; links?: Record<string, unknown> }) => {
      const stored = records.get(input.localId);
      if (!stored || stored.revision !== input.expectedRevision) return Promise.resolve({ ok: false, message: 'The local article changed. Reload it.' });
      const nextRevision = String(Number(stored.revision) + 1);
      const record = {
        ...stored.record,
        title: String(input.article.title ?? ''),
        editorialStatus: input.editorialStatus,
        notes: input.notes,
        article: input.article,
        links: input.links,
        remixes: (input as { remixes?: unknown }).remixes,
        updatedAt: new Date().toISOString(),
      };
      records.set(input.localId, { revision: nextRevision, record });
      return Promise.resolve({ ok: true, detail: detailOf(input.localId), message: 'Draft saved in the browser mock. The public website was not changed.' });
    },
    discardLocal: () => Promise.resolve({ ok: false, message: 'Browser mock has no remote revision to restore.' }),
    rebase: () => Promise.resolve({ ok: false, message: 'Browser mock has no remote manifest.' }),
    publish: () => Promise.resolve({ ok: false, message: 'Publication writes are disabled.' }),
    unpublish: () => Promise.resolve({ ok: false, message: 'Publication writes are disabled.' }),
    republish: () => Promise.resolve({ ok: false, message: 'Publication writes are disabled.' }),
    deleteArticle: (localId: string) => {
      records.delete(localId);
      return Promise.resolve({ ok: true, message: 'Deleted from the browser mock.' });
    },
    restore: () => Promise.resolve({ ok: false, message: 'Publication writes are disabled.' }),
    verify: () => Promise.resolve({ ok: false, message: 'Browser mock cannot verify the website.' }),
    history: () => Promise.resolve({ ok: true, items: [] }),
    listMedia: () => Promise.resolve({
      ok: true,
      nextToken: null,
      message: '1 new image is only on this computer. Push to send them to the server.',
      items: [mockMedia('synced'), mockMedia('local_only')],
    }),
    syncMedia: () => Promise.resolve({
      ok: true,
      nextToken: null,
      message: 'The media folder matches the server.',
      items: [mockMedia('synced'), mockMedia('modified')],
    }),
    pushMedia: () => Promise.resolve({ ok: true, items: [mockMedia('synced')], nextToken: null, message: 'Pushed 1 image to the server.' }),
    openMediaFolder: () => Promise.resolve({ ok: false, message: 'Browser mock has no media folder.' }),
    uploadMedia: () => Promise.resolve({ ok: false, message: 'Browser mock cannot upload to R2.' }),
    importMedia: () => Promise.resolve({ ok: false, message: 'Browser mock cannot import media files.' }),
    deleteMedia: () => Promise.resolve({ ok: false, message: 'Browser mock cannot delete R2 objects.' }),
    downloadMedia: () => Promise.resolve({ ok: false, message: 'Browser mock cannot download R2 objects.' }),
    rewriteRemix: () => Promise.resolve({ ok: false, code: 'disabled', message: 'Browser mock: no Electron backend available.' }),
    publishMedium: () => Promise.resolve({ ok: false, code: 'disabled', message: 'Browser mock: no Electron backend available.' }),
  };
  return journal;
}

type PreviewPage = { id: string; path: string; title: string; description: string; body: string; markdown: string };
type PreviewProposal = { id: string; status: string; summary: string; pages: Array<{ relativePath: string; markdown: string }> };

function pageFromMarkdown(relativePath: string, markdown: string): PreviewPage {
  const title = /^title:\s*(.+)$/m.exec(markdown)?.[1]?.trim() || relativePath;
  const body = markdown.replace(/^---[\s\S]*?---\s*/, '').trim();
  return { id: relativePath, path: relativePath, title, description: '', body, markdown };
}

/** In-memory vault so the browser preview can exercise review without a library on disk. */
function createWikiPreview() {
  let ready = false;
  let seq = 0;
  let revision = 0;
  const pages: PreviewPage[] = [];
  const folders: string[] = [];
  const proposals: PreviewProposal[] = [];
  const coverage = {
    discoveryComplete: false as const,
    interface: { discovered: 0, documented: 0 },
    behavioral: { documented: 0, verified: 0 },
  };
  const status = () => ({
    ok: true as const,
    vaultPath: 'browser-preview/knowledge-vault',
    ready,
    pages: pages.map((page) => ({ ...page })),
    folders: [...folders],
    proposals: proposals.map((proposal) => ({ ...proposal, pages: proposal.pages.map((page) => ({ ...page })) })),
    findings: [],
    coverage,
    discoveryComplete: false as const,
  });
  return {
    status: () => Promise.resolve(status()),
    stamp: () => Promise.resolve({ ok: true as const, vaultPath: 'browser-preview/knowledge-vault', revision }),
    command: (input: Record<string, unknown>) => {
      revision += 1;
      const action = String(input.action ?? '');
      if (action === 'init') {
        ready = true;
        if (pages.length === 0) {
          pages.push(pageFromMarkdown(
            'concepts/Welcome.md',
            '---\ntitle: Welcome\nscope: organization\n---\n\n# Welcome\n\nEdit this page. It saves on its own.\n',
          ));
        }
        for (const folder of ['assets', 'concepts', 'contradictions', 'decisions', 'entities', 'organization', 'projects', 'questions', 'research', 'syntheses', 'topics']) {
          if (!folders.includes(folder)) folders.push(folder);
        }
        return Promise.resolve({ ok: true as const, message: 'Wiki ready in this browser preview. Nothing was written to disk.', status: status() });
      }
      if (action === 'savePage') {
        if (!ready) return Promise.resolve({ ok: false as const, message: 'Initialize the wiki first.' });
        const relativePath = String(input.path ?? '');
        const markdown = typeof input.markdown === 'string' ? input.markdown : '';
        const existing = pages.find((page) => page.path === relativePath);
        if (!existing) return Promise.resolve({ ok: false as const, message: 'That page is not in the vault.' });
        const next = pageFromMarkdown(relativePath, markdown);
        existing.title = next.title;
        existing.body = next.body;
        existing.markdown = next.markdown;
        return Promise.resolve({ ok: true as const, message: 'Saved.', status: status() });
      }
      if (action === 'createPage') {
        if (!ready) return Promise.resolve({ ok: false as const, message: 'Initialize the wiki first.' });
        const relativePath = String(input.path ?? '');
        if (!relativePath.endsWith('.md') || pages.some((page) => page.path === relativePath)) {
          return Promise.resolve({ ok: false as const, message: 'That page cannot be created.' });
        }
        const title = relativePath.split('/').pop()?.replace(/\.md$/i, '') || 'Untitled';
        const markdown = typeof input.markdown === 'string' ? input.markdown : `---\ntitle: ${title}\nscope: organization\n---\n\n# ${title}\n`;
        pages.push(pageFromMarkdown(relativePath, markdown));
        return Promise.resolve({ ok: true as const, message: 'Page created.', status: status() });
      }
      if (action === 'createFolder') {
        if (!ready) return Promise.resolve({ ok: false as const, message: 'Initialize the wiki first.' });
        const relativePath = String(input.path ?? '').replace(/\/+$/, '');
        if (!relativePath || folders.some((folder) => folder.toLowerCase() === relativePath.toLowerCase())) {
          return Promise.resolve({ ok: false as const, message: 'That folder already exists.' });
        }
        folders.push(relativePath);
        return Promise.resolve({ ok: true as const, message: 'Folder created.', status: status() });
      }
      if (action === 'movePath') {
        const from = String(input.path ?? '');
        const to = String(input.to ?? '');
        const page = pages.find((item) => item.path === from);
        if (page) {
          page.path = to;
          page.id = to;
        } else {
          const index = folders.findIndex((folder) => folder.toLowerCase() === from.toLowerCase());
          if (index < 0) return Promise.resolve({ ok: false as const, message: 'That item is not in the vault.' });
          if (folders.some((folder) => folder.toLowerCase() === to.toLowerCase() && folder.toLowerCase() !== from.toLowerCase())) {
            return Promise.resolve({ ok: false as const, message: 'That folder already exists.' });
          }
          folders[index] = to;
        }
        return Promise.resolve({ ok: true as const, message: 'Moved.', status: status() });
      }
      if (action === 'deletePath') {
        const relativePath = String(input.path ?? '');
        const pageIndex = pages.findIndex((item) => item.path === relativePath);
        if (pageIndex >= 0) pages.splice(pageIndex, 1);
        const folderIndex = folders.indexOf(relativePath);
        if (folderIndex >= 0) folders.splice(folderIndex, 1);
        return Promise.resolve({ ok: true as const, message: 'Deleted.', status: status() });
      }
      if (!ready) return Promise.resolve({ ok: false as const, message: 'Initialize the wiki first.' });
      if (action === 'search') {
        const query = String(input.query ?? '').trim().toLowerCase();
        const hits = pages.filter((page) => `${page.title} ${page.body}`.toLowerCase().includes(query)).map((page) => ({
          path: page.path,
          title: page.title,
          snippet: page.body.slice(0, 180),
        }));
        return Promise.resolve({
          ok: true as const,
          message: hits.length ? `${hits.length} matching page${hits.length === 1 ? '' : 's'}.` : 'No readable pages matched.',
          hits,
          status: status(),
        });
      }
      if (action === 'ingestText') {
        const title = String(input.title ?? '').trim();
        const text = String(input.text ?? '').trim();
        if (!title || !text) return Promise.resolve({ ok: false as const, message: 'Choose a title and source text.' });
        const relativePath = `research/${title.replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '-') || 'Source'}.md`;
        proposals.push({
          id: `wprop-${++seq}`,
          status: 'pending',
          summary: `Ingest ${title}`,
          pages: [{ relativePath, markdown: `---\ntitle: ${title}\nscope: organization\n---\n\n${text}\n` }],
        });
        return Promise.resolve({ ok: true as const, message: 'Ingest is waiting for review. Nothing was written to the vault yet.', status: status() });
      }
      if (action === 'approve' || action === 'reject') {
        const proposal = proposals.find((item) => item.id === input.proposalId);
        if (!proposal || proposal.status !== 'pending') return Promise.resolve({ ok: false as const, message: 'Proposal not found.' });
        if (action === 'reject') {
          proposal.status = 'rejected';
          return Promise.resolve({ ok: true as const, message: 'Proposal rejected. The vault was not changed.', status: status() });
        }
        for (const page of proposal.pages) {
          const next = pageFromMarkdown(page.relativePath, page.markdown);
          const existing = pages.findIndex((item) => item.path === next.path);
          if (existing >= 0) pages[existing] = next;
          else pages.push(next);
        }
        proposal.status = 'applied';
        return Promise.resolve({ ok: true as const, message: 'The change set was committed.', status: status() });
      }
      if (action === 'lint') {
        return Promise.resolve({ ok: true as const, message: 'Lint found nothing to report in this preview.', status: status() });
      }
      if (action === 'fileAnswer' || action === 'documentInventory') {
        const title = String(input.title ?? (action === 'documentInventory' ? 'Discovered interface' : '')).trim();
        const body = String(input.body ?? 'Discovered by a static scan. This page does not claim the operation works.');
        if (action === 'fileAnswer' && !title) return Promise.resolve({ ok: false as const, message: 'An answer needs a title and text.' });
        proposals.push({
          id: `wprop-${++seq}`,
          status: 'pending',
          summary: action === 'documentInventory' ? 'Document discovered interfaces' : `File answer ${title}`,
          pages: [{ relativePath: `syntheses/${title || 'Interface'}.md`, markdown: `---\ntitle: ${title || 'Interface'}\n---\n\n${body}\n` }],
        });
        return Promise.resolve({ ok: true as const, message: 'The change set is waiting for review. Nothing was written to the vault yet.', status: status() });
      }
      if (action === 'revise') {
        const proposal = proposals.find((item) => item.id === input.proposalId && item.status === 'pending');
        const note = String(input.note ?? '').trim();
        if (!proposal || !note) return Promise.resolve({ ok: false as const, message: 'Only a pending change set can be revised.' });
        const page = proposal.pages[0];
        if (page) page.markdown = `${page.markdown.trim()}\n\n${note}\n`;
        return Promise.resolve({ ok: true as const, message: 'The pending change set was revised. It is still waiting for review.', status: status() });
      }
      if (action === 'applyLowRisk') {
        return Promise.resolve({ ok: false as const, message: 'This change is not citation bookkeeping under standing authority. It stays in review.' });
      }
      if (action === 'draftMissingPage') {
        const pagePath = String(input.path ?? '').trim();
        if (!pagePath) return Promise.resolve({ ok: false as const, message: 'The page needs a vault path.' });
        return Promise.resolve({ ok: true as const, message: 'The curator has the assignment. Nothing is sent until you dispatch it, and the page stays out of the vault until you approve it.', status: status() });
      }
      if (action === 'evaluateWiki' || action === 'findUndocumented') {
        return Promise.resolve({ ok: true as const, message: 'Assignment recorded. No provider was called.', status: status() });
      }
      if (action === 'ingestFile' || action === 'ingestUrl' || action === 'ingestDocument' || action === 'ingestRecord' || action === 'registerVault') {
        return Promise.resolve({ ok: false as const, message: 'This browser preview keeps the vault in memory, so files and URLs are not available.' });
      }
      if (action === 'reveal' || action === 'openObsidian') {
        return Promise.resolve({ ok: false as const, message: 'This browser preview keeps the vault in memory, so there is no folder to open.' });
      }
      return Promise.resolve({ ok: false as const, message: `Unknown wiki action ${action}.` });
    },
    ask: () => Promise.resolve({ ok: false as const, message: 'This browser preview does not call a provider.' }),
  };
}

export function createBrowserMock(): MmgDesktopApi {
  let settings = {
    ...DEFAULT_SETTINGS,
    journalTopics: [...DEFAULT_JOURNAL_TOPICS],
    journalRemixTargets: DEFAULT_JOURNAL_REMIX_TARGETS.map((target) => ({ ...target })),
  };
  let uiState: import('../../shared/contracts').UiState = {
    lastRoute: '/',
    selectedEntityId: null,
    ipExplorerView: {
      showArchived: false,
      ipFilter: '',
      ipStatus: '',
      assetQ: '',
      assetStatus: '',
      assetType: '',
      collapsedIpIds: [],
    },
    coverageView: {
      showPublication: false,
      assetQ: '',
      ipId: '',
      kind: '',
      state: '',
      sortColumn: 'rank',
      sortDir: 'desc',
    },
    dashboardView: {
      severity: 'all',
      category: '',
      assetQ: '',
      ipId: '',
      showPublication: false,
      sortColumn: 'asset',
      sortDir: 'asc',
    },
    tasksView: {
      showArchived: false,
      titleFilter: '',
      taskTypeFilter: '',
      tagsFilter: '',
      statusFilter: '',
      view: 'grouped',
      sortColumn: 'rank',
      sortDir: 'asc',
      collapsedStatusIds: ['completed', 'rejected', 'cancelled', 'archived'],
    },
  };
  const api = {
    onDataChanged: () => () => {},
    onDocumentsFsChanged: () => () => {},
    onWikiChanged: () => () => {},
    onDebugLog: () => () => {},
    settings: {
      get: () => Promise.resolve(structuredClone(settings)),
      set: (patch: Record<string, unknown>) => {
        const next: Record<string, unknown> = { ...settings, ...patch };
        if ('mediumIntegrationToken' in patch) {
          const token = typeof patch.mediumIntegrationToken === 'string' ? patch.mediumIntegrationToken.trim() : '';
          next.mediumTokenConfigured = token.length > 0;
          delete next.mediumIntegrationToken;
        }
        if ('newsletterAdminToken' in patch) {
          const token = typeof patch.newsletterAdminToken === 'string' ? patch.newsletterAdminToken.trim() : '';
          next.newsletterAdminTokenConfigured = token.length > 0;
          delete next.newsletterAdminToken;
        }
        settings = next as typeof settings;
        return Promise.resolve(structuredClone(settings));
      },
    },
    uiState: {
      get: () => Promise.resolve(structuredClone(uiState)),
      set: (patch: Partial<import('../../shared/contracts').UiState>) => {
        uiState = { ...uiState, ...patch };
        return Promise.resolve(structuredClone(uiState));
      },
    },
    library: {
      open: () => Promise.resolve({ ok: false, error: 'Browser mock: cannot open a library.' }),
      getStatus: () => Promise.resolve({ ...LIBRARY_STATUS }),
      validate: () => Promise.resolve({ ok: true, findings: [] }),
      rebuildIndex: () => Promise.resolve({ entityCount: 0 }),
      listAvailable: () =>
        Promise.resolve({ home: null, libraries: [] }),
      pickHome: () =>
        Promise.resolve({ ok: false, error: 'Browser mock: cannot open a library folder.' }),
      create: () =>
        Promise.resolve({ ok: false, error: 'Browser mock: cannot create a library.' }),
      rename: () => Promise.resolve({ ok: false, error: 'Browser mock: cannot rename a library.' }),
      delete: () =>
        Promise.resolve({ ok: false as const, error: 'Browser mock: cannot delete a library.' }),
      relocate: () => Promise.resolve({ ok: false, error: 'Browser mock: cannot move a library.' }),
      select: () => Promise.resolve({ ok: false, error: 'Browser mock: cannot open a library.' }),
    },
    libraryProfile: {
      get: () => Promise.resolve(null),
      save: () => Promise.resolve({ ok: false as const, message: 'Browser mock: cannot save library settings.' }),
      importImage: () => Promise.resolve({ ok: false as const, message: 'Browser mock: cannot read files.' }),
    },
    demo: {
      catalogue: () => Promise.resolve([]),
      install: () => Promise.resolve({ ok: false as const, error: 'Browser mock: cannot install a demo.' }),
      reset: () => Promise.resolve({ ok: false as const, message: 'Browser mock: no demo library.' }),
      remove: () => Promise.resolve({ ok: false as const, message: 'Browser mock: no demo library.' }),
      validate: () => Promise.resolve({ ok: false as const, message: 'Browser mock: no demo library.' }),
      scenarios: () => Promise.resolve({ ok: false as const, message: 'Browser mock: no demo library.' }),
      startScenario: () => Promise.resolve({ ok: false as const, message: 'Browser mock: no demo library.' }),
      verifyScenario: () => Promise.resolve({ ok: false as const, message: 'Browser mock: no demo library.' }),
      setSettings: () => Promise.resolve({ ok: false as const, message: 'Browser mock: no demo library.' }),
    },
    libraryAccess: {
      status: () => Promise.resolve({
        instanceId: 'browser',
        instanceLabel: 'Browser',
        server: { enabled: false, listenHost: '127.0.0.1', port: 47321, running: false, tokenConfigured: false, error: null },
        paired: null,
      }),
      pair: () => Promise.resolve({ ok: false as const, message: 'Browser mock: no home library.' }),
      unpair: () => Promise.resolve({
        instanceId: 'browser',
        instanceLabel: 'Browser',
        server: { enabled: false, listenHost: '127.0.0.1', port: 47321, running: false, tokenConfigured: false, error: null },
        paired: null,
      }),
      refresh: () => Promise.resolve({ home: null, libraries: [] }),
      configureServer: () => Promise.resolve({ ok: false as const, message: 'Browser mock: no library server.' }),
      revealServerToken: () => Promise.resolve({ token: null }),
      detectTailscale: () => Promise.resolve({ ipv4: null }),
      addFirewallRule: () => Promise.resolve({ ok: false, message: 'Browser mock: no firewall.' }),
    },
    tasks: {
      list: () => Promise.resolve(previewTaskRecords()),
      transition: () => Promise.resolve({ ok: false, message: MOCK_FAIL.message }),
      bulkPatch: () => Promise.resolve([]),
      analytics: () => Promise.resolve({ ...EMPTY_TASK_ANALYTICS }),
    },
    sprints: {
      list: () => Promise.resolve([]),
      get: () => Promise.resolve(null),
      create: () => Promise.resolve(MOCK_FAIL),
      update: () => Promise.resolve(MOCK_FAIL),
      activate: () => Promise.resolve({ ok: false, reason: MOCK_FAIL.message }),
      complete: () => Promise.resolve({ ok: false, reason: MOCK_FAIL.message }),
      setTaskSprint: () => Promise.resolve({ ok: false, reason: MOCK_FAIL.message }),
    },
    metrics: {
      analytics: () => Promise.resolve([]),
      addObservation: () => Promise.resolve(MOCK_FAIL),
    },
    import: {
      listSessions: () => Promise.resolve([]),
      getSession: () => Promise.resolve(null),
      scanFolder: () => Promise.reject(new Error(MOCK_FAIL.message)),
      scanGit: () => Promise.reject(new Error(MOCK_FAIL.message)),
      setProposalState: () => Promise.reject(new Error(MOCK_FAIL.message)),
      commit: () => Promise.reject(new Error(MOCK_FAIL.message)),
      cancel: () => Promise.reject(new Error(MOCK_FAIL.message)),
    },
    intelligence: {
      recommendations: () => Promise.resolve(structuredClone(EMPTY_RECOMMENDATIONS)),
      createTask: () => Promise.resolve(MOCK_FAIL),
    },
    globalTracker: {
      snapshot: () =>
        Promise.resolve({
          generatedAt: new Date().toISOString(),
          activeLibraryRoot: null,
          trackedLibraryRoots: [],
          libraries: [],
          wip: [],
          attention: [],
          taskCloud: [],
        }),
      setTrackedRoots: () =>
        Promise.resolve({
          generatedAt: new Date().toISOString(),
          activeLibraryRoot: null,
          trackedLibraryRoots: [],
          libraries: [],
          wip: [],
          attention: [],
          taskCloud: [],
        }),
    },
    motivation: {
      dailyQuote: () =>
        Promise.resolve({
          id: null as string | null,
          ok: true,
          text: 'The secret of getting ahead is getting started.',
          author: 'Mark Twain',
          work: null as string | null,
          source: 'fallback' as const,
          dayKey: new Date().toISOString().slice(0, 10),
          fetchedAt: new Date().toISOString(),
          attributionLabel: 'Browser mock',
          attributionUrl: null as string | null,
        }),
      deleteQuote: () =>
        Promise.resolve({
          id: null as string | null,
          ok: true,
          text: 'The secret of getting ahead is getting started.',
          author: 'Mark Twain',
          work: null as string | null,
          source: 'fallback' as const,
          dayKey: new Date().toISOString().slice(0, 10),
          fetchedAt: new Date().toISOString(),
          attributionLabel: 'Browser mock',
          attributionUrl: null as string | null,
        }),
    },
    dailyChecks: {
      snapshot: () =>
        Promise.resolve({
          catalogue: { schemaVersion: '1.0.0', createdAt: new Date().toISOString(), categories: [] },
          monthKey: new Date().toISOString().slice(0, 7),
          categoryId: null,
          activities: [],
          days: [],
          viewableMonths: [new Date().toISOString().slice(0, 7)],
          canGoPrev: false,
          canGoNext: false,
          priorDayCount: 0,
          priorCheckedDays: {},
        }),
      upsertCategory: () => Promise.reject(new Error(MOCK_FAIL.message)),
      deleteCategory: () => Promise.reject(new Error(MOCK_FAIL.message)),
      upsertActivity: () => Promise.reject(new Error(MOCK_FAIL.message)),
      deleteActivity: () => Promise.reject(new Error(MOCK_FAIL.message)),
      reorderActivities: () => Promise.reject(new Error(MOCK_FAIL.message)),
      reorderCategories: () => Promise.reject(new Error(MOCK_FAIL.message)),
      toggle: () => Promise.reject(new Error(MOCK_FAIL.message)),
      setDay: () => Promise.reject(new Error(MOCK_FAIL.message)),
      setNote: () => Promise.reject(new Error(MOCK_FAIL.message)),
      resonance: () =>
        Promise.resolve({
          monthKey: new Date().toISOString().slice(0, 7),
          day: 1,
          dayLabel: 'Mock day',
          overallScorePct: null,
          radar: [
            { id: 'physical', title: 'Physical', scorePct: null },
            { id: 'creative', title: 'Creative', scorePct: null },
            { id: 'connected', title: 'Connected', scorePct: null },
            { id: 'cognitive', title: 'Cognitive', scorePct: null },
          ],
          alerts: [],
          history: [],
        }),
      renameDomain: () => Promise.resolve(0),
    },
    jobs: {
      list: () => Promise.resolve([]),
      scoreRequest: () => Promise.resolve({ ok: false, message: MOCK_FAIL.message }),
      providerPerformance: () =>
        Promise.resolve({ providerId: '', completedJobs: 0, avgScore: null, onTimeRate: null }),
    },
    entities: {
      query: (input?: { entityType?: string }) => Promise.resolve(
        MOCK_LIBRARY.filter((row) => !input?.entityType || row.entityType === input.entityType),
      ),
      get: (id: string) => {
        const existing = MOCK_DETAILS[id];
        if (existing) return Promise.resolve(existing);
        const summary = MOCK_LIBRARY.find((row) => row.id === id);
        if (!summary) return Promise.resolve(null);
        return Promise.resolve({
          summary,
          record: { ...summary },
          absolutePath: summary.path,
          revision: '1',
        });
      },
      readMarkdown: () => Promise.resolve(null),
      writeMarkdown: () => Promise.resolve(MOCK_FAIL),
      save: (input: { id?: string; record?: Record<string, unknown> }) => {
        const summary = MOCK_LIBRARY.find((row) => row.id === input.id);
        const record = input.record;
        if (!summary || !record || typeof record !== 'object') return Promise.resolve(MOCK_FAIL);
        if (typeof record.displayOrder === 'number') summary.displayOrder = record.displayOrder;
        if (typeof record.title === 'string' && record.title.trim()) summary.title = record.title.trim();
        if (typeof record.status === 'string' && record.status.trim()) summary.status = record.status;
        const previous = input.id ? MOCK_DETAILS[input.id] : undefined;
        const merged = { ...(previous?.record ?? {}), ...record };
        if (summary.entityType === 'asset') {
          summary.externalLinks = externalLinksFromRecord(merged);
          const openLink = primaryOpenLinkFromRecord(merged);
          if (openLink) summary.openLink = openLink;
          else delete summary.openLink;
          if ('externalAssetFolder' in record) {
            if (typeof merged.externalAssetFolder === 'string' && merged.externalAssetFolder.trim()) {
              summary.externalAssetFolder = merged.externalAssetFolder.trim();
            } else {
              delete summary.externalAssetFolder;
            }
          }
        }
        const revision = String(Number(previous?.revision ?? '1') + 1);
        const detail = {
          summary: { ...summary },
          record: merged,
          absolutePath: previous?.absolutePath ?? summary.path,
          revision,
        };
        if (input.id) MOCK_DETAILS[input.id] = detail;
        return Promise.resolve({ ok: true as const, detail });
      },
      create: () => Promise.resolve(MOCK_FAIL),
      remove: () => Promise.resolve(MOCK_FAIL),
    },
    coverage: { list: () => Promise.resolve([]) },
    publications: {
      scientificPlatforms: (assetId?: string) => Promise.resolve(
        assetId === 'MMG-ASSET-01ARZ3NDEKTSV4RRFFQ69G5FB0'
          ? [{
              platform: 'researchgate',
              label: 'ResearchGate',
              coverageState: 'planned',
              publicationId: 'MMG-PUB-01ARZ3NDEKTSV4RRFFQ69G5FB0',
              publicationStatus: 'draft',
            }]
          : [],
      ),
      scientificShoutouts: () => Promise.resolve([]),
      scientificVideos: () => Promise.resolve([]),
      verifyLink: () =>
        Promise.resolve({
          publicationId: '',
          platform: '',
          url: '',
          live: false,
          httpStatus: null,
          hostMatchesPlatform: false,
          articleMatch: 'unknown',
          matchEvidence: [],
          checkedAt: new Date().toISOString(),
        }),
      verifyPromotion: () =>
        Promise.resolve({
          publicationId: '',
          platform: '',
          url: '',
          live: false,
          httpStatus: null,
          hostMatchesPlatform: false,
          articleMatch: 'unknown',
          matchEvidence: [],
          checkedAt: new Date().toISOString(),
        }),
      verifyAll: () => Promise.resolve([]),
      verifyAllShoutouts: () => Promise.resolve([]),
      verifyAllVideos: () => Promise.resolve([]),
      scoreAppeal: () => Promise.resolve({ ok: false, code: 'disabled', message: MOCK_FAIL.message }),
    },
    findings: { list: () => Promise.resolve([]) },
    reports: {
      generate: () => Promise.resolve({ title: 'Report', markdown: '_Browser mock — no data._' }),
      save: () => Promise.resolve(MOCK_FAIL),
      listDailyChecks: () => Promise.resolve([]),
      read: () => Promise.resolve({ title: 'Report', markdown: '_Browser mock — no data._', path: '' }),
    },
    app: {
      getInfo: () =>
        Promise.resolve({ version: 'browser-mock', packaged: false, schemaVersion: '0.1.0' }),
      installAuthStatus: () =>
        Promise.resolve({
          ok: true as const,
          authorised: true,
          packagedProduction: false,
          diagnostic: 'AUTH-OK',
          message: 'Browser mock authorised.',
          fingerprint: 'browser-mock-fingerprint',
        }),
      installAuthExportRequest: () =>
        Promise.resolve({
          ok: true as const,
          request: { schema: 'mcc.install-auth-request', machineFingerprint: 'browser-mock' },
          text: '{"schema":"mcc.install-auth-request"}\n',
        }),
      installAuthInstallLicence: () => Promise.resolve({ ok: true as const, message: 'Browser mock authorised.' }),
      installAuthSignRequest: () =>
        Promise.resolve({ ok: false as const, error: 'Browser mock cannot sign licences.' }),
      installAuthRequestAccess: () =>
        Promise.resolve({ ok: false as const, error: 'Browser mock cannot request access.' }),
      installAuthPollTicket: () =>
        Promise.resolve({ ok: false as const, error: 'Browser mock cannot poll access.' }),
      installAuthRegistry: () =>
        Promise.resolve({
          ok: true as const,
          source: 'local' as const,
          registry: {
            signingReady: false,
            canManage: true,
            pending: [],
            granted: [],
            blocked: [],
            audit: [],
          },
        }),
      installAuthDecide: () =>
        Promise.resolve({ ok: false as const, error: 'Browser mock cannot decide access.' }),
      installAuthOwnerKeyStatus: () =>
        Promise.resolve({ ready: false, encryptionAvailable: false }),
      installAuthImportOwnerKey: () =>
        Promise.resolve({ ok: false as const, error: 'Browser mock cannot store a signing key.' }),
      installAuthGenerateOwnerKey: () =>
        Promise.resolve({ ok: false as const, error: 'Browser mock cannot create a signing key.' }),
      installAuthClearOwnerKey: () => Promise.resolve({ ok: true as const }),
      checkUpdate: () =>
        Promise.resolve({
          ok: true,
          updateAvailable: false,
          currentVersion: 'browser-mock',
          latestVersion: null,
          installerPath: null,
          installerName: null,
          source: null,
          message: 'Browser mock — updates unavailable.',
        }),
      installUpdate: () => Promise.resolve(MOCK_FAIL),
      requestRemoteUpdate: () =>
        Promise.resolve({
          ok: false,
          role: 'none' as const,
          phase: 'idle' as const,
          message: 'Browser mock cannot request a home publish.',
          version: null,
          fileName: null,
          canRequestPublish: false,
        }),
      checkRemoteUpdate: () =>
        Promise.resolve({
          ok: true,
          role: 'none' as const,
          phase: 'idle' as const,
          message: 'Browser mock — home updates unavailable.',
          version: null,
          fileName: null,
        }),
      installRemoteUpdate: () => Promise.resolve(MOCK_FAIL),
      onRemoteUpdateProgress: () => () => undefined,
      openHelp: () => Promise.resolve(MOCK_FAIL),
    },
    journal: createJournalMock(),
    soe: createSoeMock(),
    telegram: {
      status: () => Promise.resolve({
        enabled: false,
        tokenConfigured: false,
        encryptionAvailable: true,
        polling: 'stopped' as const,
        bot: null,
        owner: null,
        pairing: null,
        libraries: [],
        conversations: [],
        defaultLibraryId: null,
        defaultConversationId: null,
        notifications: { completed: false, failed: false, approvals: false },
        message: 'Browser mock — Telegram stays off.',
        held: [], uncertain: [],
      }),
      setEnabled: () => Promise.resolve({
        enabled: false,
        tokenConfigured: false,
        encryptionAvailable: true,
        polling: 'stopped' as const,
        bot: null,
        owner: null,
        pairing: null,
        libraries: [],
        conversations: [],
        defaultLibraryId: null,
        defaultConversationId: null,
        notifications: { completed: false, failed: false, approvals: false },
        message: 'Browser mock — Telegram stays off.',
        held: [], uncertain: [],
      }),
      setToken: () => Promise.resolve({ ok: false, message: 'Browser mock — Telegram stays off.', status: {
        enabled: false, tokenConfigured: false, encryptionAvailable: true, polling: 'stopped' as const, bot: null, owner: null, pairing: null, libraries: [], conversations: [], defaultLibraryId: null, defaultConversationId: null, notifications: { completed: false, failed: false, approvals: false }, message: 'Browser mock — Telegram stays off.', held: [], uncertain: [],
      } }),
      clearToken: () => Promise.resolve({
        enabled: false, tokenConfigured: false, encryptionAvailable: true, polling: 'stopped' as const, bot: null, owner: null, pairing: null, libraries: [], conversations: [], defaultLibraryId: null, defaultConversationId: null, notifications: { completed: false, failed: false, approvals: false }, message: 'Browser mock — Telegram stays off.', held: [], uncertain: [],
      }),
      test: () => Promise.resolve({ ok: false, message: 'Browser mock — Telegram stays off.', status: {
        enabled: false, tokenConfigured: false, encryptionAvailable: true, polling: 'stopped' as const, bot: null, owner: null, pairing: null, libraries: [], conversations: [], defaultLibraryId: null, defaultConversationId: null, notifications: { completed: false, failed: false, approvals: false }, message: 'Browser mock — Telegram stays off.', held: [], uncertain: [],
      } }),
      beginPairing: () => Promise.resolve({ ok: false, message: 'Browser mock — Telegram stays off.', status: {
        enabled: false, tokenConfigured: false, encryptionAvailable: true, polling: 'stopped' as const, bot: null, owner: null, pairing: null, libraries: [], conversations: [], defaultLibraryId: null, defaultConversationId: null, notifications: { completed: false, failed: false, approvals: false }, message: 'Browser mock — Telegram stays off.', held: [], uncertain: [],
      } }),
      confirmPairing: () => Promise.resolve({ ok: false, message: 'Browser mock — Telegram stays off.', status: {
        enabled: false, tokenConfigured: false, encryptionAvailable: true, polling: 'stopped' as const, bot: null, owner: null, pairing: null, libraries: [], conversations: [], defaultLibraryId: null, defaultConversationId: null, notifications: { completed: false, failed: false, approvals: false }, message: 'Browser mock — Telegram stays off.', held: [], uncertain: [],
      } }),
      rejectPairing: () => Promise.resolve({
        enabled: false, tokenConfigured: false, encryptionAvailable: true, polling: 'stopped' as const, bot: null, owner: null, pairing: null, libraries: [], conversations: [], defaultLibraryId: null, defaultConversationId: null, notifications: { completed: false, failed: false, approvals: false }, message: 'Browser mock — Telegram stays off.', held: [], uncertain: [],
      }),
      revoke: () => Promise.resolve({
        enabled: false, tokenConfigured: false, encryptionAvailable: true, polling: 'stopped' as const, bot: null, owner: null, pairing: null, libraries: [], conversations: [], defaultLibraryId: null, defaultConversationId: null, notifications: { completed: false, failed: false, approvals: false }, message: 'Browser mock — Telegram stays off.', held: [], uncertain: [],
      }),
      setDefaults: () => Promise.resolve({
        enabled: false, tokenConfigured: false, encryptionAvailable: true, polling: 'stopped' as const, bot: null, owner: null, pairing: null, libraries: [], conversations: [], defaultLibraryId: null, defaultConversationId: null, notifications: { completed: false, failed: false, approvals: false }, message: 'Browser mock — Telegram stays off.', held: [], uncertain: [],
      }),
      setNotifications: () => Promise.resolve({
        enabled: false, tokenConfigured: false, encryptionAvailable: true, polling: 'stopped' as const, bot: null, owner: null, pairing: null, libraries: [], conversations: [], defaultLibraryId: null, defaultConversationId: null, notifications: { completed: false, failed: false, approvals: false }, message: 'Browser mock — Telegram stays off.', held: [], uncertain: [],
      }),
      releaseHeld: () => Promise.resolve({ ok: false, message: 'Browser mock — Telegram stays off.', status: {
        enabled: false, tokenConfigured: false, encryptionAvailable: true, polling: 'stopped' as const, bot: null, owner: null, pairing: null, libraries: [], conversations: [], defaultLibraryId: null, defaultConversationId: null, notifications: { completed: false, failed: false, approvals: false }, message: 'Browser mock — Telegram stays off.', held: [], uncertain: [],
      } }),
      dismissHeld: () => Promise.resolve({ ok: false, message: 'Browser mock — Telegram stays off.', status: {
        enabled: false, tokenConfigured: false, encryptionAvailable: true, polling: 'stopped' as const, bot: null, owner: null, pairing: null, libraries: [], conversations: [], defaultLibraryId: null, defaultConversationId: null, notifications: { completed: false, failed: false, approvals: false }, message: 'Browser mock — Telegram stays off.', held: [], uncertain: [],
      } }),
      clearHeld: () => Promise.resolve({ ok: true, cleared: 0, message: 'No held messages to clear.', status: {
        enabled: false, tokenConfigured: false, encryptionAvailable: true, polling: 'stopped' as const, bot: null, owner: null, pairing: null, libraries: [], conversations: [], defaultLibraryId: null, defaultConversationId: null, notifications: { completed: false, failed: false, approvals: false }, message: 'Browser mock — Telegram stays off.', held: [], uncertain: [],
      } }),
    },
    workforce: createWorkforcePreview(),
    jev: {
      status: () => Promise.resolve({
        ok: true as const,
        configured: false,
        baseUrl: 'https://thejevai.com',
        model: 'typesafe/jev-1.14',
        endpoint: 'https://thejevai.com/v1/systemone',
      }),
      setApiKey: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot store JEV credentials.' }),
      setOptions: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot store JEV options.' }),
      decide: () => Promise.resolve({ ok: false, code: 'not_configured', message: 'Browser preview has no JEV service.' }),
    },
    skills: {
      list: () => Promise.resolve({ ok: true as const, skills: [] }),
      paths: () => Promise.resolve({
        ok: true as const,
        libraryRoot: 'browser-preview',
        bank: 'browser-preview/workforce/skills',
        inbox: 'browser-preview/workforce/skills-inbox',
        relativeBank: 'workforce/skills',
        relativeInbox: 'workforce/skills-inbox',
      }),
      openFolder: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot open folders.' }),
      importInbox: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot import the inbox.' }),
      get: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no Skills Bank.' }),
      create: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create skills.' }),
      saveMarkdown: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save skills.' }),
      retire: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot retire skills.' }),
      pickFolder: () => Promise.resolve({ ok: false as const, message: 'Cancelled.' }),
      pickZip: () => Promise.resolve({ ok: false as const, message: 'Cancelled.' }),
      discover: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot discover skills.' }),
      importFolder: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot import skills.' }),
      importZip: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot import skills.' }),
      discoverGithub: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot import skills.' }),
      importGithub: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot import skills.' }),
      compatibility: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot assess compatibility.' }),
      catalogSources: () => Promise.resolve({
        ok: true as const,
        sources: [
          { id: 'skillsmp', label: 'SkillsMP', available: false, unavailableReason: 'Browser preview has no network catalog.' },
          { id: 'clawhub', label: 'ClawHub', available: false, unavailableReason: 'Browser preview has no network catalog.' },
          { id: 'curated', label: 'Curated (Anthropic examples)', available: true },
          { id: 'github', label: 'GitHub URL', available: true },
        ],
      }),
      catalogSearch: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot search catalogs.' }),
      catalogTop: () => Promise.resolve({
        ok: true as const,
        hits: [],
        errors: [{ source: 'preview', message: 'Browser preview has no top-skills cache.' }],
        fetchedAt: new Date(0).toISOString(),
        fromCache: true as const,
      }),
      catalogInstall: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot install catalog skills.' }),
      catalogSuggestForPosition: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot suggest skills.' }),
      assignments: () => Promise.resolve({ ok: true as const, assignments: [], exclusions: [] }),
      assign: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot assign skills.' }),
      unassign: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot unassign skills.' }),
      exclude: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot exclude skills.' }),
      effective: () => Promise.resolve({ ok: true as const, skills: [] }),
    },
    wiki: createWikiPreview(),
    documents: proxyMethods({
      resolveEntryLink: (value: string) => {
        const match = /^mmg:\/\/documents\/([^/]+)\/([^/]+)$/i.exec(String(value ?? '').trim());
        if (!match) return Promise.resolve({ ok: false as const, message: 'Invalid Document link value' });
        let categoryId = '';
        let entryId = '';
        try {
          categoryId = decodeURIComponent(match[1] ?? '');
          entryId = decodeURIComponent(match[2] ?? '');
        } catch {
          return Promise.resolve({ ok: false as const, message: 'Invalid Document link value' });
        }
        if (categoryId !== 'preview' || entryId !== 'notes') {
          return Promise.resolve({ ok: false as const, message: 'Document entry not found' });
        }
        return Promise.resolve({
          ok: true as const,
          absolutePath: 'browser-preview://docs/notes.md',
          kind: 'file' as const,
          categoryId,
          entryId,
          title: 'Notes',
          relativePath: 'notes.md',
        });
      },
      get: () => Promise.resolve(mockDocumentCatalogue()),
      scanCategory: () => Promise.resolve({
        ok: true as const,
        catalogue: mockDocumentCatalogue(),
        tree: mockDocumentTree(),
      }),
      getCategoryTree: () => Promise.resolve({
        ok: true as const,
        fromCache: true as const,
        scannedAt: new Date().toISOString(),
        catalogue: mockDocumentCatalogue(),
        tree: mockDocumentTree(),
      }),
      writeTextFile: (absolutePath: string, contents: string) => {
        const file = MOCK_DOCUMENTS[absolutePath];
        if (!file) return Promise.resolve({ ok: false as const, message: 'That file is outside the Documents folders for this library.' });
        file.text = contents;
        return Promise.resolve({ ok: true as const });
      },
    }),
    shell: proxyMethods({
      openExternalUrl: () => Promise.resolve({ ok: true as const }),
      revealAbsolute: () => Promise.resolve({ ok: true as const }),
      openAbsolute: () => Promise.resolve({ ok: true as const }),
      pickDirectory: () => Promise.resolve('C:/mock/external-folder'),
      pickFiles: () => Promise.resolve(['C:/mock/external-file.txt']),
      previewLocalFile: (absolutePath: string) => {
        if (absolutePath.includes('note.html')) {
          return Promise.resolve({
            ok: true as const,
            kind: 'html' as const,
            mime: 'text/html',
            dataUrl: mockDocumentDataUrl('<p>Note</p>', 'text/html;charset=utf-8'),
            fileName: 'note.html',
            sizeBytes: 12,
          });
        }
        if (absolutePath.includes('brief.pdf')) {
          return Promise.resolve({
            ok: true as const,
            kind: 'pdf' as const,
            mime: 'application/pdf',
            dataUrl: 'data:application/pdf;base64,JVBERi0xLjQ=',
            fileName: 'brief.pdf',
            sizeBytes: 8,
          });
        }
        const file = MOCK_DOCUMENTS[absolutePath];
        if (!file) return Promise.resolve({ ok: false as const, message: 'File does not exist' });
        const mime = file.kind === 'json'
          ? 'application/json'
          : file.kind === 'html'
            ? 'text/html'
            : file.kind === 'css'
              ? 'text/css'
              : file.kind === 'xml'
                ? 'application/xml'
                : file.kind === 'csv'
                  ? 'text/csv'
                  : file.kind === 'javascript'
                    ? 'text/javascript'
                    : file.kind === 'text'
                      ? 'text/plain'
                      : 'text/markdown';
        return Promise.resolve({
          ok: true as const,
          kind: file.kind,
          mime,
          dataUrl: mockDocumentDataUrl(file.text, `${mime};charset=utf-8`),
          fileName: file.name,
          sizeBytes: new TextEncoder().encode(file.text).length,
        });
      },
    }),
    supervisor: {
      status: () => Promise.resolve({
        ok: true,
        mode: 'development' as const,
        supervisorOwned: false,
        running: false,
        restartRequired: false,
        restartPaths: [],
        canRestart: false,
        message: 'This browser preview was not started by the MCC supervisor. It cannot restart Electron.',
      }),
      restart: () => Promise.resolve({
        ok: false,
        message: 'This browser preview cannot restart the development process.',
      }),
    },
    contextSeeds: {
      list: () => Promise.resolve({ ok: true, seeds: [] }),
      upsert: () => Promise.resolve({ ok: false, message: 'Browser preview cannot configure Context Seeds.' }),
      remove: () => Promise.resolve({ ok: false, message: 'Browser preview cannot remove Context Seeds.' }),
      validate: () => Promise.resolve({ ok: false, message: 'Browser preview cannot validate Context Seeds.' }),
      rebuild: () => Promise.resolve({ ok: false, message: 'Browser preview cannot index Context Seeds.' }),
      cancel: () => Promise.resolve({ ok: true, message: 'Nothing indexing in browser preview.' }),
      query: () => Promise.resolve({ ok: false, message: 'Browser preview cannot query Context Seeds.' }),
      expand: () => Promise.resolve({ ok: false, message: 'Browser preview cannot expand passages.' }),
      graph: () => Promise.resolve({ ok: false, message: 'Browser preview cannot query Context Seed graph.' }),
      benchmark: () => Promise.resolve({ ok: false, message: 'Browser preview cannot run Context Seed benchmarks.' }),
      exportSeed: () => Promise.resolve({ ok: false, message: 'Browser preview cannot export Context Seeds.' }),
      resolveSource: () => Promise.resolve({ ok: false, message: 'Browser preview cannot open seed sources.' }),
    },
    contextIntel: {
      getState: () => Promise.resolve({ ok: true, profiles: { schemaVersion: '1.0.0', profiles: [], employeeOverrides: [] }, memories: [], gaps: [], dependencyGraphs: [] }),
      upsertProfile: () => Promise.resolve({ ok: false, message: 'Browser preview cannot save Context Profiles.' }),
      upsertOverride: () => Promise.resolve({ ok: false, message: 'Browser preview cannot save Context Overrides.' }),
      runIntegrity: () => Promise.resolve({ ok: false, message: 'Browser preview cannot run integrity checks.' }),
      recordMemory: () => Promise.resolve({ ok: false, message: 'Browser preview cannot record operational memory.' }),
      promoteMemory: () => Promise.resolve({ ok: false, message: 'Browser preview cannot promote operational memory.' }),
      supersedeMemory: () => Promise.resolve({ ok: false, message: 'Browser preview cannot supersede operational memory.' }),
      reportGap: () => Promise.resolve({ ok: false, message: 'Browser preview cannot report knowledge gaps.' }),
      proposeCuratorTask: () => Promise.resolve({ ok: false, message: 'Browser preview cannot propose Curator tasks.' }),
      proposeEvolution: () => Promise.resolve({ ok: false, message: 'Browser preview cannot propose Product Evolution.' }),
      previewCompile: () => Promise.resolve({ ok: false, message: 'Browser preview cannot preview Context Seed compilation.' }),
      compileSeed: () => Promise.resolve({ ok: false, message: 'Browser preview cannot compile Context Seeds.' }),
    },
    illustrations: {
      list: () => Promise.resolve({ ok: true as const, surfaces: [], illustrations: [] }),
      get: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no bundled illustrations.' }),
    },
    screenshots: {
      capture: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot capture screenshots.' }),
      getDraft: () => Promise.resolve({ ok: true as const, draft: null, assets: [] }),
      updatePrompt: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot edit screenshot drafts.' }),
      dismiss: () => Promise.resolve({ ok: true as const, draft: null }),
      discard: () => Promise.resolve({ ok: true as const, draft: null }),
      removeAttachment: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot edit screenshot drafts.' }),
      reorder: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot edit screenshot drafts.' }),
      send: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot send screenshots to Cosner.' }),
      list: () => Promise.resolve({ ok: true as const, assets: [] }),
      get: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no screenshots.' }),
      readDataUrl: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no screenshots.' }),
      paste: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot paste screenshots.' }),
      openComposer: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot open the screenshot composer.' }),
      setShortcut: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot register global shortcuts.' }),
      shortcutStatus: () => Promise.resolve({ accelerator: 'CommandOrControl+Shift+S', registered: false }),
      completeRegion: () => Promise.resolve({ ok: true as const }),
      uploadFromPhone: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot upload phone screenshots.' }),
      onDraftChanged: () => () => {},
      onNotice: () => () => {},
    },
    mediaManager: {
      list: () => Promise.resolve({ ok: true as const, assets: [], collections: [] }),
      get: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no media assets.' }),
      collection: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no media collections.' }),
      createCollection: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create collections.' }),
      updateAsset: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot update media.' }),
      readDataUrl: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no media files.' }),
      importFiles: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot import media.' }),
      runAction: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run media actions.' }),
      rebuild: () => Promise.resolve({ ok: true as const, assetCount: 0 }),
    },
    notebookLm: {
      capabilities: () => Promise.resolve({
        ok: true as const,
        enterpriseApiConfigured: false,
        honesty: 'Browser preview: assisted NotebookLM mode only.',
        studioUrl: 'https://notebooklm.google.com/',
        matrix: { rows: [] },
      }),
      listPresets: () => Promise.resolve({ ok: true as const, presets: [] }),
      compilePrompt: () => Promise.resolve({
        ok: true as const,
        prompt: 'Produce 3 complementary source-grounded outputs for educated non-specialists.',
        warnings: [],
        outputTypes: ['audio_overview', 'video_overview', 'infographic'],
      }),
      preparePackage: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare NotebookLM packages.' }),
      listPackages: () => Promise.resolve({ ok: true as const, packages: [] }),
      getPackage: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no NotebookLM packages.' }),
      prepareHandoff: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot open NotebookLM handoff.' }),
      importOutput: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot import NotebookLM outputs.' }),
      setEnterprise: () => Promise.resolve({ ok: true as const, enterpriseApiConfigured: false }),
    },
    mediaProduction: {
      capabilities: () => Promise.resolve({
        ok: true as const,
        editorReady: true,
        youtubeUploadReady: false,
        spotifyVideoReady: false,
        honesty: 'Browser preview: publication contracts only.',
        lifecycle: 'Research → Generation → Editing → Rendering → Approval → Distribution',
      }),
      prepareProject: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare production projects.' }),
      preparePublication: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare publication packages.' }),
      analysePublication: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no publication packages.' }),
      listPackages: () => Promise.resolve({ ok: true as const, packages: [] }),
      getPackage: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no publication packages.' }),
      listDocuments: () => Promise.resolve({ ok: true as const, documents: [] }),
      getDocument: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no production documents.' }),
    },
    videoStudio: {
      capabilities: () => Promise.resolve({
        ok: true as const,
        editorReady: true,
        renderReady: false,
        honesty: 'Browser preview: Video Studio UI only — no FFmpeg render.',
      }),
      listProjects: () => Promise.resolve({ ok: true as const, documents: [] }),
      getProject: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no video projects.' }),
      createProject: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create video projects.' }),
      applyCommand: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot edit timelines.' }),
      undo: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot undo.' }),
      redo: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot redo.' }),
      render: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot render.' }),
    },
    meetingRoom: {
      capabilities: () => Promise.resolve({
        ok: true as const,
        textReady: true,
        voiceReady: false,
        committeeReady: false,
        honesty: 'Browser preview: Meeting Room UI only — no live employee turns.',
        templates: [],
      }),
      list: () => Promise.resolve({ ok: true as const, meetings: [] }),
      get: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no meetings.' }),
      candidates: () => Promise.resolve({ ok: true as const, employees: [] }),
      create: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create meetings.' }),
      updateAgenda: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot update agenda.' }),
      writeMessage: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot write meeting messages.' }),
      advance: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot advance turns.' }),
      proposeDecision: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot propose decisions.' }),
      proposeAction: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot propose actions.' }),
      convertActions: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot convert actions.' }),
      submitSummary: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot submit summaries.' }),
      setStatus: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot set meeting status.' }),
    },
    applicationStudio: {
      capabilities: () => Promise.resolve({
        ok: true as const,
        previewReady: true,
        agentEditReady: false,
        publicDeployReady: false,
        honesty: 'Browser preview: Application Studio UI only — no live preview host.',
        templates: [],
      }),
      list: () => Promise.resolve({ ok: true as const, projects: [] }),
      get: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no application projects.' }),
      create: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create application projects.' }),
      updateSpec: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot update application specs.' }),
      startPreview: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot start application previews.' }),
      stopPreview: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot stop application previews.' }),
      prepareDeliverable: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare application deliverables.' }),
    },
    scenarioLab: {
      capabilities: () => Promise.resolve({
        ok: true as const,
        modelsReady: true,
        twinAdapterReady: false,
        optimisationReady: false,
        honesty: 'Browser preview: Scenario Lab UI only — no live model execution.',
        models: [],
      }),
      listModels: () => Promise.resolve({ ok: true as const, models: [] }),
      list: () => Promise.resolve({ ok: true as const, projects: [] }),
      get: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no scenario projects.' }),
      create: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create scenario projects.' }),
      addVariant: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot add variants.' }),
      updateAssumptions: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot update assumptions.' }),
      run: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run scenarios.' }),
      sweep: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot sweep parameters.' }),
      monteCarlo: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run Monte Carlo.' }),
      sensitivity: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run sensitivity.' }),
      compare: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot compare scenarios.' }),
      decisionReport: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare decision reports.' }),
    },
    externalPortal: {
      capabilities: () => Promise.resolve({
        ok: true as const,
        portalReady: true,
        remoteGatewayReady: false,
        inviteSendReady: false,
        mfaReady: false,
        demoInviteSendDisabled: true,
        honesty: 'Browser preview: External Portal UI only — no live collaboration sessions.',
      }),
      list: () => Promise.resolve({ ok: true as const, invitations: [], packages: [], collaborators: [], comments: [], feedback: [], audit: [] }),
      createPackage: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create review packages.' }),
      createInvitation: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create invitations.' }),
      revoke: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot revoke invitations.' }),
      openSession: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot open portal sessions.' }),
      portalView: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no portal view.' }),
      comment: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot comment.' }),
      feedback: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot submit feedback.' }),
      authorize: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot authorize.' }),
      handoff: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot hand off feedback.' }),
    },
    memoryExplorer: {
      capabilities: () => Promise.resolve({
        ok: true as const,
        explorerReady: true,
        seedGraphCanvasReady: false,
        fictionSpoilerScopesReady: false,
        honesty: 'Browser preview: Memory Explorer UI only — no live federated graph.',
      }),
      query: () => Promise.resolve({ ok: true as const, lens: 'business', lensCounts: { business: 0, wiki: 0, workforce: 0, gaps: 0, engineering: 0, all: 0 }, gaps: [], hits: [], graph: { nodes: [], edges: [] }, sources: [], generatedAt: new Date().toISOString() }),
      inspect: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no memory nodes.' }),
      expand: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot expand memory neighbours.' }),
      impact: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot analyse impact.' }),
      contradictions: () => Promise.resolve({ ok: true as const, contradictions: [] }),
      archaeology: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run decision archaeology.' }),
      listViews: () => Promise.resolve({ ok: true as const, views: [], updatedAt: new Date().toISOString() }),
      saveView: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save memory views.' }),
      deleteView: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot delete memory views.' }),
      recordDecision: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot record decisions.' }),
    },
    executiveCommand: {
      capabilities: () => Promise.resolve({
        ok: true as const,
        commandReady: true,
        ttsBriefingReady: false,
        videoBriefingReady: false,
        telegramDeliveryReady: false,
        multiLibraryPortfolioReady: false,
        honesty: 'Browser preview: Executive Command UI only — no live briefing projection.',
      }),
      home: () => Promise.resolve({
        ok: true as const,
        home: { sections: [], metrics: {}, cosnerBrief: '', honesty: 'Browser preview' },
        prefs: {},
      }),
      prepareBriefing: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare briefings.' }),
      listBriefings: () => Promise.resolve({ ok: true as const, briefings: [], prefs: {} }),
      getBriefing: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no briefings.' }),
      ack: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot acknowledge items.' }),
      savePrefs: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save prefs.' }),
      searchFocus: () => Promise.resolve({ ok: true as const, answer: 'Browser preview has no live focus projection.', items: [], citations: [] }),
    },
    emailIntelligence: {
      capabilities: () => Promise.resolve({
        ok: true as const,
        mailboxReady: true,
        imapSmtpReady: true,
        credentialEncryptionAvailable: false,
        gmailOauthReady: false,
        outlookOauthReady: false,
        liveSocialFollowReady: false,
        honesty: 'Browser preview: Email Intelligence UI only — no live mailbox.',
      }),
      list: () => Promise.resolve({ ok: true as const, accounts: [], messages: [], drafts: [], socialEvents: [], engagements: [], radar: [], prefs: {}, honesty: 'Browser preview' }),
      get: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no messages.' }),
      getThread: () => Promise.resolve({ ok: true as const, threadId: '', messages: [], drafts: [] }),
      saveAccount: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot save IMAP/SMTP accounts.' }),
      testAccount: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot test IMAP/SMTP connections.' }),
      pauseAccount: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot pause accounts.' }),
      removeAccount: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot remove accounts.' }),
      syncMailbox: () => Promise.resolve({ ok: true as const, syncedCount: 0, accountsSynced: 0, updatedLeadIds: [] }),
      prepareReply: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare email replies.' }),
      prepareCompose: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare emails.' }),
      sendApprovedDraft: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot send emails.' }),
      classify: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot classify.' }),
      mailboxAction: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot change mailbox labels.' }),
      proposeFollow: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot propose follows.' }),
      proposeEngagement: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot propose engagements.' }),
      radar: () => Promise.resolve({ ok: true as const, radar: [] }),
      search: () => Promise.resolve({ ok: true as const, answer: 'Browser preview has no mailbox.', messages: [], drafts: [], engagements: [], radar: [] }),
    },
    businessOperations: {
      capabilities: () => Promise.resolve({
        ok: true as const,
        crmReady: true,
        leadsReady: true,
        publishingReady: true,
        websiteReady: true,
        sharedContractsReady: true,
        financeReady: false,
        grantsDepthReady: false,
        honesty: 'Browser preview: Business Operations UI only.',
      }),
      list: () => Promise.resolve({
        ok: true as const,
        parties: [],
        interactions: [],
        deadlines: [],
        crmOpportunities: [],
        leads: [],
        leadStages: [],
        publications: [],
        websites: [],
        websiteFindings: [],
        scaffolds: [],
        phasesReady: { crm: true, leads: true, publishing: true, website: true },
        honesty: 'Browser preview',
      }),
      getParty: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no parties.' }),
      listLeads: () => Promise.resolve({ ok: true as const, leads: [], leadStages: [], parties: [], deadlines: [] }),
      getLead: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no leads.' }),
      prepareLeadCreate: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create leads.' }),
      prepareLeadStateUpdate: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot update leads.' }),
      registerLeadStage: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot register lead stages.' }),
      prepareParty: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare parties.' }),
      prepareInteraction: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare interactions.' }),
      listDeadlines: () => Promise.resolve({ ok: true as const, deadlines: [] }),
      prepareDeadline: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare deadlines.' }),
      prepareOpportunity: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare opportunities.' }),
      ingestEmail: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot ingest email relationships.' }),
      listPublications: () => Promise.resolve({ ok: true as const, publications: [], hitlRequired: [] }),
      preparePublication: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare publications.' }),
      preparePublicationStage: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot advance publication stages.' }),
      listWebsites: () => Promise.resolve({ ok: true as const, websites: [], findings: [], honesty: 'Browser preview' }),
      prepareWebsite: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare websites.' }),
      prepareWebsiteHealth: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run website health.' }),
      prepareWebsiteHandoff: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot hand off findings.' }),
      search: () => Promise.resolve({ ok: true as const, answer: 'Browser preview has no CRM.', parties: [], deadlines: [] }),
    },
    advancedOperations: {
      capabilities: () => Promise.resolve({
        ok: true as const,
        literaryReady: true,
        productReleaseReady: false,
        preservationReady: false,
        honesty: 'Browser preview: Advanced Operations UI only.',
      }),
      list: () => Promise.resolve({
        ok: true as const,
        projects: [],
        manuscripts: [],
        findings: [],
        revisions: [],
        scaffolds: [],
        phasesReady: { literary: true },
        honesty: 'Browser preview',
      }),
      listProjects: () => Promise.resolve({ ok: true as const, projects: [], manuscripts: [], findings: [] }),
      getManuscript: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no manuscripts.' }),
      prepareProject: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare projects.' }),
      prepareManuscript: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare manuscripts.' }),
      prepareScan: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot scan continuity.' }),
      prepareRevision: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot prepare revisions.' }),
      search: () => Promise.resolve({ ok: true as const, answer: 'Browser preview has no literary store.', findings: [], projects: [] }),
    },
    capabilityDiscovery: {
      capabilities: () => Promise.resolve({
        ok: true as const,
        discoveryReady: true,
        secondRegistry: false,
        honesty: 'Browser preview: Capability Discovery UI only.',
      }),
      list: () => Promise.resolve({ ok: true as const, capabilities: [], coverage: [], honesty: 'Browser preview' }),
      get: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no catalogue detail.' }),
      search: () => Promise.resolve({ ok: true as const, answer: 'Browser preview discovery.', discoveries: [], affordances: [], byAttention: {} }),
      analyseReadiness: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot analyse readiness.' }),
      listAffordances: () => Promise.resolve({ ok: true as const, affordances: [] }),
      prepareComposition: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot compose.' }),
      prepareGap: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot report gaps.' }),
    },
    knowledgeFoundations: {
      listPackages: () => Promise.resolve({ ok: true as const, libraryBusinessId: 'preview', packages: [] }),
      getManifest: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no package manifests.' }),
      previewInstall: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot install packages.' }),
      installPackage: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot install packages.' }),
      installDefaults: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot install packages.' }),
      setPackageEnabled: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot modify packages.' }),
      uninstallPackage: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot remove packages.' }),
      validateAll: () => Promise.resolve({ ok: true as const, valid: true, packageReports: [] }),
      exportPackage: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot export packages.' }),
      importPackage: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot import packages.' }),
      searchEntries: () => Promise.resolve({ ok: true as const, entries: [], totalInstalled: 0 }),
      getEntry: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no knowledge entries.' }),
      retrieveForTask: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot retrieve task knowledge.' }),
      planCompliance: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run compliance.' }),
      recommendPatterns: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot recommend patterns.' }),
      checkDecisions: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot check decisions.' }),
      analyzeMaintenance: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run maintenance.' }),
      proposeSeedSync: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot sync Context Seed.' }),
      interrogateIdea: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot interrogate ideas.' }),
      evaluateSpecification: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot evaluate specs.' }),
      decomposeTickets: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot decompose tickets.' }),
      submitSdlcToWorkEngine: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot submit to Work Engine.' }),
      runBenchmark: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run benchmark.' }),
    },
    principalContext: {
      pickZipFile: () => Promise.resolve({ ok: true as const, zipPath: null }),
      previewZipImport: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot read local ZIP archives.' }),
      importZip: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot import ZIP archives.' }),
      getStatus: () => Promise.resolve({ ok: true as const, businessLibraryId: 'preview', vaults: [], activeVaultId: null, activePolicy: null, auditLog: [] }),
      searchNotes: () => Promise.resolve({ ok: true as const, results: [], deniedCount: 0, categories: [] }),
      readNote: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no Principal Context notes.' }),
      saveNoteEdit: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot edit notes.' }),
      deleteNote: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot delete notes.' }),
      previewContext: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot preview context.' }),
      getReviewQueue: () => Promise.resolve({ ok: true as const, items: [], store: { vaultId: 'none', decisions: [], conflicts: [], proposals: [], updatedAt: '' } }),
      recordReviewDecision: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot record reviews.' }),
      proposeUpdate: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot propose updates.' }),
      decideProposal: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot decide proposals.' }),
      grantAccess: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot modify access.' }),
      revokeAccess: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot revoke access.' }),
      restrictNote: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot restrict notes.' }),
      clearAuditLog: () => Promise.resolve({ ok: true as const, cleared: 0 }),
      exportVault: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot export vaults.' }),
      runBenchmark: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run benchmarks.' }),
    },
    pasdSupport: {
      status: () => Promise.resolve({
        ok: true as const,
        indexedReady: false,
        hasApiKey: false,
        gpuRequired: false,
        customRag: false,
        helpModes: ['text', 'visual', 'live'],
        liveProviders: [
          { providerId: 'mock', readiness: 'ready', notes: 'Browser preview mock only.' },
          { providerId: 'openai_realtime', readiness: 'ready', notes: 'Electron + OpenAI BYOK only.' },
          { providerId: 'gemini_live', readiness: 'planned', notes: 'Not wired yet.' },
        ],
        honesty: 'Browser preview: PASD Support overlay only — sync/ask need Electron + BYOK.',
      }),
      sync: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot sync PASD to OpenAI.' }),
      ask: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot ask PASD Support.' }),
      searchOffline: () => Promise.resolve({
        ok: true as const,
        hits: [{ heading: 'Getting started', excerpt: 'Browser preview offline hit.', startLine: 1 }],
        honesty: 'Browser preview offline search stub.',
      }),
      consult: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot consult PASD.' }),
      uiContext: (input: { route?: string } | undefined) => Promise.resolve({
        ok: true as const,
        route: String(input?.route ?? '/'),
        knownTargetsOnRoute: [],
        honesty: 'Browser preview UI context stub.',
      }),
      resolveGuidance: () => Promise.resolve({ ok: true as const, steps: [], targetIds: [] }),
      liveSession: () => Promise.resolve({ ok: true as const, session: null }),
      startLive: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot start Live Help.' }),
      liveAction: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot mutate Live session.' }),
      createRealtimeOffer: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create Realtime sessions.' }),
      captureWindow: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot capture the MCC window.' }),
      privileges: () => Promise.resolve({
        ok: true as const,
        privileges: {
          canReportIssue: true,
          canEscalateOrg: false,
          canProposeImprovement: false,
          honesty: 'Browser preview: escalation privileges unavailable.',
        },
      }),
      reportIssue: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot report issues.' }),
      escalate: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot escalate.' }),
      listEscalations: () => Promise.resolve({ ok: true as const, items: [] }),
    },
    jarvis: {
      status: () => Promise.resolve({
        ok: true as const,
        principalId: 'principal_owner',
        aiEnabled: false,
        model: '',
        connectionId: null,
        threadCount: 0,
      }),
      listThreads: () => Promise.resolve({ ok: true as const, threads: [] }),
      getThread: () => Promise.resolve({ ok: false as const, message: 'Browser preview has no Jarvis threads.' }),
      ensureThread: () => Promise.resolve({
        ok: true as const,
        thread: {
          id: 'jarvis-preview',
          principalId: 'principal_owner',
          title: 'Desk',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        messages: [],
      }),
      createThread: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create Jarvis threads.' }),
      renameThread: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot rename Jarvis threads.' }),
      deleteThread: () => Promise.resolve({ ok: true as const, removed: false }),
      send: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot chat with Jarvis.' }),
      cancel: () => Promise.resolve({ ok: true as const, cancelled: false }),
      voiceConnect: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot open a live voice session.' }),
      listModels: () => Promise.resolve({ ok: true as const, connections: [], realtimeModels: [], activeConnectionId: null, activeModel: '', activeRealtimeModel: 'gpt-realtime-2.1', activeVoice: 'cedar' }),
      setModel: () => Promise.resolve({ ok: true as const }),
      voiceRunTool: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot run voice tools.' }),
      captureScreen: (_input?: { saveToScreenshots?: boolean; copyToClipboard?: boolean; screenLabel?: string }) =>
        Promise.resolve({ ok: false as const, message: 'Browser preview cannot capture the desktop window.' }),
      voiceAppend: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot store voice turns.' }),
      voicePreview: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot audition Jarvis voices.' }),
      voiceTranscribe: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot transcribe audio.' }),
      voiceSynthesize: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot synthesize speech.' }),
      capsLockWatch: () => Promise.resolve({ ok: true as const, supported: false }),
      onCapsLockHeld: (_callback: (payload: CapsLockStatePayload) => void) => () => undefined,
      listPersonas: () => Promise.resolve({ ok: true as const, activePersonaId: 'default-jarvis', personas: [] }),
      setActivePersona: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot switch Jarvis personas.' }),
      createPersona: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot create Jarvis personas.' }),
      duplicatePersona: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot duplicate Jarvis personas.' }),
      updatePersona: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot update Jarvis personas.' }),
      resetPersona: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot reset Jarvis personas.' }),
      deletePersona: () => Promise.resolve({ ok: false as const, message: 'Browser preview cannot delete Jarvis personas.' }),
      onDelta: () => () => undefined,
    },
  };

  return new Proxy(api, {
    get(target, prop: string) {
      if (prop in target) return (target as Record<string, unknown>)[prop];
      return makeNamespace();
    },
  }) as unknown as MmgDesktopApi;
}

/** True when running in a plain browser (not Electron). */
export function isBrowserRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  if ((window as unknown as { mmg?: unknown }).mmg) return false;
  // vite.web.config serves the browser mock. Cursor's shell is Electron, so the
  // user-agent check alone would hide that server behind the missing-preload banner.
  if (window.location.port === '5199') return true;
  return !navigator.userAgent.includes('Electron');
}
