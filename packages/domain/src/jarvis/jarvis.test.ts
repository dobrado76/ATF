import { describe, expect, it } from 'vitest';
import {
  JARVIS_READ_TOOLS,
  JARVIS_SYSTEM_PROMPT,
  JARVIS_TOOL_NAMES,
  JARVIS_WRITE_TOOLS,
  isJarvisToolAllowedForMode,
  isJarvisToolName,
  jarvisAllowedToolNamesForMode,
  jarvisOpenAiToolsForMode,
  jarvisToolsEnabledForMode,
} from './tools.js';
import {
  MAX_JARVIS_TOOL_RESULT_CHARS,
  formatJarvisNetworkError,
  jarvisToolActivityLabel,
  localJarvisReply,
  streamJarvisChat,
} from './streamChat.js';
import { clearRememberedChatAdaptations } from './openAiChatRequest.js';
import { normaliseJarvisBrowserUrl } from './navigation.js';
import { JARVIS_OWNER_PRINCIPAL_ID } from './types.js';

const ALLOWED_VERBS = new Set([
  'list',
  'get',
  'search',
  'read',
  'create',
  'update',
  'move',
  'schedule',
  'upsert',
  'propose',
  'analyse',
  'prioritise',
  'prepare',
  'write',
  'submit',
  'navigate',
  'refresh',
  'fetch',
  'extract',
  'import',
]);

describe('Jarvis tool allowlist', () => {
  it('uses only preparation verbs and never publish/send/approve/delete', () => {
    const verbs = JARVIS_TOOL_NAMES.map((name) => ({
      name,
      verb: /^[a-z]+/.exec(name)?.[0] ?? '',
    }));
    expect(verbs.filter(({ verb }) => !ALLOWED_VERBS.has(verb)).map(({ name }) => name)).toEqual([]);
    expect(
      JARVIS_TOOL_NAMES.filter((name) => /publish|send|post|deploy|delete|approve(?!al)|transmit/i.test(name)),
    ).toEqual([]);
  });

  it('rejects unknown tool names', () => {
    expect(isJarvisToolName('listTasks')).toBe(true);
    expect(isJarvisToolName('publishBlog')).toBe(false);
    expect(isJarvisToolName('approveHitl')).toBe(false);
  });

  it('keeps owner principal distinct from employees', () => {
    expect(JARVIS_OWNER_PRINCIPAL_ID).toBe('principal_owner');
    expect(JARVIS_OWNER_PRINCIPAL_ID.startsWith('emp-')).toBe(false);
  });
});

describe('localJarvisReply', () => {
  it('points at Settings when offline', () => {
    expect(localJarvisReply('hello')).toMatch(/offline/i);
    expect(localJarvisReply('summarise attention')).toMatch(/Attention|offline/i);
  });
});

