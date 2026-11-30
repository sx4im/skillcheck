import { watch } from 'node:fs';
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import * as evaluation from '../src/eval.js';
import * as ui from '../src/ui.js';
import { createDebouncedWatcher, calculateTokenDelta, runWatch } from '../src/watch.js';

vi.mock('node:fs', async (importOriginal) => ({
  ...await importOriginal<typeof import('node:fs')>(),
  watch: vi.fn()
}));

class TestWatcher extends EventEmitter {
  close = vi.fn();
  ref() { return this; }
  unref() { return this; }
}

describe('watch mode hot-reloading', () => {
  it('calculates token delta between previous and current text', () => {
    const prev = 'short instruction';
    const curr = 'short instruction with several more detailed rules and constraints';

    const delta = calculateTokenDelta(prev, curr);
    expect(delta.difference).toBeGreaterThan(0);
    expect(delta.sign).toBe('+');
  });

  it('debounces rapid file system events into single execution', async () => {
    let executions = 0;
    const trigger = createDebouncedWatcher(() => {
      executions += 1;
    }, 50);

    trigger();
    trigger();
    trigger();

    expect(executions).toBe(0);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(executions).toBe(1);
  });

  it('starts watching before the first evaluation and settles its progress on failure', async () => {
    const fsWatch = vi.mocked(watch);
    fsWatch.mockReturnValue(new TestWatcher());
    const evaluate = vi.spyOn(evaluation, 'evalSkill').mockRejectedValue(new Error('Provider unavailable'));
    const progress = { update: vi.fn(), finish: vi.fn(), fail: vi.fn() };
    const start = vi.spyOn(ui, 'startProgress').mockReturnValue(progress);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const stdin = process.stdin.isTTY;
    const interruptHandlers = new Set(process.listeners('SIGINT'));
    Object.assign(process.stdin, { isTTY: false });
    try {
      await runWatch({ inputPath: './skills/skillcheck/SKILL.md' });

      expect(fsWatch.mock.invocationCallOrder[0]).toBeLessThan(evaluate.mock.invocationCallOrder[0]!);
      expect(progress.finish).not.toHaveBeenCalled();
      expect(progress.fail).toHaveBeenCalledOnce();
      expect(error).toHaveBeenCalledWith(expect.stringContaining('Provider unavailable'));
    } finally {
      Object.assign(process.stdin, { isTTY: stdin });
      for (const handler of process.listeners('SIGINT')) {
        if (!interruptHandlers.has(handler)) process.removeListener('SIGINT', handler);
      }
      fsWatch.mockReset();
      evaluate.mockRestore();
      start.mockRestore();
      log.mockRestore();
      error.mockRestore();
    }
  });
});
