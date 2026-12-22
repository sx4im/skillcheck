import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseCorpusManifest, slugify, runCorpus, type CorpusRunOptions } from '../src/corpus.js';
import { runRot } from '../src/rot.js';
import { FakeOpenAiCompatClient } from './helpers.js';

vi.mock('../src/providers/openai-compat.js', async () => {
  const { FakeOpenAiCompatClient } = await import('./helpers.js');
  return { OpenAiCompatClient: FakeOpenAiCompatClient };
});

describe('corpus helpers', () => {
  it('slugifies arbitrary labels', () => {
    expect(slugify('Hello, World! 2.0')).toBe('hello-world-2-0');
    expect(slugify('  --leading and trailing--  ')).toBe('leading-and-trailing');
  });

  it('parses a JSON manifest', () => {
    const manifest = parseCorpusManifest(JSON.stringify({ name: 'c', skills: [{ id: 'a', path: 'A.md' }] }));
    expect(manifest.name).toBe('c');
    expect(manifest.skills).toEqual([{ id: 'a', path: 'A.md' }]);
  });

  it('rejects a manifest missing a name or skill path', () => {
    expect(() => parseCorpusManifest(JSON.stringify({ skills: [] }))).toThrow(/name and skills/);
    expect(() => parseCorpusManifest(JSON.stringify({ name: 'c', skills: [{ id: 'a' }] }))).toThrow(/id and path/);
  });

  it.each([
    ['name: repo\nskills: [', /valid JSON or YAML/],
    ['name: repo\nskills: []\nunknown: no', /unknown field/],
    ['name: repo\nrepo: true\nskills: []', /non-empty strings/],
    ['name: repo\nskills: [{id: a, path: a.md, commit: true}]', /optional fields/],
    ['name: repo\nskills: [{id: a, path: ../elsewhere.md}]', /traversal/],
    ['name: repo\nskills: [{id: a, path: /elsewhere.md}]', /traversal/]
  ])('checks the manifest before reading sources (%s)', (manifest, error) => {
    expect(() => parseCorpusManifest(manifest)).toThrow(error);
  });

  it('requires named records and caps corpus size', () => {
    const skills = Array.from({ length: 501 }, (_, i) => ({ id: 'skill-' + i, path: 'SKILL.md' }));
    expect(() => parseCorpusManifest(JSON.stringify({ name: 'large', skills }))).toThrow(/limited to 500/);
  });
});

