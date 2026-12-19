import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from '../src/cli.js';

vi.mock('../src/providers/openai-compat.js', async () => {
  const { FakeOpenAiCompatClient } = await import('./helpers.js');
  return { OpenAiCompatClient: FakeOpenAiCompatClient };
});

interface Captured {
  stdout: string;
  stderr: string;
}

async function runMain(argv: string[]): Promise<Captured> {
  const out: string[] = [];
  const err: string[] = [];
  const logSpy = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => {
    out.push(a.map(String).join(' '));
  });
  const errSpy = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => {
    err.push(a.map(String).join(' '));
  });
  const writeSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  try {
    await main(argv);
  } finally {
    logSpy.mockRestore();
    errSpy.mockRestore();
    writeSpy.mockRestore();
  }
  return { stdout: out.join('\n'), stderr: err.join('\n') };
}

const ENV_KEYS = [
  'NVIDIA_API_KEY',
  'OPENAI_API_KEY',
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
  'USERPROFILE',
  'SKILLCHECK_NO_UPDATE_CHECK'
];

describe('main() end-to-end (mocked model)', () => {
  let saved: Record<string, string | undefined>;
  let cwd: string;
  let workDir: string;

  beforeEach(async () => {
    saved = {};
    for (const key of ENV_KEYS) saved[key] = process.env[key];
    // Direct mode with a throwaway key — the mocked client never uses it, but it
    // satisfies resolveEndpoint() so no real network config is consulted.
    process.env.NVIDIA_API_KEY = 'test-key';
    process.env.SKILLCHECK_NO_UPDATE_CHECK = '1';
    delete process.env.SKILLCHECK_TOKEN;
    delete process.env.SKILLCHECK_API_KEY;
    delete process.env.SKILLCHECK_API_URL;
    cwd = process.cwd();
    workDir = await mkdtemp(path.join(tmpdir(), 'skillcheck-e2e-'));
    process.env.HOME = workDir;
    process.env.USERPROFILE = workDir;
    process.env.SKILLCHECK_CONFIG_DIR = path.join(workDir, '.config', 'skillcheck');
    process.chdir(workDir);
    await writeFile(
      path.join(workDir, 'SKILL.md'),
      '---\ndomain: writing clear commit messages\n---\n# Commit Skill\n\nAlways explain the why.\n'
    );
  });

  afterEach(async () => {
    process.chdir(cwd);
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    vi.restoreAllMocks();
    await rm(workDir, { recursive: true, force: true });
  });

  it('runs `eval` end-to-end and reports a HELPS verdict as JSON', async () => {
    const { stdout } = await runMain(['node', 'skillcheck', 'eval', 'SKILL.md', '--tasks', '2', '--trials', '1']);
    const result = JSON.parse(stdout);
    expect(result.result.verdict).toBe('helps');
    expect(result.result.with_skill_pass).toBe(1);
    expect(result.result.no_skill_pass).toBe(0);
    expect(result.result.effect_pp).toBe(100);
    expect(result.result.token_overhead).toBe(80); // 100 (with) - 20 (without)
    expect(result.config.tasks).toBe(2);
    expect(result.skill.domain).toMatch(/commit messages/);
  });

  it('runs `check --json` end-to-end through the friendly command', async () => {
    const { stdout } = await runMain(['node', 'skillcheck', 'check', 'SKILL.md', '--tasks', '2', '--trials', '1', '--json']);
    const result = JSON.parse(stdout);
    expect(result.result.verdict).toBe('helps');
  });

  it.each(['check', 'eval'])('runs `%s` with inline values and verifies its saved result', async (command) => {
    const { stdout } = await runMain([
      'node', 'skillcheck', command, '--tasks=2', 'SKILL.md', '--trials=1',
      '--output=result=inline.json', ...(command === 'check' ? ['--json'] : ['--mode=forced'])
    ]);
    const result = JSON.parse(stdout);
    expect(result.config.tasks).toBe(2);
    expect(result.config.trials).toBe(1);
    expect(result.result.verdict).toBe('helps');

    const { stdout: verification } = await runMain([
      'node', 'skillcheck', 'verify', '--sample=2', 'result=inline.json'
    ]);
    expect(JSON.parse(verification).passed).toBe(true);
  });

  it('renders the human result card for `check` on a non-TTY', async () => {
    const { stdout } = await runMain(['node', 'skillcheck', 'check', 'SKILL.md', '--tasks', '2', '--trials', '1']);
    expect(stdout).toContain('SKILLCHECK RESULT');
    expect(stdout).toContain('HELPS');
    expect(stdout).toContain('Satisfaction');
  });

  it('attaches a per-task breakdown with example outputs under `--explain --json`', async () => {
    const { stdout } = await runMain(['node', 'skillcheck', 'check', 'SKILL.md', '--tasks', '2', '--trials', '1', '--explain', '--json']);
    const result = JSON.parse(stdout);
    expect(result.explain.tasks).toHaveLength(2);
    const task = result.explain.tasks[0];
    expect(task.with_skill_pass_rate).toBe(1);
    expect(task.no_skill_pass_rate).toBe(0);
    expect(task.delta_pp).toBe(100);
    expect(task.label).toBe('helped');
    expect(task.example_with.output).toContain('the task is handled');
    expect(task.example_with.pass).toBe(true);
    expect(task.example_without.pass).toBe(false);
  });

  it('prints the per-task breakdown below the card for human output', async () => {
    const { stdout } = await runMain(['node', 'skillcheck', 'check', 'SKILL.md', '--tasks', '2', '--trials', '1', '--explain']);
    expect(stdout).toContain('Per-task breakdown');
    expect(stdout).toContain('helped');
    expect(stdout).toContain('with skill');
  });

  it('omits the breakdown when --explain is not set', async () => {
    const { stdout } = await runMain(['node', 'skillcheck', 'check', 'SKILL.md', '--tasks', '2', '--trials', '1', '--json']);
    expect(JSON.parse(stdout).explain).toBeUndefined();
  });

  it('saves a verifiable result with `--output`, then `verify` reproduces it', async () => {
    await runMain(['node', 'skillcheck', 'eval', 'SKILL.md', '--tasks', '2', '--trials', '1', '--output', 'result.json']);
    const saved = JSON.parse(await readFile(path.join(workDir, 'result.json'), 'utf8'));
    expect(saved.reproducibility.task_suite_path).toBeTruthy();
    expect(saved.result.verdict).toBe('helps');

    const { stdout } = await runMain(['node', 'skillcheck', 'verify', 'result.json', '--sample', '2']);
    const verified = JSON.parse(stdout);
    expect(verified.passed).toBe(true);
    expect(verified.verify_verdict).toBe('helps');
  });

  it('verifies only the published task prefix and rejects changed inputs before remeasurement', async () => {
    const tasks = [{ prompt: 'HELP', criterion: 'correct' }, { prompt: 'SAME', criterion: 'correct' }];
    await writeFile('suite.json', JSON.stringify(tasks));
    await runMain(['node', 'skillcheck', 'check', 'SKILL.md', '--task-suite', 'suite.json', '--tasks', '1', '--json', '--output', 'run.json']);
    const verify = () => runMain(['node', 'skillcheck', 'verify', 'run.json']);
    expect(JSON.parse((await verify()).stdout).sample).toBe(1);
    await writeFile('suite.json', JSON.stringify(tasks.reverse()));
    await expect(verify()).rejects.toThrow(/task suite has changed/);
    await writeFile('SKILL.md', '# Different instructions');
    await expect(verify()).rejects.toThrow(/skill has changed/);
  });

  it('reports when the verification result file was removed', async () => {
    await expect(runMain(['node', 'skillcheck', 'verify', 'missing.json']))
      .rejects.toThrow(/Cannot read the result file/);
  });

  it('reports a missing task suite referenced by an otherwise valid result', async () => {
    await writeFile('result.json', JSON.stringify({
      skill: { source: 'SKILL.md' },
      reproducibility: { task_suite_path: 'missing-suite.json' },
      config: { trials: 1 },
      result: { ci_pp: [-10, 10] }
    }));
    await expect(runMain(['node', 'skillcheck', 'verify', 'result.json']))
      .rejects.toThrow(/Cannot read the referenced skill or task suite/);
  });

  it('prints the version for `version` / `--version`', async () => {
    const { stdout } = await runMain(['node', 'skillcheck', 'version']);
    expect(stdout).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('rejects an unknown command with a helpful message', async () => {
    await expect(runMain(['node', 'skillcheck', 'frobnicate'])).rejects.toThrow(/Unknown command/i);
  });

  it('reports a missing-file path error rather than "unknown command"', async () => {
    await expect(runMain(['node', 'skillcheck', './nope.md'])).rejects.toThrow(/Path not found/i);
  });

  it('refuses to run without a key on a non-interactive terminal', async () => {
    delete process.env.NVIDIA_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GROQ_API_KEY;
    delete process.env.MISTRAL_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.SKILLCHECK_TOKEN;
    delete process.env.SKILLCHECK_API_KEY;
    await expect(
      runMain(['node', 'skillcheck', 'check', 'SKILL.md', '--tasks', '2', '--trials', '1'])
    ).rejects.toThrow(/No model provider configured/i);
  });
});
