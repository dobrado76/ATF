import { beforeEach, describe, expect, it } from 'vitest'
import {
  adaptChatBody,
  applyRememberedPatches,
  buildOpenAiChatBody,
  chatRequestKey,
  clearRememberedChatAdaptations,
  rememberChatAdaptation
} from './openAiChatRequest.js'

const maxTokensError = JSON.stringify({
  error: {
    message:
      "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.",
    type: 'invalid_request_error',
    param: 'max_tokens',
    code: 'unsupported_parameter'
  }
})

function initial(model = 'any-future-model') {
  return buildOpenAiChatBody({
    model,
    messages: [
      { role: 'system', content: 'Be brief.' },
      { role: 'user', content: 'Hello' }
    ],
    temperature: 0.7,
    maxTokens: 4096
  })
}

describe('openAiChatRequest', () => {
  beforeEach(() => {
    clearRememberedChatAdaptations()
  })

  it('starts every model with the same request', () => {
    const body = initial('gpt-6-luna')
    expect(body.max_tokens).toBe(4096)
    expect(body.temperature).toBe(0.7)
    expect(body.stream).toBe(true)
  })

  it('renames whatever parameter the API tells us to use', () => {
    const adapted = adaptChatBody(initial(), maxTokensError)
    expect(adapted?.body.max_completion_tokens).toBe(4096)
    expect(adapted?.body.max_tokens).toBeUndefined()

    const future = adaptChatBody(
      { ...initial(), max_completion_tokens: 100, max_tokens: undefined },
      `Unsupported parameter: 'max_completion_tokens' is not supported. Use 'max_output_tokens' instead.`
    )
    expect(future?.patch).toEqual({
      op: 'rename',
      from: 'max_completion_tokens',
      to: 'max_output_tokens'
    })
    expect(future?.body.max_output_tokens).toBe(100)
  })

  it('drops an unsupported parameter, then applies the server default when one is required', () => {
    const dropped = adaptChatBody(
      initial(),
      JSON.stringify({
        error: {
          message: "Unsupported parameter: 'temperature' is not supported with this model.",
          param: 'temperature',
          code: 'unsupported_parameter'
        }
      })
    )
    expect(dropped?.body.temperature).toBeUndefined()
    expect(dropped?.body.max_tokens).toBe(4096)

    const defaulted = adaptChatBody(
      initial(),
      "Unsupported value: 'temperature' does not support 0.7 with this model. Only the default (1) value is supported."
    )
    expect(defaulted?.body.temperature).toBe(1)
  })

  it('caps a token limit using the number in the error', () => {
    const capped = adaptChatBody(
      initial(),
      'max_tokens is too large: 4096. This model supports at most 1024 completion tokens.'
    )
    expect(capped?.body.max_tokens).toBe(1024)
    expect(capped?.patch).toEqual({ op: 'clamp-max', key: 'max_tokens', max: 1024 })
  })

  it('remembers a successful adjustment for the next request to that model', () => {
    const key = chatRequestKey('https://api.openai.com/v1', 'gpt-6-luna')
    const first = adaptChatBody(initial('gpt-6-luna'), maxTokensError)
    expect(first).not.toBeNull()
    rememberChatAdaptation(key, first!.patch)
    const second = adaptChatBody(
      first!.body,
      "Unsupported parameter: 'temperature' is not supported with this model."
    )
    rememberChatAdaptation(key, second!.patch)

    const next = applyRememberedPatches(key, initial('gpt-6-luna'))
    expect(next.max_completion_tokens).toBe(4096)
    expect(next.max_tokens).toBeUndefined()
    expect(next.temperature).toBeUndefined()
    expect(next.model).toBe('gpt-6-luna')
  })

  it('moves a rejected system prompt into the user message', () => {
    const adapted = adaptChatBody(
      initial(),
      "Invalid value: role 'system' is not supported with this model."
    )
    expect(adapted?.patch).toEqual({ op: 'fold-system' })
    expect(adapted?.body.messages).toEqual([{ role: 'user', content: 'Be brief.\n\nHello' }])
  })

  it('does not remove the model or messages', () => {
    expect(adaptChatBody(initial(), "Unsupported parameter: 'model' is not supported.")).toBeNull()
  })

  it('sets reasoning_effort to none when function tools with reasoning_effort are rejected', () => {
    const withTools = {
      ...initial('gpt-5.6-terra'),
      tools: [{ type: 'function', function: { name: 'listTasks', parameters: { type: 'object' } } }],
      tool_choice: 'auto'
    }
    const reasoningError = JSON.stringify({
      error: {
        message:
          "Function tools with reasoning_effort are not supported for gpt-5.6-terra in /v1/chat/completions. To use function tools, use /v1/responses or set reasoning_effort to 'none'.",
        type: 'invalid_request_error',
        param: 'tools',
        code: 'unsupported_parameter'
      }
    })

    const adapted = adaptChatBody(withTools, reasoningError)
    expect(adapted?.patch).toEqual({ op: 'set', key: 'reasoning_effort', value: 'none' })
    expect(adapted?.body.reasoning_effort).toBe('none')
    expect(adapted?.body.tools).toEqual(withTools.tools)

    // Does not loop once reasoning_effort is already 'none'
    expect(adaptChatBody(adapted!.body, reasoningError)).toBeNull()
  })
})
