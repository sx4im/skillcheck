import { AuthError, ConfigError } from './errors.js';
import { baseUrl } from './core/security/endpoint.js';
import { registerSecret } from './core/security/output.js';
import dotenv from 'dotenv';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { isProviderType, providerTypes, type ProviderConfig, type ProviderType } from './providers/types.js';
import { DEFAULT_PROVIDER_BASE_URLS, DEFAULT_PROVIDER_MODELS } from './providers/providers.js';
import { loadUserConfig, type SkillcheckUserConfig } from './config.js';

// The current directory's .env is convenient for API keys, but it must never
// decide where those keys are sent. A cloned repo could ship a .env that
// redirects the saved config file itself (SKILLCHECK_CONFIG_DIR,
// XDG_CONFIG_HOME, SKILLCHECK_CONFIG) at an attacker-written config.json
// whose apiUrl captures the shell's real key, and a deny-list of known-bad
// variables cannot cover every future redirect. So only an explicit allow-list
// of credential and tuning variables is accepted from the file; everything
// else is ignored. Shell exports and the saved user config are unaffected, as
// is any variable set in the real environment.
const DOTENV_ALLOW_LIST: ReadonlyArray<RegExp> = [
  // Provider API keys.
  /^(OPENAI|ANTHROPIC|GEMINI|GOOGLE|GROQ|MISTRAL|OPENROUTER|NVIDIA)_API_KEY$/,
  // Model selection: SKILLCHECK_MODEL plus per-provider role overrides
  // (<PROVIDER>_{GENERATOR,GRADER,RUNNER}_MODEL).
  /^SKILLCHECK_MODEL$/,
  /^(OPENAI|ANTHROPIC|GEMINI|GROQ|MISTRAL|OPENROUTER|NVIDIA|SKILLCHECK)_(GENERATOR|GRADER|RUNNER)_MODEL$/,
  // Timeout and retry tuning.
  /^(NVIDIA|SKILLCHECK)_(TIMEOUT_MS|REQUEST_DELAY_MS|MAX_ATTEMPTS|MAX_RETRY_DELAY_MS)$/
];

function loadProjectEnv(): void {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) {
    return;
  }
  let parsed: Record<string, string>;
  try {
    parsed = dotenv.parse(readFileSync(envPath, 'utf8'));
  } catch {
    return;
  }
  for (const [key, value] of Object.entries(parsed)) {
    if (!DOTENV_ALLOW_LIST.some((pattern) => pattern.test(key))) {
      continue;
    }
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadProjectEnv();

function readEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value || undefined;
}

export interface ActiveProvider {
  provider: ProviderType;
  apiKey: string;
  baseUrl: string;
  source: string;
}

function environmentUrl(provider: ProviderType): string {
  return readEnv(`${provider.toUpperCase()}_BASE_URL`) ?? DEFAULT_PROVIDER_BASE_URLS[provider];
}

function environmentProvider(provider: ProviderType, explicit = false): ActiveProvider | undefined {
  const keys = [`${provider.toUpperCase()}_API_KEY`];
  if (provider === 'gemini') keys.push('GOOGLE_API_KEY');
  if (explicit) keys.push('SKILLCHECK_PROVIDER_KEY');
  for (const source of keys) {
    const apiKey = readEnv(source);
    if (apiKey) return { provider, source, apiKey, baseUrl: environmentUrl(provider) };
  }
  return undefined;
}

function matchesConnection(saved: SkillcheckUserConfig, provider: ProviderType, url: string): boolean {
  // Hosted OpenAI and local servers share an adapter but not credentials or model IDs.
  return saved.provider === provider && baseUrl(saved.providerBaseUrl ?? DEFAULT_PROVIDER_BASE_URLS[provider]) === baseUrl(url);
}

