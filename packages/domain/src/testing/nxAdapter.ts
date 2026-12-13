/**
 * ENDUROCADD NX Domain Adapter Contract (pure TypeScript).
 * Supports both:
 *  - Mode B (scr_batch): IntelliCAD native .scr script generation + run-specific completion manifest verification
 *  - Mode A (http_rpc): Local loopback HTTP JSON-RPC bridge for interactive mid-run queries
 */
import fs from 'node:fs';
import path from 'node:path';
import type {
  FailureCategory,
  NxAdapterSpec,
  NxTestAction,
} from './types.js';
import type { StructuredModelSnapshot } from './domainDiff.js';

export type NxCommandCatalogEntry = {
  command: string;
  category: 'framing' | 'query' | 'export' | 'file' | 'viewport';
  summary: string;
  args: Array<{ name: string; type: string; unit?: string; required?: boolean; description: string }>;
  example: string;
  knownDiagnostics?: string[];
};

export const NX_COMMAND_CATALOG: NxCommandCatalogEntry[] = [
  {
    command: 'NX_FLOOR_FRAME',
    category: 'framing',
    summary: 'Generate floor framing members (joists, rim boards, double joists at openings) for the active level.',
    args: [
      { name: 'level', type: 'string', required: true, description: 'Target storey/level identifier (e.g. L1, L2)' },
      { name: 'openingOption', type: 'string', description: 'Framing option around openings (e.g. "Double joist")' },
      { name: 'joistSpacingMm', type: 'number', unit: 'mm', description: 'Centre-to-centre joist spacing' },
    ],
    example: 'NX_FLOOR_FRAME level=L2 openingOption="Double joist" joistSpacingMm=450',
    knownDiagnostics: ['NX-E101: Unbounded floor boundary', 'NX-W204: Support span exceeds table limit'],
  },
  {
    command: 'NX_WALL_FRAME',
    category: 'framing',
    summary: 'Generate stud, plate, lintel, and nogging members for selected or all walls.',
    args: [
      { name: 'wallId', type: 'string', description: 'Optional wall ID; omit for all walls on active level' },
      { name: 'studSpacingMm', type: 'number', unit: 'mm', description: 'Stud centres in mm' },
    ],
    example: 'NX_WALL_FRAME wallId=W-01 studSpacingMm=600',
  },
  {
    command: 'NX_QUERY_MODEL',
    category: 'query',
    summary: 'Dump structured CAD entities, relationships, and diagnostics to a JSON file stamped with runId/attemptId.',
    args: [
      { name: 'outputFile', type: 'string', required: true, description: 'Output JSON filename inside workspace' },
      { name: 'attemptId', type: 'string', required: true, description: 'Run-specific completion nonce' },
    ],
    example: 'NX_QUERY_MODEL outputFile=model-dump.json attemptId=ATT-123',
  },
  {
    command: 'NX_EXPORT_SCHEDULE',
    category: 'export',
    summary: 'Export material/member cut list schedule to CSV or JSON for golden comparison.',
    args: [
      { name: 'outputFile', type: 'string', required: true, description: 'Schedule output filename (CSV or JSON)' },
      { name: 'format', type: 'string', description: 'csv | json' },
    ],
    example: 'NX_EXPORT_SCHEDULE outputFile=material-schedule.csv format=csv',
  },
  {
    command: 'NX_SET_VIEW',
    category: 'viewport',
    summary: 'Set a reproducible camera/view extents before viewport picking or visual capture.',
    args: [
      { name: 'viewName', type: 'string', required: true, description: 'Named view or EXTENTS/TOP' },
    ],
    example: 'NX_SET_VIEW viewName=PLAN_L2',
  },
  {
    command: 'NX_GET_SELECTION',
    category: 'viewport',
    summary: 'Read the currently selected entity IDs back from NX after a real viewport pick.',
    args: [
      { name: 'outputFile', type: 'string', required: true, description: 'JSON file receiving selected entity IDs' },
    ],
    example: 'NX_GET_SELECTION outputFile=selection.json',
  },
  {
    command: 'NX_SET_SNAP',
    category: 'viewport',
    summary: 'Set the object snap used by the next viewport click. A host without this command fails the step.',
    args: [{ name: 'mode', type: 'string', required: true, description: 'endpoint | midpoint | none' }],
    example: 'NX_SET_SNAP mode=endpoint',
  },
  {
    command: 'NX_UNDO',
    category: 'file',
    summary: 'Undo the previous command. A host without this command fails the step.',
    args: [],
    example: 'NX_UNDO',
  },
  {
    command: 'NX_REDO',
    category: 'file',
    summary: 'Redo the undone command. A host without this command fails the step.',
    args: [],
    example: 'NX_REDO',
  },
  {
    command: 'NX_IMPORT',
    category: 'file',
    summary: 'Import a drawing and keep the model available for the same golden compare used by the cut list.',
    args: [{ name: 'file', type: 'string', required: true, description: 'Fixture-relative drawing path' }],
    example: 'NX_IMPORT file="drawings/floor.dwg"',
  },
];

