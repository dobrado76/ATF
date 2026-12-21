import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  FileCode2,
  Play,
  Plus,
  Save,
  Square,
  Trash2,
  Waypoints,
} from 'lucide-react';
import {
  createFramingShowcaseFlow,
  createStarterFlow,
  exportFlowToPlaywright,
  formatDataTable,
  parseDataTable,
  type BrowserActionOp,
  type TestFlow,
  type TestFlowEdge,
  type TestFlowNode,
  type TestFlowNodeConfig,
  type TestFlowNodeKind,
  type TestFlowNodeRunStatus,
  type TestFlowRun,
  type TestTarget,
} from '@mmg/domain/testing';
import { hasMmg } from '../../mmg/api';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';

type FlowNodeData = {
  kind: TestFlowNodeKind;
  label: string;
  config: TestFlowNodeConfig;
  runStatus?: TestFlowNodeRunStatus;
  runSummary?: string;
};

const NODE_META: Record<TestFlowNodeKind, { title: string; color: string; defaultConfig: TestFlowNodeConfig }> = {
  start: { title: 'Start', color: '#34d399', defaultConfig: {} },
  http_request: {
    title: 'HTTP / API',
    color: '#38bdf8',
    defaultConfig: { method: 'GET', url: '{{baseUrl}}/health', expectedStatus: 200, outputVar: 'res' },
  },
  browser_action: {
    title: 'Browser (Playwright)',
    color: '#818cf8',
    defaultConfig: { browserOp: 'navigate', url: '{{baseUrl}}', selector: '' },
  },
  cli_command: {
    title: 'CLI / Script',
    color: '#fbbf24',
    defaultConfig: { command: 'npm run test', outputVar: 'cli' },
  },
  assertion: {
    title: 'Assertion',
    color: '#4ade80',
    defaultConfig: { varPath: 'res.status', op: 'equals', expected: '200' },
  },
  branch: {
    title: 'Branch (If / Else)',
    color: '#f472b6',
    defaultConfig: { varPath: 'res.ok', op: 'equals', expected: 'true' },
  },
  set_variable: {
    title: 'Set Variable',
    color: '#a78bfa',
    defaultConfig: { varName: 'token', varValue: '' },
  },
  wait: {
    title: 'Wait',
    color: '#94a3b8',
    defaultConfig: { waitMs: 1000 },
  },
  visual_diff: {
    title: 'Visual Diff',
    color: '#c084fc',
    defaultConfig: { baselineId: 'main-view', thresholdPct: 0.5 },
  },
  a11y_audit: {
    title: 'Accessibility Audit',
    color: '#60a5fa',
    defaultConfig: { maxViolations: 0 },
  },
  perf_budget: {
    title: 'Perf Budget',
    color: '#facc15',
    defaultConfig: { maxDurationMs: 2500 },
  },
  windows_uia_action: {
    title: 'Windows UIA Action',
    color: '#fb923c',
    defaultConfig: { uiaAction: 'invoke', uiaLocator: 'AutomationId=btnOk' },
  },
  windows_uia_checkpoint: {
    title: 'UIA Checkpoint',
    color: '#34d399',
    defaultConfig: { uiaCheckpointKind: 'exists', uiaLocator: 'AutomationId=btnOk' },
  },
  subflow: {
    title: 'Subflow',
    color: '#a78bfa',
    defaultConfig: { subflowId: '' },
  },
  nx_command: {
    title: 'ENDUROCADD NX',
    color: '#2dd4bf',
    defaultConfig: { nxMode: 'scr_batch', nxDrawingFile: '{{drawing}}', nxCommand: 'NX_FLOOR_FRAME', nxOptionName: 'openingOption', nxOptionValue: '{{option}}' },
  },
  nx_viewport_pick: {
    title: 'NX Viewport Pick',
    color: '#22d3ee',
    defaultConfig: {
      nxMemberType: 'joist',
      nxWorldX: 500,
      nxWorldY: 250,
      nxWorldMinX: 0,
      nxWorldMinY: 0,
      nxWorldMaxX: 1000,
      nxWorldMaxY: 1000,
      nxViewportX: 100,
      nxViewportY: 50,
      nxViewportWidth: 800,
      nxViewportHeight: 400,
      nxPerformClick: false,
      nxRequireReadback: false,
    },
  },
  computer_use_charter: {
    title: 'Computer Use (HITL)',
    color: '#fb923c',
    defaultConfig: { backend: 'browser_playwright', goal: 'Verify visible layout state', maxSteps: 15 },
  },
  flowise_bridge: {
    title: 'Flowise / Webhook',
    color: '#2dd4bf',
    defaultConfig: {
      endpointUrl: 'http://127.0.0.1:3000/api/v1/prediction/<chatflowId>',
      questionTemplate: 'Evaluate test output: {{res.text}}',
      outputVar: 'flowise',
    },
  },
};

function borderForStatus(status?: TestFlowNodeRunStatus, selected?: boolean): string {
  if (status === 'running') return '2px solid #38bdf8';
  if (status === 'passed') return '2px solid #4ade80';
  if (status === 'failed' || status === 'error') return '2px solid #f87171';
  if (status === 'blocked') return '2px solid #facc15';
  return selected ? '2px solid #e2e8f0' : '1px solid rgba(255,255,255,0.16)';
}

function FlowStepNode({ data, selected }: NodeProps<Node<FlowNodeData>>) {
  const meta = NODE_META[data.kind] ?? NODE_META.start;
  return (
    <div
      style={{
        minWidth: 185,
        maxWidth: 240,
        padding: '8px 12px',
        borderRadius: 8,
        background: '#151923',
        color: '#f1f5f9',
        border: borderForStatus(data.runStatus, selected),
        boxShadow: data.runStatus === 'running' ? '0 0 14px rgba(56,189,248,0.45)' : '0 4px 12px rgba(0,0,0,0.35)',
        fontSize: 12,
      }}
    >
      {data.kind !== 'start' && <Handle type="target" position={Position.Left} style={{ background: meta.color }} />}
      <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: meta.color, letterSpacing: 0.5 }}>
        {meta.title}
      </div>
      <div style={{ fontWeight: 600, fontSize: 13, marginTop: 2 }}>{data.label}</div>
      {data.runSummary && (
        <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {data.runSummary}
        </div>
      )}
      {data.kind === 'branch' ? (
        <>
          <Handle
            id="true"
            type="source"
            position={Position.Right}
            style={{ top: '34%', background: '#4ade80' }}
            title="True branch"
          />
          <Handle
            id="false"
            type="source"
            position={Position.Right}
            style={{ top: '72%', background: '#f87171' }}
            title="False branch"
          />
        </>
      ) : (
        <Handle type="source" position={Position.Right} style={{ background: meta.color }} />
      )}
    </div>
  );
}

