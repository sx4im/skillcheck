import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll } from 'vitest';
import { providerTypes } from '../src/providers/types.js';

// Isolate saved connections and checkpoints, including on Windows. A test
// must never resume or clear a developer's interrupted evaluation.
const home = mkdtempSync(path.join(tmpdir(), 'skillcheck-test-home-'));
process.env.HOME = process.env.USERPROFILE = home;
process.env.TMPDIR = process.env.TEMP = process.env.TMP = home;
delete process.env.XDG_CONFIG_HOME;
for (const name of Object.keys(process.env)) {
  if (name.startsWith('SKILLCHECK_')) delete process.env[name];
}
afterAll(() => rmSync(home, { recursive: true, force: true, maxRetries: 3 }));

// Empty values also keep the checkout's .env from changing an adapter, model
// or retry delay. The dotenv tests unset the specific fields they exercise.
for (const provider of [...providerTypes, 'google', 'skillcheck']) {
  const prefix = provider.toUpperCase();
  for (const field of ['API_KEY', 'GENERATOR_MODEL', 'RUNNER_MODEL', 'GRADER_MODEL']) {
    process.env[`${prefix}_${field}`] = '';
  }
  delete process.env[`${prefix}_BASE_URL`];
}
process.env.SKILLCHECK_MODEL = '';
for (const field of ['TIMEOUT_MS', 'REQUEST_DELAY_MS', 'MAX_ATTEMPTS', 'MAX_RETRY_DELAY_MS']) {
  process.env[`NVIDIA_${field}`] = process.env[`SKILLCHECK_${field}`] = '';
}