export function searchNxCommandCatalog(query?: string): NxCommandCatalogEntry[] {
  const q = query?.trim().toLowerCase() ?? '';
  if (!q) return NX_COMMAND_CATALOG;
  return NX_COMMAND_CATALOG.filter(
    (entry) =>
      entry.command.toLowerCase().includes(q) ||
      entry.category.toLowerCase().includes(q) ||
      entry.summary.toLowerCase().includes(q),
  );
}

export type NxCompletionManifest = {
  runId: string;
  caseId: string;
  attemptId: string;
  completedAt: string;
  status: 'ok' | 'error' | 'licence_error';
  message?: string;
  outputs?: string[];
};

function formatScrArgs(args?: Record<string, string | number | boolean>): string {
  if (!args) return '';
  return Object.entries(args)
    .map(([k, v]) => (typeof v === 'string' && /\s/.test(v) ? `${k}="${v}"` : `${k}=${String(v)}`))
    .join(' ');
}

/**
 * Compile an NxAdapterSpec into a deterministic IntelliCAD .scr script with an explicit
 * run-specific completion manifest nonce (runId + caseId + attemptId).
 */
export function generateNxScrScript(
  spec: NxAdapterSpec,
  opts: {
    runId: string;
    caseId: string;
    attemptId: string;
    workDir: string;
    manifestFile: string;
    modelDumpFile: string;
  },
): string {
  const lines: string[] = [
    '; ATF Deterministic IntelliCAD / ENDUROCADD NX Script',
    `; runId=${opts.runId} caseId=${opts.caseId} attemptId=${opts.attemptId}`,
    'FILEDIA 0',
    'CMDDIA 0',
  ];

  const drawingPath = path.join(opts.workDir, spec.drawingFile);
  let opened = false;

  for (const act of spec.actions) {
    lines.push(...compileActionToScr(act, opts.workDir, drawingPath));
    if (act.op === 'open_drawing') opened = true;
  }

  if (!opened) {
    lines.splice(4, 0, `_OPEN "${drawingPath}"`);
  }

  const dumpPath = path.join(opts.workDir, opts.modelDumpFile);
  const manifestPath = path.join(opts.workDir, opts.manifestFile);
  lines.push(`NX_QUERY_MODEL outputFile="${dumpPath}" attemptId=${opts.attemptId}`);
  lines.push(
    `NX_WRITE_MANIFEST file="${manifestPath}" runId=${opts.runId} caseId=${opts.caseId} attemptId=${opts.attemptId}`,
  );
  lines.push('_QUIT Y');
  return `${lines.join('\r\n')}\r\n`;
}

