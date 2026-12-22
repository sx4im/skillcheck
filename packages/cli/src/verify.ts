import { existsSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { ValidationError } from './errors.js';
import { findWorkspaceRoot } from './discovery.js';
import { isInside, readBoundedFile } from './core/normalize/files.js';
import { createLlmClient } from './providers/providers.js';
import { measureSuite } from './core/pipeline/measure.js';
import { distinctPromptTasks, LOW_SAMPLE_TASK_THRESHOLD } from './core/pipeline/sample.js';
import { loadProviderConfig } from './env.js';
import { parseTaskSuite } from './eval.js';
import { hashJson } from './hash.js';
import { normalizeSkill } from './normalize.js';
import { writeBadge, type VerificationBadge } from './ui/verified.js';

export type VerifyOptions = { resultPath: string } & (
  | { sample: number; badge?: false }
  | { badge: true; sample?: never }
);

export interface VerifyReport {
  passed: boolean;
  sample: number;
  published_effect_pp?: number;
  published_ci_pp: [number, number];
  verify_effect_pp: number;
  verify_ci_pp: [number, number];
  verify_verdict: 'helps' | 'placebo' | 'harms';
  badge?: VerificationBadge;
}

function section(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function parsePublishedResult(text: string) {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (cause) {
    throw new ValidationError('Result file must contain valid JSON.', { cause });
  }
  const published = section(value);
  const { source, commit_hash: skillHash } = section(published.skill);
  if (skillHash === 'simulated' || published.simulated === true) {
    throw new ValidationError('Simulated runs cannot be verified. Run a check with --output first.');
  }
  const taskSuitePath = section(published.reproducibility).task_suite_path;
  const config = section(published.config);
  const trials = config.trials;
  const result = section(published.result);
  const { ci_pp: ci, effect_pp: effect } = result;
  const percentagePoints = (item: unknown): item is number => typeof item === 'number' && Number.isFinite(item) && Math.abs(item) <= 100;
  if (typeof source !== 'string' || !source.trim() || typeof taskSuitePath !== 'string' || !taskSuitePath.trim() ||
      typeof trials !== 'number' || !Number.isInteger(trials) || trials < 1 || trials > 10 ||
      !Array.isArray(ci) || ci.length !== 2 || !percentagePoints(ci[0]) || !percentagePoints(ci[1]) || ci[0] > ci[1] ||
      (effect !== undefined && !percentagePoints(effect))) {
    throw new ValidationError('This result file cannot be verified. Check skill.source, config.trials, result.ci_pp, and reproducibility.task_suite_path.');
  }
  const tasks = published.tasks === undefined ? undefined : parseTaskSuite(text);
  return {
    source, skillHash, taskSuitePath, tasks, trials, config, result, effect,
    ci: [ci[0], ci[1]] as [number, number], lowSample: result.low_sample || published.low_sample
  };
}

// Ordinary verification can sample legacy results. A public badge needs a
// versioned, complete comparison before we spend anything on a second run.
function prepareBadge(file: string, saved: ReturnType<typeof parsePublishedResult>) {
  const { config, tasks, skillHash, result, effect, ci, lowSample } = saved;
  if (typeof skillHash !== 'string' || !skillHash || !tasks || config.tasks !== tasks.length || config.mode !== 'forced') {
    throw new ValidationError('A badge needs a complete check with the original skill hash and task definitions.');
  }
  if (lowSample || distinctPromptTasks(tasks).length < LOW_SAMPLE_TASK_THRESHOLD) {
    throw new ValidationError(`A badge requires at least ${LOW_SAMPLE_TASK_THRESHOLD} distinct task prompts.`);
  }
  if (result.verdict !== 'helps' || ci[0] <= 0 || effect === undefined || effect < ci[0] || effect > ci[1]) {
    throw new ValidationError('A badge requires a HELPS result with a positive 95% interval containing the measured effect.');
  }
  const { with_skill_pass: withSkill, no_skill_pass: withoutSkill } = result;
  // Rates round to four decimals, then the reported difference rounds to two percentage-point decimals.
  if (typeof withSkill !== 'number' || typeof withoutSkill !== 'number' || withSkill > 1 || withoutSkill < 0 ||
      withSkill <= withoutSkill || Math.abs(100 * (withSkill - withoutSkill) - effect) > 0.016) {
    throw new ValidationError('The original pass rates must agree with the saved improvement.');
  }
  const { dir, name } = path.parse(file);
  const destination = path.join(dir, name + '.verified');
  if (existsSync(destination)) {
    throw new ValidationError(`Badge directory already exists at ${destination}. Move it or use a new result filename.`);
  }
  return { destination, effect, tasks };
}

async function resultPathWithin(file: string, roots: string[]): Promise<string> {
  const canonical = await realpath(file).catch((cause: unknown) => {
    throw new ValidationError('Cannot read the referenced skill or task suite at ' + file + '.', { cause });
  });
  if (!roots.some((root) => isInside(root, canonical))) {
    throw new ValidationError('Result references a file outside its directory and workspace.');
  }
  return canonical;
}

export async function verifyResult(options: VerifyOptions): Promise<VerifyReport> {
  const file = await realpath(options.resultPath).catch((cause: unknown) => {
    throw new ValidationError('Cannot read the result file.', { cause });
  });
  const saved = parsePublishedResult(await readBoundedFile(file));
  const { source, skillHash, taskSuitePath, tasks: published, trials, ci, effect } = saved;
  const badge = options.badge ? prepareBadge(file, saved) : undefined;
  const roots = [path.dirname(file), await realpath(findWorkspaceRoot())];
  const skill = await normalizeSkill(await resultPathWithin(source, roots));
  if (skillHash !== undefined && skill.versionHash !== skillHash) {
    throw new ValidationError('The skill has changed since this result. Restore the original version or run a new check.');
  }
  const suite = parseTaskSuite(await readBoundedFile(await resultPathWithin(taskSuitePath, roots)));
  // --tasks may have selected a prefix of a larger file. Never verify against
  // extra tasks or silently grade edited prompts against the old interval.
  if (published && published.some((task, index) => {
    const original = suite[index];
    return !original || original.id !== task.id || original.prompt !== task.prompt ||
      original.criterion !== task.criterion || original.criterionType !== task.criterionType;
  })) {
    throw new ValidationError('The task suite has changed since this result. Restore the original suite or run a new check.');
  }
  const tasks = badge ? badge.tasks : (published ?? suite).slice(0, options.sample);
  if (tasks.length === 0) throw new ValidationError('The task suite is empty. Add a task before verifying.');
  const config = loadProviderConfig();
  if (badge && (saved.config.runner_model !== config.runnerModel || saved.config.grader_model !== config.graderModel)) {
    throw new ValidationError('Set the runner and grader to the models used in the saved check before requesting a badge.');
  }
  const score = await measureSuite(skill, tasks, trials, config, createLlmClient(config));
  const [lower, upper] = ci;
  const passed = score.effectPp >= lower && score.effectPp <= upper && (!badge || score.verdict === 'helps');

  const report: VerifyReport = {
    passed,
    sample: tasks.length,
    published_effect_pp: effect,
    published_ci_pp: ci,
    verify_effect_pp: score.effectPp,
    verify_ci_pp: score.ciPp,
    verify_verdict: score.verdict
  };
  if (badge && passed) {
    report.badge = await writeBadge(badge.destination, {
      name: skill.name, version: skill.versionHash, suiteHash: hashJson(tasks), tasks: tasks.length, trials,
      runner: config.runnerModel, grader: tasks.some(task => task.criterionType === 'rubric') ? config.graderModel : undefined,
      originalEffect: badge.effect, originalCi: ci,
      verifiedEffect: score.effectPp, verifiedCi: score.ciPp
    });
  }
  return report;
}
