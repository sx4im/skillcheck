import './mock-provider-fetch.js';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fetchProviderModels, verifyProviderKey, createLlmClient } from '../src/providers/providers.js';

describe('providers abstraction', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('fetches models for OpenAI with Bearer token header', async () => {
    const mockFetch = vi.fn().mockResolvedValue(Response.json({
      data: [{ id: 'gpt-4o' }, { id: 'gpt-4o-mini' }]
    }));
    global.fetch = mockFetch as unknown as typeof fetch;

    const models = await fetchProviderModels('openai', 'sk-test-key');
    expect(models).toEqual([{ id: 'gpt-4o', name: 'gpt-4o' }, { id: 'gpt-4o-mini', name: 'gpt-4o-mini' }]);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.openai.com/v1/models',
      expect.objectContaining({
        headers: { authorization: 'Bearer sk-test-key' }
      })
    );
  });

  it('fetches models for Anthropic with x-api-key and anthropic-version headers', async () => {
    const mockFetch = vi.fn().mockResolvedValue(Response.json({
      data: [{ id: 'claude-3-5-sonnet-20241022', display_name: 'Claude 3.5 Sonnet' }]
    }));
    global.fetch = mockFetch as unknown as typeof fetch;

    const models = await fetchProviderModels('anthropic', 'ant-key');
    expect(models).toEqual([{ id: 'claude-3-5-sonnet-20241022', name: 'Claude 3.5 Sonnet' }]);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.anthropic.com/v1/models',
      expect.objectContaining({
        headers: {
          'x-api-key': 'ant-key',
          'anthropic-version': '2023-06-01'
        }
      })
    );
  });

  it('authenticates Gemini model discovery only through the API key header', async () => {
    const mockFetch = vi.fn().mockResolvedValue(Response.json({
      models: [{ name: 'models/gemini-1.5-pro', displayName: 'Gemini 1.5 Pro' }]
    }));
    global.fetch = mockFetch as unknown as typeof fetch;

    const models = await fetchProviderModels('gemini', 'gemini-key');
    expect(models).toEqual([{ id: 'gemini-1.5-pro', name: 'Gemini 1.5 Pro' }]);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/models',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ 'x-goog-api-key': 'gemini-key' })
      })
    );
  });

  it('fetches models for Groq, Mistral, OpenRouter, and NVIDIA NIM', async () => {
    const mockFetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('groq')) return Promise.resolve(Response.json({ data: [{ id: 'llama-3.3-70b-versatile' }] }));
      if (url.includes('mistral')) return Promise.resolve(Response.json({ data: [{ id: 'mistral-large-latest' }] }));
      if (url.includes('openrouter')) return Promise.resolve(Response.json({ data: [{ id: 'anthropic/claude-3.5-sonnet' }] }));
      return Promise.resolve(Response.json({ data: [{ id: 'openai/gpt-oss-120b' }] }));
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    expect(await fetchProviderModels('groq', 'key')).toEqual([{ id: 'llama-3.3-70b-versatile', name: 'llama-3.3-70b-versatile' }]);
    expect(await fetchProviderModels('mistral', 'key')).toEqual([{ id: 'mistral-large-latest', name: 'mistral-large-latest' }]);
    expect(await fetchProviderModels('openrouter', 'key')).toEqual([{ id: 'anthropic/claude-3.5-sonnet', name: 'anthropic/claude-3.5-sonnet' }]);
    expect(await fetchProviderModels('nvidia', 'key')).toEqual([{ id: 'openai/gpt-oss-120b', name: 'openai/gpt-oss-120b' }]);
  });

  it('loads and sorts the complete authorized OpenRouter catalog, including free IDs', async () => {
    const ids = ['zeta/chat:free', ...Array.from({ length: 40 }, (_, index) => `vendor/model-${index}`), 'acme/chat:free'];
    const fetch = vi.fn().mockResolvedValue(Response.json({ data: ids.map((id) => ({ id })) }));
    global.fetch = fetch;

    const models = await fetchProviderModels('openrouter', 'test-openrouter-key');
    expect(models.map(({ id }) => id)).toEqual([...ids].sort((a, b) => a.localeCompare(b, 'en')));
    expect(fetch).toHaveBeenCalledWith(
      'https://openrouter.ai/api/v1/models/user',
      expect.objectContaining({ headers: { authorization: 'Bearer test-openrouter-key' } })
    );
  });

  it('reads every Anthropic page and deduplicates models by ID', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({
        data: [{ id: 'claude-zeta' }],
        has_more: true,
        last_id: 'cursor/value'
      }))
      .mockResolvedValueOnce(Response.json({
        data: [{ id: 'claude-alpha' }, { id: 'claude-zeta' }],
        has_more: false
      }));
    global.fetch = fetch;

    const models = await fetchProviderModels('anthropic', 'key');
    expect(models.map(({ id }) => id)).toEqual(['claude-alpha', 'claude-zeta']);
    expect(new URL(fetch.mock.calls[1]![0]).searchParams.get('after_id')).toBe('cursor/value');
  });

  it('reads every Gemini page and includes compatible models outside the Gemini family', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({
        models: [{ name: 'models/gemma-test', supportedGenerationMethods: ['generateContent'] }],
        nextPageToken: 'next+token'
      }))
      .mockResolvedValueOnce(Response.json({
        models: [
          { name: 'models/gemini-test', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-embedding-test', supportedGenerationMethods: ['embedContent'] }
        ]
      }));
    global.fetch = fetch;

    const models = await fetchProviderModels('gemini', 'key');
    expect(models.map(({ id }) => id)).toEqual(['gemini-test', 'gemma-test']);
    expect([...new URL(fetch.mock.calls[1]![0]).searchParams]).toEqual([['pageToken', 'next+token']]);
  });

  it('rejects a repeated model cursor instead of looping or returning a partial catalog', async () => {
    const fetch = vi.fn(() => Promise.resolve(Response.json({
      data: [{ id: 'claude-test' }], has_more: true, last_id: 'repeated'
    })));
    global.fetch = fetch;

    await expect(fetchProviderModels('anthropic', 'key')).rejects.toThrow(/repeated.*cursor/i);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('rejects malformed or oversized model lists through the provider interface', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('not JSON'))
      .mockResolvedValueOnce(Response.json({ data: [{ id: 'x'.repeat(2 * 1024 * 1024) }] }));
    await expect(fetchProviderModels('openai', 'test-key')).rejects.toMatchObject({ code: 'INVALID_PROVIDER_RESPONSE' });
    await expect(fetchProviderModels('openai', 'test-key')).rejects.toThrow(/size limit/);
  });

  it('verifyProviderKey handles valid and invalid responses', async () => {
    const okFetch = vi.fn().mockResolvedValue(Response.json({ data: [{ id: 'gpt-4o' }] }));
    global.fetch = okFetch as unknown as typeof fetch;

    const validResult = await verifyProviderKey('openai', 'valid-key');
    expect(validResult.valid).toBe(true);
    expect(validResult.models).toHaveLength(1);

    const errFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => 'Unauthorized'
    });
    global.fetch = errFetch as unknown as typeof fetch;

    const invalidResult = await verifyProviderKey('openai', 'bad-key');
    expect(invalidResult.valid).toBe(false);
    expect(invalidResult.models).toEqual([]);
    expect(invalidResult.message).toContain('401');
  });

  it('createLlmClient returns working client for Anthropic and Gemini', async () => {
    const anthropicPayload = {
      model: 'claude-3-5-sonnet-20241022',
      content: [{ type: 'text', text: 'Hello world' }],
      usage: { input_tokens: 10, output_tokens: 5 }
    };
    const anthropicFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(anthropicPayload)
    });
    global.fetch = anthropicFetch as unknown as typeof fetch;

    const anthropicClient = createLlmClient({
      provider: 'anthropic',
      apiKey: 'test-key',
      generatorModel: 'claude-3-5-sonnet-20241022',
      runnerModel: 'claude-3-5-sonnet-20241022',
      graderModel: 'claude-3-5-sonnet-20241022'
    });

    const anthropicRes = await anthropicClient.complete({
      model: 'claude-3-5-sonnet-20241022',
      messages: [{ role: 'user', content: 'Hi' }],
      temperature: 0.7,
      maxTokens: 100
    });
    expect(anthropicRes.content).toBe('Hello world');

    const geminiPayload = {
      candidates: [{ content: { parts: [{ text: '{"status":"ok"}' }] } }],
      usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5, totalTokenCount: 10 }
    };
    const geminiFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(geminiPayload)
    });
    global.fetch = geminiFetch as unknown as typeof fetch;

    const geminiClient = createLlmClient({
      provider: 'gemini',
      apiKey: 'test-key',
      generatorModel: 'gemini-1.5-pro',
      runnerModel: 'gemini-1.5-pro',
      graderModel: 'gemini-1.5-pro'
    });

    const geminiRes = await geminiClient.complete({
      model: 'gemini-1.5-pro',
      messages: [{ role: 'user', content: 'Hi' }],
      temperature: 0.7,
      maxTokens: 100
    });
    expect(geminiRes.content).toBe('{"status":"ok"}');
    expect(geminiFetch).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-pro:generateContent',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'x-goog-api-key': 'test-key' })
      })
    );
  });

  it('forwards defaultHeaders on Anthropic and Gemini clients (run metering)', async () => {
    const anthropicFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          model: 'claude-x',
          content: [{ type: 'text', text: 'Hi' }],
          usage: { input_tokens: 1, output_tokens: 1 }
        })
    });
    global.fetch = anthropicFetch as unknown as typeof fetch;

    const anthropicClient = createLlmClient(
      {
        provider: 'anthropic',
        apiKey: 'test-key',
        generatorModel: 'claude-x',
        runnerModel: 'claude-x',
        graderModel: 'claude-x'
      },
      { defaultHeaders: { 'x-skillcheck-run': 'run-123' } }
    );
    await anthropicClient.complete({
      model: 'claude-x',
      messages: [{ role: 'user', content: 'Hi' }],
      temperature: 0,
      maxTokens: 10
    });
    expect(anthropicFetch.mock.calls[0]?.[1]?.headers).toMatchObject({
      'x-api-key': 'test-key',
      'x-skillcheck-run': 'run-123'
    });

    const geminiFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Hi' }] } }],
          usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 }
        })
    });
    global.fetch = geminiFetch as unknown as typeof fetch;

    const geminiClient = createLlmClient(
      {
        provider: 'gemini',
        apiKey: 'test-key',
        generatorModel: 'gemini-x',
        runnerModel: 'gemini-x',
        graderModel: 'gemini-x'
      },
      { defaultHeaders: { 'x-skillcheck-run': 'run-456' } }
    );
    await geminiClient.complete({
      model: 'gemini-x',
      messages: [{ role: 'user', content: 'Hi' }],
      temperature: 0,
      maxTokens: 10
    });
    expect(geminiFetch.mock.calls[0]?.[1]?.headers).toMatchObject({
      'content-type': 'application/json',
      'x-skillcheck-run': 'run-456'
    });
  });
});