function compileActionToScr(act: NxTestAction, workDir: string, defaultDrawing: string): string[] {
  switch (act.op) {
    case 'open_drawing': {
      const p = act.drawingFile ? path.join(workDir, act.drawingFile) : defaultDrawing;
      return [`_OPEN "${p}"`];
    }
    case 'set_option':
      return [`NX_SET_OPTION "${act.optionName ?? ''}" "${String(act.optionValue ?? '')}"`];
    case 'run_command': {
      const argStr = formatScrArgs(act.args);
      return [argStr ? `${act.command ?? ''} ${argStr}` : `${act.command ?? ''}`];
    }
    case 'query_entities': {
      const out = path.join(workDir, act.outputFile ?? 'query-entities.json');
      return [`NX_QUERY_MODEL outputFile="${out}"`];
    }
    case 'save_reopen': {
      const p = act.drawingFile ? path.join(workDir, act.drawingFile) : defaultDrawing;
      return ['_QSAVE', '_CLOSE', `_OPEN "${p}"`];
    }
    case 'export_schedule': {
      const out = path.join(workDir, act.outputFile ?? 'material-schedule.csv');
      return [`NX_EXPORT_SCHEDULE outputFile="${out}"`];
    }
    case 'close_drawing':
      return ['_CLOSE'];
    case 'set_view':
      return [`NX_SET_VIEW ${formatScrArgs(act.args)}`.trim()];
    case 'set_snap':
      return [`NX_SET_SNAP ${formatScrArgs(act.args)}`.trim()];
    case 'undo':
      return [act.command ?? 'NX_UNDO'];
    case 'redo':
      return [act.command ?? 'NX_REDO'];
    case 'import_file': {
      const p = act.drawingFile ? path.join(workDir, act.drawingFile) : '';
      return [`NX_IMPORT file="${p}"`];
    }
    default:
      return [];
  }
}

/**
 * Validate a run-specific completion manifest. Rejects missing files, stale files from prior runs,
 * mismatched attempt nonces, and licence errors.
 */
