import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { listJsonFiles, resultId, resultKey } from './core/results.js';
import { runCorpus } from './corpus.js';
import { slugify, writeJson } from './hash.js';

type Verdict = 'helps' | 'placebo' | 'harms';
type RotStatus = 'new' | 'stable' | 'rot';

interface StoredResult {
  skill: {
    name: string;
    source: string;
    format: string;
    commit_hash: string;
    domain: string;
  };
  config: {
    runner_model: string;
    runner_version?: string;
    difficulty?: string;
  };
  result: {
    effect_pp: number;
    ci_pp: [number, number];
    verdict: Verdict;
  };
  run_date: string;
}

export interface RotHistoryEntry {
  result_id: string;
  file_path: string;
  runner_model: string;
  runner_version: string;
  run_date: string;
  effect_pp: number;
  ci_pp: [number, number];
  verdict: Verdict;
}

export interface RotSkillReport {
  key: string;
  skill: StoredResult['skill'];
  status: RotStatus;
  latest: RotHistoryEntry;
  changed_from?: RotHistoryEntry;
  history: RotHistoryEntry[];
}

export interface RotReport {
  generated_at: string;
  results_dir: string;
  model?: string;
  summary: {
    skills: number;
    new: number;
    stable: number;
    rot: number;
  };
  skills: RotSkillReport[];
}

export interface RotOptions {
  resultsDir: string;
  output?: string;
  model?: string;
  corpus?: string;
  tasks: number;
  trials: number;
}

function isVerdict(value: unknown): value is Verdict {
  return value === 'helps' || value === 'placebo' || value === 'harms';
}

function asStoredResult(value: unknown): StoredResult | undefined {
  const candidate = value as Partial<StoredResult> & { simulated?: unknown };
  if (
    !candidate?.skill?.name ||
    candidate.simulated === true ||
    candidate.skill.commit_hash === 'simulated' ||
    !candidate.skill.source ||
    !candidate.skill.format ||
    !candidate.skill.commit_hash ||
    !candidate.skill.domain ||
    !candidate.config?.runner_model ||
    !candidate.result?.ci_pp ||
    !isVerdict(candidate.result.verdict) ||
    typeof candidate.result.effect_pp !== 'number' ||
    !candidate.run_date
  ) {
    return undefined;
  }
  return candidate as StoredResult;
}

async function readStoredResults(resultsDir: string): Promise<Array<{ file: string; result: StoredResult }>> {
  const files = await listJsonFiles(resultsDir);
  const results: Array<{ file: string; result: StoredResult }> = [];

  for (const file of files) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await readFile(file, 'utf8')) as unknown;
    } catch {
      continue;
    }
    const result = asStoredResult(parsed);
    if (result) {
      results.push({ file, result });
    }
  }

  return results;
}

// Reports store only the UTC day. On ties, put the original result before
// timestamped rot reruns, regardless of how the corpus filename sorts.
function rerunTime(file: string): string {
  return file.match(/(?:^|[\\/])rot-runs[\\/](\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)-/)?.[1] ?? '';
}

function compareHistory(a: RotHistoryEntry, b: RotHistoryEntry): number {
  return Date.parse(a.run_date) - Date.parse(b.run_date)
    || rerunTime(a.file_path).localeCompare(rerunTime(b.file_path))
    || a.file_path.localeCompare(b.file_path);
}

function historyEntry(relative: string, result: StoredResult, idCounts: Map<string, number>): RotHistoryEntry {
  return {
    result_id: resultId(result.skill.name, relative, idCounts),
    file_path: relative,
    runner_model: result.config.runner_model,
    runner_version: result.config.runner_version ?? result.config.runner_model,
    run_date: result.run_date,
    effect_pp: result.result.effect_pp,
    ci_pp: result.result.ci_pp,
    verdict: result.result.verdict
  };
}

function summarizeSkill(key: string, skill: StoredResult['skill'], history: RotHistoryEntry[]): RotSkillReport {
  const sorted = [...history].sort(compareHistory);
  const latest = sorted.at(-1);
  if (!latest) {
    throw new Error(`No history for ${key}`);
  }
  const changedFrom = [...sorted.slice(0, -1)].reverse().find((entry) => entry.verdict === 'helps');
  const status: RotStatus = sorted.length === 1 ? 'new' : changedFrom && latest.verdict !== 'helps' ? 'rot' : 'stable';

  return {
    key,
    skill,
    status,
    latest,
    ...(status === 'rot' ? { changed_from: changedFrom } : {}),
    history: sorted
  };
}

export async function buildRotReport(resultsDir: string, model?: string): Promise<RotReport> {
  const absoluteResultsDir = path.resolve(resultsDir);
  const storedResults = await readStoredResults(absoluteResultsDir);
  const grouped = new Map<string, { skill: StoredResult['skill']; history: RotHistoryEntry[] }>();
  const idCounts = new Map<string, number>();

  for (const { file, result } of storedResults) {
    const key = resultKey(result);
    const current = grouped.get(key) ?? { skill: result.skill, history: [] };
    current.history.push(historyEntry(path.relative(absoluteResultsDir, file), result, idCounts));
    grouped.set(key, current);
  }

  const skills = [...grouped.entries()]
    .map(([key, group]) => summarizeSkill(key, group.skill, group.history))
    .sort((a, b) => a.skill.name.localeCompare(b.skill.name));

  return {
    generated_at: new Date().toISOString(),
    results_dir: resultsDir,
    ...(model ? { model } : {}),
    summary: {
      skills: skills.length,
      new: skills.filter((skill) => skill.status === 'new').length,
      stable: skills.filter((skill) => skill.status === 'stable').length,
      rot: skills.filter((skill) => skill.status === 'rot').length
    },
    skills
  };
}

async function rerunCorpus(options: RotOptions): Promise<void> {
  if (!options.corpus) {
    return;
  }

  const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${slugify(options.model ?? 'env-runner')}`;
  await runCorpus({
    corpus: options.corpus,
    outputDir: path.join(options.resultsDir, 'rot-runs', runId),
    tasks: options.tasks,
    trials: options.trials,
    concurrency: 2,
    // A model alias may change underneath us. Replaying previous answers
    // would hide the very regression this run is intended to detect.
    useCache: false,
    runner: options.model
  });
}

export async function runRot(options: RotOptions): Promise<RotReport> {
  await rerunCorpus(options);
  const report = await buildRotReport(options.resultsDir, options.model);
  if (options.output) {
    await writeJson(options.output, report);
  }
  return report;
}
