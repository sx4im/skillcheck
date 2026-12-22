import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { evalSkill } from '../src/eval.js';
import { checkpointPath, loadCheckpoint, saveCheckpoint } from '../src/checkpoint.js';
import * as checkpoints from '../src/core/pipeline/checkpoint.js';
import { sha256 } from '../src/hash.js';
import { ShiftingGeneratorClient } from './helpers.js';

vi.mock('../src/providers/openai-compat.js', async () => {
  const { ShiftingGeneratorClient } = await import('./helpers.js');
  return { OpenAiCompatClient: ShiftingGeneratorClient };
});

// Regression test for resume with LLM-generated tasks: the checkpoint used to
// store only the task-suite hash, and --resume regenerated tasks via the LLM.
// A fresh generation never matches the stored hash, so resume silently
// restarted from zero (re-billing every trial). The checkpoint must store the
// tasks themselves and reuse them on --resume without calling the generator.
const ENV_KEYS = [
  'NVIDIA_API_KEY',
  'NVIDIA_BASE_URL',
  'OPENAI_API_KEY',
  'OPENAI_BASE_URL',
  'ANTHROPIC_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'GROQ_API_KEY',
  'MISTRAL_API_KEY',
  'OPENROUTER_API_KEY',
  'SKILLCHECK_PROVIDER',
  'SKILLCHECK_TOKEN',
  'SKILLCHECK_API_KEY',
  'SKILLCHECK_API_URL',
  'SKILLCHECK_CONFIG_DIR',
  'HOME',
  'USERPROFILE'
];

const SKILL_MD = '---\ndomain: writing clear commit messages\n---\n# Commit Skill\n\nAlways explain the why.\n';

