import type { LlmClient, ProviderType } from '../../providers/types.js';
import { JsonCache } from './cache.js';
import { generateTasks } from './generate.js';
import { loadTaskSuite } from './suite.js';
import { hashJson, writeJson } from './hash.js';
import { gradeOutputs } from './grade.js';
import { runTrials, trialJobs } from './run.js';
import { distinctPromptTasks, LOW_SAMPLE_TASK_THRESHOLD } from './sample.js';
import { scorePairedObservations, pairedObservations, satisfactionFromEffect, type ScoreSummary } from './score.js';
import { checkpointPath, clearCheckpoint, loadCheckpoint, saveCheckpoint } from './checkpoint.js';
import type { GeneratedTask, GradedOutput, NormalizedSkill, ProgressReporter, SkillFormat, TaskBreakdown, TaskDifficulty, TrialOutput } from '../types.js';

export { parseTaskSuite, selectSuiteTasks } from './suite.js';
export { LOW_SAMPLE_TASK_THRESHOLD };

export interface EvalOptions {
  inputPath: string;
  domain?: string;
  output?: string;
  tasks: number;
  trials: number;
  mode: 'forced';
  runner?: string;
  grader?: string;
  generator?: string;
  taskSuite?: string;
  sourceLabel?: string;
  saveArtifacts?: boolean;
  explain?: boolean;
  onProgress?: ProgressReporter;
  useCache?: boolean;
  concurrency?: number;
  resume?: boolean;
  maxBytes?: number;
  workspaceRoot?: string;
  allowExternalSymlinks?: boolean;
  onWarning?: (message: string) => void;
  /** True when --tasks was passed explicitly (vs. the command default). */
  tasksExplicit?: boolean;
  /** Task-generation difficulty; the generator prompt defaults to 'standard'. */
  difficulty?: TaskDifficulty;
}

// Pass rate of one arm's graded outputs. Shared by the per-task breakdown and
// the explain view so both compute it identically (empty arm = 0, never NaN).
function armPassRate(items: GradedOutput[]): number {
  return items.length ? items.filter((item) => item.pass).length / items.length : 0;
}

function taskBreakdowns(tasks: GeneratedTask[], graded: GradedOutput[]): TaskBreakdown[] {
  return tasks.map((task) => {
    const taskGrades = graded.filter((item) => item.taskId === task.id);
    return {
      id: task.id,
      prompt: task.prompt,
      criterion_type: task.criterionType,
      criterion: task.criterion,
      with_skill_pass_rate: armPassRate(taskGrades.filter((item) => item.arm === 'with_skill')),
      no_skill_pass_rate: armPassRate(taskGrades.filter((item) => item.arm === 'no_skill'))
    };
  });
}

function mean(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
}

interface ExplainExample {
  output: string;
  pass: boolean;
}

export interface ExplainTask {
  id: string;
  prompt: string;
  criterion: string;
  with_skill_pass_rate: number;
  no_skill_pass_rate: number;
  delta_pp: number;
  label: 'helped' | 'hurt' | 'no change';
  example_with: ExplainExample | null;
  example_without: ExplainExample | null;
}

// Collapse whitespace and cap a raw model output to a readable snippet.
function snippet(text: string, max = 240): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  return collapsed.length > max ? `${collapsed.slice(0, max - 1)}…` : collapsed;
}

function buildExplain(tasks: GeneratedTask[], graded: GradedOutput[]): { tasks: ExplainTask[] } {
  const example = (list: GradedOutput[], preferPass?: boolean): ExplainExample | null => {
    const pick = (preferPass === undefined ? undefined : list.find((item) => item.pass === preferPass)) ?? list[0];
    return pick ? { output: snippet(pick.output), pass: pick.pass } : null;
  };

  return {
    tasks: tasks.map((task) => {
      const taskGrades = graded.filter((item) => item.taskId === task.id);
      const withSkill = taskGrades.filter((item) => item.arm === 'with_skill');
      const noSkill = taskGrades.filter((item) => item.arm === 'no_skill');
      const withRate = armPassRate(withSkill);
      const noRate = armPassRate(noSkill);
      const delta = Number(((withRate - noRate) * 100).toFixed(1));
      return {
        id: task.id,
        prompt: task.prompt,
        criterion: task.criterion,
        with_skill_pass_rate: Number(withRate.toFixed(4)),
        no_skill_pass_rate: Number(noRate.toFixed(4)),
        delta_pp: delta,
        label: delta > 0 ? 'helped' : delta < 0 ? 'hurt' : 'no change',
        // Surface a contrasting pair in either direction when available.
        example_with: example(withSkill, delta === 0 ? undefined : delta > 0),
        example_without: example(noSkill, delta === 0 ? undefined : delta < 0)
      };
    })
  };
}

