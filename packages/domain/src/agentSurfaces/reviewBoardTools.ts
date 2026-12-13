export const REVIEW_BOARD_READ_TOOLS = ['listReviewerHats', 'listReviewPresets', 'listAudienceReviews', 'getAudienceReview', 'prepareReviewPanel'] as const;
export const REVIEW_BOARD_WRITE_TOOLS = ['submitAudienceReview', 'submitReviewComparison', 'createReviewerHat'] as const;
export const REVIEW_BOARD_TOOL_NAMES = [...REVIEW_BOARD_READ_TOOLS, ...REVIEW_BOARD_WRITE_TOOLS] as const;

export const REVIEW_BOARD_LOOP_SYSTEM = [
  'Virtual Audience Review Board tools: listReviewerHats, listReviewPresets, prepareReviewPanel, submitAudienceReview, listAudienceReviews, getAudienceReview, submitReviewComparison, createReviewerHat.',
  'Ask the Board what readers might think: {"tool":"submitAudienceReview","title":"...","text":"...","contentType":"blog_post","intendedAudience":"...","objective":"...","hats":3}.',
  'It runs as Work and returns a review id. Poll with {"tool":"getAudienceReview","reviewId":"...","part":"status|report|individual"}.',
  'After a revision, use submitReviewComparison with the earlier reviewId and the new text; the same hats review the new version.',
  'The feedback is simulated reader response, not market research. Report it as such, keep minority and polarising views, and never treat it as publication approval.',
  'createReviewerHat makes a temporary hat from a description; only a person can save hats for reuse.',
].join(' ');

export type ReviewBoardToolResult = { ok: boolean; output: unknown };

export type ReviewBoardToolView = {
  listHats: (input: { category?: string; query?: string }) => Array<Record<string, unknown>>;
  listPresets: () => Array<Record<string, unknown>>;
  listReviews: (input: { limit?: number }) => Array<Record<string, unknown>>;
  getReview: (reviewId: string) => Record<string, unknown> | null;
  suggestPanel: (input: { contentType?: string; intendedAudience?: string; objective?: string; hats?: number }) => Record<string, unknown>;
  submit: (input: Record<string, unknown>, requestedBy: { kind: 'employee'; id: string }) => Promise<Record<string, unknown>>;
  createTemporaryHat: (input: { description: string; name?: string }) => Record<string, unknown>;
};

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : undefined);

/** Review Board tools for employees. They request analysis only; nothing here publishes, approves or rewrites. */
export async function executeReviewBoardTool(
  view: ReviewBoardToolView,
  request: Record<string, unknown>,
  options: { actorEmployeeId: string; allowWrites?: boolean },
): Promise<ReviewBoardToolResult> {
  const tool = str(request.tool);
  if ((REVIEW_BOARD_WRITE_TOOLS as readonly string[]).includes(tool) && options.allowWrites === false) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }
  switch (tool) {
    case 'listReviewerHats':
      return { ok: true, output: { hats: view.listHats({ category: str(request.category), query: str(request.query) }) } };
    case 'listReviewPresets':
      return { ok: true, output: { presets: view.listPresets() } };
    case 'listAudienceReviews':
      return { ok: true, output: { reviews: view.listReviews({ limit: Number(request.limit) || 10 }) } };
    case 'getAudienceReview': {
      const reviewId = str(request.reviewId);
      if (!reviewId) return { ok: false, output: { message: 'getAudienceReview needs reviewId.' } };
      const review = view.getReview(reviewId);
      if (!review) return { ok: false, output: { message: `Review not found: ${reviewId}` } };
      const part = str(request.part) || 'status';
      return { ok: true, output: part === 'individual' ? { ...review, report: undefined } : part === 'report' ? { ...review, runs: undefined } : { ...review, runs: undefined, report: undefined } };
    }
    case 'prepareReviewPanel':
      return { ok: true, output: view.suggestPanel({ contentType: str(request.contentType), intendedAudience: str(request.intendedAudience), objective: str(request.objective), ...(Number(request.hats) ? { hats: Number(request.hats) } : {}) }) };
    case 'submitAudienceReview':
    case 'submitReviewComparison': {
      const text = typeof request.text === 'string' ? request.text : '';
      if (!text.trim()) return { ok: false, output: { message: `${tool} needs the text to review.` } };
      if (tool === 'submitReviewComparison' && !str(request.reviewId)) return { ok: false, output: { message: 'submitReviewComparison needs the earlier reviewId.' } };
      const result = await view.submit({
        title: str(request.title) || 'Untitled',
        text,
        contentType: str(request.contentType) || 'other',
        intendedAudience: str(request.intendedAudience),
        objective: str(request.objective),
        ...(Number(request.hats) ? { hats: Number(request.hats) } : {}),
        ...(strings(request.hatIds) ? { hatIds: strings(request.hatIds) } : {}),
        ...(str(request.presetId) ? { presetId: str(request.presetId) } : {}),
        ...(str(request.depth) ? { depth: str(request.depth) } : {}),
        ...(tool === 'submitReviewComparison' ? { baselineReviewId: str(request.reviewId) } : {}),
      }, { kind: 'employee', id: options.actorEmployeeId });
      return { ok: result.ok === true, output: result };
    }
    case 'createReviewerHat': {
      const description = str(request.description);
      if (!description) return { ok: false, output: { message: 'createReviewerHat needs a description of the reader.' } };
      return { ok: true, output: view.createTemporaryHat({ description, ...(str(request.name) ? { name: str(request.name) } : {}) }) };
    }
    default:
      return { ok: false, output: { message: 'Unknown Review Board tool.' } };
  }
}
