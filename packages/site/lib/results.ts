import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { listJsonFiles, resultId, resultKey } from '../../cli/src/core/results';
import { distinctPromptTasks, LOW_SAMPLE_TASK_THRESHOLD } from '../../cli/src/core/pipeline/sample';
import type { EvalResult } from '../../cli/src/core/pipeline/eval';
import type { RotReport, RotSkillReport } from '../../cli/src/rot';

// Retain the old per-arm names for archived results.
type PublishedTask = Partial<EvalResult['tasks'][number]> & {
  prompt: string;
  arm_a_pass_rate?: number;
  arm_b_pass_rate?: number;
};

interface PublishedRun extends Pick<EvalResult, 'skill' | 'config' | 'result' | 'low_sample' | 'run_date' | 'reproducibility'> {
  tasks: PublishedTask[];
  simulated?: boolean;
}

export interface LeaderboardResult extends PublishedRun {
  id: string;
  filePath: string;
  rot?: RotSkillReport;
  simulated: boolean;
  low_sample: boolean;
}

export interface LeaderboardRow {
  id: string;
  filename: string;
  name: string;
  domain: string;
  source: string;
  model: string;
  date: string;
  verdict: EvalResult['result']['verdict'];
  effect: number;
  interval: [number, number];
  tokens: number;
  value: number;
  smallSample: boolean;
  simulated: boolean;
  rot: string;
}

// Keep prompts, explanations and transcripts out of the client-side table.
export function leaderboardRow({ id, filePath, skill, config, result, run_date, rot, low_sample, simulated }: LeaderboardResult): LeaderboardRow {
  return {
    id, filename: path.basename(filePath), name: skill.name, domain: skill.domain, source: skill.source,
    model: config.runner_model, date: run_date,
    verdict: result.verdict, effect: result.effect_pp, interval: result.ci_pp, tokens: result.token_overhead,
    value: result.value_per_1k_tokens, smallSample: low_sample, simulated,
    rot: rot?.status ?? 'untracked'
  };
}

function repoRoot(): string {
  const cwd = path.resolve(/* turbopackIgnore: true */ process.cwd());
  return cwd.endsWith(path.join('packages', 'site')) ? path.resolve(cwd, '..', '..') : cwd;
}

function configuredPath(root: string, value: string): string {
  return path.isAbsolute(value) ? value : path.join(root, value);
}

function defaultResultsDir(root: string): string {
  const latestLaunchPointer = path.join(root, 'results/launch/latest-qwen-next-dir.txt');
  if (existsSync(latestLaunchPointer)) {
    const latestLaunchDir = readFileSync(latestLaunchPointer, 'utf8').trim();
    if (latestLaunchDir) {
      return configuredPath(root, latestLaunchDir);
    }
  }
  return path.join(root, 'results');
}

function resultsDir(root: string): string {
  return process.env.SKILLCHECK_RESULTS_DIR ? configuredPath(root, process.env.SKILLCHECK_RESULTS_DIR) : defaultResultsDir(root);
}

function rotReportPath(root: string): string {
  return configuredPath(root, process.env.SKILLCHECK_ROT_REPORT ?? 'results/rot/report.json');
}

function isLeaderboardResult(value: unknown): value is PublishedRun {
  const candidate = value as Partial<PublishedRun>;
  const suite = candidate?.reproducibility?.task_suite_path;
  return typeof candidate?.skill?.name === 'string' && typeof candidate.config?.runner_model === 'string'
    && typeof candidate.skill.source === 'string' && typeof candidate.skill.commit_hash === 'string'
    && typeof candidate.skill.domain === 'string' && typeof candidate.run_date === 'string'
    && Array.isArray(candidate.result?.ci_pp) && candidate.result.ci_pp.length === 2
    && candidate.result.ci_pp.every(Number.isFinite) && Number.isFinite(candidate.result.effect_pp)
    && Number.isFinite(candidate.result.with_skill_pass) && Number.isFinite(candidate.result.no_skill_pass)
    && Number.isFinite(candidate.result.token_overhead) && Number.isFinite(candidate.result.value_per_1k_tokens)
    && ['helps', 'harms', 'placebo'].includes(candidate.result.verdict)
    && Array.isArray(candidate.tasks) && candidate.tasks.length > 0 && candidate.tasks.every(task =>
      typeof task?.id === 'string' && typeof task.prompt === 'string' && typeof task.criterion === 'string'
      && Number.isFinite(task.with_skill_pass_rate ?? task.arm_a_pass_rate)
      && Number.isFinite(task.no_skill_pass_rate ?? task.arm_b_pass_rate))
    && (suite === undefined || typeof suite === 'string')
    && Array.isArray(candidate.reproducibility?.transcript_hashes)
    && candidate.reproducibility.transcript_hashes.every(hash => typeof hash === 'string');
}

function isRotReport(value: unknown): value is RotReport {
  return Array.isArray((value as RotReport)?.skills);
}

async function loadRotByKey(root: string): Promise<Map<string, RotSkillReport>> {
  try {
    const parsed = JSON.parse(await readFile(rotReportPath(root), 'utf8')) as unknown;
    if (!isRotReport(parsed)) {
      return new Map();
    }
    return new Map(parsed.skills.map((skill) => [skill.key, skill]));
  } catch {
    return new Map();
  }
}

async function readResults(): Promise<LeaderboardResult[]> {
  const root = repoRoot();
  const files = await listJsonFiles(resultsDir(root));
  const rotByKey = await loadRotByKey(root);
  const results: LeaderboardResult[] = [];
  const idCounts = new Map<string, number>();

  for (const file of files) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await readFile(file, 'utf8')) as unknown;
    } catch {
      continue;
    }
    if (!isLeaderboardResult(parsed)) {
      continue;
    }
    const relative = path.relative(root, file);
    const simulated = parsed.skill.commit_hash === 'simulated' || parsed.simulated === true;
    results.push({
      ...parsed,
      id: resultId(parsed.skill.name, relative, idCounts),
      filePath: relative,
      simulated,
      low_sample: parsed.result.low_sample === true || parsed.low_sample === true
        || distinctPromptTasks(parsed.tasks).length < LOW_SAMPLE_TASK_THRESHOLD,
      rot: simulated ? undefined : rotByKey.get(resultKey(parsed))
    });
  }

  return results.sort((a, b) => b.result.effect_pp - a.result.effect_pp || a.skill.name.localeCompare(b.skill.name));
}

// Every detail page in a static export shares the same inputs. Read them once
// per build worker, while keeping local development responsive to new files.
let buildResults: Promise<LeaderboardResult[]> | undefined;

export function loadResults(): Promise<LeaderboardResult[]> {
  if (process.env.NODE_ENV !== 'production') return readResults();
  return buildResults ??= readResults();
}

export async function loadResult(id: string): Promise<LeaderboardResult | undefined> {
  return (await loadResults()).find((result) => result.id === id);
}
