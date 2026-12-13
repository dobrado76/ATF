import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import { refuseInDemo } from '../demoIsolation.js';
import {
  JEV_DEFAULT_BASE_URL,
  JEV_DEFAULT_MODEL,
  JEV_ENDPOINT_PATH,
  buildJevHttpBody,
  evaluateJevDecisionFit,
  hashJevState,
  parseJevHttpResponse,
  validateJevQuestions,
  type JevDecideRequest,
  type JevDecideFailure,
  type JevDecideSuccess,
  type PrivacySafeJevTrace,
} from '@mmg/domain/workforce';

const CREDENTIAL_KEY = 'jev';

type JevSettings = {
  baseUrl?: string;
  model?: string;
  /** Encrypted API key (base64) when OS encryption is available. */
  apiKeyEnc?: string;
};

function settingsPath(): string {
  return path.join(app.getPath('userData'), 'jev-settings.json');
}

function tracesPath(): string {
  return path.join(app.getPath('userData'), 'jev-traces.jsonl');
}

function readSettings(): JevSettings {
  try {
    return JSON.parse(fs.readFileSync(settingsPath(), 'utf8')) as JevSettings;
  } catch {
    return {};
  }
}

function writeSettings(next: JevSettings): void {
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
}

function readApiKey(): string | undefined {
  const settings = readSettings();
  if (!settings.apiKeyEnc) return undefined;
  if (!safeStorage.isEncryptionAvailable()) return undefined;
  try {
    return safeStorage.decryptString(Buffer.from(settings.apiKeyEnc, 'base64'));
  } catch {
    return undefined;
  }
}

function appendTrace(trace: PrivacySafeJevTrace): void {
  fs.mkdirSync(path.dirname(tracesPath()), { recursive: true });
  fs.appendFileSync(tracesPath(), `${JSON.stringify(trace)}\n`, 'utf8');
}

function statusFromSettings() {
  const settings = readSettings();
  const key = readApiKey();
  return {
    ok: true as const,
    configured: Boolean(key),
    baseUrl: settings.baseUrl?.trim() || JEV_DEFAULT_BASE_URL,
    model: settings.model?.trim() || JEV_DEFAULT_MODEL,
    endpoint: `${(settings.baseUrl?.trim() || JEV_DEFAULT_BASE_URL).replace(/\/$/, '')}${JEV_ENDPOINT_PATH}`,
  };
}

