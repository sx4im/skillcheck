import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { saveUserConfig } from '../src/config.js';
import { loadProviderConfig, resolveActiveProvider } from '../src/env.js';
import { ConfigError } from '../src/errors.js';
import { DEFAULT_PROVIDER_MODELS } from '../src/providers/providers.js';

const originalEnv = process.env;

describe('loadProviderConfig', () => {
  let configDir: string;
  beforeEach(() => {
    configDir = mkdtempSync(path.join(tmpdir(), 'skillcheck-config-test-'));
    process.env = { SKILLCHECK_CONFIG_DIR: configDir };
  });

  afterEach(() => {
    process.env = originalEnv;
    rmSync(configDir, { recursive: true, force: true });
  });

  it('uses direct NVIDIA mode with default models', () => {
    process.env.NVIDIA_API_KEY = 'nvidia-key';

    const config = loadProviderConfig();

    expect(config.apiKey).toBe('nvidia-key');
    expect(config.baseUrl).toBe('https://integrate.api.nvidia.com/v1');
    expect(config.generatorModel).toBe('nvidia/nemotron-3.5-super-vl-120b-a12b');
    expect(config.graderModel).toBe(config.generatorModel);
    expect(config.runnerModel).toBe(config.generatorModel);
  });

  it('ignores obsolete hosted credentials without a provider key', () => {
    process.env.SKILLCHECK_API_URL = 'https://proxy.example.com/v1';
    process.env.SKILLCHECK_TOKEN = 'legacy-cloud-key';

    expect(() => loadProviderConfig()).toThrow(/No model provider configured/);
  });

  it('uses a custom OpenAI-compatible endpoint and explicit BYOK credential', () => {
    process.env.SKILLCHECK_PROVIDER = 'openai';
    process.env.OPENAI_BASE_URL = 'https://proxy.example.com/v1';
    process.env.OPENAI_API_KEY = 'workspace-provider-key';
    process.env.SKILLCHECK_MODEL = 'proxy/default-model';

    const config = loadProviderConfig();

    expect(config.apiKey).toBe('workspace-provider-key');
    expect(config.baseUrl).toBe('https://proxy.example.com/v1');
    expect(config.graderModel).toBe('proxy/default-model');
  });

  it('keeps automatic NVIDIA priority over a saved provider and legacy proxy URL', () => {
    saveUserConfig({ provider: 'openai', providerKey: 'saved-key' });
    process.env.NVIDIA_API_KEY = 'nvidia-key';
    process.env.OPENAI_API_KEY = 'openai-key';
    process.env.SKILLCHECK_API_URL = 'https://proxy.example.com/v1';
    process.env.SKILLCHECK_TOKEN = 'chk_live_token';

    const config = loadProviderConfig();

    expect(config.apiKey).toBe('nvidia-key');
    expect(config.baseUrl).toBe('https://integrate.api.nvidia.com/v1');
  });

  it('uses both Gemini aliases ahead of the generic key and unrelated connections', () => {
    saveUserConfig({ provider: 'mistral', providerKey: 'saved-key' });
    process.env.SKILLCHECK_PROVIDER = 'gemini';
    process.env.OPENAI_API_KEY = 'unrelated';
    process.env.NVIDIA_API_KEY = 'unrelated-nvidia';
    process.env.SKILLCHECK_PROVIDER_KEY = 'generic';
    expect(resolveActiveProvider()).toMatchObject({ provider: 'gemini', source: 'SKILLCHECK_PROVIDER_KEY' });

    process.env.GOOGLE_API_KEY = 'google-key';
    expect(resolveActiveProvider()).toMatchObject({ provider: 'gemini', source: 'GOOGLE_API_KEY', apiKey: 'google-key' });
    process.env.GEMINI_API_KEY = 'gemini-key';
    expect(resolveActiveProvider()).toMatchObject({ provider: 'gemini', source: 'GEMINI_API_KEY', apiKey: 'gemini-key' });
  });

  it('rejects a missing explicit credential without switching provider or entering setup', () => {
    process.env.SKILLCHECK_PROVIDER = 'gemini';
    process.env.OPENAI_API_KEY = 'unrelated';
    process.env.NVIDIA_API_KEY = 'unrelated-nvidia';
    expect(() => resolveActiveProvider()).toThrow(ConfigError);

    saveUserConfig({ provider: 'mistral', providerKey: 'saved-key' });
    expect(() => loadProviderConfig()).toThrow(/GEMINI_API_KEY.*skillcheck setup/);
  });

  it('auto-detects Google credentials but never assigns a generic key to an arbitrary provider', () => {
    process.env.SKILLCHECK_PROVIDER_KEY = 'generic';
    expect(() => resolveActiveProvider()).toThrow(/No model provider configured/);
    process.env.GOOGLE_API_KEY = 'google-key';
    expect(resolveActiveProvider()).toMatchObject({ provider: 'gemini', source: 'GOOGLE_API_KEY' });
  });

  it('selects only a matching saved endpoint and never sends a local model to hosted OpenAI', () => {
    const local = 'http://127.0.0.1:11434/v1';
    saveUserConfig({ provider: 'openai', providerKey: 'local', providerBaseUrl: local, runnerModel: 'local-model' });
    process.env.OPENAI_API_KEY = 'hosted-key';
    expect(loadProviderConfig()).toMatchObject({ baseUrl: local, runnerModel: 'local-model' });

    process.env.SKILLCHECK_PROVIDER = 'openai';
    expect(loadProviderConfig()).toMatchObject({ apiKey: 'hosted-key', runnerModel: DEFAULT_PROVIDER_MODELS.openai });
    delete process.env.OPENAI_API_KEY;
    expect(() => resolveActiveProvider()).toThrow(ConfigError);

    process.env.OPENAI_BASE_URL = local + '/';
    expect(loadProviderConfig()).toMatchObject({ apiKey: 'local', baseUrl: local, runnerModel: 'local-model' });
  });

  it('scopes role overrides to the selected provider and preserves matching saved model choices', () => {
    saveUserConfig({ provider: 'mistral', providerKey: 'saved-key', runnerModel: 'custom-runner' });
    process.env.NVIDIA_GRADER_MODEL = 'other-grader';
    process.env.SKILLCHECK_PROVIDER = 'openai';
    process.env.OPENAI_API_KEY = 'openai-key';
    expect(loadProviderConfig()).toMatchObject({
      graderModel: DEFAULT_PROVIDER_MODELS.openai, runnerModel: DEFAULT_PROVIDER_MODELS.openai
    });
    process.env.SKILLCHECK_PROVIDER = 'mistral';
    process.env.MISTRAL_API_KEY = 'new-key';
    process.env.SKILLCHECK_GRADER_MODEL = 'generic-grader';
    process.env.MISTRAL_GENERATOR_MODEL = 'custom-generator';
    expect(loadProviderConfig()).toMatchObject({
      apiKey: 'new-key', runnerModel: 'custom-runner', graderModel: 'generic-grader', generatorModel: 'custom-generator'
    });
  });

  it('uses an actionable setup error when no provider is configured', () => {
    expect(() => loadProviderConfig()).toThrow(/No model provider configured/);
    expect(() => loadProviderConfig()).toThrow(/skillcheck setup/);
    expect(() => loadProviderConfig()).toThrow(/OPENAI_API_KEY/);
  });
});
