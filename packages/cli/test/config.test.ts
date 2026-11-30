import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadUserConfig, logoutUser, saveUserConfig, userConfigPath } from '../src/config.js';

import { validateEndpoint } from '../src/core/security/endpoint.js';

const originalEnv = { ...process.env };

function isolateConfig(): string {
  process.env = { ...originalEnv };
  delete process.env.SKILLCHECK_API_URL;
  delete process.env.SKILLCHECK_CONFIG;
  const dir = mkdtempSync(path.join(tmpdir(), 'skillcheck-config-test-'));
  process.env.SKILLCHECK_CONFIG_DIR = dir;
  return dir;
}

describe('user config', () => {
  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('rejects non-http API URLs', () => {
    expect(() => validateEndpoint('ftp://api.example.com')).toThrow(/https/);
  });

  it.each([
    'http://api.example.test/v1',
    'https://169.254.169.254/v1',
    'https://[fe80::1]/v1',
    'https://[fd00:ec2::254]/v1',
    'https://[::ffff:169.254.169.254]/v1',
    'https://metadata.google.internal/v1',
    'https://user:pass@api.example.test/v1',
    'https://api.example.test/v1?key=opaque'
  ])('rejects unsafe endpoints (%s)', (url) => {
    expect(() => validateEndpoint(url)).toThrow(/URL|endpoint/);
  });

  it('permits HTTP loopback for local model servers', () => {
    expect(validateEndpoint('http://127.0.0.1:9786').origin).toBe('http://127.0.0.1:9786');
    expect(validateEndpoint('http://localhost:9786').origin).toBe('http://localhost:9786');
  });

  it('saves and reads a direct provider endpoint', () => {
    isolateConfig();
    const filePath = saveUserConfig({ provider: 'openai', providerBaseUrl: 'https://api.example.com/v1' });

    expect(filePath).toBe(userConfigPath());
    expect(loadUserConfig()).toEqual({ provider: 'openai', providerBaseUrl: 'https://api.example.com/v1' });
  });

  it('ignores old hosted-only configuration and scrubs its credentials on logout', () => {
    isolateConfig();
    writeFileSync(userConfigPath(), JSON.stringify({
      provider: 'cloud', token: 'legacy-key', apiUrl: 'https://old.example.com/api', graderModel: 'hosted-model'
    }));

    expect(loadUserConfig()).toEqual({});
    logoutUser();
    expect(JSON.parse(readFileSync(userConfigPath(), 'utf8'))).toEqual({});
  });

  it('keeps a valid BYOK provider from mixed legacy configuration', () => {
    isolateConfig();
    writeFileSync(userConfigPath(), JSON.stringify({
      provider: 'groq', providerKey: 'test-groq-key', token: 'legacy-key', apiUrl: 'https://old.example.com/api'
    }));

    expect(loadUserConfig()).toEqual({ provider: 'groq', providerKey: 'test-groq-key' });
  });
});