const NODE_TYPES = { flowStep: FlowStepNode };

function toRfNodes(nodes: TestFlowNode[], liveRun: TestFlowRun | null): Node<FlowNodeData>[] {
  return nodes.map((n) => {
    const res = liveRun?.nodeResults[n.id];
    return {
      id: n.id,
      type: 'flowStep',
      position: n.position,
      data: {
        kind: n.kind,
        label: n.label,
        config: n.config,
        runStatus: res?.status,
        runSummary: res?.errorMessage ?? res?.summary,
      },
    };
  });
}

function toRfEdges(edges: TestFlowEdge[]): Edge[] {
  return edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle,
    label: e.label ?? (e.sourceHandle === 'true' ? 'true' : e.sourceHandle === 'false' ? 'false' : undefined),
    animated: true,
    style: { stroke: e.sourceHandle === 'false' ? '#f87171' : e.sourceHandle === 'true' ? '#4ade80' : '#64748b' },
  }));
}

export function FlowsPage() {
  const libraryOpen = useAppStore((s) => Boolean(s.status?.open));
  const appReady = useAppStore((s) => s.ready);

  const [flows, setFlows] = useState<TestFlow[]>([]);
  const [targets, setTargets] = useState<TestTarget[]>([]);
  const [activeFlowId, setActiveFlowId] = useState<string | null>(null);
  const [flowName, setFlowName] = useState('New Test Flow');
  const [flowTargetId, setFlowTargetId] = useState('');
  const [flowVarsText, setFlowVarsText] = useState('{\n  "baseUrl": "http://127.0.0.1:3000"\n}');
  const [flowDataText, setFlowDataText] = useState('');
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<Node<FlowNodeData>>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [liveRun, setLiveRun] = useState<TestFlowRun | null>(null);
  const [flowAsk, setFlowAsk] = useState<null | { mode: 'trace' | 'record'; value: string }>(null);
  const [recording, setRecording] = useState(false);
  const [recordedSteps, setRecordedSteps] = useState<import('@mmg/domain/testing').UiaRecordedEvent[]>([]);

  const loadFlowIntoCanvas = useCallback((flow: TestFlow) => {
    setActiveFlowId(flow.id);
    setFlowName(flow.name);
    setFlowTargetId(flow.targetId ?? '');
    setFlowVarsText(JSON.stringify(flow.variables ?? {}, null, 2));
    setFlowDataText(formatDataTable(flow.dataColumns, flow.dataRows));
    setRfNodes(toRfNodes(flow.nodes, null));
    setRfEdges(toRfEdges(flow.edges));
    setSelectedNodeId(flow.nodes[0]?.id ?? null);
    setLiveRun(null);
  }, []);

  const refresh = useCallback(async () => {
    if (!hasMmg() || !libraryOpen) return;
    const [flws, tgts] = await Promise.all([
      window.mmg.testing.listFlows(),
      window.mmg.testing.listTargets(),
    ]);
    setFlows(flws);
    setTargets(tgts);
    if (flws.length > 0 && !activeFlowId) {
      loadFlowIntoCanvas(flws[0]!);
    } else if (flws.length === 0 && rfNodes.length === 0) {
      const starter = createStarterFlow();
      setFlowName(starter.name);
      setFlowVarsText(JSON.stringify(starter.variables, null, 2));
      setRfNodes(toRfNodes(starter.nodes, null));
      setRfEdges(toRfEdges(starter.edges));
      setSelectedNodeId(starter.nodes[1]?.id ?? null);
    }
  }, [libraryOpen, activeFlowId, loadFlowIntoCanvas, rfNodes.length]);

  useEffect(() => {
    if (!appReady || !libraryOpen || !hasMmg()) return;
    void refresh();
    const unsub = window.mmg.testing.onFlowProgress((run) => {
      setLiveRun(run);
      setRfNodes((prev) =>
        prev.map((n) => {
          const res = run.nodeResults[n.id];
          if (!res) return n;
          return {
            ...n,
            data: {
              ...n.data,
              runStatus: res.status,
              runSummary: res.errorMessage ?? res.summary,
            },
          };
        }),
      );
    });
    return unsub;
  }, [appReady, libraryOpen, refresh]);

  const onConnect = useCallback((params: Connection) => {
    setRfEdges((eds) =>
      addEdge(
        {
          ...params,
          animated: true,
          label: params.sourceHandle === 'true' ? 'true' : params.sourceHandle === 'false' ? 'false' : undefined,
        },
        eds,
      ),
    );
  }, []);

  const selectedNode = useMemo(
    () => rfNodes.find((n) => n.id === selectedNodeId) ?? null,
    [rfNodes, selectedNodeId],
  );

  const updateSelectedNode = (patch: { label?: string; config?: Partial<TestFlowNodeConfig> }) => {
    if (!selectedNodeId) return;
    setRfNodes((prev) =>
      prev.map((n) =>
        n.id === selectedNodeId
          ? {
              ...n,
              data: {
                ...n.data,
                label: patch.label ?? n.data.label,
                config: patch.config ? { ...n.data.config, ...patch.config } : n.data.config,
              },
            }
          : n,
      ),
    );
  };

  const addNodeToCanvas = (kind: TestFlowNodeKind) => {
    const meta = NODE_META[kind];
    const id = `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const nextNode: Node<FlowNodeData> = {
      id,
      type: 'flowStep',
      position: { x: 180 + (rfNodes.length % 4) * 180, y: 80 + Math.floor(rfNodes.length / 4) * 120 },
      data: {
        kind,
        label: meta.title,
        config: { ...meta.defaultConfig },
      },
    };
    setRfNodes((prev) => [...prev, nextNode]);
    setSelectedNodeId(id);
  };

  const handleNewFlow = () => {
    const starter = createStarterFlow(`Test Flow ${flows.length + 1}`);
    setActiveFlowId(null);
    setFlowName(starter.name);
    setFlowTargetId(targets[0]?.id ?? '');
    setFlowVarsText(JSON.stringify(starter.variables, null, 2));
    setRfNodes(toRfNodes(starter.nodes, null));
    setRfEdges(toRfEdges(starter.edges));
    setSelectedNodeId(starter.nodes[1]?.id ?? null);
    setLiveRun(null);
  };

  const handleSave = async (): Promise<TestFlow | null> => {
    let parsedVars: Record<string, string> = {};
    try {
      const raw = JSON.parse(flowVarsText || '{}') as Record<string, unknown>;
      for (const [k, v] of Object.entries(raw)) parsedVars[k] = String(v ?? '');
    } catch {
      flashStatus('Flow variables must be valid JSON.');
      return null;
    }

    const nodes: TestFlowNode[] = rfNodes.map((n) => ({
      id: n.id,
      kind: n.data.kind,
      label: n.data.label,
      position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      config: n.data.config,
    }));
    const edges: TestFlowEdge[] = rfEdges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? undefined,
      label: typeof e.label === 'string' ? e.label : undefined,
    }));

    const res = await window.mmg.testing.saveFlow({
      id: activeFlowId ?? undefined,
      name: flowName,
      targetId: flowTargetId || undefined,
      variables: parsedVars,
      dataColumns: parseDataTable(flowDataText).columns,
      dataRows: parseDataTable(flowDataText).rows,
      nodes,
      edges,
    });
    if (!res.ok) {
      flashStatus(res.errors.join(' '));
      return null;
    }
    setActiveFlowId(res.flow.id);
    flashStatus(`Saved flow "${res.flow.name}".`);
    const flws = await window.mmg.testing.listFlows();
    setFlows(flws);
    return res.flow;
  };

  const handleRun = async () => {
    const saved = await handleSave();
    if (!saved) return;
    setRfNodes((prev) =>
      prev.map((n) => ({ ...n, data: { ...n.data, runStatus: 'idle', runSummary: undefined } })),
    );
    const run = await window.mmg.testing.runFlow(saved.id);
    setLiveRun(run);
    flashStatus(`Flow "${saved.name}" finished: ${run.status.toUpperCase()} (${(run.durationMs / 1000).toFixed(2)}s).`);
  };

  const handleExportPlaywright = async () => {
    let parsedVars: Record<string, string> = {};
    try {
      const raw = JSON.parse(flowVarsText || '{}') as Record<string, unknown>;
      for (const [key, value] of Object.entries(raw)) parsedVars[key] = String(value ?? '');
    } catch {
      flashStatus('Flow variables must be valid JSON.');
      return;
    }
    const draft: TestFlow = {
      id: activeFlowId ?? 'unsaved',
      name: flowName,
      variables: parsedVars,
      nodes: rfNodes.map((node) => ({
        id: node.id,
        kind: node.data.kind,
        label: node.data.label,
        position: { x: Math.round(node.position.x), y: Math.round(node.position.y) },
        config: node.data.config ?? {},
      })),
      edges: rfEdges.map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: edge.sourceHandle ?? undefined,
        label: typeof edge.label === 'string' ? edge.label : undefined,
      })),
      createdAt: '',
      updatedAt: '',
    };
    const target = targets.find((item) => item.id === flowTargetId);
    const code = exportFlowToPlaywright(draft, target);
    // Start the write during this click. A write after save is refused by the page clipboard.
    let copied = Promise.resolve(false);
    try {
      copied = navigator.clipboard.writeText(code).then(() => true, () => false);
    } catch {
      copied = Promise.resolve(false);
    }
    try {
      const saved = await handleSave();
      if (await copied) {
        flashStatus(saved
          ? 'Copied Playwright TypeScript test to clipboard.'
          : 'Copied Playwright TypeScript test to clipboard. The flow was not saved.');
        return;
      }
      if (!saved) {
        flashStatus('Could not copy Playwright.');
        return;
      }
      await window.mmg.testing.exportFlowPlaywright(saved.id);
      flashStatus('Copied Playwright TypeScript test to clipboard.');
    } catch (err) {
      flashStatus(`Could not copy Playwright: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const promoteTrace = async (raw: string) => {
    try {
      const steps = JSON.parse(raw) as import('@mmg/domain/testing').ComputerUseTraceStep[];
      const res = await window.mmg.testing.compileTraceToFlow({
        name: `${flowName} Promoted`,
        targetId: flowTargetId || undefined,
        steps,
      });
      if (res.ok && res.flow) {
        flashStatus(
          res.warnings.length > 0
            ? `Draft flow created (${res.warnings.length} review warning(s)).`
            : 'Draft deterministic flow created from trace.',
        );
        await refresh();
        loadFlowIntoCanvas(res.flow);
      } else {
        flashStatus(res.errors?.join(' ') ?? 'Failed to compile trace.');
      }
    } catch (err) {
      flashStatus(`Invalid trace JSON: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const startRecording = async () => {
    setRecordedSteps([]);
    const res = await window.mmg.testing.startUiaRecorder();
    if (!res.ok) {
      flashStatus(res.message);
      return;
    }
    setRecording(true);
    flashStatus(res.message);
  };

  const stopRecording = async () => {
    const res = await window.mmg.testing.stopUiaRecorder();
    setRecording(false);
    if (!res.ok || res.events.length === 0) {
      flashStatus(res.events.length === 0 ? 'Nothing was recorded.' : res.message);
      return;
    }
    const compiled = await window.mmg.testing.compileUiaRecording({
      name: `${flowName} recording`,
      events: res.events,
    });
    if (compiled.ok && compiled.flow) {
      flashStatus(`Recorded ${res.events.length} step(s) into a draft flow. Review the steps.`);
      await refresh();
      loadFlowIntoCanvas(compiled.flow);
    } else {
      flashStatus(compiled.errors?.join(' ') ?? 'Could not build a flow from the recording.');
    }
  };

  useEffect(() => {
    const unsub = window.mmg.testing.onUiaRecordSample((ev) => {
      setRecordedSteps((prev) => [...prev, ev]);
    });
    return unsub;
  }, []);

  const recordUia = async (raw: string) => {
    const seconds = Number(raw);
    if (!Number.isFinite(seconds) || seconds <= 0) {
      flashStatus('Enter a recording length in seconds.');
      return;
    }
    flashStatus(`Recording Windows UIA focus for ${seconds}s…`);
    const events: import('@mmg/domain/testing').UiaRecordedEvent[] = [];
    const until = Date.now() + seconds * 1000;
    let last = '';
    while (Date.now() < until) {
      const sample = await window.mmg.testing.sampleFocusedUia();
      if (sample.ok) {
        const key = `${sample.uiaSelector}|${sample.value}`;
        if (key !== last && sample.uiaSelector) {
          last = key;
          events.push({
            at: new Date().toISOString(),
            kind: sample.value ? 'set_value' : 'invoke',
            windowTitle: sample.windowTitle,
            name: sample.name,
            automationId: sample.automationId,
            controlType: sample.controlType,
            className: sample.className,
            isEnabled: sample.isEnabled,
            uiaSelector: sample.uiaSelector,
            value: sample.value || undefined,
          });
        }
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    if (events.length === 0) {
      flashStatus('No UIA focus samples captured. Keep NX focused during recording.');
      return;
    }
    const res = await window.mmg.testing.compileUiaRecording({
      name: `${flowName} Windows recording`,
      events,
    });
    if (res.ok && res.flow) {
      flashStatus(`Draft flow from ${events.length} recorded control(s). Review locators.`);
      await refresh();
      loadFlowIntoCanvas(res.flow);
    } else {
      flashStatus(res.errors?.join(' ') ?? 'Could not compile recording.');
    }
  };

  if (!libraryOpen) {
    return (
      <div style={{ padding: 24 }}>
        <h2 style={{ marginTop: 0 }}>Visual Test Flows</h2>
        <p style={{ color: 'var(--text-muted)' }}>Open or create a library in Settings to build and run visual test workflows.</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* Top Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderBottom: '1px solid var(--border, rgba(255,255,255,0.1))', flexWrap: 'wrap' }}>
        <Waypoints size={20} color="#38bdf8" />
        <input
          value={flowName}
          onChange={(e) => setFlowName(e.target.value)}
          style={{ fontWeight: 600, fontSize: 14, minWidth: 220 }}
          aria-label="Flow name"
        />
        <select value={flowTargetId} onChange={(e) => setFlowTargetId(e.target.value)} aria-label="Target">
          <option value="">No target</option>
          {targets.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          <button type="button" className="btn btn-secondary" onClick={handleNewFlow}>
            <Plus size={14} /> New
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => void handleSave()}>
            <Save size={14} /> Save
          </button>
          {liveRun?.status === 'running' ? (
            <button type="button" className="btn btn-secondary" onClick={() => void window.mmg.testing.stopFlowRun(liveRun.id)}>
              <Square size={14} /> Stop
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => void handleRun()}>
              <Play size={14} /> Run Flow
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => void handleExportPlaywright()}>
            <FileCode2 size={14} /> Copy Playwright
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            title="Promote an approved Computer Use trace into a draft deterministic flow"
            onClick={() => setFlowAsk({
              mode: 'trace',
              value: '[{"action":"goto","url":"http://127.0.0.1:3000"},{"action":"click","selector":"[data-testid=submit]"}]',
            })}
          >
            <Waypoints size={14} /> Promote Trace
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            title="Record your clicks and typing in any Windows application into a draft flow"
            onClick={() => void (recording ? stopRecording() : startRecording())}
            style={recording ? { background: '#dc2626', color: '#fff' } : undefined}
          >
            {recording ? `Stop recording (${recordedSteps.length})` : 'Record'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            title="Draft: UIA framing option, NX member checks, cut list, viewport pick, and a drawing matrix"
            onClick={() => {
              const draft = createFramingShowcaseFlow();
              setActiveFlowId(null);
              setFlowName(draft.name);
              setFlowTargetId('');
              setFlowVarsText(JSON.stringify(draft.variables ?? {}, null, 2));
              setFlowDataText(formatDataTable(draft.dataColumns, draft.dataRows));
              setRfNodes(toRfNodes(draft.nodes, null));
              setRfEdges(toRfEdges(draft.edges));
              setSelectedNodeId(draft.nodes[1]?.id ?? null);
              setLiveRun(null);
              flashStatus('Framing showcase loaded. Save it, then edit expected members before running on NX.');
            }}
          >
            NX framing showcase
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            title="Write the eight NX examples into this library if they are not already there"
            onClick={() => {
              void window.mmg.testing.seedNxExamples().then(async (result) => {
                const flws = await window.mmg.testing.listFlows();
                setFlows(flws);
                flashStatus(result.written.length ? `Loaded ${result.written.length} NX example file(s).` : 'NX examples are already in this library.');
              });
            }}
          >
            Load NX examples
          </button>
          {activeFlowId && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={async () => {
                await window.mmg.testing.deleteFlow(activeFlowId);
                setActiveFlowId(null);
                const flws = await window.mmg.testing.listFlows();
                setFlows(flws);
                if (flws[0]) loadFlowIntoCanvas(flws[0]);
                else handleNewFlow();
              }}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Main 3-pane workspace */}
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '220px 1fr 300px', minHeight: 0 }}>
        {/* Left: Saved Flows + Node Palette */}
        <div style={{ borderRight: '1px solid var(--border, rgba(255,255,255,0.1))', padding: 10, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
              Saved Flows ({flows.length})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {flows.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => loadFlowIntoCanvas(f)}
                  style={{
                    textAlign: 'left',
                    padding: '6px 8px',
                    borderRadius: 6,
                    border: '1px solid',
                    borderColor: activeFlowId === f.id ? 'rgba(56,189,248,0.5)' : 'transparent',
                    background: activeFlowId === f.id ? 'rgba(56,189,248,0.12)' : 'rgba(255,255,255,0.03)',
                    color: '#e2e8f0',
                    cursor: 'pointer',
                    fontSize: 12,
                  }}
                >
                  {f.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
              Add Node
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {(Object.keys(NODE_META) as TestFlowNodeKind[])
                .filter((k) => k !== 'start')
                .map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => addNodeToCanvas(kind)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '6px 8px',
                      borderRadius: 6,
                      border: '1px solid rgba(255,255,255,0.08)',
                      background: 'rgba(255,255,255,0.03)',
                      color: '#e2e8f0',
                      cursor: 'pointer',
                      fontSize: 12,
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ width: 8, height: 8, borderRadius: 99, background: NODE_META[kind].color, flexShrink: 0 }} />
                    {NODE_META[kind].title}
                  </button>
                ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
              Flow Variables (JSON)
            </div>
            <textarea
              rows={4}
              value={flowVarsText}
              onChange={(e) => setFlowVarsText(e.target.value)}
              style={{ width: '100%', fontFamily: 'monospace', fontSize: 11 }}
            />
          </div>

          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
              Data rows (CSV)
            </div>
            <textarea
              rows={5}
              value={flowDataText}
              onChange={(e) => setFlowDataText(e.target.value)}
              placeholder={'drawing,option,section,joists\nA.dwg,Double joist,C90x45x1.2,2'}
              style={{ width: '100%', fontFamily: 'monospace', fontSize: 11 }}
            />
          </div>
        </div>

        {/* Center: React Flow Canvas */}
        <div style={{ position: 'relative', height: '100%', background: '#0e1118' }}>
          <ReactFlow
            nodes={rfNodes}
            edges={rfEdges}
            nodeTypes={NODE_TYPES}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_evt, node) => setSelectedNodeId(node.id)}
            fitView
          >
            <Background gap={18} color="rgba(255,255,255,0.07)" />
            <Controls />
            <MiniMap nodeColor={(n) => NODE_META[(n.data as FlowNodeData).kind]?.color ?? '#64748b'} />
          </ReactFlow>
        </div>

        {/* Right: Node Inspector & Live Output */}
        <div style={{ borderLeft: '1px solid var(--border, rgba(255,255,255,0.1))', padding: 12, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {selectedNode ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 13 }}>{NODE_META[selectedNode.data.kind].title}</strong>
                {selectedNode.data.kind !== 'start' && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setRfNodes((prev) => prev.filter((n) => n.id !== selectedNode.id));
                      setRfEdges((prev) => prev.filter((e) => e.source !== selectedNode.id && e.target !== selectedNode.id));
                      setSelectedNodeId(null);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>

              <label style={{ fontSize: 12 }}>
                Label
                <input
                  value={selectedNode.data.label}
                  onChange={(e) => updateSelectedNode({ label: e.target.value })}
                  style={{ width: '100%', marginTop: 3 }}
                />
              </label>
              {selectedNode.data.kind !== 'start' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    void (async () => {
                      const saved = await handleSave();
                      if (!saved || !selectedNode) return;
                      const run = await window.mmg.testing.runFlow(saved.id, undefined, selectedNode.id);
                      setLiveRun(run);
                      flashStatus(`Ran from "${selectedNode.data.label}": ${run.status.toUpperCase()}.`);
                    })();
                  }}
                >
                  Run from this step
                </button>
              )}

              {selectedNode.data.kind === 'http_request' && (
                <>
                  <label style={{ fontSize: 12 }}>
                    Method
                    <select
                      value={selectedNode.data.config.method ?? 'GET'}
                      onChange={(e) => updateSelectedNode({ config: { method: e.target.value as TestFlowNodeConfig['method'] } })}
                      style={{ width: '100%', marginTop: 3 }}
                    >
                      <option value="GET">GET</option>
                      <option value="POST">POST</option>
                      <option value="PUT">PUT</option>
                      <option value="PATCH">PATCH</option>
                      <option value="DELETE">DELETE</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    URL (supports {'{{var}}'})
                    <input
                      value={selectedNode.data.config.url ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { url: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Expected status
                    <input
                      value={String(selectedNode.data.config.expectedStatus ?? 200)}
                      onChange={(e) => updateSelectedNode({ config: { expectedStatus: Number(e.target.value) || 200 } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Save response to variable
                    <input
                      value={selectedNode.data.config.outputVar ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { outputVar: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                </>
              )}

              {selectedNode.data.kind === 'browser_action' && (
                <>
                  <label style={{ fontSize: 12 }}>
                    Action
                    <select
                      value={selectedNode.data.config.browserOp ?? 'navigate'}
                      onChange={(e) => updateSelectedNode({ config: { browserOp: e.target.value as BrowserActionOp } })}
                      style={{ width: '100%', marginTop: 3 }}
                    >
                      <option value="navigate">Navigate</option>
                      <option value="click">Click</option>
                      <option value="fill">Fill</option>
                      <option value="press">Press Key</option>
                      <option value="assert_visible">Assert Visible</option>
                      <option value="assert_text">Assert Text</option>
                      <option value="screenshot">Screenshot</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Selector (Playwright locator)
                    <input
                      value={selectedNode.data.config.selector ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { selector: e.target.value } })}
                      placeholder='role=button[name="Save"]'
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    URL / Value / Expected text
                    <input
                      value={selectedNode.data.config.value ?? selectedNode.data.config.url ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { value: e.target.value, url: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                </>
              )}

              {selectedNode.data.kind === 'cli_command' && (
                <>
                  <label style={{ fontSize: 12 }}>
                    Command
                    <input
                      value={selectedNode.data.config.command ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { command: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Output variable
                    <input
                      value={selectedNode.data.config.outputVar ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { outputVar: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                </>
              )}

              {(selectedNode.data.kind === 'assertion' || selectedNode.data.kind === 'branch') && (
                <>
                  <label style={{ fontSize: 12 }}>
                    Variable path (e.g. res.json.ok)
                    <input
                      value={selectedNode.data.config.varPath ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { varPath: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Operator
                    <select
                      value={selectedNode.data.config.op ?? 'equals'}
                      onChange={(e) => updateSelectedNode({ config: { op: e.target.value as TestFlowNodeConfig['op'] } })}
                      style={{ width: '100%', marginTop: 3 }}
                    >
                      <option value="equals">equals</option>
                      <option value="contains">contains</option>
                      <option value="exists">exists</option>
                      <option value="not_empty">not_empty</option>
                      <option value="gt">gt (&gt;)</option>
                      <option value="lt">lt (&lt;)</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Expected
                    <input
                      value={selectedNode.data.config.expected ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { expected: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                </>
              )}

              {selectedNode.data.kind === 'set_variable' && (
                <>
                  <label style={{ fontSize: 12 }}>
                    Variable name
                    <input
                      value={selectedNode.data.config.varName ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { varName: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Value (supports {'{{var}}'})
                    <input
                      value={selectedNode.data.config.varValue ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { varValue: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                </>
              )}

              {selectedNode.data.kind === 'wait' && (
                <label style={{ fontSize: 12 }}>
                  Wait (ms)
                  <input
                    value={String(selectedNode.data.config.waitMs ?? 1000)}
                    onChange={(e) => updateSelectedNode({ config: { waitMs: Number(e.target.value) || 0 } })}
                    style={{ width: '100%', marginTop: 3 }}
                  />
                </label>
              )}

              {selectedNode.data.kind === 'visual_diff' && (
                <>
                  <label style={{ fontSize: 12 }}>
                    Baseline ID
                    <input
                      value={selectedNode.data.config.baselineId ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { baselineId: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Max diff (%)
                    <input
                      value={String(selectedNode.data.config.thresholdPct ?? 0.5)}
                      onChange={(e) => updateSelectedNode({ config: { thresholdPct: Number(e.target.value) || 0.5 } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                </>
              )}

              {selectedNode.data.kind === 'a11y_audit' && (
                <label style={{ fontSize: 12 }}>
                  Max allowed violations
                  <input
                    value={String(selectedNode.data.config.maxViolations ?? 0)}
                    onChange={(e) => updateSelectedNode({ config: { maxViolations: Math.max(0, Number(e.target.value) || 0) } })}
                    style={{ width: '100%', marginTop: 3 }}
                  />
                </label>
              )}

              {selectedNode.data.kind === 'perf_budget' && (
                <label style={{ fontSize: 12 }}>
                  Max elapsed budget (ms)
                  <input
                    value={String(selectedNode.data.config.maxDurationMs ?? 2500)}
                    onChange={(e) => updateSelectedNode({ config: { maxDurationMs: Math.max(1, Number(e.target.value) || 2500) } })}
                    style={{ width: '100%', marginTop: 3 }}
                  />
                </label>
              )}

              {selectedNode.data.kind === 'windows_uia_action' && (
                <>
                  <label style={{ fontSize: 12 }}>
                    Window title regex (optional)
                    <input
                      value={selectedNode.data.config.windowTitlePattern ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { windowTitlePattern: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    UIA Locator
                    <input
                      value={selectedNode.data.config.uiaLocator ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { uiaLocator: e.target.value } })}
                      placeholder="AutomationId=btnApply or Name=OK"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Action
                    <select
                      value={selectedNode.data.config.uiaAction ?? 'invoke'}
                      onChange={(e) =>
                        updateSelectedNode({
                          config: { uiaAction: e.target.value as TestFlowNodeConfig['uiaAction'] },
                        })
                      }
                      style={{ width: '100%', marginTop: 3 }}
                    >
                      <option value="invoke">invoke</option>
                      <option value="set_value">set_value</option>
                      <option value="select_item">select_item</option>
                      <option value="send_keys">send_keys</option>
                      <option value="wait_control">wait_control</option>
                      <option value="menu">menu</option>
                      <option value="context_menu">context menu</option>
                      <option value="tree_select">tree</option>
                      <option value="grid_select">grid</option>
                      <option value="file_picker">file picker (#32770)</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Expected dialog title / button
                    <input
                      value={selectedNode.data.config.expectedDialogTitle ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { expectedDialogTitle: e.target.value } })}
                      placeholder="Overwrite"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={selectedNode.data.config.expectedDialogButton ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { expectedDialogButton: e.target.value } })}
                      placeholder="Yes"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Value / Keys (optional)
                    <input
                      value={selectedNode.data.config.uiaValue ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { uiaValue: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                </>
              )}

              {selectedNode.data.kind === 'windows_uia_checkpoint' && (
                <>
                  <label style={{ fontSize: 12 }}>
                    Window title regex (optional)
                    <input
                      value={selectedNode.data.config.windowTitlePattern ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { windowTitlePattern: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    UIA Locator
                    <input
                      value={selectedNode.data.config.uiaLocator ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { uiaLocator: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Checkpoint
                    <select
                      value={selectedNode.data.config.uiaCheckpointKind ?? 'exists'}
                      onChange={(e) =>
                        updateSelectedNode({
                          config: {
                            uiaCheckpointKind: e.target.value as TestFlowNodeConfig['uiaCheckpointKind'],
                          },
                        })
                      }
                      style={{ width: '100%', marginTop: 3 }}
                    >
                      <option value="exists">exists</option>
                      <option value="enabled">enabled</option>
                      <option value="disabled">disabled</option>
                      <option value="name_equals">name equals</option>
                      <option value="name_contains">name contains</option>
                      <option value="value_equals">value equals</option>
                      <option value="selected">selected</option>
                      <option value="closed">closed</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Expected (for name/value)
                    <input
                      value={selectedNode.data.config.uiaExpected ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { uiaExpected: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                </>
              )}

              {selectedNode.data.kind === 'subflow' && (
                <>
                <label style={{ fontSize: 12 }}>
                  Subflow ID
                  <select
                    value={selectedNode.data.config.subflowId ?? ''}
                    onChange={(e) => updateSelectedNode({ config: { subflowId: e.target.value } })}
                    style={{ width: '100%', marginTop: 3 }}
                  >
                    <option value="">Select a reusable flow…</option>
                    {flows.filter((f) => f.id !== activeFlowId).map((f) => (
                      <option key={f.id} value={f.id}>{f.name}</option>
                    ))}
                  </select>
                </label>
                <label style={{ fontSize: 12 }}>
                  Inputs passed into the child (name={'{{value}}'} per line)
                  <textarea
                    rows={3}
                    value={selectedNode.data.config.subflowInputsText ?? ''}
                    onChange={(e) => updateSelectedNode({ config: { subflowInputsText: e.target.value } })}
                    placeholder={'drawing={{drawing}}'}
                    style={{ width: '100%', marginTop: 3, fontFamily: 'monospace' }}
                  />
                </label>
                </>
              )}

              {selectedNode.data.kind === 'nx_command' && (
                <>
                  <label style={{ fontSize: 12 }}>
                    Execution Mode
                    <select
                      value={selectedNode.data.config.nxMode ?? 'scr_batch'}
                      onChange={(e) => updateSelectedNode({ config: { nxMode: e.target.value as 'scr_batch' | 'http_rpc' } })}
                      style={{ width: '100%', marginTop: 3 }}
                    >
                      <option value="scr_batch">Mode B — IntelliCAD .scr Batch</option>
                      <option value="http_rpc">Mode A — Local HTTP JSON-RPC</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Drawing Fixture (.dwg)
                    <input
                      value={selectedNode.data.config.nxDrawingFile ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxDrawingFile: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    NX Command
                    <input
                      value={selectedNode.data.config.nxCommand ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxCommand: e.target.value } })}
                      placeholder="NX_FLOOR_FRAME"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Option name / value ({'{{column}}'} ok)
                    <input
                      value={selectedNode.data.config.nxOptionName ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxOptionName: e.target.value } })}
                      placeholder="openingOption"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={selectedNode.data.config.nxOptionValue ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxOptionValue: e.target.value } })}
                      placeholder="{{option}}"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Member type / opening / section
                    <input
                      value={selectedNode.data.config.nxMemberType ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxMemberType: e.target.value } })}
                      placeholder="joist"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={selectedNode.data.config.nxOpeningId ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxOpeningId: e.target.value } })}
                      placeholder="O-03"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={selectedNode.data.config.nxSection ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxSection: e.target.value } })}
                      placeholder="{{section}}"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Expected count ({'{{column}}'}) and cut list file
                    <input
                      value={selectedNode.data.config.nxExpectedCountText ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxExpectedCountText: e.target.value } })}
                      placeholder="{{joists}}"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={selectedNode.data.config.nxCutListFile ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxCutListFile: e.target.value } })}
                      placeholder="cut-list.csv"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={selectedNode.data.config.nxGoldenRelativePath ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxGoldenRelativePath: e.target.value } })}
                      placeholder="golden/cut-list.csv — independent check"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <p style={{ margin: 0, fontSize: 11, color: 'var(--text-muted)' }}>
                    The golden file is the independent check. ATF does not calculate framing a second time.
                  </p>
                  <label style={{ fontSize: 12 }}>
                    Known view (NX_SET_VIEW)
                    <input
                      value={selectedNode.data.config.nxViewName ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxViewName: e.target.value } })}
                      placeholder="PLAN_L2"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Expected diagnostic
                    <input
                      value={selectedNode.data.config.nxDiagnosticText ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxDiagnosticText: e.target.value } })}
                      placeholder="NX-W204"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    lengthMm / angleDeg / point X Y
                    <input
                      value={selectedNode.data.config.nxLengthMm ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxLengthMm: e.target.value === '' ? undefined : Number(e.target.value) } })}
                      placeholder="lengthMm"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={selectedNode.data.config.nxAngleDeg ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxAngleDeg: e.target.value === '' ? undefined : Number(e.target.value) } })}
                      placeholder="angleDeg"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={selectedNode.data.config.nxPointX ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxPointX: e.target.value === '' ? undefined : Number(e.target.value) } })}
                      placeholder="point X"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={selectedNode.data.config.nxPointY ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxPointY: e.target.value === '' ? undefined : Number(e.target.value) } })}
                      placeholder="point Y"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={selectedNode.data.config.nxCheckPersistence === true}
                      onChange={(e) => updateSelectedNode({ config: { nxCheckPersistence: e.target.checked } })}
                    />
                    Save and reopen
                  </label>
                  <label style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={selectedNode.data.config.nxUnchangedOutside === true}
                      onChange={(e) => updateSelectedNode({ config: { nxUnchangedOutside: e.target.checked } })}
                    />
                    Unchanged outside this filter
                  </label>
                  <label style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={selectedNode.data.config.nxUndo === true}
                      onChange={(e) => updateSelectedNode({ config: { nxUndo: e.target.checked } })}
                    />
                    Undo (NX_UNDO)
                  </label>
                  <label style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={selectedNode.data.config.nxRedo === true}
                      onChange={(e) => updateSelectedNode({ config: { nxRedo: e.target.checked } })}
                    />
                    Redo (NX_REDO)
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Import file / second drawing / absent ids
                    <input
                      value={selectedNode.data.config.nxImportFile ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxImportFile: e.target.value } })}
                      placeholder="import/floor-roundtrip.dwg"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={selectedNode.data.config.nxSecondDrawing ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxSecondDrawing: e.target.value } })}
                      placeholder="drawings/other.dwg"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={selectedNode.data.config.nxAbsentIds ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxAbsentIds: e.target.value } })}
                      placeholder="J-03A,B-01"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  {selectedNode.data.config.nxMode === 'http_rpc' && (
                    <label style={{ fontSize: 12 }}>
                      RPC Endpoint URL
                      <input
                        value={selectedNode.data.config.nxRpcUrl ?? ''}
                        onChange={(e) => updateSelectedNode({ config: { nxRpcUrl: e.target.value } })}
                        placeholder="http://127.0.0.1:47890/rpc"
                        style={{ width: '100%', marginTop: 3 }}
                      />
                    </label>
                  )}
                </>
              )}

              {selectedNode.data.kind === 'nx_viewport_pick' && (
                <>
                  <label style={{ fontSize: 12 }}>
                    Member type / opening / entity id
                    <input
                      value={selectedNode.data.config.nxMemberType ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxMemberType: e.target.value } })}
                      placeholder="joist"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={selectedNode.data.config.nxOpeningId ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxOpeningId: e.target.value } })}
                      placeholder="O-03"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={selectedNode.data.config.nxEntityId ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxEntityId: e.target.value } })}
                      placeholder="Optional id inside that filter"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Pick mode
                    <select
                      value={selectedNode.data.config.nxPickMode ?? 'point'}
                      onChange={(e) => updateSelectedNode({ config: { nxPickMode: e.target.value as 'point' | 'window' } })}
                      style={{ width: '100%', marginTop: 3 }}
                    >
                      <option value="point">Point</option>
                      <option value="window">Window</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Snap
                    <select
                      value={selectedNode.data.config.nxSnap ?? 'none'}
                      onChange={(e) => updateSelectedNode({ config: { nxSnap: e.target.value as 'none' | 'endpoint' | 'midpoint' } })}
                      style={{ width: '100%', marginTop: 3 }}
                    >
                      <option value="none">none</option>
                      <option value="endpoint">endpoint</option>
                      <option value="midpoint">midpoint</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    World point X / Y
                    <input
                      value={String(selectedNode.data.config.nxWorldX ?? 0)}
                      onChange={(e) => updateSelectedNode({ config: { nxWorldX: Number(e.target.value) } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={String(selectedNode.data.config.nxWorldY ?? 0)}
                      onChange={(e) => updateSelectedNode({ config: { nxWorldY: Number(e.target.value) } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={String(selectedNode.data.config.nxWorldX2 ?? 0)}
                      onChange={(e) => updateSelectedNode({ config: { nxWorldX2: Number(e.target.value) } })}
                      placeholder="Window corner X"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                    <input
                      value={String(selectedNode.data.config.nxWorldY2 ?? 0)}
                      onChange={(e) => updateSelectedNode({ config: { nxWorldY2: Number(e.target.value) } })}
                      placeholder="Window corner Y"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    NX JSON-RPC URL (required when click is on)
                    <input
                      value={selectedNode.data.config.nxRpcUrl ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { nxRpcUrl: e.target.value } })}
                      placeholder="http://127.0.0.1:47890/rpc"
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={selectedNode.data.config.nxPerformClick === true}
                      onChange={(e) => updateSelectedNode({ config: { nxPerformClick: e.target.checked } })}
                    />
                    Click and verify the NX selection
                  </label>
                  <label style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={selectedNode.data.config.nxCapturePlot === true}
                      onChange={(e) => updateSelectedNode({ config: { nxCapturePlot: e.target.checked } })}
                    />
                    Capture plot baseline
                  </label>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Off means projection only. On clicks or drags, then reads the active drawing selection. An ambiguous filter lists the member ids. Snap is sent as NX_SET_SNAP and fails if NX has no such command.
                  </div>
                </>
              )}

              {selectedNode.data.kind === 'computer_use_charter' && (
                <>
                  <label style={{ fontSize: 12 }}>
                    Backend
                    <select
                      value={selectedNode.data.config.backend ?? 'browser_playwright'}
                      onChange={(e) => updateSelectedNode({ config: { backend: e.target.value as 'browser_playwright' | 'native_desktop' } })}
                      style={{ width: '100%', marginTop: 3 }}
                    >
                      <option value="browser_playwright">Browser (Playwright)</option>
                      <option value="native_desktop">Windows Desktop</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Charter goal (pauses for Approve)
                    <textarea
                      rows={3}
                      value={selectedNode.data.config.goal ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { goal: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Max steps
                    <input
                      value={String(selectedNode.data.config.maxSteps ?? 15)}
                      onChange={(e) => updateSelectedNode({ config: { maxSteps: Number(e.target.value) || 15 } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                </>
              )}

              {selectedNode.data.kind === 'flowise_bridge' && (
                <>
                  <label style={{ fontSize: 12 }}>
                    Flowise / Webhook URL
                    <input
                      value={selectedNode.data.config.endpointUrl ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { endpointUrl: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Question / Prompt template
                    <textarea
                      rows={3}
                      value={selectedNode.data.config.questionTemplate ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { questionTemplate: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Save output to variable
                    <input
                      value={selectedNode.data.config.outputVar ?? ''}
                      onChange={(e) => updateSelectedNode({ config: { outputVar: e.target.value } })}
                      style={{ width: '100%', marginTop: 3 }}
                    />
                  </label>
                </>
              )}
            </div>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Click any node on the canvas to edit its properties.
            </div>
          )}

          {/* Live Run Inspector */}
          {liveRun && (
            <div style={{ borderTop: '1px solid var(--border, rgba(255,255,255,0.1))', paddingTop: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
                Run: {liveRun.status.toUpperCase()} ({(liveRun.durationMs / 1000).toFixed(2)}s)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {liveRun.executionOrder.map((id) => {
                  const r = liveRun.nodeResults[id];
                  if (!r) return null;
                  return (
                    <div
                      key={id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedNodeId(id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') setSelectedNodeId(id);
                      }}
                      style={{
                        fontSize: 11,
                        padding: '5px 7px',
                        borderRadius: 5,
                        background: selectedNodeId === id ? 'rgba(56,189,248,0.12)' : 'rgba(255,255,255,0.04)',
                        cursor: 'pointer',
                      }}
                    >
                      <strong>{r.nodeLabel}</strong> — <span style={{ color: r.status === 'passed' ? '#4ade80' : r.status === 'blocked' ? '#facc15' : '#f87171' }}>{r.status}</span>
                      {r.summary && <div style={{ color: 'var(--text-muted)' }}>{r.summary}</div>}
                      {r.matchedControl && (
                        <div style={{ color: 'var(--text-muted)', fontFamily: 'monospace' }}>matched: {r.matchedControl}</div>
                      )}
                      {(r.expected !== undefined || r.actual !== undefined) && (
                        <div style={{ color: 'var(--text-muted)' }}>
                          expected {r.expected ?? '—'} · actual {r.actual ?? '—'}
                        </div>
                      )}
                      {r.errorMessage && <div style={{ color: '#f87171' }}>{r.errorMessage}</div>}
                      {r.screenshotRelativePath && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ marginTop: 4 }}
                          onClick={(event) => {
                            event.stopPropagation();
                            const baselineId = `nx-plot-${liveRun.flowId}-${r.nodeId}`.replace(/[^a-zA-Z0-9_-]/g, '');
                            void window.mmg.testing.approvePlot({
                              baselineId,
                              sourceRelativePath: r.screenshotRelativePath!,
                              approvedBy: 'tester',
                            }).then(() => flashStatus(`Approved plot baseline ${baselineId}.`));
                          }}
                        >
                          Approve plot
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              {liveRun.rowResults && liveRun.rowResults.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
                    Data rows
                  </div>
                  {liveRun.rowResults.map((row) => (
                    <div key={row.index} style={{ fontSize: 11, padding: '5px 7px', borderRadius: 5, background: 'rgba(255,255,255,0.04)', marginBottom: 4 }}>
                      <strong>{row.label}</strong> — {row.status}
                      <div style={{ color: 'var(--text-muted)' }}>{row.summary}</div>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ marginTop: 4 }}
                        onClick={() => {
                          if (!activeFlowId) return;
                          void window.mmg.testing.runFlow(activeFlowId, row.index).then((run) => setLiveRun(run));
                        }}
                      >
                        Rerun row
                      </button>
                      <div style={{ color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: 4 }}>{row.rerunCommand}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {flowAsk && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setFlowAsk(null)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setFlowAsk(null);
          }}
        >
          <div
            className="modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={flowAsk.mode === 'trace' ? 'Promote trace' : 'Record UIA'}
            onClick={(event) => event.stopPropagation()}
          >
            <h3 style={{ marginTop: 0 }}>
              {flowAsk.mode === 'trace' ? 'Promote trace' : 'Record UIA'}
            </h3>
            <p style={{ color: 'var(--text-muted)', marginTop: 0 }}>
              {flowAsk.mode === 'trace'
                ? 'Paste approved Computer Use steps. Each step needs an action and a selector, uiaLocator, or url.'
                : 'How many seconds to watch the focused Windows control. Keep NX focused while this runs.'}
            </p>
            {flowAsk.mode === 'trace' ? (
              <textarea
                autoFocus
                aria-label="Trace steps JSON"
                value={flowAsk.value}
                onChange={(event) => setFlowAsk({ mode: 'trace', value: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setFlowAsk(null);
                }}
                style={{ width: '100%', minHeight: 140, fontFamily: 'monospace' }}
              />
            ) : (
              <input
                autoFocus
                aria-label="Record duration in seconds"
                value={flowAsk.value}
                onChange={(event) => setFlowAsk({ mode: 'record', value: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setFlowAsk(null);
                }}
                style={{ width: 120 }}
              />
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 12, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setFlowAsk(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const pending = flowAsk;
                  setFlowAsk(null);
                  if (pending.mode === 'trace') void promoteTrace(pending.value);
                  else void recordUia(pending.value);
                }}
              >
                {flowAsk.mode === 'trace' ? 'Create draft' : 'Start recording'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
