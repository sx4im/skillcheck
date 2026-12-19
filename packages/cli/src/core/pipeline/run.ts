import type { CompletionMessage, LlmClient } from '../../providers/types.js';
import type { JsonCache } from './cache.js';
import { ValidationError } from '../../errors.js';
import { hashJson } from './hash.js';
import type { GeneratedTask, NormalizedSkill, ProgressReporter, TrialOutput } from '../types.js';

// The exact two-arm prompt construction used by every eval. Exported so the
// m0 calibration gate runs the identical prompt it is gating.
export function runnerMessages(instructions: string, prompt: string): CompletionMessage[] {
  if (!instructions.trim()) {
    return [{ role: 'user', content: prompt }];
  }

  return [
    {
      role: 'system',
      content: `You are completing an evaluation task. Apply the following skill instructions when relevant.\n\n${instructions}`
    },
    { role: 'user', content: prompt }
  ];
}

function messagesForArm(skill: NormalizedSkill, task: GeneratedTask, withSkill: boolean): CompletionMessage[] {
  return runnerMessages(withSkill ? skill.instructions : '', task.prompt);
}

export async function runOne(
  skill: NormalizedSkill,
  task: GeneratedTask,
  trial: number,
  arm: TrialOutput['arm'],
  config: { runnerModel: string },
  client: LlmClient,
  cache: JsonCache,
  instructions?: string
): Promise<TrialOutput> {
  const messages = instructions === undefined
    ? messagesForArm(skill, task, arm === 'with_skill')
    : runnerMessages(instructions, task.prompt);
  // `trial` MUST be part of the cache key. Without it, every trial for the same
  // (skill, task, arm) produces identical `messages` and therefore the same key,
  // so trials 2..K silently read trial 1's cached output. That collapses K
  // independent stochastic samples (temperature 0.7) into one replicated K times
  // and makes the paired-bootstrap CI ~sqrt(K) too narrow (pseudo-replication).
  // Reasoning is disabled (enable_thinking:false), so output is direct. 2048 is a
  // generous cap for a full answer; it is part of the cache key, so changing it
  // invalidates answers captured under the old budget.
  const response = await cache.getOrSet('runner', { model: config.runnerModel, temperature: 0.7, maxTokens: 2048, promptVersion: 1, trial, messages }, () =>
    client.complete({
      model: config.runnerModel,
      messages,
      temperature: 0.7,
      maxTokens: 2048
    })
  );
  const transcriptHash = `sha256:${hashJson({ taskId: task.id, trial, arm, messages, output: response.content })}`;

  return {
    taskId: task.id,
    trial,
    arm,
    output: response.content,
    model: response.model,
    promptTokens: response.usage?.promptTokens ?? 0,
    completionTokens: response.usage?.completionTokens ?? 0,
    totalTokens: response.usage?.totalTokens ?? 0,
    transcriptHash
  };
}

// Zero-dependency bounded-concurrency pool. Shared by the eval runner and the
// corpus batch runner so both schedule work the same way.
export async function asyncPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  if (!Number.isInteger(limit) || limit < 1) throw new ValidationError('Concurrency must be a positive integer.');
  const results: R[] = new Array(items.length);
  let index = 0;
  let failed = false;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (!failed && index < items.length) {
      const i = index++;
      try {
        results[i] = await fn(items[i]);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  });
  for (const worker of await Promise.allSettled(workers)) {
    if (worker.status === 'rejected') throw worker.reason;
  }
  return results;
}

export interface TrialJob {
  task: GeneratedTask;
  trial: number;
  arm: TrialOutput['arm'];
}

export function trialJobs(tasks: GeneratedTask[], trials: number): TrialJob[] {
  const jobs: TrialJob[] = [];
  for (const task of tasks) {
    for (let trial = 1; trial <= trials; trial += 1) {
      jobs.push({ task, trial, arm: 'with_skill' }, { task, trial, arm: 'no_skill' });
    }
  }
  return jobs;
}

export interface RunTrialsOptions {
  /** Called after each trial completes — used for incremental checkpointing. */
  onTrialComplete?: (output: TrialOutput) => void | Promise<void>;
  /** Return true to skip an already-completed job (checkpoint resume). */
  skip?: (job: TrialJob) => boolean;
}

export async function runTrials(
  skill: NormalizedSkill,
  tasks: GeneratedTask[],
  trials: number,
  config: { runnerModel: string },
  client: LlmClient,
  cache: JsonCache,
  onProgress?: ProgressReporter,
  concurrency = 4,
  options: RunTrialsOptions = {}
): Promise<TrialOutput[]> {
  const jobs = trialJobs(tasks, trials);
  const activeJobs = options.skip ? jobs.filter((job) => !options.skip!(job)) : jobs;
  const total = activeJobs.length;
  // A checkpoint can stop between the two arms. A half-total progress
  // bar is only meaningful if both arms still have the same amount of work.
  const balanced = total === jobs.length || activeJobs.filter(job => job.arm === 'with_skill').length * 2 === total;
  let completed = 0;
  let withSkillCompleted = 0;
  let noSkillCompleted = 0;
  const report = () => onProgress?.({
    phase: 'running', completed, total,
    ...(balanced ? { withSkillCompleted, noSkillCompleted } : {})
  });
  const tick = (arm: TrialOutput['arm']) => {
    completed += 1;
    if (arm === 'with_skill') withSkillCompleted += 1;
    else noSkillCompleted += 1;
    report();
  };
  report();

  return await asyncPool(activeJobs, Math.max(1, concurrency), async (job) => {
    const res = await runOne(skill, job.task, job.trial, job.arm, config, client, cache);
    tick(job.arm);
    await options.onTrialComplete?.(res);
    return res;
  });
}
