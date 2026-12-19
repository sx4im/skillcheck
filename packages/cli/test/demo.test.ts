import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { main } from '../src/cli.js';
import { demoResult } from '../src/demo.js';

describe('simulated demo', () => {
  it('uses the same observations for task details and overall pass rates', () => {
    const { config, tasks, result, skill } = demoResult();
    expect(skill.commit_hash).toBe('simulated');
    expect(config.tasks).toBe(tasks.length);
    expect(config.tasks * config.trials * 2).toBe(40);
    const average = (rates: number[]) => rates.reduce((sum, rate) => sum + rate) / rates.length;
    expect(result.with_skill_pass).toBeCloseTo(average(tasks.map(task => task.with_skill_pass_rate)));
    expect(result.no_skill_pass).toBeCloseTo(average(tasks.map(task => task.no_skill_pass_rate)));
    expect(result).toMatchObject({ verdict: 'helps', effect_pp: 25, ci_pp: [5, 45] });
  });

  it('writes exactly the JSON sent to stdout, with no progress or banners', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'skillcheck-demo-'));
    const output = path.join(dir, 'demo.json');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await main(['node', 'skillcheck', 'demo', '--json', '--output', output]);
      expect(log).toHaveBeenCalledOnce();
      expect(JSON.parse(await readFile(output, 'utf8'))).toEqual(JSON.parse(log.mock.calls[0]![0]));
    } finally {
      log.mockRestore();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
