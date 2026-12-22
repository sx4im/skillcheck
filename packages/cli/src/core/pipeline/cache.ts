import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { hashJson } from './hash.js';

const CACHE_DIR = '.cache/skillcheck';

export class JsonCache {
  constructor(
    private readonly rootDir = CACHE_DIR,
    private readonly enabled = true
  ) {}

  static forEndpoint(endpointHash: string): JsonCache {
    return new JsonCache(path.join(CACHE_DIR, endpointHash));
  }

  /**
   * A cache that never reads or writes: every `getOrSet` calls its factory.
   * Used by `verify`, which must independently re-query the model rather than
   * replay the original run's cached outputs (otherwise verification is a
   * tautology on the machine that produced the result).
   */
  static disabled(): JsonCache {
    return new JsonCache(undefined, false);
  }

  async getOrSet<T>(namespace: string, keyParts: unknown, factory: () => Promise<T>): Promise<T> {
    if (!this.enabled) {
      return factory();
    }

    const key = hashJson(keyParts);
    const dir = path.join(this.rootDir, namespace);
    const file = path.join(dir, `${key}.json`);

    try {
      return JSON.parse(await readFile(file, 'utf8')) as T;
    } catch (error) {
      // A missing entry is a normal miss. A corrupted entry (e.g. a partial
      // write from an interrupted run) must also be a miss — recompute and
      // overwrite it instead of poisoning every future run with a crash.
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT' && !(error instanceof SyntaxError)) {
        throw error;
      }
    }

    const value = await factory();
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(file, JSON.stringify(value, null, 2), { mode: 0o600 });
    return value;
  }
}
