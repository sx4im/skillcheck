import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

import { isProviderType, type ProviderType } from './providers/types.js';
import { ConfigError, IoError } from './errors.js';
import { validateEndpoint } from './core/security/endpoint.js';
import { registerSecret } from './core/security/output.js';

export interface SkillcheckUserConfig {
  provider?: ProviderType;
  providerKey?: string;
  providerBaseUrl?: string;
  generatorModel?: string;
  runnerModel?: string;
  graderModel?: string;
}

function configDir(): string {
  if (process.env.SKILLCHECK_CONFIG_DIR?.trim()) {
    return process.env.SKILLCHECK_CONFIG_DIR.trim();
  }
  if (process.env.XDG_CONFIG_HOME?.trim()) {
    return path.join(process.env.XDG_CONFIG_HOME.trim(), 'skillcheck');
  }
  return path.join(homedir(), '.config', 'skillcheck');
}

export function userConfigPath(): string {
  if (process.env.SKILLCHECK_CONFIG?.trim()) {
    return process.env.SKILLCHECK_CONFIG.trim();
  }
  return path.join(configDir(), 'config.json');
}

// Where the once-a-day "is there a newer version?" check caches its result, so the
// CLI doesn't hit the npm registry on every single run.
export function updateCachePath(): string {
  return path.join(configDir(), 'update-check.json');
}

const configFields = new Set([
  'provider', 'providerKey', 'providerBaseUrl', 'generatorModel', 'runnerModel', 'graderModel'
]);

function parseUserConfig(parsed: unknown): SkillcheckUserConfig {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ConfigError('Config must be a JSON object.');
  }
  const { apiUrl: _legacyUrl, token: legacyToken, ...entry } = parsed as Record<string, unknown>;
  if (typeof legacyToken === 'string') registerSecret(legacyToken);
  // Old hosted configs must never redirect or authenticate a provider request.
  if (entry.provider === 'cloud') return {};
  if (Object.entries(entry).some(([key, value]) => !configFields.has(key) || typeof value !== 'string')) {
    throw new ConfigError('Config contains an unknown field or a non-string value.');
  }
  if (entry.provider !== undefined && !isProviderType(entry.provider)) {
    throw new ConfigError('Config has an unsupported provider.');
  }
  const config = entry as SkillcheckUserConfig;
  registerSecret(config.providerKey);
  if (config.providerBaseUrl) validateEndpoint(config.providerBaseUrl);
  return config;
}

export function loadUserConfig(): SkillcheckUserConfig {
  const file = userConfigPath();
  try {
    if (statSync(file).size > 64 * 1024) throw new ConfigError('Config exceeds 64 KiB.');
    return parseUserConfig(JSON.parse(readFileSync(file, 'utf8')));
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return {};
    if (cause instanceof ConfigError) throw cause;
    throw new ConfigError('Could not read the Skillcheck config as JSON: ' + file, { cause });
  }
}

export function saveUserConfig(config: SkillcheckUserConfig): string {
  const filePath = userConfigPath();
  const temporary = filePath + '.' + randomUUID() + '.tmp';
  try {
    mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
    writeFileSync(temporary, JSON.stringify(config, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    renameSync(temporary, filePath);
  } catch (cause) {
    rmSync(temporary, { force: true });
    throw new IoError('Could not save the Skillcheck config: ' + filePath, { cause });
  }
  return filePath;
}

// Remove the stored credential and rewrite any legacy config without hosted keys.
export function logoutUser(): { removed: boolean; path: string } {
  const { providerKey, ...settings } = loadUserConfig();
  return { removed: Boolean(providerKey), path: saveUserConfig(settings) };
}
