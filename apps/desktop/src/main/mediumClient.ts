import { buildMediumDraft } from '@mmg/domain';

export type MediumDraftResult =
  | { ok: true; postId: string; url: string; visibility: 'draft' }
  | { ok: false; code: 'missing_token' | 'provider_error' | 'invalid_response'; message: string };

type MediumUser = { data?: { id?: string } };
type MediumPost = { data?: { id?: string; url?: string } };

/**
 * Creates a Medium draft with an existing integration token.
 * Medium stopped issuing new tokens; this does not request one.
 */
export async function publishMediumDraft(input: {
  token: string;
  title: string;
  markdown: string;
  canonicalUrl?: string;
  tags?: string[];
  fetchImpl?: typeof fetch;
}): Promise<MediumDraftResult> {
  const token = input.token.trim();
  if (!token) return { ok: false, code: 'missing_token', message: 'Add a Medium integration token in Settings.' };
  const fetchImpl = input.fetchImpl ?? fetch;
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  try {
    const me = await fetchImpl('https://api.medium.com/v1/me', { headers });
    if (!me.ok) return { ok: false, code: 'provider_error', message: await mediumError(me) };
    const user = (await me.json()) as MediumUser;
    const authorId = user.data?.id;
    if (!authorId) return { ok: false, code: 'invalid_response', message: 'Medium did not return an author id.' };
    const created = await fetchImpl(`https://api.medium.com/v1/users/${encodeURIComponent(authorId)}/posts`, {
      method: 'POST',
      headers,
      body: JSON.stringify(buildMediumDraft(input)),
    });
    if (!created.ok) return { ok: false, code: 'provider_error', message: await mediumError(created) };
    const post = (await created.json()) as MediumPost;
    const postId = post.data?.id;
    const url = post.data?.url;
    if (!postId || !url) return { ok: false, code: 'invalid_response', message: 'Medium did not return the draft URL.' };
    return { ok: true, postId, url, visibility: 'draft' };
  } catch (err) {
    return { ok: false, code: 'provider_error', message: err instanceof Error ? err.message : String(err) };
  }
}

async function mediumError(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  try {
    const json = JSON.parse(text) as { errors?: Array<{ message?: string }> };
    const message = json.errors?.map((item) => item.message).filter(Boolean).join(' ');
    if (message) return message.slice(0, 300);
  } catch {
    // The body was not JSON.
  }
  return (text || `Medium HTTP ${response.status}`).slice(0, 300);
}