describe('evalSkill --resume with generated tasks', () => {
  let workDir: string;
  let homeDir: string;
  let cwd: string;
  let saved: Record<string, string | undefined>;

  beforeEach(async () => {
    cwd = process.cwd();
    saved = {};
    for (const key of ENV_KEYS) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
    // Direct mode with a throwaway key - the mocked client never uses it, but
    // it satisfies resolveActiveProvider without consulting real config.
    process.env.NVIDIA_API_KEY = 'test-key-not-real';
    homeDir = await mkdtemp(path.join(tmpdir(), 'skillcheck-resume-home-'));
    // os.homedir() uses USERPROFILE on Windows. Other suites run the same
    // skill concurrently and would overwrite this test's checkpoint.
    process.env.HOME = homeDir;
    process.env.USERPROFILE = homeDir;
    process.env.SKILLCHECK_CONFIG_DIR = path.join(homeDir, '.config', 'skillcheck');
    workDir = await mkdtemp(path.join(tmpdir(), 'skillcheck-resume-'));
    process.chdir(workDir);
    await writeFile(path.join(workDir, 'SKILL.md'), SKILL_MD);
    ShiftingGeneratorClient.reset();
  });

  afterEach(async () => {
    process.chdir(cwd);
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    await rm(workDir, { recursive: true, force: true });
    await rm(homeDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('reuses stored tasks on --resume: generator not called again, completed trials not re-run', async () => {
    const options = {
      inputPath: path.join(workDir, 'SKILL.md'),
      tasks: 2,
      trials: 2,
      mode: 'forced' as const,
      useCache: false,
      saveArtifacts: false,
      concurrency: 1
    };

    // Interrupt mid-trials: 1 generate + 4 runner calls succeed, the 5th call
    // throws. 4 of the 8 trial jobs are checkpointed.
    ShiftingGeneratorClient.failAfterCalls = 5;
    await expect(evalSkill(options)).rejects.toThrow('simulated interruption');
    expect(ShiftingGeneratorClient.generateCalls).toBe(1);

    // Resume to completion. The generator must NOT run again (its output would
    // differ, which is exactly what broke resume), and the 4 completed trials
    // must be skipped: 4 remaining runners + 8 graders = 12 more calls.
    ShiftingGeneratorClient.failAfterCalls = Number.POSITIVE_INFINITY;
    const result = await evalSkill({ ...options, resume: true });

    expect(ShiftingGeneratorClient.generateCalls).toBe(1);
    expect(ShiftingGeneratorClient.otherCalls).toBe(5 + 12);
    expect(result.config.tasks).toBe(2);
    expect(result.tasks).toHaveLength(2);
    expect(result.reproducibility.transcript_hashes).toHaveLength(8);
    // The resumed run kept the FIRST generation's tasks, not a fresh set.
    expect(result.tasks[0].prompt).toContain('from generation 1');
  });

  it('does not reuse a checkpoint saved under a different difficulty level', async () => {
    const options = {
      inputPath: path.join(workDir, 'SKILL.md'),
      tasks: 2,
      trials: 2,
      mode: 'forced' as const,
      useCache: false,
      saveArtifacts: false,
      concurrency: 1
    };

    // Run with standard difficulty and interrupt mid-trials
    ShiftingGeneratorClient.failAfterCalls = 5;
    await expect(evalSkill({ ...options, difficulty: 'standard' })).rejects.toThrow('simulated interruption');
    expect(ShiftingGeneratorClient.generateCalls).toBe(1);

    // Re-run with difficulty: 'hard' and resume: true
    ShiftingGeneratorClient.failAfterCalls = Number.POSITIVE_INFINITY;
    const result = await evalSkill({ ...options, difficulty: 'hard', resume: true });

    // Must regenerate tasks for hard difficulty, NOT reuse standard tasks
    expect(ShiftingGeneratorClient.generateCalls).toBe(2);
    expect(result.tasks[0].prompt).toContain('from generation 2');
  });

  it.each(['base URL', 'provider', 'legacy checkpoint'])('discards incompatible trials for a fixed suite (%s)', async (change) => {
    process.env.NVIDIA_BASE_URL = 'http://localhost:1234/v1';
    const options = {
      inputPath: 'SKILL.md', taskSuite: 'suite.json', tasks: 1, trials: 1, mode: 'forced' as const,
      runner: 'same-model', grader: 'same-model', generator: 'same-model', concurrency: 1, onWarning: vi.fn()
    };
    await writeFile('suite.json', JSON.stringify([{ prompt: 'Manual', criterionType: 'deterministic', criterion: 'includes:PASS' }]));
    ShiftingGeneratorClient.failAfterCalls = 1;
    await expect(evalSkill(options)).rejects.toThrow('simulated interruption');
    const file = checkpointPath(sha256(SKILL_MD));
    const checkpoint = await loadCheckpoint(file);
    expect(checkpoint?.completedOutputs).toHaveLength(1);
    expect(JSON.stringify(checkpoint)).not.toMatch(/localhost|test-key-not-real/);

    if (change === 'legacy checkpoint') {
      const { endpointHash, ...legacy } = checkpoint!;
      expect(endpointHash).toBeTruthy();
      await saveCheckpoint(file, legacy);
    } else if (change === 'provider') {
      delete process.env.NVIDIA_API_KEY;
      process.env.SKILLCHECK_PROVIDER = 'openai';
      process.env.OPENAI_API_KEY = 'test-key-not-real';
      process.env.OPENAI_BASE_URL = process.env.NVIDIA_BASE_URL;
    } else {
      process.env.NVIDIA_BASE_URL = 'http://localhost:4321/v1';
    }
    ShiftingGeneratorClient.reset();
    await evalSkill({ ...options, resume: true });
    expect(ShiftingGeneratorClient.otherCalls).toBe(2);
    expect(options.onWarning).toHaveBeenCalledWith(expect.stringMatching(/endpoint.*starting fresh/i));
  });

  it('isolates the corpus cache by endpoint while allowing key rotation and equivalent URLs', async () => {
    const options = {
      inputPath: 'SKILL.md', tasks: 1, trials: 1, mode: 'forced' as const, useCache: true,
      concurrency: 1, saveArtifacts: false, onWarning: vi.fn()
    };
    process.env.NVIDIA_BASE_URL = 'http://localhost:1234/v1';
    await evalSkill(options);
    process.env.NVIDIA_BASE_URL += '/';
    process.env.NVIDIA_API_KEY = 'rotated-test-key';
    await evalSkill(options);
    expect(ShiftingGeneratorClient.generateCalls).toBe(1);
    expect(ShiftingGeneratorClient.otherCalls).toBe(4);

    process.env.NVIDIA_BASE_URL = 'http://localhost:4321/v1';
    await evalSkill(options);
    expect(ShiftingGeneratorClient.generateCalls).toBe(2);
    expect(ShiftingGeneratorClient.otherCalls).toBe(8);
  });

  it.each([{ domain: 'another topic' }, { tasks: 3 }])('starts fresh after generation inputs change to %j', async (change) => {
    const options = { inputPath: 'SKILL.md', tasks: 2, trials: 2, mode: 'forced' as const, saveArtifacts: false, concurrency: 1 };
    ShiftingGeneratorClient.failAfterCalls = 3;
    await expect(evalSkill(options)).rejects.toThrow('simulated interruption');
    ShiftingGeneratorClient.failAfterCalls = Infinity;
    const result = await evalSkill({ ...options, ...change, resume: true });
    expect(result.tasks[0].prompt).toContain('from generation 2');
    expect(result.tasks).toHaveLength(change.tasks ?? 2);
  });

  it('never reuses a hand-written suite for a generated run', async () => {
    const options = { inputPath: 'SKILL.md', tasks: 2, trials: 2, mode: 'forced' as const, saveArtifacts: false, concurrency: 1 };
    await writeFile('suite.json', JSON.stringify([{ prompt: 'Manual', criterion: 'Test' }]));
    ShiftingGeneratorClient.failAfterCalls = 2;
    await expect(evalSkill({ ...options, taskSuite: 'suite.json' })).rejects.toThrow('simulated interruption');
    ShiftingGeneratorClient.failAfterCalls = Infinity;
    const result = await evalSkill({ ...options, resume: true });
    expect(result.tasks[0].prompt).toContain('from generation 1');
  });

  it('combines simultaneous completions without writing a redundant final snapshot', async () => {
    const saves = vi.spyOn(checkpoints, 'saveCheckpoint');
    await evalSkill({
      inputPath: 'SKILL.md', tasks: 3, trials: 2, concurrency: 4, mode: 'forced', saveArtifacts: false, onWarning: vi.fn()
    });
    const sizes = saves.mock.calls.map(([, data]) => data.completedOutputs.length);
    expect(sizes.length).toBeLessThan(12);
    expect(sizes.at(-1)).toBe(12);
    expect(sizes).toEqual([...new Set(sizes)].sort((a, b) => a - b));
  });

  it('warns once about an unwritable checkpoint and continues the check', async () => {
    vi.spyOn(checkpoints, 'saveCheckpoint').mockRejectedValue(new Error('write failed'));
    const onWarning = vi.fn();
    const result = await evalSkill({
      inputPath: 'SKILL.md', tasks: 5, trials: 1, concurrency: 1, mode: 'forced', saveArtifacts: false, onWarning
    });
    expect(result.reproducibility.transcript_hashes).toHaveLength(10);
    expect(onWarning).toHaveBeenCalledOnce();
    expect(onWarning).toHaveBeenCalledWith(expect.stringMatching(/checkpoint.*--resume/));
  });

  it('retains every completed trial in canonical order after concurrent work is interrupted', async () => {
    ShiftingGeneratorClient.failAfterCalls = 7;
    await expect(evalSkill({
      inputPath: 'SKILL.md', tasks: 3, trials: 2, concurrency: 4, mode: 'forced', saveArtifacts: false
    })).rejects.toThrow('simulated interruption');
    const checkpoint = await loadCheckpoint(checkpointPath(sha256(SKILL_MD)));
    expect(checkpoint?.completedOutputs.map(({ taskId, trial, arm }) => [taskId, trial, arm])).toEqual([
      ['t001', 1, 'with_skill'], ['t001', 1, 'no_skill'],
      ['t001', 2, 'with_skill'], ['t001', 2, 'no_skill'],
      ['t002', 1, 'with_skill'], ['t002', 1, 'no_skill']
    ]);
  });
});
