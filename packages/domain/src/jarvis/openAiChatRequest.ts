export type ChatRequestBody = Record<string, unknown> & {
  model: string
  messages: unknown
  stream: boolean
}

export type ChatPatch =
  | { op: 'rename'; from: string; to: string }
  | { op: 'drop'; key: string }
  | { op: 'set'; key: string; value: unknown }
  | { op: 'clamp-max'; key: string; max: number }
  | { op: 'clamp-min'; key: string; min: number }
  | { op: 'fold-system' }
  | { op: 'map-role'; from: string; to: string }

export type ChatAdaptation = {
  body: ChatRequestBody
  patch: ChatPatch
}

const PROTECTED = new Set(['model', 'messages'])
const remembered = new Map<string, ChatPatch[]>()

export function chatRequestKey(baseUrl: string, model: string): string {
  return `${baseUrl.replace(/\/+$/, '')}|${model}`
}

export function clearRememberedChatAdaptations(): void {
  remembered.clear()
}

export function buildOpenAiChatBody(params: {
  model: string
  messages: unknown
  temperature: number
  maxTokens: number
}): ChatRequestBody {
  return {
    model: params.model,
    messages: params.messages,
    stream: true,
    temperature: params.temperature,
    max_tokens: params.maxTokens
  }
}

export function applyRememberedPatches(key: string, body: ChatRequestBody): ChatRequestBody {
  const patches = remembered.get(key) ?? []
  return patches.reduce(applyPatch, body)
}

export function rememberChatAdaptation(key: string, patch: ChatPatch): void {
  const patches = remembered.get(key) ?? []
  const signature = JSON.stringify(patch)
  if (patches.some((existing) => JSON.stringify(existing) === signature)) return
  remembered.set(key, [...patches, patch])
}

export function adaptChatBody(body: ChatRequestBody, errorText: string): ChatAdaptation | null {
  const error = readError(errorText)
  const roleMapped = adaptRole(body, error.message)
  if (roleMapped) return roleMapped
  const folded = adaptSystemRole(body, error.message)
  if (folded) return folded
  if (isReasoningToolsError(error.message)) {
    return adaptReasoningEffort(body)
  }

  const param = error.param ?? inferParam(body, error.message)
  if (!param || PROTECTED.has(param) || param.includes('[') || param.includes('.')) {
    return adaptStream(body, error.message)
  }
  if (!(param in body)) return adaptStream(body, error.message)

  const renamed = adaptRename(body, error.message, param)
  if (renamed) return renamed
  const defaulted = adaptDefaultValue(body, error.message, param)
  if (defaulted) return defaulted
  const clamped = adaptClamp(body, error.message, param)
  if (clamped) return clamped
  if (param === 'stream') return adaptStream(body, error.message)
  if (isOptionalRejection(error)) return dropKey(body, param)
  return null
}

function applyPatch(body: ChatRequestBody, patch: ChatPatch): ChatRequestBody {
  if (patch.op === 'rename') {
    if (!(patch.from in body)) return body
    const next: ChatRequestBody = { ...body, [patch.to]: body[patch.from] }
    delete next[patch.from]
    return next
  }
  if (patch.op === 'drop') return dropKey(body, patch.key)?.body ?? body
  if (patch.op === 'set') return { ...body, [patch.key]: patch.value }
  if (patch.op === 'clamp-max') {
    const current = body[patch.key]
    if (typeof current !== 'number' || current <= patch.max) return body
    return { ...body, [patch.key]: patch.max }
  }
  if (patch.op === 'clamp-min') {
    const current = body[patch.key]
    if (typeof current !== 'number' || current >= patch.min) return body
    return { ...body, [patch.key]: patch.min }
  }
  if (patch.op === 'fold-system') return foldSystem(body) ?? body
  if (patch.op === 'map-role') return mapRole(body, patch.from, patch.to) ?? body
  return body
}

