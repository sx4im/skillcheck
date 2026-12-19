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

  it('names max_tokens when a thinking-only response stops at the limit', async () => {
    responses = [new Response(JSON.stringify({
      model: 'claude-opus-5-5',
      stop_reason: 'max_tokens',
      content: [{ type: 'thinking', thinking: '...' }],
      usage: { input_tokens: 1, output_tokens: 128 }
    }), { status: 200 })];
    await expect(new AnthropicClient({ apiKey: 'test' }).complete(request)).rejects.toThrow(/max_tokens/);
  });

  it('keeps the generic message when a response has no text and did not hit the limit', async () => {
    responses = [new Response(JSON.stringify({
      model: 'claude-opus-5-5',
      stop_reason: 'end_turn',
      content: [{ type: 'thinking', thinking: '...' }],
      usage: { input_tokens: 1, output_tokens: 5 }
    }), { status: 200 })];
    await expect(new AnthropicClient({ apiKey: 'test' }).complete(request)).rejects.toThrow('Anthropic response is missing text content.');
  });

  it('does not retry an unrelated 400', async () => {
    responses = [new Response('messages: field required', { status: 400 })];
    await expect(new AnthropicClient({ apiKey: 'test' }).complete(request)).rejects.toThrow(/400/);
    expect(sent).toHaveLength(1);
  });
});
