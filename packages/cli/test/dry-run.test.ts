import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { main, parseCheckOptions } from '../src/cli.js';
import * as env from '../src/env.js';
import { previewCheck } from '../src/eval.js';

const skill = 'dashboard/guides/test-skill-md/SKILL.md';
const example = 'dashboard/guides/test-skill-md/tasks.json';

afterEach(() => vi.restoreAllMocks());

describe('check --dry-run', () => {
  it('estimates the default generated suite without touching provider configuration', async () => {
    const provider = vi.spyOn(env, 'resolveActiveProvider').mockImplementation(() => {
      throw new Error('Preview must work before setup');
    });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await main(['node', 'skillcheck', 'check', skill, '--dry-run', '--json']);
    expect(provider).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(1);
    expect(JSON.parse(log.mock.calls[0]![0])).toEqual({
      dry_run: true, tasks: 3, trials: 3,
      estimated_calls: { generator: 1, runner: 18, grader: 18, total: 37 }
    });
  });

  it('counts the full deterministic example and supports the path shorthand', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await main(['node', 'skillcheck', skill, '--task-suite', example, '--dry-run']);
    const output = log.mock.calls.flat().join(' ');
    expect(output).toContain('5 tasks');
    expect(output).toContain('30 model calls');
    expect(output).toContain('0 grader');
    expect(output).toContain('No requests sent');
  });

  it('uses the same subset, mixed criteria and validation as a real check', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'skillcheck-preview-'));
    try {
      const file = path.join(dir, 'tasks.json');
      const rubric = { prompt: 'A', criterion: 'Useful answer' };
      const exact = { prompt: 'B', criterionType: 'deterministic', criterion: 'includes: yes' };
      await writeFile(file, JSON.stringify([rubric, exact, rubric]));
      const options = parseCheckOptions(['node', 'sc', 'check', skill, '--task-suite', file, '--tasks=2', '--trials=1', '--dry-run']);
      const warning = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect(await previewCheck(options.evalOptions)).toMatchObject({
        tasks: 2, trials: 1, estimated_calls: { generator: 0, runner: 4, grader: 2, total: 6 }
      });
      expect(warning).toHaveBeenCalledWith(expect.stringContaining('first 2'));
      await writeFile(file, '[]');
      await expect(previewCheck(options.evalOptions)).rejects.toThrow(/empty/);
      await expect(previewCheck({ ...options.evalOptions, maxBytes: 1 })).rejects.toThrow(/byte/i);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it.each([
    ['--resume'], ['--markdown'], ['--inspect'], ['--clipboard'], ['--output=file.json'],
    ['--explain'], ['--fail-on=placebo'], ['--fail-on', 'harms']
  ])('rejects %s instead of implying a live result', (...args) => {
    expect(() => parseCheckOptions(['node', 'sc', 'check', skill, '--dry-run', ...args])).toThrow(/Cannot combine --dry-run/);
  });
});