export const jevService = {
  status() {
    return statusFromSettings();
  },

  setApiKey(secret: string): { ok: true } | { ok: false; message: string } {
    if (!safeStorage.isEncryptionAvailable()) {
      return { ok: false, message: 'OS secure storage is unavailable. The JEV API key was not saved.' };
    }
    const trimmed = secret.trim();
    const settings = readSettings();
    if (!trimmed) {
      delete settings.apiKeyEnc;
      writeSettings(settings);
      return { ok: true };
    }
    settings.apiKeyEnc = safeStorage.encryptString(trimmed).toString('base64');
    writeSettings(settings);
    return { ok: true };
  },

  setOptions(input: { baseUrl?: string; model?: string }): {
    ok: true;
    status: { ok: true; configured: boolean; baseUrl: string; model: string; endpoint: string };
  } | { ok: false; message: string } {
    const settings = readSettings();
    if (typeof input.baseUrl === 'string') {
      const value = input.baseUrl.trim();
      if (value && !/^https:\/\//i.test(value)) {
        return { ok: false, message: 'JEV base URL must be https.' };
      }
      if (value) settings.baseUrl = value.replace(/\/$/, '');
      else delete settings.baseUrl;
    }
    if (typeof input.model === 'string') {
      const value = input.model.trim();
      if (value) settings.model = value;
      else delete settings.model;
    }
    writeSettings(settings);
    return { ok: true, status: statusFromSettings() };
  },

  async decide(input: JevDecideRequest): Promise<JevDecideSuccess | JevDecideFailure> {
    const demo = refuseInDemo('live_ai', 'JEV decision call');
    if (demo) return { ok: false, code: 'not_configured', message: demo };
    const fit = evaluateJevDecisionFit(input.fit);
    if (!fit.ok) {
      const failure: JevDecideFailure = {
        ok: false,
        code: 'fit_rejected',
        message: 'JEV was not called: decision-fit gate failed.',
        reasons: fit.reasons,
      };
      appendTrace({
        at: new Date().toISOString(),
        model: input.model?.trim() || readSettings().model || JEV_DEFAULT_MODEL,
        stateHash: hashJevState(input.state),
        questionIds: Object.keys(input.questions ?? {}),
        questionTypes: Object.values(input.questions ?? {}).map((item) => item.type),
        policyProfile: input.policyProfile,
        ok: false,
        errorCode: failure.code,
        traceId: input.traceId,
        summary: fit.reasons.join(' '),
      });
      return failure;
    }

    const validated = validateJevQuestions(input.questions);
    if (!validated.ok) {
      return { ok: false, code: 'invalid_request', message: validated.message };
    }

    const apiKey = readApiKey();
    if (!apiKey) {
      return {
        ok: false,
        code: 'not_configured',
        message: 'JEV API key is not configured. Save it under Settings → Integrations → JEV Decision Service.',
      };
    }

    const status = statusFromSettings();
    const body = buildJevHttpBody({
      state: input.state,
      questions: input.questions,
      model: input.model || status.model,
    });
    const stateHash = hashJevState(body.state);
    const url = `${status.baseUrl.replace(/\/$/, '')}${JEV_ENDPOINT_PATH}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'Business-Control-Centre-jev',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'JEV request failed.';
      const code = /timeout|aborted/i.test(message) ? 'timeout' as const : 'http_error' as const;
      appendTrace({
        at: new Date().toISOString(),
        model: body.model,
        stateHash,
        questionIds: Object.keys(body.questions),
        questionTypes: Object.values(body.questions).map((item) => item.type),
        policyProfile: input.policyProfile,
        ok: false,
        errorCode: code,
        traceId: input.traceId,
        summary: message,
      });
      return { ok: false, code, message };
    }

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      const safe = text.slice(0, 240).replace(apiKey, '[redacted]');
      const message = response.status === 401
        ? 'JEV rejected the API key (401).'
        : response.status === 402
          ? 'JEV reports insufficient credits (402).'
          : response.status === 429
            ? 'JEV rate-limited the request (429).'
            : `JEV HTTP ${response.status}${safe ? `: ${safe}` : ''}`;
      appendTrace({
        at: new Date().toISOString(),
        model: body.model,
        stateHash,
        questionIds: Object.keys(body.questions),
        questionTypes: Object.values(body.questions).map((item) => item.type),
        policyProfile: input.policyProfile,
        ok: false,
        errorCode: 'http_error',
        traceId: input.traceId,
        summary: message,
      });
      return { ok: false, code: 'http_error', message };
    }

    let raw: unknown;
    try {
      raw = await response.json();
    } catch {
      return { ok: false, code: 'invalid_response', message: 'JEV returned non-JSON.' };
    }

    const parsed = parseJevHttpResponse(raw, body.model, stateHash, input.traceId);
    appendTrace({
      at: new Date().toISOString(),
      model: body.model,
      stateHash,
      questionIds: Object.keys(body.questions),
      questionTypes: Object.values(body.questions).map((item) => item.type),
      policyProfile: input.policyProfile,
      ok: parsed.ok,
      errorCode: parsed.ok ? undefined : parsed.code,
      summary: parsed.ok ? parsed.summary : parsed.message,
      elapsedMs: parsed.ok ? parsed.elapsedMs : undefined,
      creditsUsed: parsed.ok ? parsed.creditsUsed : undefined,
      traceId: input.traceId,
    });
    return parsed;
  },

  /** Credential slot id for documentation; key is not stored under workforce provider map. */
  credentialKey: CREDENTIAL_KEY,
};