// The published result JSON shape. Typed so every consumer (matrix, the card,
// verify, the leaderboard) reads the same contract instead of re-guessing it.
export interface EvalResult {
  skill: {
    name: string;
    source: string;
    format: SkillFormat;
    commit_hash: string;
    domain: string;
    tool_dependent: boolean;
  };
  config: {
    runner_model: string;
    grader_model: string;
    generator_model: string;
    trials: number;
    // Actual task count — the generator may deliver fewer than requested.
    tasks: number;
    temperature: number;
    mode: 'forced';
    difficulty?: TaskDifficulty;
  };
  result: {
    effect_pp: number;
    mean_effect_pp: number;
    satisfaction: number;
    ci_pp: [number, number];
    verdict: 'helps' | 'placebo' | 'harms';
    with_skill_pass: number;
    no_skill_pass: number;
    token_overhead: number;
    value_per_1k_tokens: number;
    low_sample?: boolean;
  };
  low_sample?: boolean;
  tasks: TaskBreakdown[];
  explain?: { tasks: ExplainTask[] };
  reproducibility: {
    task_suite_path?: string;
    transcript_hashes: string[];
  };
  history: Array<{
    runner_model: string;
    run_date: string;
    effect_pp: number;
    verdict: 'helps' | 'placebo' | 'harms';
  }>;
  run_date: string;
}

export function summarizeScore(score: ScoreSummary, tokenOverhead: number, lowSample: boolean): EvalResult['result'] {
  return {
    effect_pp: score.effectPp,
    mean_effect_pp: score.meanEffectPp,
    satisfaction: satisfactionFromEffect(score.meanEffectPp),
    ci_pp: score.ciPp,
    verdict: score.verdict,
    with_skill_pass: score.withSkillPass,
    no_skill_pass: score.noSkillPass,
    token_overhead: tokenOverhead,
    value_per_1k_tokens: tokenOverhead === 0 ? 0 : Number((score.effectPp / (tokenOverhead / 1000)).toFixed(2)),
    low_sample: lowSample
  };
}

export interface PipelineModels {
  // The Claude Code benchmark supplies a custom client without a provider URL.
  provider?: ProviderType;
  baseUrl?: string;
  generatorModel: string;
  runnerModel: string;
  graderModel: string;
}

