import { vi } from 'vitest';

// Adapter tests stub the web Fetch API. Keep their request/response fixtures
// independent of the installed Undici version. Transport tests use a real server.
vi.mock('undici', async (original) => ({
  ...await original<typeof import('undici')>(),
  fetch: (url: string, options: RequestInit) => globalThis.fetch(url, options)
}));
