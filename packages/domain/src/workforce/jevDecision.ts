import { createHash } from 'node:crypto';

export const JEV_DEFAULT_BASE_URL = 'https://thejevai.com';
export const JEV_DEFAULT_MODEL = 'typesafe/jev-1.14';
export const JEV_ENDPOINT_PATH = '/v1/systemone';

export type JevQuestionType = 'choice' | 'score' | 'noul';

export type JevQuestion = {
  type: JevQuestionType;
  instructions: string | Record<string, unknown> | unknown[];
  criteria?: Record<string, unknown> | unknown[] | null;
};

export type JevDecisionFit = {
  hasSemanticJudgment: boolean;
  evidenceReady: boolean;
  boundedAnswerSpace: boolean;
  hasFallbackPolicy: boolean;
  dataExportAuthorized: boolean;
  valueJustifiesCost: boolean;
  /** True when the host already resolved the question without JEV. */
  trivialOrAlreadyResolved?: boolean;
  /** Exact arithmetic, schema, permissions, or hard policy. */
  exactDeterministic?: boolean;
  /** Open-ended brainstorming / prose / research. */
  openEnded?: boolean;
};

export type JevDecideRequest = {
  state: string | Record<string, unknown> | unknown[];
  questions: Record<string, JevQuestion>;
  model?: string;
  fit: JevDecisionFit;
  policyProfile?: string;
  traceId?: string;
  allowConfidential?: boolean;
};

export type JevAnswer =
  | { type: 'choice'; choice: string; probabilities: Record<string, number>; confidence: number }
  | { type: 'score'; score: number; legend: Record<string, string>; probabilities: Record<string, number>; confidence: number }
  | { type: 'noul'; noul: number };

export type JevDecideSuccess = {
  ok: true;
  answers: Record<string, JevAnswer>;
  usage?: { input_tokens?: number; output_tokens?: number };
  elapsedMs?: number;
  creditsUsed?: number;
  model: string;
  stateHash: string;
  summary: string;
  traceId?: string;
};

export type JevDecideFailure = {
  ok: false;
  code:
    | 'fit_rejected'
    | 'not_configured'
    | 'invalid_request'
    | 'http_error'
    | 'provider_error'
    | 'invalid_response'
    | 'timeout';
  message: string;
  reasons?: string[];
};

export function hashJevState(state: JevDecideRequest['state']): string {
  return createHash('sha256').update(JSON.stringify(state)).digest('hex').slice(0, 16);
}

/** Deterministic fit gate from the skill. Never call JEV to evaluate this. */
export function evaluateJevDecisionFit(fit: JevDecisionFit): { ok: true } | { ok: false; reasons: string[] } {
  const reasons: string[] = [];
  if (fit.trivialOrAlreadyResolved) reasons.push('The decision is trivial or already resolved by the host.');
  if (fit.exactDeterministic) reasons.push('Use deterministic rules instead of JEV.');
  if (fit.openEnded) reasons.push('Open-ended work belongs to the host agent, not JEV.');
  if (!fit.hasSemanticJudgment) reasons.push('No consequential semantic judgment was identified.');
  if (!fit.evidenceReady) reasons.push('Required evidence is missing or still uncertain.');
  if (!fit.boundedAnswerSpace) reasons.push('Answer space is not bounded (Choice / Score / Noul with abstention paths).');
  if (!fit.hasFallbackPolicy) reasons.push('No interpretation/fallback policy was defined.');
  if (!fit.dataExportAuthorized) reasons.push('Sending this state to an external model is not authorized.');
  if (!fit.valueJustifiesCost) reasons.push('Expected value does not justify latency, cost, or complexity.');
  return reasons.length ? { ok: false, reasons } : { ok: true };
}

export function validateJevQuestions(questions: Record<string, JevQuestion>): { ok: true } | { ok: false; message: string } {
  const entries = Object.entries(questions);
  if (!entries.length) return { ok: false, message: 'At least one question is required.' };
  if (entries.length > 32) return { ok: false, message: 'Too many questions in one batch (max 32).' };
  for (const [id, question] of entries) {
    if (!id.trim()) return { ok: false, message: 'Question ids must be non-empty.' };
    if (!question || typeof question !== 'object') return { ok: false, message: `Question “${id}” is invalid.` };
    if (question.type !== 'choice' && question.type !== 'score' && question.type !== 'noul') {
      return { ok: false, message: `Question “${id}” has an unsupported type.` };
    }
    if (question.instructions == null || question.instructions === '') {
      return { ok: false, message: `Question “${id}” needs instructions.` };
    }
    if (question.type === 'choice') {
      if (!question.criteria || typeof question.criteria !== 'object' || Array.isArray(question.criteria)) {
        return { ok: false, message: `Choice “${id}” needs a criteria object of options.` };
      }
      if (Object.keys(question.criteria).length < 2) {
        return { ok: false, message: `Choice “${id}” needs at least two options.` };
      }
    }
    if (question.type === 'score') {
      if (!Array.isArray(question.criteria) || question.criteria.length < 2 || question.criteria.length > 10) {
        return { ok: false, message: `Score “${id}” needs a criteria array of 2–10 levels.` };
      }
    }
  }
  return { ok: true };
}

