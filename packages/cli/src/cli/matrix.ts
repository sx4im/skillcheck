import { JsonCache } from '../core/pipeline/cache.js';
import { generateTasks } from '../core/pipeline/generate.js';
import { measureSuite } from '../core/pipeline/measure.js';
import { distinctPromptTasks, LOW_SAMPLE_TASK_THRESHOLD } from '../core/pipeline/sample.js';
import { satisfactionFromEffect, type ScoreSummary } from '../core/pipeline/score.js';
import { loadTaskSuite } from '../core/pipeline/suite.js';
import { singleLine, stringifySafe } from '../core/security/output.js';
import { findWorkspaceRoot } from '../discovery.js';
import { loadProviderConfig } from '../env.js';
import { ValidationError } from '../errors.js';
import { normalizeSkill } from '../normalize.js';
import { createLlmClient, fetchProviderModels } from '../providers/providers.js';
import type { ProviderConfig } from '../providers/types.js';
import { selectMenuOption } from '../ui/prompts.js';
import { formatMatrix } from '../ui/matrix.js';
import { MAX_CONCURRENCY, MAX_TASKS, MAX_TRIALS, assertKnownOptions, findInputArgument, readNumberOption, readOption } from './args.js';

export interface MatrixEntry {
  model: string;
  verdict: ScoreSummary['verdict'];
  score: number;
  effectPp: number;
  ciPp: [number, number];
}

export interface MatrixOptions {
  inputPath: string;
  models?: string[];
  json: boolean;
  taskSuite?: string;
  tasks: number;
  tasksExplicit: boolean;
  trials: number;
  concurrency: number;
}

export function parseMatrixOptions(argv: string[]): MatrixOptions {
  const { path: inputPath, index } = findInputArgument(argv, 3);
  if (!inputPath) throw new ValidationError('Usage: skillcheck matrix <path> --models model1,model2 [--task-suite FILE]');
  assertKnownOptions(argv, 3, ['--models', '--tasks', '--trials', '--concurrency', '--task-suite'], ['--json'], index);
  const models = readOption(argv, '--models')?.split(',').map((id) => id.trim());
  if (models && (models.some((id) => !id) || new Set(models).size !== models.length)) {
    throw new ValidationError('--models requires comma-separated, distinct model IDs.');
  }
  const json = argv.includes('--json');
  if (!models && (json || !process.stdin.isTTY || !process.stdout.isTTY)) {
    throw new ValidationError('Specify the models to compare with --models model1,model2.');
  }
  return {
    inputPath, models, json,
    taskSuite: readOption(argv, '--task-suite'),
    tasks: readNumberOption(argv, '--tasks', 3, MAX_TASKS),
    tasksExplicit: readOption(argv, '--tasks') !== undefined,
    trials: readNumberOption(argv, '--trials', 3, MAX_TRIALS),
    concurrency: readNumberOption(argv, '--concurrency', 4, MAX_CONCURRENCY)
  };
}

async function chooseRunners(config: ProviderConfig): Promise<string[]> {
  const models = await fetchProviderModels(config.provider, config.apiKey, config.baseUrl);
  if (models.length < 2) throw new ValidationError('The provider needs at least two available models to compare.');
  const choose = (title: string, exclude?: string) => selectMenuOption(
    title, 'Both runners use the same tasks and grader.',
    models.filter(({ id }) => id !== exclude).map(({ id }, i) => ({ key: String(i + 1), name: id, value: id })),
    { searchable: true }
  );
  const first = await choose('Choose the first runner');
  return [first, await choose('Choose the second runner', first)];
}

export async function runMatrix(options: MatrixOptions): Promise<void> {
  const config = loadProviderConfig();
  const client = createLlmClient(config);
  const skill = await normalizeSkill(options.inputPath, { workspaceRoot: findWorkspaceRoot() });
  const models = options.models ?? await chooseRunners(config);
  // Freeze both the instructions and prompts before changing the runner.
  const tasks = options.taskSuite
    ? await loadTaskSuite(options.taskSuite, { ...options, onWarning: console.error })
    : await generateTasks({ domain: skill.domain, count: options.tasks }, config, client, JsonCache.disabled());
  const matrix: MatrixEntry[] = [];
  for (const model of models) {
    if (!options.json) console.error(`[${matrix.length + 1}/${models.length}] Checking ${singleLine(model)}`);
    const score = await measureSuite(skill, tasks, options.trials, { ...config, runnerModel: model }, client, options.concurrency);
    matrix.push({
      model, verdict: score.verdict, effectPp: score.effectPp, ciPp: score.ciPp,
      score: satisfactionFromEffect(score.meanEffectPp)
    });
  }
  const lowSample = distinctPromptTasks(tasks).length < LOW_SAMPLE_TASK_THRESHOLD;
  if (options.json) {
    console.log(stringifySafe({ matrix, tasks: tasks.length, trials: options.trials, low_sample: lowSample }));
  } else {
    console.log(formatMatrix(matrix, tasks.length, options.trials, lowSample));
  }
}
