import { createLlmClient } from './providers/providers.js';
import { estimateCalls, type ModelCalls } from './core/pipeline/calls.js';
import { loadTaskSuite } from './core/pipeline/suite.js';
import { evaluateSkill, selectSuiteTasks as selectTasks, type EvalOptions, type EvalResult } from './core/pipeline/eval.js';
import { sanitizeTerminal } from './core/security/output.js';
import { loadProviderConfig } from './env.js';
import { normalizeSkill } from './normalize.js';
import { findWorkspaceRoot } from './discovery.js';
import type { GeneratedTask } from './types.js';

export { LOW_SAMPLE_TASK_THRESHOLD, parseTaskSuite, type EvalOptions, type EvalResult, type ExplainTask } from './core/pipeline/eval.js';

function warn(message: string): void {
  console.error(sanitizeTerminal(message));
}

export function selectSuiteTasks(suite: GeneratedTask[], options: { tasks: number; tasksExplicit?: boolean }): GeneratedTask[] {
  return selectTasks(suite, { ...options, onWarning: warn });
}

function loadSkill(options: EvalOptions) {
  return normalizeSkill(options.inputPath, {
    domain: options.domain,
    workspaceRoot: options.workspaceRoot ?? findWorkspaceRoot(),
    maxBytes: options.maxBytes,
    allowExternalSymlinks: options.allowExternalSymlinks
  });
}

export interface CheckPreview {
  dry_run: true;
  tasks: number;
  trials: number;
  estimated_calls: ModelCalls;
}

export async function previewCheck(options: EvalOptions): Promise<CheckPreview> {
  await loadSkill(options);
  const suite = options.taskSuite
    ? await loadTaskSuite(options.taskSuite, { onWarning: warn, ...options })
    : undefined;
  return {
    dry_run: true,
    tasks: suite?.length ?? options.tasks,
    trials: options.trials,
    estimated_calls: estimateCalls(suite ?? options.tasks, options.trials)
  };
}

export async function evalSkill(options: EvalOptions): Promise<EvalResult> {
  const skill = await loadSkill(options);
  const base = loadProviderConfig();
  const config = {
    ...base,
    runnerModel: options.runner ?? base.runnerModel,
    graderModel: options.grader ?? base.graderModel,
    generatorModel: options.generator ?? base.generatorModel
  };
  const client = createLlmClient(config);
  return evaluateSkill({ onWarning: warn, ...options }, skill, config, client);
}