function readError(errorText: string): {
  message: string
  param: string | null
  code: string | null
} {
  try {
    const parsed = JSON.parse(errorText) as {
      error?: { message?: unknown; param?: unknown; code?: unknown }
    }
    if (parsed.error && typeof parsed.error === 'object') {
      const message = typeof parsed.error.message === 'string' ? parsed.error.message : errorText
      return {
        message,
        param: namedParam(parsed.error.param, message),
        code: typeof parsed.error.code === 'string' ? parsed.error.code : null
      }
    }
  } catch {
    // Some servers return a plain-text error.
  }
  return { message: errorText, param: namedParam(null, errorText), code: null }
}

function inferParam(body: ChatRequestBody, message: string): string | null {
  const quoted = [...message.matchAll(/['"]([A-Za-z0-9_]+)['"]/g)].flatMap((match) =>
    match[1] ? [match[1]] : []
  )
  const named = quoted.find((name) => name in body && !PROTECTED.has(name))
  if (named) return named
  return (
    Object.keys(body).find(
      (key) =>
        !PROTECTED.has(key) && key !== 'stream' && new RegExp(`\\b${key}\\b`, 'i').test(message)
    ) ?? null
  )
}

function namedParam(param: unknown, message: string): string | null {
  if (typeof param === 'string' && param.trim()) return param.trim()
  const quoted = /unsupported parameter:\s*['"]([^'"]+)['"]/i.exec(message)
  return quoted?.[1] ?? null
}

function adaptRename(body: ChatRequestBody, message: string, param: string): ChatAdaptation | null {
  const replacement = /use ['"]([^'"]+)['"] instead/i.exec(message)
  const to = replacement?.[1]
  if (!to || to === param || PROTECTED.has(to)) return null
  if (to.includes(' ') || to.length > 80) return null
  const next: ChatRequestBody = { ...body, [to]: body[param] }
  delete next[param]
  return { body: next, patch: { op: 'rename', from: param, to } }
}

function adaptDefaultValue(
  body: ChatRequestBody,
  message: string,
  param: string
): ChatAdaptation | null {
  const match = /only the default \(([^)]+)\) value is supported/i.exec(message)
  const captured = match?.[1]
  if (!captured) return null
  const raw = captured.trim().replace(/^['"]|['"]$/g, '')
  const numeric = Number(raw)
  const value = raw !== '' && Number.isFinite(numeric) ? numeric : raw
  if (body[param] === value) return null
  return { body: { ...body, [param]: value }, patch: { op: 'set', key: param, value } }
}

function adaptClamp(body: ChatRequestBody, message: string, param: string): ChatAdaptation | null {
  const current = body[param]
  if (typeof current !== 'number') return null
  const upper = /(?:<=|at most|maximum(?: value)?(?: of)?|supports at most)\s*(\d+)/i.exec(message)
  if (upper) {
    const max = Number(upper[1])
    if (Number.isFinite(max) && current > max) {
      return { body: { ...body, [param]: max }, patch: { op: 'clamp-max', key: param, max } }
    }
  }
  const lower = /(?:>=|at least|minimum(?: value)?(?: of)?)\s*(\d+)/i.exec(message)
  if (lower) {
    const min = Number(lower[1])
    if (Number.isFinite(min) && current < min) {
      return { body: { ...body, [param]: min }, patch: { op: 'clamp-min', key: param, min } }
    }
  }
  if (/too large|above maximum|exceeds/i.test(message) && current > 1) {
    const max = Math.max(1, Math.floor(current / 2))
    return { body: { ...body, [param]: max }, patch: { op: 'clamp-max', key: param, max } }
  }
  return null
}

function adaptStream(body: ChatRequestBody, message: string): ChatAdaptation | null {
  if (body.stream !== true) return null
  if (!/stream/i.test(message) || !/not supported|unsupported/i.test(message)) return null
  return { body: { ...body, stream: false }, patch: { op: 'set', key: 'stream', value: false } }
}

function isReasoningToolsError(message: string): boolean {
  return (
    /set\s+['"]?reasoning_effort['"]?\s+to\s+['"]?none['"]?/i.test(message) ||
    /function tools.*reasoning_effort.*not supported/i.test(message) ||
    /reasoning_effort.*not supported.*function tools/i.test(message)
  )
}

function adaptReasoningEffort(body: ChatRequestBody): ChatAdaptation | null {
  if (body.reasoning_effort === 'none') return null
  return {
    body: { ...body, reasoning_effort: 'none' },
    patch: { op: 'set', key: 'reasoning_effort', value: 'none' }
  }
}

function adaptSystemRole(body: ChatRequestBody, message: string): ChatAdaptation | null {
  const lower = message.toLowerCase()
  if (!lower.includes('system')) return null
  if (/use ['"]developer['"] instead/i.test(message)) return null
  const rejected =
    lower.includes('system role') ||
    lower.includes("role 'system'") ||
    lower.includes('role "system"') ||
    (lower.includes("'system'") && /not supported|unsupported/.test(lower))
  if (!rejected) return null
  const next = foldSystem(body)
  if (!next) return null
  return { body: next, patch: { op: 'fold-system' } }
}

function adaptRole(body: ChatRequestBody, message: string): ChatAdaptation | null {
  const match = /use ['"]([^'"]+)['"] instead/i.exec(message)
  const to = match?.[1]
  if (!to) return null
  const fromMatch = /['"](system|developer|user|assistant)['"]/i.exec(message)
  const from = fromMatch?.[1]?.toLowerCase()
  if (!from || from === to.toLowerCase()) return null
  if (!/role/i.test(message)) return null
  const next = mapRole(body, from, to.toLowerCase())
  if (!next) return null
  return { body: next, patch: { op: 'map-role', from, to: to.toLowerCase() } }
}

function isOptionalRejection(error: { message: string; code: string | null }): boolean {
  if (error.code === 'unsupported_parameter' || error.code === 'unsupported_value') return true
  return /unsupported parameter|is not supported|not supported with this model/i.test(error.message)
}

function dropKey(body: ChatRequestBody, key: string): ChatAdaptation | null {
  if (PROTECTED.has(key) || !(key in body)) return null
  const next: ChatRequestBody = { ...body }
  delete next[key]
  return { body: next, patch: { op: 'drop', key } }
}

function foldSystem(body: ChatRequestBody): ChatRequestBody | null {
  if (!Array.isArray(body.messages)) return null
  const notes: string[] = []
  const rest: unknown[] = []
  for (const message of body.messages) {
    if (isRole(message, 'system')) {
      const text = contentText(message.content)
      if (text) notes.push(text)
    } else {
      rest.push(message)
    }
  }
  if (notes.length === 0) return null
  const prefix = notes.join('\n\n')
  const firstUser = rest.find((message) => isRole(message, 'user'))
  if (firstUser && typeof firstUser === 'object' && firstUser) {
    const copy = { ...(firstUser as Record<string, unknown>) }
    copy.content = prependContent(copy.content, prefix)
    return {
      ...body,
      messages: rest.map((message) => (message === firstUser ? copy : message))
    }
  }
  return { ...body, messages: [{ role: 'user', content: prefix }, ...rest] }
}

function mapRole(body: ChatRequestBody, from: string, to: string): ChatRequestBody | null {
  if (!Array.isArray(body.messages)) return null
  let changed = false
  const messages = body.messages.map((message) => {
    if (!isRole(message, from) || typeof message !== 'object' || !message) return message
    changed = true
    return { ...(message as Record<string, unknown>), role: to }
  })
  if (!changed) return null
  return { ...body, messages }
}

function isRole(message: unknown, role: string): message is { role: string; content: unknown } {
  return (
    !!message &&
    typeof message === 'object' &&
    'role' in message &&
    (message as { role?: unknown }).role === role
  )
}

function contentText(content: unknown): string {
  if (typeof content === 'string') return content.trim()
  if (!Array.isArray(content)) return ''
  return content
    .map((part) => {
      if (!part || typeof part !== 'object' || !('text' in part)) return ''
      return typeof part.text === 'string' ? part.text.trim() : ''
    })
    .filter(Boolean)
    .join('\n')
}

function prependContent(content: unknown, prefix: string): unknown {
  if (typeof content === 'string') return content ? `${prefix}\n\n${content}` : prefix
  if (Array.isArray(content)) return [{ type: 'text', text: prefix }, ...content]
  return prefix
}
