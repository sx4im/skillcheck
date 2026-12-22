import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { evalSkill } from '../src/eval.js';
import {
  findStagedSkillFiles,
  installGitHook,
  isPromptFilePath,
  preCommitScriptContent,
  runPreCommitCheck
} from '../src/hook.js';
import { evalResultFixture } from './eval-result-fixture.js';

vi.mock('../src/eval.js', () => ({ evalSkill: vi.fn() }));

const execFileAsync = promisify(execFile);
const mockedEvalSkill = vi.mocked(evalSkill);

describe('git pre-commit hook gating', () => {
  let tempDir: string;
  let gitDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(tmpdir(), 'skillcheck-hook-'));
    gitDir = path.join(tempDir, '.git');
    await mkdir(gitDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('identifies agent prompt files correctly', () => {
    expect(isPromptFilePath('CLAUDE.md')).toBe(true);
    expect(isPromptFilePath('.cursorrules')).toBe(true);
    expect(isPromptFilePath('.cursor/rules/api.mdc')).toBe(true);
    expect(isPromptFilePath('.claude/skills/review.md')).toBe(true);
    expect(isPromptFilePath('skills/tdd/SKILL.md')).toBe(true);
    expect(isPromptFilePath('package.json')).toBe(false);
    expect(isPromptFilePath('src/index.ts')).toBe(false);
    expect(isPromptFilePath('node_modules/pkg/SKILL.md')).toBe(false);
    expect(isPromptFilePath('results/tasks/123.json')).toBe(false);
  });

  it('generates pre-commit hook script with skip bypass check', () => {
    const script = preCommitScriptContent();
    expect(script).toContain('#!/bin/sh');
    expect(script).toContain('SKILLCHECK_SKIP_HOOK');
    expect(script).toContain('skillcheck hook run');
  });

  it('installs pre-commit hook into .git/hooks directory and makes it executable', async () => {
    const res = installGitHook(tempDir);
    expect(res.installed).toBe(true);
    expect(res.path).toContain('pre-commit');

    const content = await readFile(res.path, 'utf8');
    expect(content).toContain('skillcheck hook run');
  });

  it('is idempotent and does not duplicate hook script on re-installation', async () => {
    const first = installGitHook(tempDir);
    const firstContent = await readFile(first.path, 'utf8');

    const second = installGitHook(tempDir);
    expect(second.installed).toBe(true);
    const secondContent = await readFile(second.path, 'utf8');

    expect(secondContent).toBe(firstContent);
  });
});

