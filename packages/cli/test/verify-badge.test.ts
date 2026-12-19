import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from '../src/cli.js';
import * as measurement from '../src/core/pipeline/measure.js';
import { demoResult } from '../src/demo.js';
import { evalSkill, type EvalResult } from '../src/eval.js';
import * as providers from '../src/providers/providers.js';
import { scorePairedObservations } from '../src/score.js';
import { verifyResult } from '../src/verify.js';
import { FakeOpenAiCompatClient, testProviderConfig } from './helpers.js';

describe('verify --badge', () => {
  const resultPath = 'my report (1).json';
  const directory = 'my report (1).verified';
  const argv = ['node', 'skillcheck', 'verify', resultPath, '--badge'];
  const previous = process.cwd();
  const client = new FakeOpenAiCompatClient(testProviderConfig);
  let saved: EvalResult;
  let work: string;
  let exitCode: typeof process.exitCode;

  beforeEach(async () => {
    exitCode = process.exitCode;
    work = await mkdtemp(path.join(tmpdir(), 'skillcheck-badge-'));
    process.chdir(work);
    vi.stubEnv('SKILLCHECK_NO_UPDATE_CHECK', '1');
    vi.stubEnv('SKILLCHECK_PROVIDER', 'nvidia');
    vi.stubEnv('NVIDIA_API_KEY', 'test-key');
    vi.stubEnv('NVIDIA_RUNNER_MODEL', 'test-runner');
    vi.stubEnv('NVIDIA_GRADER_MODEL', 'test-grader');
    vi.spyOn(providers, 'createLlmClient').mockReturnValue(client);
    await writeFile('SKILL.md', '# Improve commit messages\nUse the imperative voice.');
    const suite = Array.from({ length: 7 }, (_, i) => ({ prompt: 'Private prompt ' + i, criterion: 'Private rule' }));
    await writeFile('suite.json', JSON.stringify(suite));
    saved = await evalSkill({
      inputPath: 'SKILL.md', taskSuite: 'suite.json', tasksExplicit: true, tasks: 5,
      trials: 2, mode: 'forced', explain: true, output: resultPath
    });
    vi.spyOn(client, 'complete');
  });

  afterEach(async () => {
    process.chdir(previous);
    process.exitCode = exitCode;
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await rm(work, { recursive: true, force: true });
  });

  it('reruns every selected trial and links the packaged SVG to a limited public summary', async () => {
    const print = vi.spyOn(console, 'log').mockImplementation(() => {});
    await main(argv);
    const { passed, sample, badge } = JSON.parse(print.mock.calls[0]![0]);
    expect(passed).toBe(true);
    expect(sample).toBe(5);
    // Five tasks x two trials x two arms, plus one blind grading call per answer.
    expect(client.complete).toHaveBeenCalledTimes(40);
    const dir = './my%20report%20%281%29.verified';
    expect(badge.markdown).toBe(`[![SkillCheck Verified](${dir}/badge.svg)](${dir}/README.md)`);
    const svg = await readFile(badge.image, 'utf8');
    expect(svg).toContain('SkillCheck Verified');
    expect(svg).toBe(await readFile(path.join(previous, 'dashboard/assets/verified.svg'), 'utf8'));
    const summary = await readFile(badge.summary, 'utf8');
    expect(summary).toContain(saved.skill.commit_hash);
    expect(summary).toContain('test-runner');
    expect(summary).toContain('test-grader');
    expect(summary).toContain('| Verification | +100 pp');
    expect(summary).not.toContain(work);
    expect(summary).not.toMatch(/Private prompt|Private rule|SKILL_PASS_MARKER|test-key/);
    await expect(main(argv)).rejects.toThrow(/already exists/);
    expect(client.complete).toHaveBeenCalledTimes(40);
  });

  it('refuses sampled badges and offline simulations before billing', async () => {
    await expect(main([...argv, '--sample=1'])).rejects.toThrow(/Remove --sample/);
    await writeFile(resultPath, JSON.stringify(demoResult()));
    await expect(main(argv)).rejects.toThrow(/Simulated/);
    expect(client.complete).not.toHaveBeenCalled();
  });

  it.each([
    ['missing version', (data: EvalResult) => { data.skill.commit_hash = ''; }, /complete check/],
    ['contradictory scores', (data: EvalResult) => { data.result.with_skill_pass = 0.8; }, /pass rates/],
    ['unreported tasks', (data: EvalResult) => { data.config.tasks++; }, /complete check/],
    ['small sample', (data: EvalResult) => { data.low_sample = true; }, /distinct task/],
    ['repeated prompt', (data: EvalResult) => { data.tasks[1]!.prompt = data.tasks[0]!.prompt; }, /distinct task/],
    ['nonpositive interval', (data: EvalResult) => { data.result.ci_pp[0] = 0; }, /positive 95%/],
    ['inconclusive verdict', (data: EvalResult) => { data.result.verdict = 'placebo'; }, /HELPS/],
    ['different runner', (data: EvalResult) => { data.config.runner_model = 'other'; }, /runner and grader/],
    ['different grader', (data: EvalResult) => { data.config.grader_model = 'other'; }, /runner and grader/]
  ] as const)('rejects %s without provider calls', async (_, change, error) => {
    change(saved);
    await writeFile(resultPath, JSON.stringify(saved));
    await expect(verifyResult({ resultPath, badge: true })).rejects.toThrow(error);
    expect(client.complete).not.toHaveBeenCalled();
    expect(existsSync(directory)).toBe(false);
  });

  it('withholds the badge if a positive rerun falls outside the saved interval', async () => {
    const lower = scorePairedObservations(Array.from({ length: 10 }, (_, i) =>
      ({ withSkillPass: i !== 0, noSkillPass: false })));
    vi.spyOn(measurement, 'measureSuite').mockResolvedValue(lower);
    const report = await verifyResult({ resultPath, badge: true });
    expect(report).toMatchObject({ verify_effect_pp: 90, verify_verdict: 'helps', passed: false });
    expect(report.badge).toBeUndefined();
    expect(existsSync(directory)).toBe(false);
  });

  it('does not issue a badge when the effect is in range but the new interval includes zero', async () => {
    saved.result.ci_pp = [10, 100];
    await writeFile(resultPath, JSON.stringify(saved));
    const inconclusive = scorePairedObservations(Array.from({ length: 10 }, (_, i) =>
      ({ withSkillPass: i === 0, noSkillPass: false })));
    vi.spyOn(measurement, 'measureSuite').mockResolvedValue(inconclusive);
    const print = vi.spyOn(console, 'log').mockImplementation(() => {});
    const message = vi.spyOn(console, 'error').mockImplementation(() => {});
    await main(argv);
    expect(process.exitCode).toBe(3);
    const report = JSON.parse(print.mock.calls[0]![0]);
    expect(report).toMatchObject({ verify_effect_pp: 10, verify_verdict: 'placebo', passed: false });
    expect(report.badge).toBeUndefined();
    expect(message).toHaveBeenCalledWith(expect.stringContaining('No badge issued'));
    expect(existsSync(directory)).toBe(false);
  });
});
