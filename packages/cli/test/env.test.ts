import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadProviderConfig } from '../src/env.js';

const originalEnv = { ...process.env };

function resetProviderEnv(): void {
  process.env = { ...originalEnv };
  delete process.env.NVIDIA_API_KEY;
  delete process.env.NVIDIA_BASE_URL;
  delete process.env.NVIDIA_GENERATOR_MODEL;
  delete process.env.NVIDIA_GRADER_MODEL;
  delete process.env.NVIDIA_RUNNER_MODEL;
  delete process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_BASE_URL;
  delete process.env.SKILLCHECK_PROVIDER_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;
  delete process.env.GROQ_API_KEY;
  delete process.env.MISTRAL_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.SKILLCHECK_PROVIDER;
  delete process.env.SKILLCHECK_API_URL;
  delete process.env.SKILLCHECK_API_KEY;
  delete process.env.SKILLCHECK_TOKEN;
  delete process.env.SKILLCHECK_MODEL;
  delete process.env.SKILLCHECK_GENERATOR_MODEL;
  delete process.env.SKILLCHECK_GRADER_MODEL;
  delete process.env.SKILLCHECK_RUNNER_MODEL;
  process.env.SKILLCHECK_CONFIG_DIR = mkdtempSync(path.join(tmpdir(), 'skillcheck-config-test-'));
}

describe('loadProviderConfig', () => {
  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('uses direct NVIDIA mode with default models', () => {
    resetProviderEnv();
    process.env.NVIDIA_API_KEY = 'nvidia-key';

    const config = loadProviderConfig();

    expect(config.apiKey).toBe('nvidia-key');
    expect(config.baseUrl).toBe('https://integrate.api.nvidia.com/v1');
    expect(config.generatorModel).toBe('nvidia/nemotron-3.5-super-vl-120b-a12b');
    expect(config.graderModel).toBe(config.generatorModel);
    expect(config.runnerModel).toBe(config.generatorModel);
  });

  it('ignores obsolete hosted credentials without a provider key', () => {
    resetProviderEnv();
    process.env.SKILLCHECK_API_URL = 'https://proxy.example.com/v1';
    process.env.SKILLCHECK_TOKEN = 'legacy-cloud-key';

    expect(() => loadProviderConfig()).toThrow(/No model provider configured/);
  });

  it('uses a custom OpenAI-compatible endpoint and explicit BYOK credential', () => {
    resetProviderEnv();
    process.env.SKILLCHECK_PROVIDER = 'openai';
    process.env.OPENAI_BASE_URL = 'https://proxy.example.com/v1';
    process.env.OPENAI_API_KEY = 'workspace-provider-key';
    process.env.SKILLCHECK_MODEL = 'proxy/default-model';

    const config = loadProviderConfig();

    expect(config.apiKey).toBe('workspace-provider-key');
    expect(config.baseUrl).toBe('https://proxy.example.com/v1');
    expect(config.graderModel).toBe('proxy/default-model');
  });

  it('lets a direct NVIDIA key bypass a configured proxy URL', () => {
    resetProviderEnv();
    process.env.NVIDIA_API_KEY = 'nvidia-key';
    process.env.SKILLCHECK_API_URL = 'https://proxy.example.com/v1';
    process.env.SKILLCHECK_TOKEN = 'chk_live_token';

    const config = loadProviderConfig();

    expect(config.apiKey).toBe('nvidia-key');
    expect(config.baseUrl).toBe('https://integrate.api.nvidia.com/v1');
  });

  it('uses an actionable setup error when no provider is configured', () => {
    resetProviderEnv();

    expect(() => loadProviderConfig()).toThrow(/No model provider configured/);
    expect(() => loadProviderConfig()).toThrow(/skillcheck setup/);
    expect(() => loadProviderConfig()).toThrow(/OPENAI_API_KEY/);
  });
});