describe('runPreCommitCheck', () => {
  let repoDir: string;

  beforeEach(async () => {
    vi.resetAllMocks();
    for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'SKILLCHECK_SKIP_HOOK']) {
      vi.stubEnv(name, undefined);
    }
    repoDir = await mkdtemp(path.join(tmpdir(), 'skillcheck-hook-eval-'));
    await execFileAsync('git', ['init'], { cwd: repoDir });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await rm(repoDir, { recursive: true, force: true });
  });

  async function stageSkillFile(relPath: string, stagedContent: string, workingContent?: string) {
    const fullPath = path.join(repoDir, relPath);
    await mkdir(path.dirname(fullPath), { recursive: true });
    await writeFile(fullPath, stagedContent, 'utf8');
    await execFileAsync('git', ['add', '--', relPath], { cwd: repoDir });
    if (workingContent !== undefined) {
      await writeFile(fullPath, workingContent, 'utf8');
    }
  }

  it('preserves Unicode, leading spaces and embedded spaces in staged paths', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const relPath = ' 雪 day/SKILL.md';
    await stageSkillFile(relPath, '# Skill');
    expect(await findStagedSkillFiles(repoDir)).toEqual([relPath]);
    mockedEvalSkill.mockResolvedValue(evalResultFixture());
    await expect(runPreCommitCheck({ cwd: repoDir })).resolves.toMatchObject({ passed: true });
    expect(mockedEvalSkill).toHaveBeenCalledTimes(1);
  });

  it('checks the destination of a staged rename into a prompt file', async () => {
    await stageSkillFile('notes.md', '# Skill');
    await execFileAsync('git', [
      '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'core.hooksPath=.git/unused',
      'commit', '--no-gpg-sign', '-qm', 'Initial fixture'
    ], { cwd: repoDir });
    await execFileAsync('git', ['mv', 'notes.md', 'AGENTS.md'], { cwd: repoDir });
    expect(await findStagedSkillFiles(repoDir)).toEqual(['AGENTS.md']);
  });

  it('rejects an unreadable index instead of treating it as an empty diff', async () => {
    await writeFile(path.join(repoDir, '.git', 'index'), 'corrupted test index');
    const result = await runPreCommitCheck({ cwd: repoDir });
    expect(result.passed).toBe(false);
    expect(result.message).toMatch(/Git index/i);
    expect(mockedEvalSkill).not.toHaveBeenCalled();
  });

  it('sanitizes failure output and removes the staged file when evaluation fails', async () => {
    await stageSkillFile('example\u202e/SKILL.md', '# Skill\nDo the thing.');
    mockedEvalSkill.mockRejectedValue(new Error('provider error\n\x1b[31msk-fixture-secret'));
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await runPreCommitCheck({ cwd: repoDir });
    expect(result.passed).toBe(false);
    expect(result.message).toContain('SKILL.md');
    expect(result.message).toMatch(/could not evaluate/i);
    const output = [result.message, ...log.mock.calls.flat(), ...error.mock.calls.flat()].join(' ');
    expect(output).not.toMatch(/\u202e|\n|fixture-secret/);
    expect(output).not.toContain('\x1b');
    expect(output).toContain('provider error');
    const [{ inputPath }] = mockedEvalSkill.mock.calls[0]!;
    await expect(stat(path.dirname(inputPath))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('evaluates the staged blob, not the working-tree file', async () => {
    const staged = '# Skill\nVersion A (staged).';
    const working = '# Skill\nVersion B (unstaged edits).';
    await stageSkillFile('SKILL.md', staged, working);

    const evaluatedContents: string[] = [];
    mockedEvalSkill.mockImplementation(async (opts) => {
      expect(path.basename(opts.inputPath)).toBe('SKILL.md');
      if (process.platform !== 'win32') {
        expect((await stat(opts.inputPath)).mode & 0o777).toBe(0o600);
        expect((await stat(path.dirname(opts.inputPath))).mode & 0o777).toBe(0o700);
      }
      evaluatedContents.push(await readFile(opts.inputPath, 'utf8'));
      return evalResultFixture();
    });

    vi.spyOn(console, 'log').mockImplementation(() => {});
    const result = await runPreCommitCheck({ cwd: repoDir });
    expect(result.passed).toBe(true);

    expect(evaluatedContents).toHaveLength(1);
    expect(evaluatedContents[0]).toBe(staged);
    const [{ inputPath }] = mockedEvalSkill.mock.calls[0]!;
    await expect(stat(path.dirname(inputPath))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('still rejects a HARMS verdict', async () => {
    await stageSkillFile('SKILL.md', '# Skill\nDo the thing.');
    mockedEvalSkill.mockResolvedValue(evalResultFixture({ result: { verdict: 'harms', effect_pp: -30 } }));

    vi.spyOn(console, 'log').mockImplementation(() => {});
    const result = await runPreCommitCheck({ cwd: repoDir });
    expect(result.passed).toBe(false);
    expect(result.message).toMatch(/HARMS/);
  });

  it('skips cleanly when no prompt files are staged', async () => {
    await writeFile(path.join(repoDir, 'notes.txt'), 'hello', 'utf8');
    await execFileAsync('git', ['add', 'notes.txt'], { cwd: repoDir });

    const result = await runPreCommitCheck({ cwd: repoDir });
    expect(result.passed).toBe(true);
    expect(mockedEvalSkill).not.toHaveBeenCalled();
  });
});
