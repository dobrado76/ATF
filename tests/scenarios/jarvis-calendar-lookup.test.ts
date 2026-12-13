import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  JARVIS_OWNER_PRINCIPAL_ID,
  composeJarvisSystemPrompt,
  streamJarvisChat,
} from '@mmg/domain/jarvis';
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

import { libraryService } from '../../apps/desktop/src/main/libraryService.js';
import { runJarvisTool } from '../../apps/desktop/src/main/jarvis/jarvisToolRunner.js';

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

describe('Scenario: Jarvis calendar read & write tools (listCalendarEvents, createCalendarEvent, updateCalendarEvent)', () => {
  // Demo library + calendar tool rounds exceed the default 5s under parallel MMG runs.
  it('answers single-day, multi-day range, and empty-day calendar questions in Ask mode without paid inference', async () => {
    const pkg = DEMO_PACKAGES.find((item) => item.id === 'emberforge')!;
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-scenario-jarvis-calendar-'));
    roots.push(root);
    generateDemoLibrary(pkg, root);

    const opened = libraryService.open(root);
    expect(opened.ok).toBe(true);

    // Create and schedule canonical tasks through Jarvis's preparation tools so they live in the real library index.
    const createdTomorrow = JSON.parse(
      await runJarvisTool(
        'createTask',
        JSON.stringify({ title: 'Owner strategy review', status: 'todo' }),
        JARVIS_OWNER_PRINCIPAL_ID,
      ),
    ) as { ok?: boolean; output?: { id?: string } };
    expect(createdTomorrow.ok).toBe(true);
    const tomorrowTaskId = createdTomorrow.output?.id;
    expect(tomorrowTaskId).toBeTruthy();
    const scheduledTomorrow = JSON.parse(
      await runJarvisTool(
        'scheduleTask',
        JSON.stringify({
          id: tomorrowTaskId,
          scheduledStart: '2026-12-06T09:30:00.000Z',
          scheduledEnd: '2026-12-06T10:30:00.000Z',
          allDay: false,
        }),
        JARVIS_OWNER_PRINCIPAL_ID,
      ),
    ) as { ok?: boolean };
    expect(scheduledTomorrow.ok).toBe(true);

    const createdWednesday = JSON.parse(
      await runJarvisTool(
        'createTask',
        JSON.stringify({ title: 'Release sign-off deadline', status: 'in_progress' }),
        JARVIS_OWNER_PRINCIPAL_ID,
      ),
    ) as { ok?: boolean; output?: { id?: string } };
    expect(createdWednesday.ok).toBe(true);
    const wednesdayTaskId = createdWednesday.output?.id;
    expect(wednesdayTaskId).toBeTruthy();
    const scheduledWednesday = JSON.parse(
      await runJarvisTool(
        'scheduleTask',
        JSON.stringify({
          id: wednesdayTaskId,
          dueAt: '2026-12-09T23:59:59.000Z',
          allDay: true,
        }),
        JARVIS_OWNER_PRINCIPAL_ID,
      ),
    ) as { ok?: boolean };
    expect(scheduledWednesday.ok).toBe(true);

    const systemPrompt = composeJarvisSystemPrompt(null, {
      now: new Date('2026-12-05T00:00:00.000Z'),
      timeZone: 'UTC',
    });
    expect(systemPrompt).toContain('Saturday, 2026-12-05');

    let round = 0;
    const notes: string[] = [];
    const results: Array<Record<string, unknown>> = [];

    const fakeFetch: typeof fetch = (async () => {
      round += 1;
      if (round === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'tc_tomorrow',
                      function: {
                        name: 'listCalendarEvents',
                        arguments: JSON.stringify({ date: '2026-12-06' }),
                      },
                    },
                    {
                      id: 'tc_week',
                      function: {
                        name: 'listCalendarEvents',
                        arguments: JSON.stringify({ from: '2026-12-07', to: '2026-12-11' }),
                      },
                    },
                    {
                      id: 'tc_empty',
                      function: {
                        name: 'listCalendarEvents',
                        arguments: JSON.stringify({ date: '2035-01-15' }),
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
          choices: [
            {
              message: {
                content:
                  'Tomorrow (2026-12-06) you have Owner strategy review from 09:30 to 10:30 UTC. Between Monday and Friday, Release sign-off deadline is due on Wednesday, 2026-12-09. Nothing is scheduled on 2035-01-15.',
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const outcome = await streamJarvisChat({
      baseUrl: 'http://localhost:11434/v1',
      model: 'deterministic-test',
      systemPrompt,
      history: [],
      userText: "What's on my calendar tomorrow and between Monday and Friday?",
      mode: 'ask',
      signal: new AbortController().signal,
      onDelta: () => {},
      onToolNote: (note) => notes.push(note),
      runTool: async (name, argsJson) => {
        const raw = await runJarvisTool(name, argsJson, JARVIS_OWNER_PRINCIPAL_ID);
        results.push(JSON.parse(raw) as Record<string, unknown>);
        return raw;
      },
      fetchImpl: fakeFetch,
    });

    expect(outcome.toolCalls).toBe(3);
    expect(notes).toEqual(['Checking Calendar…', 'Checking Calendar…', 'Checking Calendar…']);
    expect(outcome.content).toContain('Owner strategy review');
    expect(outcome.content).toContain('Release sign-off deadline');

    const [tomorrowRes, weekRes, emptyRes] = results;
    expect(tomorrowRes?.ok).toBe(true);
    expect((tomorrowRes?.items as Array<{ title: string }>).map((i) => i.title)).toContain(
      'Owner strategy review',
    );
    expect(weekRes?.ok).toBe(true);
    expect((weekRes?.items as Array<{ title: string }>).map((i) => i.title)).toContain(
      'Release sign-off deadline',
    );
    expect(emptyRes?.ok).toBe(true);
    expect(emptyRes?.totalMatches).toBe(0);
    expect(emptyRes?.items).toEqual([]);
  }, 30_000);

  it('creates and updates calendar events in Agent mode and reads them back via listCalendarEvents', async () => {
    const pkg = DEMO_PACKAGES.find((item) => item.id === 'emberforge')!;
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-scenario-jarvis-cal-write-'));
    roots.push(root);
    generateDemoLibrary(pkg, root);

    const opened = libraryService.open(root);
    expect(opened.ok).toBe(true);

    let round = 0;
    let createdEventId = '';
    const notes: string[] = [];
    const toolOutputs: Record<string, Record<string, unknown>> = {};

    const fakeFetch: typeof fetch = (async () => {
      round += 1;
      if (round === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'tc_create',
                      function: {
                        name: 'createCalendarEvent',
                        arguments: JSON.stringify({
                          title: 'Investor Q&A Prep',
                          start: '2026-12-08T10:00:00.000Z',
                          end: '2026-12-08T11:00:00.000Z',
                          notes: 'Bring updated ARR deck',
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
      if (round === 2) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'tc_update',
                      function: {
                        name: 'updateCalendarEvent',
                        arguments: JSON.stringify({
                          id: createdEventId,
                          title: 'Investor Q&A Prep (Moved)',
                          start: '2026-12-09T14:00:00.000Z',
                          end: '2026-12-09T15:00:00.000Z',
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
      if (round === 3) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'tc_list',
                      function: {
                        name: 'listCalendarEvents',
                        arguments: JSON.stringify({ date: '2026-12-09' }),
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
          choices: [
            {
              message: {
                content: 'Scheduled and moved Investor Q&A Prep to 2026-12-09 at 14:00 UTC.',
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const outcome = await streamJarvisChat({
      baseUrl: 'http://localhost:11434/v1',
      model: 'deterministic-test',
      history: [],
      userText: 'Add Investor Q&A Prep on Tuesday at 10am, then move it to Wednesday at 2pm.',
      mode: 'agent',
      signal: new AbortController().signal,
      onDelta: () => {},
      onToolNote: (note) => notes.push(note),
      runTool: async (name, argsJson) => {
        const raw = await runJarvisTool(name, argsJson, JARVIS_OWNER_PRINCIPAL_ID);
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        toolOutputs[name] = parsed;
        if (name === 'createCalendarEvent' && typeof parsed.eventId === 'string') {
          createdEventId = parsed.eventId;
        }
        return raw;
      },
      fetchImpl: fakeFetch,
    });

    expect(outcome.toolCalls).toBe(3);
    expect(notes).toEqual(['Updating Calendar…', 'Updating Calendar…', 'Checking Calendar…']);
    expect(toolOutputs.createCalendarEvent?.ok).toBe(true);
    expect(toolOutputs.updateCalendarEvent?.ok).toBe(true);
    expect(toolOutputs.listCalendarEvents?.ok).toBe(true);
    const items = toolOutputs.listCalendarEvents?.items as Array<{ title: string; start: string }>;
    expect(items.some((item) => item.title === 'Investor Q&A Prep (Moved)' && item.start === '2026-12-09T14:00:00.000Z')).toBe(true);

    // Rescheduling a timed event to an all-day date clears stale scheduledStart/scheduledEnd (no multi-day span corruption).
    const movedToAllDay = JSON.parse(
      await runJarvisTool(
        'updateCalendarEvent',
        JSON.stringify({ id: createdEventId, date: '2026-12-12' }),
        JARVIS_OWNER_PRINCIPAL_ID,
      ),
    ) as { ok?: boolean };
    expect(movedToAllDay.ok).toBe(true);
    const oldDayCheck = JSON.parse(
      await runJarvisTool('listCalendarEvents', JSON.stringify({ date: '2026-12-09' }), JARVIS_OWNER_PRINCIPAL_ID),
    ) as { items: Array<{ id: string }> };
    expect(oldDayCheck.items.some((i) => i.id === createdEventId)).toBe(false);
    const newDayCheck = JSON.parse(
      await runJarvisTool('listCalendarEvents', JSON.stringify({ date: '2026-12-12' }), JARVIS_OWNER_PRINCIPAL_ID),
    ) as { items: Array<{ id: string; allDay: boolean; start: string; end: string }> };
    expect(newDayCheck.items.find((i) => i.id === createdEventId)).toMatchObject({
      allDay: true,
      start: '2026-12-12',
      end: '2026-12-12',
    });

    // Rescheduling an all-day event back to a timed slot clears stale dueAt and sets allDay: false.
    const movedBackToTimed = JSON.parse(
      await runJarvisTool(
        'updateCalendarEvent',
        JSON.stringify({
          id: createdEventId,
          start: '2026-12-14T15:00:00.000Z',
          end: '2026-12-14T16:00:00.000Z',
        }),
        JARVIS_OWNER_PRINCIPAL_ID,
      ),
    ) as { ok?: boolean };
    expect(movedBackToTimed.ok).toBe(true);
    const allDayClearedCheck = JSON.parse(
      await runJarvisTool('listCalendarEvents', JSON.stringify({ date: '2026-12-12' }), JARVIS_OWNER_PRINCIPAL_ID),
    ) as { items: Array<{ id: string }> };
    expect(allDayClearedCheck.items.some((i) => i.id === createdEventId)).toBe(false);
    const timedCheck = JSON.parse(
      await runJarvisTool('listCalendarEvents', JSON.stringify({ date: '2026-12-14' }), JARVIS_OWNER_PRINCIPAL_ID),
    ) as { items: Array<{ id: string; allDay: boolean; start: string; end: string }> };
    expect(timedCheck.items.find((i) => i.id === createdEventId)).toMatchObject({
      allDay: false,
      start: '2026-12-14T15:00:00.000Z',
      end: '2026-12-14T16:00:00.000Z',
    });
  }, 30_000);

  it('rejects createCalendarEvent and updateCalendarEvent in Ask mode without executing writes', async () => {
    const pkg = DEMO_PACKAGES.find((item) => item.id === 'emberforge')!;
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-scenario-jarvis-cal-ask-block-'));
    roots.push(root);
    generateDemoLibrary(pkg, root);

    const opened = libraryService.open(root);
    expect(opened.ok).toBe(true);

    let round = 0;
    const executed: string[] = [];
    const notes: string[] = [];
    const fakeFetch: typeof fetch = (async () => {
      round += 1;
      if (round === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'tc_create_ask',
                      function: {
                        name: 'createCalendarEvent',
                        arguments: JSON.stringify({
                          title: 'Should not write',
                          date: '2026-12-20',
                        }),
                      },
                    },
                    {
                      id: 'tc_update_ask',
                      function: {
                        name: 'updateCalendarEvent',
                        arguments: JSON.stringify({
                          id: 'task:missing',
                          date: '2026-12-21',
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
          choices: [
            {
              message: {
                content: 'Switch to Agent mode to create or update calendar events.',
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const outcome = await streamJarvisChat({
      baseUrl: 'http://localhost:11434/v1',
      model: 'deterministic-test',
      history: [],
      userText: 'Add a calendar event for next week.',
      mode: 'ask',
      signal: new AbortController().signal,
      onDelta: () => {},
      onToolNote: (note) => notes.push(note),
      runTool: async (name, argsJson) => {
        executed.push(name);
        return runJarvisTool(name, argsJson, JARVIS_OWNER_PRINCIPAL_ID);
      },
      fetchImpl: fakeFetch,
    });

    expect(executed).toEqual([]);
    expect(notes.filter((n) => /only available in Agent mode/i.test(n))).toHaveLength(2);
    expect(outcome.content).toMatch(/Agent mode/i);

    const listed = JSON.parse(
      await runJarvisTool('listCalendarEvents', JSON.stringify({ date: '2026-12-20' }), JARVIS_OWNER_PRINCIPAL_ID),
    ) as { items: Array<{ title: string }> };
    expect(listed.items.some((item) => item.title === 'Should not write')).toBe(false);
  }, 30_000);
});
