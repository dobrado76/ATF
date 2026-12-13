import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JARVIS_OWNER_PRINCIPAL_ID, streamJarvisChat } from '@mmg/domain/jarvis';
import { DEMO_PACKAGES, generateDemoLibrary } from '../../packages/domain/src/demoLibraries/index.js';

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  app: { getPath: () => os.tmpdir(), isPackaged: false },
  dialog: { showOpenDialog: vi.fn(), showSaveDialog: vi.fn() },
  shell: { openExternal: vi.fn(), openPath: vi.fn() },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (s: string) => Buffer.from(s, 'utf8'),
    decryptString: (b: Buffer) => b.toString('utf8'),
  },
}));

import { knowledgeFoundationsService } from '../../apps/desktop/src/main/knowledgeFoundationsService.js';
import { libraryService } from '../../apps/desktop/src/main/libraryService.js';
import { runJarvisTool } from '../../apps/desktop/src/main/jarvis/jarvisToolRunner.js';
import { workforceService } from '../../apps/desktop/src/main/workforce/workforceService.js';

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

describe('Scenario: Jarvis top-level BCC assistant tools over live library data', () => {
  // Demo library + KF install + multi-round tool chat exceeds the default 5s under parallel MMG runs.
  it('answers Wiki, Knowledge Foundations, Apps/IPs, Work Log, and Workforce org-chart queries in Ask mode and hands off to Chief of Staff in Agent mode', async () => {
    const pkg = DEMO_PACKAGES.find((item) => item.id === 'emberforge')!;
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-scenario-jarvis-bcc-'));
    roots.push(root);
    generateDemoLibrary(pkg, root);

    const opened = libraryService.open(root);
    expect(opened.ok).toBe(true);

    // Ensure at least one Knowledge Foundations package is installed so searchKnowledgeFoundations & getKnowledgeEntry have live entries.
    const installed = await knowledgeFoundationsService.installPackage({
      slugOrId: 'software-engineering-glossary',
    });
    expect(installed.ok).toBe(true);

    // 1. Ask mode (also testing default mode when omitted): Jarvis uses read-only BCC tools to inspect Wiki, Knowledge Foundations, Apps/IPs, Workforce Org Chart, and Work Log.
    let askRound = 0;
    let discoveredWikiPageId = '';
    let discoveredKnowledgeId = '';
    const askFetch: typeof fetch = (async () => {
      askRound += 1;
      if (askRound === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    { id: 'tc_wiki', function: { name: 'searchWiki', arguments: '{"query":"Alpha"}' } },
                    { id: 'tc_kf', function: { name: 'searchKnowledgeFoundations', arguments: '{"limit":5}' } },
                    { id: 'tc_apps', function: { name: 'listAppsAndIps', arguments: '{"kind":"all"}' } },
                    { id: 'tc_org', function: { name: 'getWorkforceOrgChart', arguments: '{}' } },
                    { id: 'tc_log', function: { name: 'listWorkLog', arguments: '{"limit":10,"status":"invalid_ignored"}' } },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (askRound === 2) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    ...(discoveredWikiPageId
                      ? [{ id: 'tc_wiki_read', function: { name: 'readWikiPage', arguments: JSON.stringify({ id: discoveredWikiPageId }) } }]
                      : []),
                    ...(discoveredKnowledgeId
                      ? [{ id: 'tc_kf_get', function: { name: 'getKnowledgeEntry', arguments: JSON.stringify({ id: discoveredKnowledgeId }) } }]
                      : []),
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Checked live Wiki, Knowledge Foundations, IPs, org chart, and work log.' } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const toolResults = new Map<string, Record<string, unknown>>();
    const askOutcome = await streamJarvisChat({
      baseUrl: 'http://localhost:11434/v1',
      model: 'deterministic-test',
      history: [],
      userText: 'Check the wiki, knowledge foundations, apps/IPs, and what the workforce is working on.',
      signal: new AbortController().signal,
      onDelta: () => {},
      runTool: async (name, argsJson) => {
        const raw = await runJarvisTool(name, argsJson, JARVIS_OWNER_PRINCIPAL_ID);
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        toolResults.set(name, parsed);
        if (name === 'searchWiki' && Array.isArray(parsed.output) && parsed.output.length > 0) {
          const first = parsed.output[0] as { pageId?: string; id?: string; path?: string };
          discoveredWikiPageId = first.pageId ?? first.id ?? first.path ?? '';
        }
        if (name === 'searchKnowledgeFoundations' && Array.isArray(parsed.entries) && parsed.entries.length > 0) {
          const first = parsed.entries[0] as { id?: string };
          discoveredKnowledgeId = first.id ?? '';
        }
        return raw;
      },
      fetchImpl: askFetch,
    });

    expect(askOutcome.toolCalls).toBe(7);

    // Wiki search + read assertions
    const wikiSearch = toolResults.get('searchWiki')!;
    expect(wikiSearch.ok).toBe(true);
    expect(Array.isArray(wikiSearch.output)).toBe(true);
    expect((wikiSearch.output as unknown[]).length).toBeGreaterThan(0);
    const wikiRead = toolResults.get('readWikiPage')!;
    expect(wikiRead.ok).toBe(true);
    expect((wikiRead.output as { markdown?: string } | undefined)?.markdown).toBeTruthy();

    // Knowledge Foundations search + get assertions
    const kfSearch = toolResults.get('searchKnowledgeFoundations')!;
    expect(kfSearch.ok).toBe(true);
    expect(Number(kfSearch.count)).toBeGreaterThan(0);
    const kfGet = toolResults.get('getKnowledgeEntry')!;
    expect(kfGet.ok).toBe(true);
    expect(kfGet.entry).toBeTruthy();

    // Apps & IPs assertions
    const appsRes = toolResults.get('listAppsAndIps')!;
    expect(appsRes.ok).toBe(true);
    expect(Number(appsRes.ipCount)).toBeGreaterThan(0);

    // Workforce Org Chart + presence assertions
    const orgRes = toolResults.get('getWorkforceOrgChart')!;
    expect(orgRes.ok).toBe(true);
    const staff = orgRes.staff as Array<{ id: string; name: string; presence: { state: string } | null }>;
    expect(Array.isArray(staff)).toBe(true);
    expect(staff.length).toBeGreaterThan(0);
    expect(staff.every((member) => member.presence !== null && typeof member.presence.state === 'string')).toBe(true);
    expect(orgRes.chiefOfStaff).toBeTruthy();

    // Work Log assertions (invalid status ignored instead of returning 0)
    const logRes = toolResults.get('listWorkLog')!;
    expect(logRes.ok).toBe(true);
    expect(Number(logRes.total)).toBeGreaterThan(0);

    // 2. Agent mode: Jarvis hands off an owner request to Chief of Staff (Cosner) cleanly.
    let agentRound = 0;
    const agentFetch: typeof fetch = (async () => {
      agentRound += 1;
      if (agentRound === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'tc_handoff',
                      function: {
                        name: 'prepareChiefOfStaffHandoff',
                        arguments: JSON.stringify({
                          request: 'Prepare the Q3 Emberforge release readiness checklist',
                          context: 'Owner asked Jarvis to coordinate with Chief of Staff.',
                          priority: 'high',
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Handed off to Chief of Staff.' } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const agentOutcome = await streamJarvisChat({
      baseUrl: 'http://localhost:11434/v1',
      model: 'deterministic-test',
      history: [],
      userText: 'Ask Cosner to prepare the Q3 Emberforge release readiness checklist.',
      mode: 'agent',
      signal: new AbortController().signal,
      onDelta: () => {},
      runTool: async (name, argsJson) => {
        const raw = await runJarvisTool(name, argsJson, JARVIS_OWNER_PRINCIPAL_ID);
        toolResults.set(name, JSON.parse(raw) as Record<string, unknown>);
        return raw;
      },
      fetchImpl: agentFetch,
    });

    expect(agentOutcome.toolCalls).toBe(1);
    const handoffRes = toolResults.get('prepareChiefOfStaffHandoff')!;
    expect(handoffRes.ok).toBe(true);
    expect(handoffRes.employeeId).toBeTruthy();
    expect(typeof handoffRes.employeeName).toBe('string');
    expect(String(handoffRes.message)).not.toContain('undefined');
    expect(String(handoffRes.handoffText)).toContain('Prepare the Q3 Emberforge release readiness checklist');

    // Verify the instruction actually landed in Chief of Staff's workforce events.
    const snap = workforceService.snapshot();
    expect(snap.ok).toBe(true);
    if (snap.ok) {
      const cosEvents = snap.desk.snapshot.events.filter(
        (ev) => ev.category === 'instruction' && ev.actorEmployeeId === handoffRes.employeeId,
      );
      expect(
        cosEvents.some((ev) => ev.title.includes('Prepare the Q3 Emberforge release readiness checklist')),
      ).toBe(true);
    }
  }, 30_000);

  it('inspects Board, Tasks, and Calendar with real demo data and can navigate to those views', async () => {
    const pkg = DEMO_PACKAGES.find((item) => item.id === 'emberforge')!;
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-scenario-jarvis-board-cal-'));
    roots.push(root);
    generateDemoLibrary(pkg, root);

    const opened = libraryService.open(root);
    expect(opened.ok).toBe(true);

    let round = 0;
    const fetchImpl: typeof fetch = (async () => {
      round += 1;
      if (round === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    { id: 'tc_board', function: { name: 'listBoard', arguments: '{}' } },
                    { id: 'tc_board_overview', function: { name: 'getBoard', arguments: '{}' } },
                    { id: 'tc_tasks', function: { name: 'listTasks', arguments: '{"limit":25}' } },
                    {
                      id: 'tc_cal',
                      function: { name: 'listCalendarEvents', arguments: JSON.stringify({ limit: 25 }) },
                    },
                    {
                      id: 'tc_nav',
                      function: { name: 'navigateToView', arguments: JSON.stringify({ route: '/boards' }) },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: 'Board, tasks, and calendar are visible; opened the Board view.',
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const toolResults = new Map<string, Record<string, unknown>>();
    const outcome = await streamJarvisChat({
      baseUrl: 'http://localhost:11434/v1',
      model: 'deterministic-test',
      history: [],
      userText: 'Show me the board, open tasks, and calendar, then open the Board screen.',
      mode: 'ask',
      signal: new AbortController().signal,
      onDelta: () => {},
      runTool: async (name, argsJson) => {
        const raw = await runJarvisTool(name, argsJson, JARVIS_OWNER_PRINCIPAL_ID);
        toolResults.set(name, JSON.parse(raw) as Record<string, unknown>);
        return raw;
      },
      fetchImpl,
    });

    expect(outcome.toolCalls).toBe(5);

    const board = toolResults.get('listBoard')!;
    expect(board.ok).toBe(true);
    expect(Number(board.totalTasks)).toBeGreaterThan(0);
    expect(Array.isArray(board.columns)).toBe(true);
    expect((board.columns as unknown[]).length).toBeGreaterThan(0);

    const boardOverview = toolResults.get('getBoard')!;
    expect(boardOverview.ok).toBe(true);
    expect(Number(boardOverview.totalTasks)).toBeGreaterThan(0);

    const tasks = toolResults.get('listTasks')!;
    expect(tasks.ok).toBe(true);
    expect(Number(tasks.totalMatched)).toBeGreaterThan(0);
    expect(Array.isArray(tasks.tasks)).toBe(true);

    const calendar = toolResults.get('listCalendarEvents')!;
    expect(calendar.ok).toBe(true);

    const nav = toolResults.get('navigateToView')!;
    expect(nav.ok).toBe(true);
    expect(nav.route).toBe('/boards');
    expect(nav.label).toBe('Board');
  });
});