describe('Jarvis top-level BCC assistant defaults', () => {
  it('keeps a direct-owner top-level BCC assistant system prompt', () => {
    expect(JARVIS_SYSTEM_PROMPT).toMatch(/direct owner aide/i);
    expect(JARVIS_SYSTEM_PROMPT).toMatch(/skip workforce ceremony unless asked/i);
    expect(JARVIS_SYSTEM_PROMPT).toMatch(/Wiki/i);
    expect(JARVIS_SYSTEM_PROMPT).toMatch(/listBoard/);
    expect(JARVIS_SYSTEM_PROMPT).toMatch(/listCalendarEvents/);
    expect(JARVIS_SYSTEM_PROMPT).toMatch(/prepareChiefOfStaffHandoff/);
    expect(JARVIS_SYSTEM_PROMPT).toMatch(/refreshNewsFolio/);
    expect(JARVIS_SYSTEM_PROMPT).toMatch(/searchWeb/);
    expect(JARVIS_SYSTEM_PROMPT).toMatch(/fetchWebPage/);
    expect(JARVIS_SYSTEM_PROMPT).toMatch(/navigateWebBrowser/);
    expect(JARVIS_SYSTEM_PROMPT).toMatch(/Softeng/i);
    expect(JARVIS_READ_TOOLS).toEqual(
      expect.arrayContaining([
        'listBoard',
        'getBoard',
        'listCalendarEvents',
        'listDocuments',
        'getMissionControlSummary',
        'listNewsFeeds',
        'searchNews',
        'getNewsItem',
        'getNewsFolioSummary',
        'refreshNewsFolio',
        'searchWeb',
        'fetchWebPage',
        'navigateWebBrowser',
        'navigateToView',
      ]),
    );
    expect(jarvisToolActivityLabel('searchWeb')).toBe('Searching the web…');
    expect(jarvisToolActivityLabel('fetchWebPage')).toBe('Reading web page…');
    expect(jarvisToolActivityLabel('navigateWebBrowser')).toBe('Opening web page…');
  });

  it('enables read-only tools in ask mode and all tools in agent mode', () => {
    expect(jarvisToolsEnabledForMode('ask')).toBe(true);
    expect(jarvisToolsEnabledForMode(undefined)).toBe(true);
    expect(jarvisToolsEnabledForMode('agent')).toBe(true);

    expect(jarvisAllowedToolNamesForMode('ask')).toEqual(JARVIS_READ_TOOLS);
    expect(jarvisAllowedToolNamesForMode(undefined)).toEqual(JARVIS_READ_TOOLS);
    expect(jarvisAllowedToolNamesForMode('agent')).toEqual(JARVIS_TOOL_NAMES);

    expect(jarvisOpenAiToolsForMode('ask').map((t) => t.function.name)).toEqual(
      expect.arrayContaining([
        'listCalendarEvents',
        'listBoard',
        'getBoard',
        'listTasks',
        'listDocuments',
        'listDeliverables',
        'listSkills',
        'searchLibrary',
        'getMissionControlSummary',
        'searchWiki',
        'listAppsAndIps',
        'listWorkLog',
        'getWorkforceOrgChart',
        'listNewsFeeds',
        'searchNews',
        'getNewsItem',
        'getNewsFolioSummary',
        'refreshNewsFolio',
        'navigateToView',
      ]),
    );
    expect(jarvisOpenAiToolsForMode('ask').map((t) => t.function.name)).not.toContain('prepareChiefOfStaffHandoff');
    expect(jarvisOpenAiToolsForMode('agent').map((t) => t.function.name)).toContain('listCalendarEvents');
    expect(jarvisOpenAiToolsForMode('agent').map((t) => t.function.name)).toContain('listBoard');
    expect(jarvisOpenAiToolsForMode('agent').map((t) => t.function.name)).toContain('refreshNewsFolio');
    expect(jarvisOpenAiToolsForMode('agent').map((t) => t.function.name)).toContain('prepareChiefOfStaffHandoff');

    expect(isJarvisToolAllowedForMode('listCalendarEvents', 'ask')).toBe(true);
    expect(isJarvisToolAllowedForMode('listBoard', 'ask')).toBe(true);
    expect(isJarvisToolAllowedForMode('getBoard', 'ask')).toBe(true);
    expect(isJarvisToolAllowedForMode('listNewsFeeds', 'ask')).toBe(true);
    expect(isJarvisToolAllowedForMode('searchNews', 'ask')).toBe(true);
    expect(isJarvisToolAllowedForMode('getNewsItem', 'ask')).toBe(true);
    expect(isJarvisToolAllowedForMode('getNewsFolioSummary', 'ask')).toBe(true);
    expect(isJarvisToolAllowedForMode('getNewsFolioSummary', 'agent')).toBe(true);
    expect(isJarvisToolAllowedForMode('refreshNewsFolio', 'ask')).toBe(true);
    expect(isJarvisToolAllowedForMode('refreshNewsFolio', 'agent')).toBe(true);
    expect(isJarvisToolAllowedForMode('listCalendarEvents', 'agent')).toBe(true);
    expect(jarvisToolActivityLabel('getNewsFolioSummary')).toBe('Checking News…');
    expect(jarvisToolActivityLabel('refreshNewsFolio')).toBe('Refreshing News Folio…');
    expect(jarvisToolActivityLabel('listCalendarEvents')).toBe('Checking Calendar…');
    expect(jarvisToolActivityLabel('listBoard')).toBe('Checking Board…');
    expect(jarvisToolActivityLabel('getMissionControlSummary')).toBe('Checking Mission Control…');
    expect(isJarvisToolAllowedForMode('createCalendarEvent', 'ask')).toBe(false);
    expect(isJarvisToolAllowedForMode('createCalendarEvent', 'agent')).toBe(true);
    expect(isJarvisToolAllowedForMode('updateCalendarEvent', 'ask')).toBe(false);
    expect(isJarvisToolAllowedForMode('updateCalendarEvent', 'agent')).toBe(true);
    expect(jarvisToolActivityLabel('createCalendarEvent')).toBe('Updating Calendar…');
    expect(jarvisToolActivityLabel('updateCalendarEvent')).toBe('Updating Calendar…');
    expect(JARVIS_WRITE_TOOLS).toEqual(
      expect.arrayContaining(['createCalendarEvent', 'updateCalendarEvent']),
    );
    expect(isJarvisToolAllowedForMode('searchWiki', 'ask')).toBe(true);
    expect(isJarvisToolAllowedForMode('prepareChiefOfStaffHandoff', 'ask')).toBe(false);
    expect(isJarvisToolAllowedForMode('prepareChiefOfStaffHandoff', 'agent')).toBe(true);
    expect(JARVIS_WRITE_TOOLS).toContain('prepareChiefOfStaffHandoff');
  });

  it('blocks write tools when streamJarvisChat runs in ask mode', async () => {
    let callCount = 0;
    const executed: string[] = [];
    const fakeFetch: typeof fetch = (async () => {
      callCount += 1;
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'tc_1',
                      function: {
                        name: 'prepareChiefOfStaffHandoff',
                        arguments: JSON.stringify({ request: 'Ship release' }),
                      },
                    },
                    {
                      id: 'tc_2',
                      function: {
                        name: 'createCalendarEvent',
                        arguments: JSON.stringify({
                          title: 'Blocked in Ask',
                          date: '2026-12-10',
                        }),
                      },
                    },
                    {
                      id: 'tc_3',
                      function: {
                        name: 'updateCalendarEvent',
                        arguments: JSON.stringify({
                          id: 'task:demo',
                          date: '2026-12-11',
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
          choices: [{ message: { content: 'Switch to Agent mode to hand off to Cosner or change the calendar.' } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const notes: string[] = [];
    const outcome = await streamJarvisChat({
      baseUrl: 'http://localhost:11434/v1',
      model: 'test-model',
      history: [],
      userText: 'Ask Cosner to ship release and add a calendar event',
      mode: 'ask',
      signal: new AbortController().signal,
      onDelta: () => {},
      onToolNote: (note) => notes.push(note),
      runTool: async (name) => {
        executed.push(name);
        return '{"ok":true}';
      },
      fetchImpl: fakeFetch,
    });

    expect(executed).toEqual([]);
    expect(notes.filter((n) => /only available in Agent mode/i.test(n))).toHaveLength(3);
    expect(outcome.content).toMatch(/Agent mode/i);
  });

  it('retries with reasoning_effort none on 400 for gpt-5.6-terra with tools and remembers the adaptation', async () => {
    clearRememberedChatAdaptations();
    const sentBodies: Array<Record<string, unknown>> = [];
    const executed: string[] = [];

    const fakeFetch: typeof fetch = (async (_url, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      sentBodies.push(parsed);

      if (parsed.tools && parsed.reasoning_effort !== 'none') {
        return new Response(
          JSON.stringify({
            error: {
              message:
                "Function tools with reasoning_effort are not supported for gpt-5.6-terra in /v1/chat/completions. To use function tools, use /v1/responses or set reasoning_effort to 'none'.",
              type: 'invalid_request_error',
            },
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        );
      }

      const messages = Array.isArray(parsed.messages)
        ? (parsed.messages as Array<{ role?: string }>)
        : [];
      const hasToolResult = messages.some((m) => m.role === 'tool');
      if (!hasToolResult && sentBodies.length === 2) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'tc_tasks',
                      function: { name: 'listTasks', arguments: '{}' },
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
          choices: [{ message: { content: 'You have 1 open task.' } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const first = await streamJarvisChat({
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-5.6-terra',
      history: [],
      userText: 'List my tasks',
      mode: 'ask',
      signal: new AbortController().signal,
      onDelta: () => {},
      runTool: async (name) => {
        executed.push(name);
        return JSON.stringify({ tasks: [{ id: 't1', title: 'Ship fix' }] });
      },
      fetchImpl: fakeFetch,
    });

    // Attempt 1 failed with 400 (no reasoning_effort), attempt 2 retried with reasoning_effort: 'none' + tools,
    // attempt 3 sent the tool result with remembered reasoning_effort: 'none'.
    expect(sentBodies).toHaveLength(3);
    expect(sentBodies[0].reasoning_effort).toBeUndefined();
    expect(sentBodies[1].reasoning_effort).toBe('none');
    expect(sentBodies[1].tools).toBeDefined();
    expect(sentBodies[2].reasoning_effort).toBe('none');
    expect(executed).toEqual(['listTasks']);
    expect(first.toolCalls).toBe(1);
    expect(first.content).toContain('You have 1 open task.');

    // Subsequent call for the same model remembers reasoning_effort: 'none' on the first attempt (no 400).
    const beforeSecond = sentBodies.length;
    const second = await streamJarvisChat({
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-5.6-terra',
      history: [],
      userText: 'Any updates?',
      mode: 'ask',
      signal: new AbortController().signal,
      onDelta: () => {},
      runTool: async () => '{}',
      fetchImpl: fakeFetch,
    });

    expect(sentBodies).toHaveLength(beforeSecond + 1);
    expect(sentBodies[beforeSecond].reasoning_effort).toBe('none');
    expect(second.content).toBe('You have 1 open task.');
  });

  it('times out stalled fetch requests with a clear actionable error instead of hanging', async () => {
    const hangingFetch: typeof fetch = ((_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('The operation was aborted.', 'AbortError')),
          { once: true },
        );
      })) as typeof fetch;

    await expect(
      streamJarvisChat({
        baseUrl: 'http://localhost:11434/v1',
        model: 'test-model',
        history: [],
        userText: 'Summarize the wiki',
        mode: 'ask',
        signal: new AbortController().signal,
        requestTimeoutMs: 25,
        onDelta: () => {},
        runTool: async () => '{}',
        fetchImpl: hangingFetch,
      }),
    ).rejects.toThrow(/timed out.*Settings → AI/i);
  });

  it('translates bare fetch failed errors into a clear actionable message', async () => {
    const failingFetch: typeof fetch = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;

    await expect(
      streamJarvisChat({
        baseUrl: 'https://api.example.test/v1',
        model: 'test-model',
        history: [],
        userText: 'Hello',
        mode: 'ask',
        signal: new AbortController().signal,
        onDelta: () => {},
        runTool: async () => '{}',
        fetchImpl: failingFetch,
      }),
    ).rejects.toThrow(/Network error while contacting AI provider at https:\/\/api\.example\.test\/v1/i);

    expect(formatJarvisNetworkError(new TypeError('fetch failed'), 'https://api.openai.com/v1')).not.toBe(
      'fetch failed',
    );
  });

  it('emits live tool activity labels and caps oversized tool results before sending to the model', async () => {
    const sentMessages: Array<Array<{ role: string; content: string }>> = [];
    let callCount = 0;
    const fakeFetch: typeof fetch = (async (_url, init) => {
      callCount += 1;
      const parsed = JSON.parse(String(init?.body ?? '{}')) as {
        messages?: Array<{ role: string; content: string }>;
      };
      sentMessages.push(parsed.messages ?? []);
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'tc_wiki',
                      function: { name: 'searchWiki', arguments: JSON.stringify({ query: 'summary' }) },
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
          choices: [{ message: { content: 'Here is a concise summary of the wiki.' } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const notes: string[] = [];
    const hugePayload = 'X'.repeat(MAX_JARVIS_TOOL_RESULT_CHARS * 3);
    const outcome = await streamJarvisChat({
      baseUrl: 'http://localhost:11434/v1',
      model: 'test-model',
      history: [],
      userText: 'Give me a summary of the wiki content.',
      mode: 'ask',
      signal: new AbortController().signal,
      onDelta: () => {},
      onToolNote: (note) => notes.push(note),
      runTool: async () => hugePayload,
      fetchImpl: fakeFetch,
    });

    expect(jarvisToolActivityLabel('searchWiki')).toBe('Searching Wiki…');
    expect(jarvisToolActivityLabel('getWorkforceDeskStatus')).toBe('Checking Workforce…');
    expect(notes).toEqual(['Searching Wiki…']);
    expect(notes.some((n) => /\[searchWiki:/i.test(n))).toBe(false);
    const toolMsg = sentMessages[1]?.find((m) => m.role === 'tool');
    expect(toolMsg).toBeDefined();
    expect(toolMsg!.content.length).toBeLessThanOrEqual(MAX_JARVIS_TOOL_RESULT_CHARS);
    expect(JSON.parse(toolMsg!.content)).toMatchObject({ truncated: true });
    expect(outcome.toolCalls).toBe(1);
    expect(outcome.content).toBe('Here is a concise summary of the wiki.');
    expect(outcome.content).not.toMatch(/\[[a-zA-Z0-9_]+:/);
  });

  it('returns clean conversational prose with zero raw tool JSON notes across multi-tool rounds', async () => {
    let callCount = 0;
    const fakeFetch: typeof fetch = (async () => {
      callCount += 1;
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'tc_apps',
                      function: { name: 'listAppsAndIps', arguments: '{}' },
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
                content: 'Your top 3 apps are Emberforge, Meridian, and Watershed.',
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const notes: string[] = [];
    const outcome = await streamJarvisChat({
      baseUrl: 'http://localhost:11434/v1',
      model: 'test-model',
      history: [],
      userText: 'What are the top 3 apps?',
      mode: 'ask',
      signal: new AbortController().signal,
      onDelta: () => {},
      onToolNote: (note) => notes.push(note),
      runTool: async () =>
        JSON.stringify({
          ok: true,
          apps: [
            { id: 'app-1', name: 'Emberforge' },
            { id: 'app-2', name: 'Meridian' },
            { id: 'app-3', name: 'Watershed' },
          ],
        }),
      fetchImpl: fakeFetch,
    });

    expect(outcome.toolCalls).toBe(1);
    expect(notes).toEqual(['Checking Apps & IPs…']);
    expect(outcome.content).toBe('Your top 3 apps are Emberforge, Meridian, and Watershed.');
    expect(outcome.content).not.toMatch(/\[listAppsAndIps:/);
    expect(outcome.content).not.toContain('"ok":true');
  });

  it('exposes searchWeb and fetchWebPage in streamJarvisChat, invokes searchWeb, and returns cited URLs', async () => {
    expect(isJarvisToolAllowedForMode('searchWeb', 'ask')).toBe(true);
    expect(isJarvisToolAllowedForMode('searchWeb', 'agent')).toBe(true);
    expect(isJarvisToolAllowedForMode('fetchWebPage', 'ask')).toBe(true);
    expect(isJarvisToolAllowedForMode('fetchWebPage', 'agent')).toBe(true);
    expect(jarvisOpenAiToolsForMode('ask').map((t) => t.function.name)).toEqual(
      expect.arrayContaining(['searchWeb', 'fetchWebPage']),
    );
    expect(jarvisOpenAiToolsForMode('agent').map((t) => t.function.name)).toEqual(
      expect.arrayContaining(['searchWeb', 'fetchWebPage']),
    );

    const sentToolNames: string[][] = [];
    const executedTools: Array<{ name: string; args: string }> = [];
    let callCount = 0;

    const fakeFetch: typeof fetch = (async (_url, init) => {
      callCount += 1;
      const parsed = JSON.parse(String(init?.body ?? '{}')) as {
        tools?: Array<{ function?: { name?: string } }>;
        messages?: Array<{ role: string; content: string }>;
      };
      sentToolNames.push((parsed.tools ?? []).map((t) => t.function?.name ?? ''));

      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'tc_web_1',
                      function: {
                        name: 'searchWeb',
                        arguments: JSON.stringify({ query: 'TypeScript 5.8 release notes', maxResults: 3 }),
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

      const toolMsg = parsed.messages?.find((m) => m.role === 'tool');
      const toolResult = JSON.parse(toolMsg?.content ?? '{}') as {
        results?: Array<{ title: string; url: string }>;
      };
      const first = toolResult.results?.[0];
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: `TypeScript 5.8 adds granular checks for return expressions. Source: [${first?.title}](${first?.url}).`,
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const notes: string[] = [];
    const outcome = await streamJarvisChat({
      baseUrl: 'http://localhost:11434/v1',
      model: 'test-model',
      history: [],
      userText: 'What is new in TypeScript 5.8?',
      mode: 'ask',
      signal: new AbortController().signal,
      onDelta: () => {},
      onToolNote: (note) => notes.push(note),
      runTool: async (name, argsJson) => {
        executedTools.push({ name, args: argsJson });
        return JSON.stringify({
          ok: true,
          provider: 'duckduckgo',
          query: 'TypeScript 5.8 release notes',
          results: [
            {
              title: 'Announcing TypeScript 5.8',
              url: 'https://devblogs.microsoft.com/typescript/announcing-typescript-5-8/',
              snippet: 'TypeScript 5.8 introduces checked returns for conditional types.',
            },
          ],
        });
      },
      fetchImpl: fakeFetch,
    });

    expect(sentToolNames[0]).toEqual(expect.arrayContaining(['searchWeb', 'fetchWebPage']));
    expect(executedTools).toHaveLength(1);
    expect(executedTools[0]?.name).toBe('searchWeb');
    expect(JSON.parse(executedTools[0]!.args)).toEqual({
      query: 'TypeScript 5.8 release notes',
      maxResults: 3,
    });
    expect(notes).toEqual(['Searching the web…']);
    expect(outcome.toolCalls).toBe(1);
    expect(outcome.content).toContain('https://devblogs.microsoft.com/typescript/announcing-typescript-5-8/');
  });

  it('sends multiple image_url parts and fenced <attached_file> text blocks in streamJarvisChat', async () => {
    const sentBodies: Array<{ messages?: Array<{ role: string; content: unknown }> }> = [];
    const fakeFetch: typeof fetch = (async (_url, init) => {
      sentBodies.push(JSON.parse(String(init?.body ?? '{}')));
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Analyzed both images and the config file.' } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const img1 = 'data:image/png;base64,iVBORw0KGgo=';
    const img2 = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const snap = 'data:image/jpeg;base64,/9j/SCREENSHOT==';

    const outcome = await streamJarvisChat({
      baseUrl: 'http://localhost:11434/v1',
      model: 'test-model',
      history: [],
      userText: '',
      imageDataUrl: snap,
      attachments: [
        { name: 'chart.png', mimeType: 'image/png', kind: 'image', dataUrl: img1 },
        { name: 'photo.jpg', mimeType: 'image/jpeg', kind: 'image', dataUrl: img2 },
        {
          name: 'config.json',
          mimeType: 'application/json',
          kind: 'text',
          textContent: '{"env":"prod"}',
        },
      ],
      mode: 'ask',
      signal: new AbortController().signal,
      onDelta: () => {},
      runTool: async () => '{}',
      fetchImpl: fakeFetch,
    });

    expect(outcome.content).toContain('Analyzed both images');
    const userMsg = sentBodies[0]?.messages?.find((m) => m.role === 'user');
    expect(Array.isArray(userMsg?.content)).toBe(true);
    const parts = userMsg?.content as Array<
      | { type: 'text'; text: string }
      | { type: 'image_url'; image_url: { url: string; detail?: string } }
    >;
    expect(parts).toHaveLength(4);
    expect(parts[0]?.type).toBe('text');
    if (parts[0]?.type === 'text') {
      expect(parts[0].text).toContain('Analyze the attached image(s)/file(s).');
      expect(parts[0].text).toContain('<attached_file name="config.json">');
      expect(parts[0].text).toContain('{"env":"prod"}');
      expect(parts[0].text).toContain('</attached_file>');
    }
    const imageUrls = parts
      .filter((p): p is { type: 'image_url'; image_url: { url: string } } => p.type === 'image_url')
      .map((p) => p.image_url.url);
    expect(imageUrls).toEqual([img1, img2, snap]);
  });

  it('normalises and validates public URLs for Jarvis web browser while blocking unsafe schemes and private hosts', () => {
    expect(normaliseJarvisBrowserUrl('example.com')).toEqual({
      ok: true,
      url: 'https://example.com/',
    });
    expect(normaliseJarvisBrowserUrl('https://docs.github.com/en/get-started')).toEqual({
      ok: true,
      url: 'https://docs.github.com/en/get-started',
    });
    expect(normaliseJarvisBrowserUrl('http://example.org/docs?q=1')).toEqual({
      ok: true,
      url: 'http://example.org/docs?q=1',
    });

    expect(normaliseJarvisBrowserUrl('')).toMatchObject({ ok: false, code: 'invalid_url' });
    expect(normaliseJarvisBrowserUrl('not a url')).toMatchObject({ ok: false, code: 'invalid_url' });
    expect(normaliseJarvisBrowserUrl('intranet')).toMatchObject({ ok: false, code: 'invalid_url' });
    expect(normaliseJarvisBrowserUrl('javascript:alert(1)')).toMatchObject({
      ok: false,
      code: 'blocked_scheme',
    });
    expect(normaliseJarvisBrowserUrl('file:///etc/passwd')).toMatchObject({
      ok: false,
      code: 'blocked_scheme',
    });
    expect(normaliseJarvisBrowserUrl('data:text/html,<h1>x</h1>')).toMatchObject({
      ok: false,
      code: 'blocked_scheme',
    });
    expect(normaliseJarvisBrowserUrl('http://localhost:3000')).toMatchObject({
      ok: false,
      code: 'blocked_host',
    });
    expect(normaliseJarvisBrowserUrl('http://127.0.0.1:8080')).toMatchObject({
      ok: false,
      code: 'blocked_ip',
    });
    expect(normaliseJarvisBrowserUrl('http://192.168.1.10')).toMatchObject({
      ok: false,
      code: 'blocked_ip',
    });
    expect(normaliseJarvisBrowserUrl('100.64.0.1')).toMatchObject({
      ok: false,
      code: 'blocked_ip',
    });
    expect(normaliseJarvisBrowserUrl('https://user:pass@example.com')).toMatchObject({
      ok: false,
      code: 'blocked_credentials',
    });
  });

  it('allows navigateWebBrowser in both ask and agent modes', () => {
    expect(isJarvisToolName('navigateWebBrowser')).toBe(true);
    expect(isJarvisToolAllowedForMode('navigateWebBrowser', 'ask')).toBe(true);
    expect(isJarvisToolAllowedForMode('navigateWebBrowser', 'agent')).toBe(true);
    expect(jarvisOpenAiToolsForMode('ask').map((t) => t.function.name)).toContain('navigateWebBrowser');
    expect(jarvisOpenAiToolsForMode('agent').map((t) => t.function.name)).toContain('navigateWebBrowser');
  });

  it('exposes extractWebPageImages in ask+agent modes and importWebImage in agent mode only', () => {
    expect(JARVIS_SYSTEM_PROMPT).toMatch(/extractWebPageImages/);
    expect(JARVIS_SYSTEM_PROMPT).toMatch(/importWebImage/);
    expect(isJarvisToolName('extractWebPageImages')).toBe(true);
    expect(isJarvisToolName('importWebImage')).toBe(true);

    expect(isJarvisToolAllowedForMode('extractWebPageImages', 'ask')).toBe(true);
    expect(isJarvisToolAllowedForMode('extractWebPageImages', 'agent')).toBe(true);
    expect(isJarvisToolAllowedForMode('importWebImage', 'ask')).toBe(false);
    expect(isJarvisToolAllowedForMode('importWebImage', 'agent')).toBe(true);

    expect(jarvisOpenAiToolsForMode('ask').map((t) => t.function.name)).toContain('extractWebPageImages');
    expect(jarvisOpenAiToolsForMode('ask').map((t) => t.function.name)).not.toContain('importWebImage');
    expect(jarvisOpenAiToolsForMode('agent').map((t) => t.function.name)).toEqual(
      expect.arrayContaining(['extractWebPageImages', 'importWebImage']),
    );
    expect(jarvisToolActivityLabel('extractWebPageImages')).toBe('Extracting web page images…');
    expect(jarvisToolActivityLabel('importWebImage')).toBe('Importing web image…');
  });
});