export function validateCompletionManifest(
  manifestPath: string,
  expected: { runId: string; caseId: string; attemptId: string },
):
  | { ok: true; manifest: NxCompletionManifest }
  | { ok: false; category: FailureCategory; error: string } {
  if (!fs.existsSync(manifestPath)) {
    return {
      ok: false,
      category: 'infra_failure',
      error: `Missing run-specific completion manifest (${path.basename(manifestPath)}). Bare process exit is not accepted as command completion.`,
    };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Partial<NxCompletionManifest>;
    if (
      parsed.runId !== expected.runId ||
      parsed.caseId !== expected.caseId ||
      parsed.attemptId !== expected.attemptId
    ) {
      return {
        ok: false,
        category: 'infra_failure',
        error: `Stale or mismatched completion manifest nonce (expected ${expected.attemptId}, got ${String(parsed.attemptId ?? 'none')}).`,
      };
    }
    if (parsed.status === 'licence_error') {
      return {
        ok: false,
        category: 'licence_unavailable',
        error: parsed.message || 'CAD licence unavailable during NX command execution.',
      };
    }
    if (parsed.status !== 'ok') {
      return {
        ok: false,
        category: 'infra_failure',
        error: parsed.message || `NX manifest reported status "${String(parsed.status)}".`,
      };
    }
    return { ok: true, manifest: parsed as NxCompletionManifest };
  } catch (err) {
    return {
      ok: false,
      category: 'infra_failure',
      error: `Invalid completion manifest JSON: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function classifyNxProcessFailure(
  exitCode: number | null,
  stdout: string,
  stderr: string,
  timedOut: boolean,
): FailureCategory {
  if (timedOut) return 'timeout';
  const combined = `${stdout}\n${stderr}`.toLowerCase();
  if (
    combined.includes('license') ||
    combined.includes('licence') ||
    combined.includes('dongle') ||
    combined.includes('sentinel')
  ) {
    return 'licence_unavailable';
  }
  if (combined.includes('mfc assert') || combined.includes('assertion failed') || combined.includes('modal dialog')) {
    return 'modal_blocked';
  }
  if (exitCode !== 0) return 'infra_failure';
  return 'product_failure';
}

export type NxRpcExecutionResult =
  | {
      ok: true;
      model: StructuredModelSnapshot;
      manifest: NxCompletionManifest;
      exportedFiles: string[];
    }
  | {
      ok: false;
      category: FailureCategory;
      error: string;
    };

/**
 * Read the selection on the already-open drawing. Used after a viewport click.
 * A new .scr process is not a readback: it would not see the click.
 */
export async function queryNxActiveSelection(
  rpcUrl: string,
  timeoutMs = 15_000,
): Promise<{ ok: true; entityIds: string[] } | { ok: false; error: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: `sel-${Date.now()}`,
        method: 'nx.getSelection',
        params: {},
      }),
    });
    if (!res.ok) return { ok: false, error: `NX selection query returned HTTP ${res.status}` };
    const payload = (await res.json()) as {
      error?: { message?: string };
      result?: { entityIds?: unknown };
    };
    if (payload.error) return { ok: false, error: payload.error.message ?? 'NX selection query failed' };
    const raw = payload.result?.entityIds;
    if (!Array.isArray(raw)) return { ok: false, error: 'NX selection query did not return entityIds.' };
    return { ok: true, entityIds: raw.map((id) => String(id)) };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      error: isAbort ? `NX selection query timed out after ${timeoutMs}ms` : err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Mode A: Execute an NxAdapterSpec against a local loopback HTTP JSON-RPC NX bridge.
 */
export async function executeNxHttpRpc(
  rpcUrl: string,
  spec: NxAdapterSpec,
  opts: { runId: string; caseId: string; attemptId: string; workDir: string },
): Promise<NxRpcExecutionResult> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), spec.timeoutMs ?? 60_000);
    try {
      const res = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: opts.attemptId,
          method: 'nx.executeScenario',
          params: {
            runId: opts.runId,
            caseId: opts.caseId,
            attemptId: opts.attemptId,
            workDir: opts.workDir,
            drawingFile: spec.drawingFile,
            actions: spec.actions,
          },
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          category: 'infra_failure',
          error: `NX RPC bridge returned HTTP ${res.status}`,
        };
      }
      const payload = (await res.json()) as {
        error?: { code?: number; message?: string; data?: { category?: FailureCategory } };
        result?: {
          manifest?: NxCompletionManifest;
          model?: StructuredModelSnapshot;
          exportedFiles?: Record<string, string>;
        };
      };
      if (payload.error) {
        return {
          ok: false,
          category: payload.error.data?.category ?? 'infra_failure',
          error: payload.error.message ?? 'NX RPC error',
        };
      }
      const manifest = payload.result?.manifest;
      if (
        !manifest ||
        manifest.runId !== opts.runId ||
        manifest.caseId !== opts.caseId ||
        manifest.attemptId !== opts.attemptId
      ) {
        return {
          ok: false,
          category: 'infra_failure',
          error: 'NX RPC response missing or mismatched completion manifest nonce.',
        };
      }
      if (manifest.status === 'licence_error') {
        return {
          ok: false,
          category: 'licence_unavailable',
          error: manifest.message ?? 'NX licence unavailable.',
        };
      }
      const written: string[] = [];
      if (payload.result?.exportedFiles) {
        for (const [rel, content] of Object.entries(payload.result.exportedFiles)) {
          const dst = path.join(opts.workDir, rel);
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          fs.writeFileSync(dst, content, 'utf8');
          written.push(rel);
        }
      }
      const model = payload.result?.model ?? { entities: [] };
      const dumpFile = spec.modelDumpFile ?? 'model-dump.json';
      fs.writeFileSync(path.join(opts.workDir, dumpFile), JSON.stringify(model, null, 2), 'utf8');
      return { ok: true, model, manifest, exportedFiles: written };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      category: isAbort ? 'timeout' : 'infra_failure',
      error: isAbort ? `NX RPC timed out after ${spec.timeoutMs ?? 60_000}ms` : err instanceof Error ? err.message : String(err),
    };
  }
}
