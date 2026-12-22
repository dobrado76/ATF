/**
 * ENDUROCADD NX Domain Adapter Contract (pure TypeScript).
 * Supports both:
 *  - Mode B (scr_batch): IntelliCAD native .scr script generation + run-specific completion manifest verification
 *  - Mode A (http_rpc): Local loopback HTTP JSON-RPC bridge for interactive mid-run queries
 */
import fs from 'node:fs';
import path from 'node:path';
import { containedPath } from './containedPaths.js';
import { validateImportedNxScript } from './nxScriptImport.js';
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
    .map(([k, v]) => {
      if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(k)) throw new Error('Invalid NX argument name.');
      const value = scrValue(v);
      return /\s/.test(value) ? `${k}="${value}"` : `${k}=${value}`;
    })
    .join(' ');
}

function scrValue(value: string | number | boolean): string {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Invalid NX numeric argument.');
  if (!['string', 'number', 'boolean'].includes(typeof value)) throw new Error('Invalid NX argument.');
  const text = String(value);
  if (/["';`$()&|<>^*?=]/.test(text) ||
      Array.from(text).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) {
    throw new Error('Unsafe character in NX script value.');
  }
  return text;
}

function validateScrArgs(command: string, args: NxTestAction['args'], workDir: string): void {
  const entry = NX_COMMAND_CATALOG.find((item) => item.command === command);
  if (!entry) throw new Error('NX command is not in the supported command catalog.');
  for (const [name, value] of Object.entries(args ?? {})) {
    const declared = entry.args.find((item) => item.name === name);
    if (!declared || typeof value !== declared.type) throw new Error(`Unsupported argument for ${command}: ${name}.`);
    scrValue(value);
    if (name === 'file' || name === 'outputFile') containedPath(workDir, String(value));
  }
}

function scrRelativePath(workDir: string, relative: string): string {
  const file = containedPath(workDir, relative);
  return scrValue(file);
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
  validateImportedNxScript(spec);
  for (const id of [opts.runId, opts.caseId, opts.attemptId]) {
    if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('Invalid NX run identifier.');
  }
  const lines: string[] = [
    '; ATF Deterministic IntelliCAD / ENDUROCADD NX Script',
    `; runId=${opts.runId} caseId=${opts.caseId} attemptId=${opts.attemptId}`,
    'FILEDIA 0',
    'CMDDIA 0',
  ];

  const drawingPath = scrRelativePath(opts.workDir, spec.drawingFile);
  let opened = false;

  for (const act of spec.actions) {
    lines.push(...compileActionToScr(act, opts.workDir, drawingPath, spec.importedScript !== undefined));
    if (act.op === 'open_drawing') opened = true;
  }

  if (!opened) {
    lines.splice(4, 0, `_OPEN "${drawingPath}"`);
  }

  const dumpPath = scrRelativePath(opts.workDir, opts.modelDumpFile);
  const manifestPath = scrRelativePath(opts.workDir, opts.manifestFile);
  lines.push(`NX_QUERY_MODEL outputFile="${dumpPath}" attemptId=${opts.attemptId}`);
  lines.push(
    `NX_WRITE_MANIFEST file="${manifestPath}" runId=${opts.runId} caseId=${opts.caseId} attemptId=${opts.attemptId}`,
  );
  lines.push('_QUIT Y');
  return `${lines.join('\r\n')}\r\n`;
}

function compileActionToScr(act: NxTestAction, workDir: string, defaultDrawing: string, imported: boolean): string[] {
  switch (act.op) {
    case 'open_drawing': {
      const p = act.drawingFile ? scrRelativePath(workDir, act.drawingFile) : defaultDrawing;
      return [`_OPEN "${p}"`];
    }
    case 'set_option':
      return [`NX_SET_OPTION "${scrValue(act.optionName ?? '')}" "${scrValue(act.optionValue ?? '')}"`];
    case 'run_command': {
      const argStr = formatScrArgs(act.args);
      const command = act.command ?? '';
      if (!imported) validateScrArgs(command, act.args, workDir);
      return [argStr ? `${command} ${argStr}` : command];
    }
    case 'query_entities': {
      const out = scrRelativePath(workDir, act.outputFile ?? 'query-entities.json');
      return [`NX_QUERY_MODEL outputFile="${out}"`];
    }
    case 'save_reopen': {
      const p = act.drawingFile ? scrRelativePath(workDir, act.drawingFile) : defaultDrawing;
      return ['_QSAVE', '_CLOSE', `_OPEN "${p}"`];
    }
    case 'export_schedule': {
      const out = scrRelativePath(workDir, act.outputFile ?? 'material-schedule.csv');
      return [`NX_EXPORT_SCHEDULE outputFile="${out}"`];
    }
    case 'close_drawing':
      return ['_CLOSE'];
    case 'set_view':
      validateScrArgs('NX_SET_VIEW', act.args, workDir);
      return [`NX_SET_VIEW ${formatScrArgs(act.args)}`.trim()];
    case 'set_snap':
      validateScrArgs('NX_SET_SNAP', act.args, workDir);
      return [`NX_SET_SNAP ${formatScrArgs(act.args)}`.trim()];
    case 'undo':
      if (act.command && act.command !== 'NX_UNDO') throw new Error('Unsupported undo command.');
      return ['NX_UNDO'];
    case 'redo':
      if (act.command && act.command !== 'NX_REDO') throw new Error('Unsupported redo command.');
      return ['NX_REDO'];
    case 'import_file': {
      const p = act.drawingFile ? scrRelativePath(workDir, act.drawingFile) : '';
      return [`NX_IMPORT file="${p}"`];
    }
    default:
      throw new Error('Unsupported NX action.');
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

function loopbackRpcUrl(value: string): URL {
  // Check the original authority as well as the parsed host: URL normalizes
  // alternate IPv4 encodings and can otherwise conceal the supplied address.
  if (typeof value !== 'string' ||
      !/^https?:\/\/(?:127\.0\.0\.1|\[::1\])(?::[0-9]+)?(?:[/?#]|$)/i.test(value)) {
    throw new Error('NX RPC URL must use HTTP or HTTPS with literal 127.0.0.1 or [::1], without credentials.');
  }
  const parsed = new URL(value);
  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      (parsed.hostname !== '127.0.0.1' && parsed.hostname !== '[::1]') ||
      parsed.username || parsed.password) {
    throw new Error('NX RPC URL must use HTTP or HTTPS with literal 127.0.0.1 or [::1], without credentials.');
  }
  return parsed;
}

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
    const url = loopbackRpcUrl(rpcUrl);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      redirect: 'manual',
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
      const url = loopbackRpcUrl(rpcUrl);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        redirect: 'manual',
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
      if (manifest.status !== 'ok') {
        return { ok: false, category: 'infra_failure', error: manifest.message ?? 'NX RPC reported an unsuccessful execution.' };
      }
      const written: string[] = [];
      const dumpFile = spec.modelDumpFile ?? 'model-dump.json';
      containedPath(opts.workDir, dumpFile);
      if (payload.result?.exportedFiles) {
        if (typeof payload.result.exportedFiles !== 'object' || Array.isArray(payload.result.exportedFiles)) {
          throw new Error('NX exports must be an object of text files.');
        }
        for (const [rel, content] of Object.entries(payload.result.exportedFiles)) {
          if (typeof content !== 'string') throw new Error('NX export content must be text.');
          containedPath(opts.workDir, rel);
        }
        for (const [rel, content] of Object.entries(payload.result.exportedFiles)) {
          const dst = containedPath(opts.workDir, rel, true);
          fs.writeFileSync(dst, content, 'utf8');
          written.push(rel);
        }
      }
      const model = payload.result?.model ?? { entities: [] };
      fs.writeFileSync(containedPath(opts.workDir, dumpFile, true), JSON.stringify(model, null, 2), 'utf8');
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