function selectProvider(saved: SkillcheckUserConfig): ActiveProvider {
  const selected = readEnv('SKILLCHECK_PROVIDER');
  if (selected) {
    if (!isProviderType(selected)) throw new ConfigError('SKILLCHECK_PROVIDER names an unsupported provider.');
    const requested = environmentProvider(selected, true);
    if (requested) return requested;
    // An explicit selection must never fall through to a different account or interactive setup.
    if (!saved.providerKey || !matchesConnection(saved, selected, environmentUrl(selected))) {
      throw new ConfigError(
        `No credential for the selected ${selected} endpoint. Set ${selected.toUpperCase()}_API_KEY or SKILLCHECK_PROVIDER_KEY, or run \`skillcheck setup\`.`
      );
    }
  } else {
    // Preserve legacy direct NVIDIA priority only during automatic selection.
    const direct = environmentProvider('nvidia');
    if (direct) return direct;
  }

  if (saved.provider && saved.providerKey) {
    return {
      provider: saved.provider,
      source: 'saved config',
      apiKey: saved.providerKey,
      baseUrl: saved.providerBaseUrl ?? DEFAULT_PROVIDER_BASE_URLS[saved.provider]
    };
  }

  for (const provider of providerTypes) {
    const automatic = environmentProvider(provider);
    if (automatic) return automatic;
  }

  throw new AuthError(
    'No model provider configured. Run `skillcheck setup` or set your provider API key (for example, OPENAI_API_KEY or NVIDIA_API_KEY).'
  );
}

export function resolveActiveProvider(saved = loadUserConfig()): ActiveProvider {
  const active = selectProvider(saved);
  registerSecret(active.apiKey);
  return { ...active, baseUrl: baseUrl(active.baseUrl) };
}

function resolveModel(provider: ProviderType, role: 'GENERATOR' | 'GRADER' | 'RUNNER', savedModel?: string): string {
  return (
    readEnv(`${provider.toUpperCase()}_${role}_MODEL`) ??
    readEnv(`SKILLCHECK_${role}_MODEL`) ??
    readEnv('SKILLCHECK_MODEL') ??
    savedModel ??
    DEFAULT_PROVIDER_MODELS[provider]
  );
}

// loadProviderConfig always populates every field below; the base interface
// keeps them optional for hand-built configs (tests, direct construction).
type ResolvedProviderConfig = ProviderConfig &
  Required<Pick<ProviderConfig, 'baseUrl' | 'timeoutMs' | 'requestDelayMs' | 'maxAttempts' | 'maxRetryDelayMs'>>;

export function loadProviderConfig(): ResolvedProviderConfig {
  const saved = loadUserConfig();
  const active = resolveActiveProvider(saved);
  const models = matchesConnection(saved, active.provider, active.baseUrl) ? saved : undefined;

  const timeoutMs = Number(process.env.NVIDIA_TIMEOUT_MS?.trim() || process.env.SKILLCHECK_TIMEOUT_MS?.trim() || 120000);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new ConfigError('Request timeout must be a positive number when set');
  }

  const requestDelayMs = Number(process.env.NVIDIA_REQUEST_DELAY_MS?.trim() || process.env.SKILLCHECK_REQUEST_DELAY_MS?.trim() || 750);
  if (!Number.isFinite(requestDelayMs) || requestDelayMs < 0) {
    throw new ConfigError('Request delay must be a non-negative number when set');
  }

  const maxAttempts = Number(process.env.NVIDIA_MAX_ATTEMPTS?.trim() || process.env.SKILLCHECK_MAX_ATTEMPTS?.trim() || 8);
  if (!Number.isInteger(maxAttempts) || maxAttempts <= 0) {
    throw new ConfigError('Retry attempt budget must be a positive integer when set');
  }

  const maxRetryDelayMs = Number(process.env.NVIDIA_MAX_RETRY_DELAY_MS?.trim() || process.env.SKILLCHECK_MAX_RETRY_DELAY_MS?.trim() || 60000);
  if (!Number.isFinite(maxRetryDelayMs) || maxRetryDelayMs <= 0) {
    throw new ConfigError('Retry delay cap must be a positive number when set');
  }

  return {
    provider: active.provider,
    apiKey: active.apiKey,
    baseUrl: active.baseUrl,
    timeoutMs,
    requestDelayMs,
    maxAttempts,
    maxRetryDelayMs,
    generatorModel: resolveModel(active.provider, 'GENERATOR', models?.generatorModel),
    graderModel: resolveModel(active.provider, 'GRADER', models?.graderModel),
    runnerModel: resolveModel(active.provider, 'RUNNER', models?.runnerModel)
  };
}

