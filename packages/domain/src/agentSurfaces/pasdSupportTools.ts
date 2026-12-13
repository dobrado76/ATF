/**
 * PASD Support Assistant tools (I45).
 * Read / prepare only — help is not Cosner and does not mutate config or run shell.
 */

export const PASD_SUPPORT_READ_TOOLS = [
  'getPasdSupportStatus',
  'searchPasdOffline',
  'getPasdUiContext',
] as const;

export const PASD_SUPPORT_WRITE_TOOLS = [
  'preparePasdSupportSync',
  'preparePasdSupportAsk',
  'preparePasdConsult',
  'preparePasdVisualAsk',
] as const;

export const PASD_SUPPORT_TOOL_NAMES = [
  ...PASD_SUPPORT_READ_TOOLS,
  ...PASD_SUPPORT_WRITE_TOOLS,
] as const;

export const PASD_SUPPORT_LOOP_SYSTEM = [
  'PASD Support tools: getPasdSupportStatus, searchPasdOffline, getPasdUiContext, preparePasdSupportSync, preparePasdSupportAsk, preparePasdConsult, preparePasdVisualAsk.',
  'Documentation-grounded help (OpenAI hosted File Search + BYOK). Visual/Live consult the same PASD index — not a second knowledge base.',
  'Enforce Three-State Epistemic Rule. Absence of retrieval ≠ unsupported. No LM Studio / resident GPU. Do not click UI for the user.',
].join(' ');

export type PasdSupportToolResult = { ok: boolean; output: unknown };

export type PasdSupportToolView = {
  status: () => Record<string, unknown> | Promise<Record<string, unknown>>;
  searchOffline: (query: string) => Record<string, unknown> | Promise<Record<string, unknown>>;
  uiContext: (input: Record<string, unknown>) => Record<string, unknown> | Promise<Record<string, unknown>>;
  prepareSync: (force?: boolean) => Record<string, unknown> | Promise<Record<string, unknown>>;
  prepareAsk: (input: { question: string; context?: Record<string, unknown>; imageUrl?: string }) => Record<string, unknown> | Promise<Record<string, unknown>>;
  prepareConsult: (input: { question: string; context?: Record<string, unknown> }) => Record<string, unknown> | Promise<Record<string, unknown>>;
};

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function executePasdSupportTool(
  view: PasdSupportToolView,
  request: Record<string, unknown>,
  options: { actorEmployeeId: string; allowWrites?: boolean },
): Promise<PasdSupportToolResult> {
  const tool = str(request.tool);
  if ((PASD_SUPPORT_WRITE_TOOLS as readonly string[]).includes(tool) && options.allowWrites === false) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }
  void options.actorEmployeeId;

  switch (tool) {
    case 'getPasdSupportStatus':
      return { ok: true, output: await view.status() };
    case 'searchPasdOffline': {
      const query = str(request.query ?? request.prompt ?? request.question);
      if (!query) return { ok: false, output: { message: 'searchPasdOffline needs query.' } };
      const output = await view.searchOffline(query);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'getPasdUiContext': {
      const output = await view.uiContext(
        request.context && typeof request.context === 'object'
          ? request.context as Record<string, unknown>
          : { route: str(request.route) || '/' },
      );
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'preparePasdSupportSync': {
      const output = await view.prepareSync(request.force === true);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'preparePasdSupportAsk':
    case 'preparePasdVisualAsk': {
      const question = str(request.question ?? request.query ?? request.prompt);
      if (!question) return { ok: false, output: { message: `${tool} needs question.` } };
      const context = request.context && typeof request.context === 'object'
        ? request.context as Record<string, unknown>
        : undefined;
      const imageUrl = str(request.imageUrl) || undefined;
      const output = await view.prepareAsk({ question, context, imageUrl });
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'preparePasdConsult': {
      const question = str(request.question ?? request.query ?? request.prompt);
      if (!question) return { ok: false, output: { message: 'preparePasdConsult needs question.' } };
      const context = request.context && typeof request.context === 'object'
        ? request.context as Record<string, unknown>
        : undefined;
      const output = await view.prepareConsult({ question, context });
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    default:
      return { ok: false, output: { message: `Unknown PASD Support tool: ${tool}` } };
  }
}
