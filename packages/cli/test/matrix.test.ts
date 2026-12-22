import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from '../src/cli.js';
import * as providers from '../src/providers/providers.js';
import { formatMatrix } from '../src/ui/matrix.js';
import * as prompts from '../src/ui/prompts.js';
import { visibleWidth } from '../src/ui/theme.js';
import { ShiftingGeneratorClient } from './helpers.js';

vi.mock('../src/providers/openai-compat.js', async () => {
  const { ShiftingGeneratorClient } = await import('./helpers.js');
  return { OpenAiCompatClient: ShiftingGeneratorClient };
});

describe('matrix comparisons', () => {
  let dir: string;
  let argv: string[];

  beforeEach(async () => {
    vi.stubEnv('NVIDIA_API_KEY', 'test-key');
    ShiftingGeneratorClient.reset();
    dir = await mkdtemp(path.join(tmpdir(), 'skillcheck-matrix-'));
    const skill = path.join(dir, 'SKILL.md');
    await writeFile(skill, '# Writing\nUse short sentences.');
    argv = ['node', 'skillcheck', 'matrix', skill, '--json', '--trials', '1'];
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  it('uses a single task generation and fresh trials per runner', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await main([...argv, '--models', 'first,second', '--tasks', '2']);
    expect(ShiftingGeneratorClient.generateCalls).toBe(1);
    expect(ShiftingGeneratorClient.otherCalls).toBe(16);
    expect(JSON.parse(log.mock.calls[0]![0])).toMatchObject({
      matrix: [{ model: 'first', effectPp: 100 }, { model: 'second', effectPp: 100 }],
      tasks: 2, trials: 1, low_sample: true
    });
  });

  it('offers live models interactively and excludes the first choice from the second menu', async () => {
    const input = process.stdin.isTTY;
    const output = process.stdout.isTTY;
    const catalog = vi.spyOn(providers, 'fetchProviderModels').mockResolvedValue([{ id: 'one' }, { id: 'two' }]);
    const choose = vi.spyOn(prompts, 'selectMenuOption').mockResolvedValueOnce('two').mockResolvedValueOnce('one');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      Object.assign(process.stdin, { isTTY: true });
      Object.assign(process.stdout, { isTTY: true });
      await main([...argv.filter(arg => arg !== '--json'), '--tasks', '1']);
      expect(catalog).toHaveBeenCalledOnce();
      expect(choose.mock.calls.map(([, , items]) => items.map(item => item.value))).toEqual([['one', 'two'], ['one']]);
      expect(log.mock.calls[0]![0]).toMatch(/two[\s\S]*one/);
      expect(ShiftingGeneratorClient.generateCalls).toBe(1);
    } finally {
      Object.assign(process.stdin, { isTTY: input });
      Object.assign(process.stdout, { isTTY: output });
    }
  });

  it('loads every custom row, flags repeated prompts and never calls the generator', async () => {
    const file = path.join(dir, 'suite.json');
    await writeFile(file, JSON.stringify(Array.from({ length: 5 }, () => ({ prompt: 'HURT', criterion: 'test' }))));
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await main([...argv, '--models=one,two', '--task-suite', file]);
    expect(ShiftingGeneratorClient.generateCalls).toBe(0);
    expect(JSON.parse(log.mock.calls[0]![0])).toMatchObject({
      matrix: [{ effectPp: -100 }, { effectPp: -100 }], tasks: 5, low_sample: true
    });
  });

  it.each([[], ['--models', ','], ['--models', 'one,one']])('rejects a missing or invalid runner list before billing (%j)', async (...args) => {
    await expect(main([...argv, ...args])).rejects.toThrow(/--models/);
    expect(ShiftingGeneratorClient.generateCalls).toBe(0);
  });

  it.each([32, 80, 110])('fits a %i-column terminal', (columns) => {
    const previous = process.stdout.columns;
    process.stdout.columns = columns;
    try {
      const view = formatMatrix([{ model: '模型'.repeat(20), verdict: 'helps', score: 100, effectPp: 100, ciPp: [100, 100] }], 2, 2, true);
      expect(view.split('\n').every((line) => visibleWidth(line) < columns)).toBe(true);
      expect(view).toContain('+100.0 pp');
      expect(view).toContain('100.0 to 100.0');
    } finally {
      process.stdout.columns = previous;
    }
  });
});
