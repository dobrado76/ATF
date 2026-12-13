/**
 * Built-in Loopback Mock ENDUROCADD NX JSON-RPC Server for ATF CI Self-Tests.
 * Supports "fixed" vs "buggy" build simulation so floor-framing regressions can prove
 * red-on-known-bad / green-on-fixed discrimination without IntelliCAD installed.
 */
import http from 'node:http';
import type { NxCompletionManifest } from './nxAdapter.js';
import type { StructuredModelSnapshot } from './domainDiff.js';

export type MockNxBuildMode = 'fixed' | 'buggy' | 'licence_error';

export type MockNxServerHandle = {
  url: string;
  port: number;
  setMode: (mode: MockNxBuildMode) => void;
  setSelection: (entityIds: string[]) => void;
  close: () => Promise<void>;
};

function buildFloorFramingModel(mode: MockNxBuildMode, doubleJoistOption: boolean): StructuredModelSnapshot {
  const joistsAtO03 =
    mode === 'fixed' && doubleJoistOption
      ? [
          {
            id: 'J-03A',
            level: 'L2',
            memberType: 'joist',
            section: 'C90x45x1.2',
            openingId: 'O-03',
            cutLengthMm: 3600,
            connectedTo: ['B-01', 'B-02'],
          },
          {
            id: 'J-03B',
            level: 'L2',
            memberType: 'joist',
            section: 'C90x45x1.2',
            openingId: 'O-03',
            cutLengthMm: 3600.4,
            connectedTo: ['B-01', 'B-02'],
          },
        ]
      : [
          {
            id: 'J-03A',
            level: 'L2',
            memberType: 'joist',
            section: 'C90x45x1.2',
            openingId: 'O-03',
            cutLengthMm: 3600,
            connectedTo: ['B-01', 'B-02'],
          },
        ];

  return {
    entities: [
      { id: 'B-01', level: 'L2', memberType: 'bearer', section: 'C150x45x1.6', cutLengthMm: 6000 },
      { id: 'B-02', level: 'L2', memberType: 'bearer', section: 'C150x45x1.6', cutLengthMm: 6000 },
      ...joistsAtO03,
    ],
    diagnostics: [],
    metadata: { buildMode: mode, doubleJoistOption },
  };
}

function buildScheduleCsv(model: StructuredModelSnapshot): string {
  const header = 'id,memberType,section,cutLengthMm,generatedAt';
  const ts = new Date().toISOString();
  const rows = model.entities.map(
    (e) => `${e.id},${String(e.memberType ?? '')},${String(e.section ?? '')},${String(e.cutLengthMm ?? 0)},${ts}`,
  );
  return `${header}\n${rows.join('\n')}\n`;
}

export async function startMockNxServer(initialMode: MockNxBuildMode = 'fixed'): Promise<MockNxServerHandle> {
  let mode: MockNxBuildMode = initialMode;
  let selectionIds: string[] = [];

  const server = http.createServer((req, res) => {
    if (req.method !== 'POST') {
      res.writeHead(405);
      res.end();
      return;
    }
    let body = '';
    req.on('data', (chunk: Buffer) => {
      body += chunk.toString('utf8');
    });
    req.on('end', () => {
      try {
        const rpc = JSON.parse(body) as {
          id?: string;
          method?: string;
          params?: {
            runId: string;
            caseId: string;
            attemptId: string;
            actions?: Array<{ op: string; command?: string; optionName?: string; optionValue?: unknown; outputFile?: string }>;
          };
        };
        if (rpc.method === 'nx.getSelection') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { entityIds: selectionIds } }));
          return;
        }

        const p = rpc.params;
        if (!p) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, error: { code: -32602, message: 'Missing params' } }));
          return;
        }

        if (mode === 'licence_error') {
          const manifest: NxCompletionManifest = {
            runId: p.runId,
            caseId: p.caseId,
            attemptId: p.attemptId,
            completedAt: new Date().toISOString(),
            status: 'licence_error',
            message: 'Sentinel licence dongle unavailable on mock NX worker.',
          };
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { manifest } }));
          return;
        }

        const unsupported = (p.actions ?? []).find(
          (action) =>
            action.command === 'NX_SET_SNAP' ||
            action.command === 'NX_UNDO' ||
            action.command === 'NX_REDO' ||
            action.command === 'NX_IMPORT' ||
            action.op === 'set_snap' ||
            action.op === 'undo' ||
            action.op === 'redo' ||
            action.op === 'import_file',
        );
        if (unsupported) {
          const name = unsupported.command ?? unsupported.op;
          const message =
            name === 'NX_SET_SNAP' || unsupported.op === 'set_snap'
              ? 'NX has no NX_SET_SNAP command; the snap was not applied.'
              : `Host has no ${name} command. The step was not applied.`;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, error: { code: -32601, message } }));
          return;
        }

        const doubleJoist = Boolean(
          p.actions?.some(
            (a) =>
              a.op === 'set_option' &&
              String(a.optionName ?? '').toLowerCase().includes('floor') &&
              String(a.optionValue ?? '').toLowerCase().includes('double'),
          ),
        );
        const model = buildFloorFramingModel(mode, doubleJoist);
        const exportedFiles: Record<string, string> = {};
        for (const a of p.actions ?? []) {
          if (a.op === 'export_schedule') {
            exportedFiles[a.outputFile ?? 'material-schedule.csv'] = buildScheduleCsv(model);
          }
        }
        const manifest: NxCompletionManifest = {
          runId: p.runId,
          caseId: p.caseId,
          attemptId: p.attemptId,
          completedAt: new Date().toISOString(),
          status: 'ok',
          outputs: Object.keys(exportedFiles),
        };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: rpc.id,
            result: { manifest, model, exportedFiles },
          }),
        );
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
          }),
        );
      }
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    url: `http://127.0.0.1:${port}/rpc`,
    port,
    setMode: (next) => {
      mode = next;
    },
    setSelection: (entityIds) => {
      selectionIds = [...entityIds];
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
