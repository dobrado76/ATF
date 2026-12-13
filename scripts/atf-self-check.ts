/**
 * External verifier for an ATF candidate.
 * It launches scripts/atf-run.ts, then reads the process exit code, run.json,
 * JUnit file, and retained evidence itself. A detection probe is supposed to
 * fail inside ATF. This process exits 0 when ATF reports that failure correctly.
 * A disagreement is written as a repair task for the Software Engineer and waits for approval.
 * Saving a run opens one investigation per distinct failure. This script does not edit product code and does not merge.
 *
 * Usage:
 *   node --import tsx scripts/atf-self-check.ts
 *   node --import tsx scripts/atf-self-check.ts --proposal-library <path>
 *   node --import tsx scripts/atf-self-check.ts --review-library <path>
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initLibrary } from '../packages/domain/src/initLibrary.ts';
import {
  judgeProbe,
  type CandidateObservation,
  type SelfCheckProbe,
} from '../packages/domain/src/testing/selfCheck.ts';
import { startMockNxServer, type MockNxServerHandle } from '../packages/domain/src/testing/nxMockServer.ts';
import { listTestRuns, saveTestCase } from '../packages/domain/src/testing/store.ts';
import type { TestCase } from '../packages/domain/src/testing/types.ts';
import {
  harnessMisses,
  reviewRepeatedRunFailures,
} from '../packages/domain/src/workforce/selfCheckReview.ts';
import { captureHarnessMiss } from '../packages/domain/src/workforce/failureLoop.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function argValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function quote(value: string): string {
  return `"${value.replace(/"/g, '')}"`;
}

type ProbeSpec = SelfCheckProbe & {
  testCase: Omit<TestCase, 'id' | 'createdAt' | 'updatedAt' | 'tier' | 'priority' | 'status' | 'folder'> & { folder?: string };
};

function nxCase(
  id: string,
  title: string,
  rpcUrl: string,
  drawing: string,
  extra: ProbeSpec['testCase']['assertionPack'],
): ProbeSpec['testCase'] {
  return {
    id,
    title,
    folder: 'ATF self-check',
    kind: 'nx_adapter',
    description: 'Detection probe. The self-check passes when ATF reports this failure and keeps the evidence.',
    nxSpec: {
      mode: 'http_rpc',
      rpcUrl,
      drawingFile: drawing,
      timeoutMs: 15_000,
      actions: [
        { op: 'open_drawing', drawingFile: drawing },
        { op: 'set_option', optionName: 'floorOption', optionValue: 'Double joist' },
        { op: 'run_command', command: 'NX_FLOOR_FRAME' },
        { op: 'export_schedule', outputFile: 'cut-list.csv' },
      ],
    },
    fixtureSpec: { seedFiles: [drawing], quarantineOnTimeout: true },
    assertionPack: extra,
    tags: ['self-check'],
  };
}

function readJUnit(file: string): { present: boolean; failures: number; errors: number } {
  if (!fs.existsSync(file)) return { present: false, failures: 0, errors: 0 };
  const xml = fs.readFileSync(file, 'utf8');
  return {
    present: true,
    failures: Number(/failures="(\d+)"/.exec(xml)?.[1] ?? 0),
    errors: Number(/errors="(\d+)"/.exec(xml)?.[1] ?? 0),
  };
}

function observe(libraryRoot: string, probeId: string, exitCode: number | null, junitPath: string): CandidateObservation {
  const run = listTestRuns(libraryRoot, 5).find((item) => item.results.some((result) => result.caseId === probeId));
  const result = run?.results.find((item) => item.caseId === probeId);
  const text = [
    result?.errorMessage,
    result?.summary,
    ...(result?.assertions ?? []).map((assertion) => `${assertion.label} ${assertion.expected ?? ''} ${assertion.actual ?? ''}`),
  ].filter(Boolean).join('\n');
  let artifactCount = 0;
  for (const artifact of result?.artifacts ?? []) {
    const abs = path.join(libraryRoot, artifact.relativePath);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile() && fs.statSync(abs).size > 0) artifactCount += 1;
  }
  const junit = readJUnit(junitPath);
  return {
    exitCode,
    failureCategory: result?.failureCategory,
    status: result?.status,
    text,
    rerunCommand: result?.rerunCommand,
    artifactCount,
    junitPresent: junit.present,
    junitFailures: junit.failures,
    junitErrors: junit.errors,
  };
}

function runAtf(libraryRoot: string, caseId: string, junitPath: string): Promise<{ exitCode: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [
      '--import', 'tsx', path.join(repoRoot, 'scripts', 'atf-run.ts'),
      '--library', libraryRoot,
      '--case', caseId,
      '--junit', junitPath,
    ], { cwd: repoRoot });
    let output = '';
    const timer = setTimeout(() => {
      output += '\nSelf-check stopped the runner after 90s.';
      child.kill();
    }, 90_000);
    child.stdout?.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ exitCode: null, output: `${output}\n${err.message}`.trim() });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ exitCode: code, output: output.trim() });
    });
  });
}

function startStaleServer(): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk: Buffer) => {
      body += chunk.toString('utf8');
    });
    req.on('end', () => {
      const rpc = JSON.parse(body) as { id?: string; params?: { runId?: string; caseId?: string } };
      const params = rpc.params ?? {};
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        jsonrpc: '2.0',
        id: rpc.id,
        result: {
          manifest: {
            runId: params.runId,
            caseId: params.caseId,
            attemptId: 'stale-attempt',
            completedAt: new Date().toISOString(),
            status: 'ok',
          },
          model: { entities: [] },
        },
      }));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}/rpc`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

function writeRepairs(
  libraryRoot: string,
  misses: ReturnType<typeof harnessMisses>,
): string[] {
  const lines: string[] = [];
  for (const miss of misses) {
    const repair = captureHarnessMiss(libraryRoot, miss);
    if (repair) lines.push(`Repair task ${repair.id} for the Software Engineer is waiting for approval: ${repair.title}`);
  }
  return lines;
}

async function runProbes(): Promise<number> {
  const libraryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-self-check-'));
  const keepLibrary = argValue('--proposal-library');
  initLibrary({ root: libraryRoot, name: 'ATF Self-Test' });
  const fixtureDir = path.join(libraryRoot, 'self-fixtures');
  fs.mkdirSync(fixtureDir, { recursive: true });
  fs.writeFileSync(path.join(fixtureDir, 'pass.cjs'), 'process.exit(0);\n', 'utf8');
  fs.writeFileSync(path.join(fixtureDir, 'fail.cjs'), 'process.exit(1);\n', 'utf8');
  fs.writeFileSync(path.join(fixtureDir, 'hang.cjs'), 'setTimeout(() => {}, 60000);\n', 'utf8');
  const node = quote(process.execPath);
  const drawing = 'drawings/TwoStorey_OffsetGrid.dwg';
  let mock: MockNxServerHandle | undefined;
  let stale: { url: string; close: () => Promise<void> } | undefined;
  try {
    mock = await startMockNxServer('buggy');
    stale = await startStaleServer();
    const golden = {
      id: 'golden-cut',
      label: 'Exported cut list',
      format: 'csv' as const,
      goldenRelativePath: 'golden/opening-cut-list.csv',
      actualOutputFile: 'cut-list.csv',
      keyField: 'id',
      numericTolerance: 0,
    };
    const probes: ProbeSpec[] = [
      {
        id: 'TC-SELF-PASS',
        title: 'Command exits 0',
        expectExit: 0,
        requireRerun: true,
        detection: false,
        testCase: {
          id: 'TC-SELF-PASS',
          title: 'Command exits 0',
          folder: 'ATF self-check',
          kind: 'cli',
          description: 'The candidate must return exit 0 for a command that exits 0.',
          command: `${node} ${quote(path.join(fixtureDir, 'pass.cjs'))}`,
          tags: ['self-check'],
        },
      },
      {
        id: 'TC-SELF-DETECT',
        title: 'Command exits 1',
        expectExit: 1,
        expectCategory: 'product_failure',
        expectTextIncludes: ['Exit code 1'],
        requireRerun: true,
        detection: true,
        testCase: {
          id: 'TC-SELF-DETECT',
          title: 'Command exits 1',
          folder: 'ATF self-check',
          kind: 'cli',
          description: 'Detection probe. A correct ATF reports product_failure and exit 1.',
          command: `${node} ${quote(path.join(fixtureDir, 'fail.cjs'))}`,
          tags: ['self-check'],
        },
      },
      {
        id: 'TC-SELF-FIXTURE',
        title: 'Missing drawing',
        expectExit: 2,
        expectCategory: 'fixture_error',
        expectTextIncludes: ['before launch'],
        requireRerun: true,
        detection: true,
        testCase: {
          id: 'TC-SELF-FIXTURE',
          title: 'Missing drawing',
          folder: 'ATF self-check',
          kind: 'nx_adapter',
          description: 'Detection probe. The drawing is missing, so NX must not start.',
          nxSpec: { mode: 'scr_batch', drawingFile: 'missing/not-a-drawing.dwg', actions: [{ op: 'open_drawing', drawingFile: 'missing/not-a-drawing.dwg' }] },
          fixtureSpec: { seedFiles: ['missing/not-a-drawing.dwg'] },
          tags: ['self-check'],
        },
      },
      {
        id: 'TC-SELF-JOIST',
        title: 'Missing joist J-03B',
        expectExit: 1,
        expectCategory: 'product_failure',
        expectTextIncludes: ['J-03B'],
        requireRerun: true,
        requireArtifact: true,
        detection: true,
        testCase: nxCase('TC-SELF-JOIST', 'Missing joist J-03B', mock.url, drawing, {
          id: 'pack-joist',
          name: 'Two joists at O-03',
          domainRules: [{
            id: 'count',
            label: 'Joist count',
            kind: 'entity_count',
            filter: { memberType: 'joist', openingId: 'O-03' },
            expectedCount: 2,
          }],
          goldenCheckpoints: [golden],
        }),
      },
      {
        id: 'TC-SELF-DRIFT',
        title: 'Cut length drift on J-03B',
        expectExit: 1,
        expectCategory: 'product_failure',
        expectTextIncludes: ['J-03B', 'cutLengthMm'],
        requireRerun: true,
        requireArtifact: true,
        detection: true,
        testCase: nxCase('TC-SELF-DRIFT', 'Cut length drift on J-03B', mock.url, drawing, {
          id: 'pack-drift',
          name: 'Golden cut length',
          goldenCheckpoints: [golden],
        }),
      },
      {
        id: 'TC-SELF-STALE',
        title: 'Stale completion signal',
        expectExit: 2,
        expectCategory: 'infra_failure',
        expectTextIncludes: ['mismatched'],
        requireRerun: true,
        detection: true,
        testCase: {
          id: 'TC-SELF-STALE',
          title: 'Stale completion signal',
          folder: 'ATF self-check',
          kind: 'nx_adapter',
          description: 'Detection probe. A completion nonce that does not match this attempt is an infrastructure failure.',
          nxSpec: {
            mode: 'http_rpc',
            rpcUrl: stale.url,
            drawingFile: drawing,
            timeoutMs: 15_000,
            actions: [{ op: 'open_drawing', drawingFile: drawing }],
          },
          fixtureSpec: { seedFiles: [drawing] },
          tags: ['self-check'],
        },
      },
      {
        id: 'TC-SELF-TIMEOUT',
        title: 'Command times out',
        expectExit: 2,
        expectCategory: 'timeout',
        expectTextIncludes: ['Timed out'],
        requireRerun: true,
        detection: true,
        testCase: {
          id: 'TC-SELF-TIMEOUT',
          title: 'Command times out',
          folder: 'ATF self-check',
          kind: 'cli',
          description: 'Detection probe. A command that ignores its deadline is a timeout.',
          command: `${node} ${quote(path.join(fixtureDir, 'hang.cjs'))}`,
          timeoutMs: 2000,
          tags: ['self-check'],
        },
      },
    ];

    for (const probe of probes) {
      const saved = saveTestCase(libraryRoot, probe.testCase);
      if (!saved.ok) throw new Error(`${probe.id}: ${saved.errors.join('; ')}`);
    }

    const judged: Array<SelfCheckProbe & { ok: boolean; reasons: string[]; text?: string; rerunCommand?: string; runId?: string }> = [];
    for (const probe of probes) {
      if (probe.id === 'TC-SELF-JOIST') mock.setMode('buggy');
      if (probe.id === 'TC-SELF-DRIFT') mock.setMode('fixed');
      const junitPath = path.join(libraryRoot, 'testing', `${probe.id}.junit.xml`);
      const ran = await runAtf(libraryRoot, probe.id, junitPath);
      const observation = observe(libraryRoot, probe.id, ran.exitCode, junitPath);
      const verdict = judgeProbe(probe, observation);
      const run = listTestRuns(libraryRoot, 3).find((item) => item.results.some((result) => result.caseId === probe.id));
      console.log(`${verdict.ok ? 'PASS' : 'FAIL'} ${probe.id} exit=${ran.exitCode ?? 'none'} ${verdict.reasons.join('; ')}`);
      if (!verdict.ok) console.log(ran.output.split('\n').slice(-20).join('\n'));
      judged.push({ ...probe, ok: verdict.ok, reasons: verdict.reasons, text: observation.text, rerunCommand: observation.rerunCommand, runId: run?.id });
    }

    const misses = harnessMisses(judged);
    if (misses.length) {
      for (const line of writeRepairs(libraryRoot, misses)) console.log(line);
      if (keepLibrary) {
        for (const line of writeRepairs(keepLibrary, misses)) console.log(`${keepLibrary}: ${line}`);
      }
      console.log(`Self-check failed. The repair task is waiting for approval and was not applied. Library kept at ${libraryRoot}`);
      return 1;
    }
    console.log('Self-check passed. Deliberate failures were reported correctly. No fix was proposed.');
    fs.rmSync(libraryRoot, { recursive: true, force: true });
    return 0;
  } finally {
    await mock?.close();
    await stale?.close();
  }
}

async function main(): Promise<void> {
  const reviewLibrary = argValue('--review-library');
  if (reviewLibrary) {
    const reviewed = reviewRepeatedRunFailures(path.resolve(reviewLibrary));
    if (reviewed.reason) {
      console.error(reviewed.reason);
      process.exit(2);
    }
    console.log(`Review skipped ${reviewed.skippedPlanted} planted self-check result(s).`);
    const repairs = reviewed.repairs.filter((item) => item.created);
    const investigations = reviewed.investigations.filter((item) => item.created);
    if (!investigations.length && !repairs.length) console.log('No new failure task. Repeats update the open task.');
    for (const item of investigations) console.log(`Investigation ${item.id}: ${item.title}`);
    for (const item of repairs) console.log(`Repair ${item.id} waiting for approval: ${item.title}`);
    for (const item of reviewed.coverage.filter((gap) => gap.created)) console.log(`Coverage ${item.id}: ${item.title}`);
    console.log('Repair tasks stay unapproved. No code was changed.');
    return;
  }
  const code = await runProbes();
  process.exit(code);
}

void main();