describe('runCorpus (local manifest, mocked model)', () => {
  const options = { corpus: 'corpus.yaml', outputDir: 'out', tasks: 1, trials: 1, concurrency: 1 };
  const output = path.join('out', 'test-corpus-demo.json');
  let cwd: string;
  let dir: string;

  beforeEach(async () => {
    vi.stubEnv('NVIDIA_API_KEY', 'test-key');
    vi.stubEnv('NVIDIA_BASE_URL', 'http://localhost:1234/v1');
    cwd = process.cwd();
    dir = await mkdtemp(path.join(tmpdir(), 'skillcheck-corpus-'));
    vi.stubEnv('HOME', dir);
    vi.stubEnv('USERPROFILE', dir);
    vi.stubEnv('SKILLCHECK_CONFIG_DIR', path.join(dir, '.config', 'skillcheck'));
    process.chdir(dir);
    await mkdir(path.join(dir, 'skilldir'), { recursive: true });
    await writeFile(path.join(dir, 'skilldir', 'SKILL.md'), '# Demo\n\ndomain: example tasks\n');
    await writeFile(path.join(dir, 'corpus.yaml'), 'name: test-corpus\nskills:\n  - id: demo\n    path: skilldir/SKILL.md\n');
  });

  afterEach(async () => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  it('evaluates every skill and writes a summary plus per-skill results', async () => {
    const report = await runCorpus(options);

    expect(report.skills).toHaveLength(1);
    const entry = report.skills[0]!;
    expect(entry.id).toBe('demo');
    expect(entry.source).toBe('test-corpus');

    const summary = JSON.parse(await readFile(path.join(dir, 'out', 'summary.json'), 'utf8'));
    expect(summary.skills).toHaveLength(1);

    const result = JSON.parse(await readFile(path.join(dir, entry.output_path), 'utf8'));
    expect(result.result.verdict).toBe('helps');
    expect(JSON.stringify(result)).not.toMatch(/localhost|test-key/);

    // A warm re-run reuses the existing result instead of re-evaluating.
    const requests = vi.spyOn(FakeOpenAiCompatClient.prototype, 'complete');
    await rm(path.join(dir, '.cache'), { recursive: true, force: true });
    const second = await runCorpus(options);
    expect(second.skills[0]!.output_path).toBe(entry.output_path);
    expect(requests).not.toHaveBeenCalled();
  });

  it('runs a live rot check with fresh answers even if the corpus request cache is warm', async () => {
    await runCorpus(options);
    const requests = vi.spyOn(FakeOpenAiCompatClient.prototype, 'complete');
    const report = await runRot({ resultsDir: 'out', corpus: 'corpus.yaml', tasks: 1, trials: 1 });
    expect(report.skills[0]!.history).toHaveLength(2);
    expect(report.skills[0]!.latest.file_path.startsWith('rot-runs' + path.sep)).toBe(true);
    expect(requests).toHaveBeenCalledTimes(5); // One generator, two runners and two blind grades.
  });

  it('rejects colliding output names before the first call', async () => {
    await writeFile(options.corpus, JSON.stringify({ name: 'test', skills: [
      { id: 'One Two', path: 'skilldir/SKILL.md' },
      { id: 'one-two', path: 'skilldir/SKILL.md' }
    ] }));
    const requests = vi.spyOn(FakeOpenAiCompatClient.prototype, 'complete');
    await expect(runCorpus(options)).rejects.toThrow(/same.*test-one-two\.json/);
    expect(requests).not.toHaveBeenCalled();
  });

  it.each(['skill', 'endpoint', 'runner', 'tasks', 'trials', 'edited result'])('preserves conflicting results after a change to %s', async change => {
    await runCorpus(options);
    const next: CorpusRunOptions = { ...options };
    if (change === 'skill') await writeFile('skilldir/SKILL.md', '# Other instructions');
    if (change === 'endpoint') vi.stubEnv('NVIDIA_BASE_URL', 'http://localhost:4321/v1');
    if (change === 'runner') next.runner = 'another-runner';
    if (change === 'tasks') next.tasks++;
    if (change === 'trials') next.trials++;
    if (change === 'edited result') {
      const saved = JSON.parse(await readFile(output, 'utf8'));
      saved.result.verdict = 'harms';
      await writeFile(output, JSON.stringify(saved));
    }
    const before = await readFile(output, 'utf8');
    const requests = vi.spyOn(FakeOpenAiCompatClient.prototype, 'complete');
    await expect(runCorpus(next)).rejects.toThrow(/test-corpus-demo\.json.*--results/);
    expect(await readFile(output, 'utf8')).toBe(before);
    expect(requests).not.toHaveBeenCalled();
  });

  it.each(['{', '{}', 'null'])('checks existing files before starting any new work (%s)', async text => {
    await mkdir('out');
    await writeFile(output, text);
    await writeFile(options.corpus, JSON.stringify({ name: 'test-corpus', skills: [
      { id: 'fresh', path: 'skilldir/SKILL.md' },
      { id: 'demo', path: 'skilldir/SKILL.md' }
    ] }));
    const requests = vi.spyOn(FakeOpenAiCompatClient.prototype, 'complete');
    await expect(runCorpus(options)).rejects.toThrow(/test-corpus-demo\.json.*--results/);
    expect(await readFile(output, 'utf8')).toBe(text);
    expect(requests).not.toHaveBeenCalled();
  });

  it.each([
    ['file:///workspace/project', 'main', /unsafe git repository/],
    ['https://example.test/repo.git', '--unknown', /unsafe git commit/]
  ])('rejects invalid remote source metadata before spawning Git', async (repo, commit, error) => {
    await writeFile('corpus.yaml', JSON.stringify({ name: 'remote', repo, commit, skills: [{ id: 'demo', path: 'SKILL.md' }] }));
    await expect(runCorpus({ corpus: 'corpus.yaml', outputDir: 'out', tasks: 1, trials: 1, concurrency: 1 })).rejects.toThrow(error);
  });
});
