/**
 * Minimal OpenAI Files / Vector Stores / Responses File Search client (fetch).
 * No openai SDK dependency. Injectable fetch for tests.
 */

export type OpenAiFsClientOptions = {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
};

function apiRoot(baseUrl?: string): string {
  const raw = (baseUrl ?? 'https://api.openai.com/v1').trim().replace(/\/$/, '');
  return raw.endsWith('/v1') ? raw : `${raw}/v1`;
}

async function readError(response: Response): Promise<string> {
  const body = await response.text().catch(() => '');
  return `OpenAI HTTP ${response.status}: ${body.slice(0, 400)}`;
}

export function createOpenAiFsClient(options: OpenAiFsClientOptions) {
  const root = apiRoot(options.baseUrl);
  const fetchImpl = options.fetchImpl ?? fetch;
  const headers = {
    Authorization: `Bearer ${options.apiKey}`,
  };

  async function json<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetchImpl(`${root}${path}`, {
      ...init,
      headers: {
        ...headers,
        ...(init?.headers ?? {}),
        ...(init?.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      },
    });
    if (!response.ok) throw new Error(await readError(response));
    return response.json() as Promise<T>;
  }

  return {
    async createVectorStore(name: string): Promise<{ id: string }> {
      return json('/vector_stores', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
    },

    async uploadFile(input: { filename: string; bytes: Buffer | Uint8Array; purpose?: string }): Promise<{ id: string }> {
      const form = new FormData();
      form.append('purpose', input.purpose ?? 'assistants');
      const bytes = input.bytes instanceof Uint8Array ? input.bytes : new Uint8Array(input.bytes);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      form.append('file', new Blob([copy.buffer]), input.filename);
      const response = await fetchImpl(`${root}/files`, {
        method: 'POST',
        headers,
        body: form,
      });
      if (!response.ok) throw new Error(await readError(response));
      return response.json() as Promise<{ id: string }>;
    },

    async attachFileToVectorStore(vectorStoreId: string, fileId: string): Promise<{ id: string; status: string }> {
      return json(`/vector_stores/${encodeURIComponent(vectorStoreId)}/files`, {
        method: 'POST',
        body: JSON.stringify({ file_id: fileId }),
      });
    },

    async getVectorStoreFile(vectorStoreId: string, fileId: string): Promise<{ id: string; status: string }> {
      return json(`/vector_stores/${encodeURIComponent(vectorStoreId)}/files/${encodeURIComponent(fileId)}`);
    },

    async pollVectorStoreFile(
      vectorStoreId: string,
      fileId: string,
      opts?: { timeoutMs?: number; intervalMs?: number },
    ): Promise<{ id: string; status: string }> {
      const timeoutMs = opts?.timeoutMs ?? 120_000;
      const intervalMs = opts?.intervalMs ?? 1500;
      const started = Date.now();
      for (;;) {
        const row = await this.getVectorStoreFile(vectorStoreId, fileId);
        if (row.status === 'completed' || row.status === 'failed' || row.status === 'cancelled') return row;
        if (Date.now() - started > timeoutMs) throw new Error(`File Search indexing timed out (${row.status}).`);
        await new Promise((r) => setTimeout(r, intervalMs));
      }
    },

    async createResponse(input: {
      model: string;
      instructions?: string;
      userInput: string;
      vectorStoreId: string;
      maxNumResults?: number;
      includeSearchResults?: boolean;
      /** Optional screenshot / frame as data URL or https URL — never a substitute for File Search. */
      imageUrl?: string;
    }): Promise<{
      id?: string;
      output_text?: string;
      output?: unknown[];
      usage?: { input_tokens?: number; output_tokens?: number; total_tokens?: number };
    }> {
      const tools = [{
        type: 'file_search',
        vector_store_ids: [input.vectorStoreId],
        ...(typeof input.maxNumResults === 'number' ? { max_num_results: input.maxNumResults } : {}),
      }];
      const body: Record<string, unknown> = {
        model: input.model,
        instructions: input.instructions,
        tools,
      };
      if (input.imageUrl?.trim()) {
        body.input = [{
          role: 'user',
          content: [
            { type: 'input_text', text: input.userInput },
            { type: 'input_image', image_url: input.imageUrl.trim() },
          ],
        }];
      } else {
        body.input = input.userInput;
      }
      if (input.includeSearchResults) {
        body.include = ['file_search_call.results'];
      }
      return json('/responses', {
        method: 'POST',
        body: JSON.stringify(body),
      });
    },
  };
}

export type OpenAiFsClient = ReturnType<typeof createOpenAiFsClient>;

export function extractResponseText(response: {
  output_text?: string;
  output?: unknown[];
}): string {
  if (typeof response.output_text === 'string' && response.output_text.trim()) return response.output_text.trim();
  const chunks: string[] = [];
  for (const item of response.output ?? []) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { type?: string; content?: unknown[] };
    if (row.type !== 'message' || !Array.isArray(row.content)) continue;
    for (const part of row.content) {
      if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
        chunks.push((part as { text: string }).text);
      }
    }
  }
  return chunks.join('\n').trim();
}

export function extractCitations(response: { output?: unknown[] }): Array<{ fileId?: string; filename?: string; quote?: string }> {
  const out: Array<{ fileId?: string; filename?: string; quote?: string }> = [];
  for (const item of response.output ?? []) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { type?: string; content?: unknown[] };
    if (row.type !== 'message' || !Array.isArray(row.content)) continue;
    for (const part of row.content) {
      if (!part || typeof part !== 'object') continue;
      const anns = (part as { annotations?: unknown[] }).annotations;
      if (!Array.isArray(anns)) continue;
      for (const ann of anns) {
        if (!ann || typeof ann !== 'object') continue;
        const a = ann as { type?: string; file_id?: string; filename?: string; quote?: string };
        if (a.type === 'file_citation' || a.file_id || a.filename) {
          out.push({ fileId: a.file_id, filename: a.filename, quote: a.quote });
        }
      }
    }
  }
  return out;
}
