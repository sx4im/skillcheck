import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll } from 'vitest';
import { providerTypes } from '../src/providers/types.js';

// Isolate saved connections and checkpoints, including on Windows. A test
// must never resume or clear a developer's interrupted evaluation.
const home = mkdtempSync(path.join(tmpdir(), 'skillcheck-test-home-'));
process.env.HOME = process.env.USERPROFILE = home;
delete process.env.XDG_CONFIG_HOME;
for (const name of Object.keys(process.env)) {
  if (name.startsWith('SKILLCHECK_')) delete process.env[name];
}
afterAll(() => rmSync(home, { recursive: true, force: true, maxRetries: 3 }));

// Empty values also prevent a checkout's .env from selecting a real adapter
// in tests that mock only the OpenAI-compatible client.
for (const provider of [...providerTypes, 'google']) {
  const prefix = provider.toUpperCase();
  process.env[`${prefix}_API_KEY`] = '';
  delete process.env[`${prefix}_BASE_URL`];
}
