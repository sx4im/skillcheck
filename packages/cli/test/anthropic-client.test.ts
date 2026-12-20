import './mock-provider-fetch.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnthropicClient } from '../src/providers/anthropic.js';

const request = {
  model: 'claude-sonnet-5-5',
  messages: [{ role: 'user' as const, content: 'hi' }],
  temperature: 0.7,
  maxTokens: 100
};

const okBody = JSON.stringify({
  model: 'claude-sonnet-5-5',
  content: [{ type: 'text', text: 'accepted' }],
  usage: { input_tokens: 1, output_tokens: 1 }
});

describe('AnthropicClient', () => {
  let sent: Record<string, unknown>[];
  let responses: Response[];

  beforeEach(() => {
    sent = [];
    responses = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return responses.shift() ?? new Response(okBody, { status: 200 });
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('retries once without temperature when the model rejects it', async () => {
    responses = [
      new Response('`temperature` is deprecated for this model.', { status: 400 }),
      new Response(okBody, { status: 200 })
    ];
    const res = await new AnthropicClient({ apiKey: 'test' }).complete(request);
    expect(res.content).toBe('accepted');
    expect(sent).toHaveLength(2);
    expect(sent[0].temperature).toBe(0.7);
    expect(sent[1]).not.toHaveProperty('temperature');
    expect(sent[1].max_tokens).toBe(100);
  });

  it.each([
    ['max_tokens', 'hit max_tokens before any text was produced'],
    ['end_turn', 'Anthropic response is missing text content.']
  ])('explains a thinking-only response stopped by %s', async (stopReason, message) => {
    responses = [Response.json({
      model: request.model,
      stop_reason: stopReason,
      content: [{ type: 'thinking', thinking: '...' }]
    })];
    await expect(new AnthropicClient({ apiKey: 'test' }).complete(request)).rejects.toThrow(message);
    expect(sent).toHaveLength(1);
  });

  it('keeps the validation error for malformed text even at the token limit', async () => {
    responses = [Response.json({
      model: request.model,
      stop_reason: 'max_tokens',
      content: [{ type: 'text', text: 'partial' }, { type: 'text' }]
    })];
    await expect(new AnthropicClient({ apiKey: 'test' }).complete(request)).rejects.toThrow('Anthropic response is missing text content.');
  });

  it('preserves text produced before the token limit', async () => {
    responses = [Response.json({
      model: request.model,
      stop_reason: 'max_tokens',
      content: [{ type: 'thinking', thinking: '...' }, { type: 'text', text: 'partial' }]
    })];
    const result = await new AnthropicClient({ apiKey: 'test' }).complete(request);
    expect(result.content).toBe('partial');
  });

  it('does not retry an unrelated 400', async () => {
    responses = [new Response('messages: field required', { status: 400 })];
    await expect(new AnthropicClient({ apiKey: 'test' }).complete(request)).rejects.toThrow(/400/);
    expect(sent).toHaveLength(1);
  });
});