/** Strip obvious secrets before external send. Does not guarantee privacy. */
export function redactJevState(state: JevDecideRequest['state']): JevDecideRequest['state'] {
  const redactString = (value: string) => value
    .replace(/\bsk_[A-Za-z0-9_-]{8,}\b/g, '[redacted-key]')
    .replace(/\bBearer\s+[A-Za-z0-9._-]{8,}/gi, 'Bearer [redacted]')
    .replace(/\b(?:api[_-]?key|password|secret|token)\s*[:=]\s*\S+/gi, '[redacted-credential]');
  if (typeof state === 'string') return redactString(state);
  if (Array.isArray(state)) {
    return state.map((item) => (typeof item === 'string' ? redactString(item) : item));
  }
  if (state && typeof state === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(state)) {
      if (/password|secret|token|api[_-]?key|credential/i.test(key)) {
        out[key] = '[redacted]';
        continue;
      }
      out[key] = typeof value === 'string' ? redactString(value) : value;
    }
    return out;
  }
  return state;
}

export function buildJevHttpBody(input: {
  state: JevDecideRequest['state'];
  questions: Record<string, JevQuestion>;
  model?: string;
}): { model: string; state: JevDecideRequest['state']; questions: Record<string, JevQuestion> } {
  return {
    model: input.model?.trim() || JEV_DEFAULT_MODEL,
    state: redactJevState(input.state),
    questions: input.questions,
  };
}

export function parseJevHttpResponse(raw: unknown, model: string, stateHash: string, traceId?: string): JevDecideSuccess | JevDecideFailure {
  if (!raw || typeof raw !== 'object') return { ok: false, code: 'invalid_response', message: 'JEV returned a non-object body.' };
  const envelope = raw as { code?: unknown; message?: unknown; data?: unknown };
  if (envelope.code !== 0) {
    return {
      ok: false,
      code: 'provider_error',
      message: typeof envelope.message === 'string' && envelope.message ? envelope.message : 'JEV provider returned an error code.',
    };
  }
  const data = envelope.data as { result?: unknown; creditsUsed?: unknown } | undefined;
  const result = data?.result as {
    answers?: unknown;
    usage?: { input_tokens?: number; output_tokens?: number };
    elapsedMs?: number;
  } | undefined;
  if (!result?.answers || typeof result.answers !== 'object') {
    return { ok: false, code: 'invalid_response', message: 'JEV response is missing data.result.answers.' };
  }
  const answers: Record<string, JevAnswer> = {};
  for (const [id, value] of Object.entries(result.answers as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') {
      return { ok: false, code: 'invalid_response', message: `Answer “${id}” is invalid.` };
    }
    const answer = value as Record<string, unknown>;
    if (answer.type === 'choice' && typeof answer.choice === 'string') {
      answers[id] = {
        type: 'choice',
        choice: answer.choice,
        probabilities: (answer.probabilities && typeof answer.probabilities === 'object' ? answer.probabilities : {}) as Record<string, number>,
        confidence: typeof answer.confidence === 'number' ? answer.confidence : 0,
      };
      continue;
    }
    if (answer.type === 'score' && typeof answer.score === 'number') {
      answers[id] = {
        type: 'score',
        score: answer.score,
        legend: (answer.legend && typeof answer.legend === 'object' ? answer.legend : {}) as Record<string, string>,
        probabilities: (answer.probabilities && typeof answer.probabilities === 'object' ? answer.probabilities : {}) as Record<string, number>,
        confidence: typeof answer.confidence === 'number' ? answer.confidence : 0,
      };
      continue;
    }
    if (answer.type === 'noul' && typeof answer.noul === 'number') {
      answers[id] = { type: 'noul', noul: answer.noul };
      continue;
    }
    return { ok: false, code: 'invalid_response', message: `Answer “${id}” has an unsupported shape.` };
  }
  return {
    ok: true,
    answers,
    usage: result.usage,
    elapsedMs: result.elapsedMs,
    creditsUsed: typeof data?.creditsUsed === 'number' ? data.creditsUsed : undefined,
    model,
    stateHash,
    summary: summariseJevAnswers(answers),
    ...(traceId ? { traceId } : {}),
  };
}

export function summariseJevAnswers(answers: Record<string, JevAnswer>): string {
  const lines = Object.entries(answers).map(([id, answer]) => {
    if (answer.type === 'choice') {
      return `${id}: chose “${answer.choice}” (confidence ${answer.confidence.toFixed(2)}).`;
    }
    if (answer.type === 'score') {
      return `${id}: score ${answer.score.toFixed(2)} (confidence ${answer.confidence.toFixed(2)}).`;
    }
    return `${id}: noul ${answer.noul.toFixed(2)} (yes probability).`;
  });
  return lines.length ? lines.join(' ') : 'No answers.';
}

export type PrivacySafeJevTrace = {
  at: string;
  model: string;
  stateHash: string;
  questionIds: string[];
  questionTypes: JevQuestionType[];
  policyProfile?: string;
  ok: boolean;
  summary?: string;
  errorCode?: string;
  elapsedMs?: number;
  creditsUsed?: number;
  traceId?: string;
};