export async function evaluateSkill(
  options: EvalOptions, skill: NormalizedSkill, config: PipelineModels, client: LlmClient
): Promise<EvalResult> {
  // Two servers may advertise the same model alias. Bind all reuse to the
  // resolved endpoint without storing the URL or including credentials.
  const endpointHash = config.provider && config.baseUrl
    ? hashJson({ provider: config.provider, baseUrl: config.baseUrl })
    : undefined;
  const cache = options.useCache && endpointHash ? JsonCache.forEndpoint(endpointHash) : JsonCache.disabled();

  const onProgress = options.onProgress;
  onProgress?.({ phase: 'generating' });

  const cpFile = checkpointPath(skill.versionHash);
  const trialKey = (taskId: string, trial: number, arm: string) => `${taskId}:${trial}:${arm}`;
  const effectiveDifficulty: TaskDifficulty = options.difficulty ?? 'standard';

  // The requested count can differ from the delivered count on short batches.
  // Bind generated checkpoints to the request, never to an unrelated file suite.
  const generation = { domain: skill.domain, count: options.tasks, difficulty: effectiveDifficulty };
  const generationHash = options.taskSuite ? undefined : hashJson(generation);
  const saved = options.resume ? await loadCheckpoint(cpFile) : null;
  const sameEndpoint = endpointHash !== undefined && saved?.endpointHash === endpointHash;
  if (saved && !sameEndpoint) {
    options.onWarning?.('[skillcheck] warning: checkpoint provider endpoint is missing or has changed. Starting fresh with the current provider.');
  }
  const compatible = saved &&
    sameEndpoint &&
    saved.skillHash === skill.versionHash &&
    saved.trials === options.trials &&
    saved.difficulty === effectiveDifficulty &&
    saved.runnerModel === config.runnerModel &&
    saved.graderModel === config.graderModel &&
    saved.generatorModel === config.generatorModel &&
    saved.generationHash === generationHash &&
    saved.tasks.length > 0 &&
    saved.taskSuiteHash === hashJson({ skill: skill.versionHash, tasks: saved.tasks });

  // Always read an explicit suite again so edits invalidate old trials.
  const tasks = options.taskSuite
    ? await loadTaskSuite(options.taskSuite, options)
    : compatible ? saved.tasks : await generateTasks(generation, config, client, cache);
  const taskSuiteHash = hashJson({ skill: skill.versionHash, tasks });
  const outputs = compatible && saved.taskSuiteHash === taskSuiteHash ? saved.completedOutputs : [];
  const shouldSaveArtifacts = options.saveArtifacts ?? true;
  const taskSuitePath = options.taskSuite ?? (shouldSaveArtifacts ? `results/tasks/${taskSuiteHash}.json` : undefined);
  if (!options.taskSuite && taskSuitePath) {
    await writeJson(taskSuitePath, tasks);
  }

  const canonicalJobs = trialJobs(tasks, options.trials);

  const byKey = new Map<string, TrialOutput>();
  for (const output of outputs) {
    byKey.set(trialKey(output.taskId, output.trial, output.arm), output);
  }

  const doneKeys = new Set(byKey.keys());

  // Concurrent completions can share one snapshot until its write starts.
  // Each worker still awaits a snapshot containing its own trial.
  let pendingSave = Promise.resolve();
  let queued = false;
  let warned = false;
  const saveLatest = (): Promise<void> => {
    queued = false;
    const orderedSoFar = canonicalJobs
      .map((j) => byKey.get(trialKey(j.task.id, j.trial, j.arm)))
      .filter((o): o is TrialOutput => Boolean(o));
    return saveCheckpoint(
      cpFile,
      {
        skillHash: skill.versionHash,
        endpointHash,
        taskSuiteHash,
        generationHash,
        trials: options.trials,
        difficulty: effectiveDifficulty,
        runnerModel: config.runnerModel,
        graderModel: config.graderModel,
        generatorModel: config.generatorModel,
        tasks,
        completedOutputs: orderedSoFar,
        updatedAt: new Date().toISOString()
      }
    ).catch(() => {
      if (warned) return;
      warned = true;
      options.onWarning?.('[skillcheck] Could not save a checkpoint. Check disk space and write access. Using --resume may repeat paid requests.');
    });
  };

  await runTrials(skill, tasks, options.trials, config, client, cache, onProgress, options.concurrency, {
    skip: (job) => doneKeys.has(trialKey(job.task.id, job.trial, job.arm)),
    onTrialComplete: (output) => {
      byKey.set(trialKey(output.taskId, output.trial, output.arm), output);
      if (!queued) {
        queued = true;
        pendingSave = pendingSave.then(saveLatest);
      }
      return pendingSave;
    }
  });

  const orderedOutputs = canonicalJobs
    .map((j) => byKey.get(trialKey(j.task.id, j.trial, j.arm)))
    .filter((o): o is TrialOutput => Boolean(o));

  const graded = await gradeOutputs(tasks, orderedOutputs, config, client, cache, onProgress, options.concurrency);
  await clearCheckpoint(cpFile).catch(() => {});
  onProgress?.({ phase: 'scoring' });
  const score = scorePairedObservations(pairedObservations(graded));
  const breakdowns = taskBreakdowns(tasks, graded);
  const withSkillTokens = graded.filter((item) => item.arm === 'with_skill').map((item) => item.promptTokens);
  const noSkillTokens = graded.filter((item) => item.arm === 'no_skill').map((item) => item.promptTokens);
  const tokenOverhead = Math.max(0, Math.round(mean(withSkillTokens) - mean(noSkillTokens)));
  const runDate = new Date().toISOString().slice(0, 10);
  const distinct = distinctPromptTasks(tasks).length;
  const isLowSample = distinct < LOW_SAMPLE_TASK_THRESHOLD;
  if (isLowSample) {
    options.onWarning?.(
      `[skillcheck] warning: few tasks evaluated (${distinct} distinct prompt${distinct === 1 ? '' : 's'} < ${LOW_SAMPLE_TASK_THRESHOLD}). When task difficulty or effect varies across a domain, verdicts can be wrong more often than the 95% interval suggests.`
    );
  }

  const result: EvalResult = {
    skill: {
      name: skill.name,
      source: options.sourceLabel ?? skill.sourcePath,
      format: skill.format,
      commit_hash: skill.versionHash,
      domain: skill.domain,
      tool_dependent: skill.toolDependent
    },
    config: {
      runner_model: config.runnerModel,
      grader_model: config.graderModel,
      generator_model: config.generatorModel,
      trials: options.trials,
      tasks: tasks.length,
      temperature: 0.7,
      mode: 'forced',
      difficulty: effectiveDifficulty
    },
    result: summarizeScore(score, tokenOverhead, isLowSample),
    low_sample: isLowSample,
    tasks: breakdowns,
    ...(options.explain ? { explain: buildExplain(tasks, graded) } : {}),
    reproducibility: {
      ...(taskSuitePath ? { task_suite_path: taskSuitePath } : {}),
      transcript_hashes: graded.map((item) => item.transcriptHash)
    },
    history: [
      {
        runner_model: config.runnerModel,
        run_date: runDate,
        effect_pp: score.effectPp,
        verdict: score.verdict
      }
    ],
    run_date: runDate
  };

  if (options.output) {
    await writeJson(options.output, result);
  }
  return result;
}
