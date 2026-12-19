import type { LlmClient } from '../../providers/types.js';
import type { GeneratedTask, NormalizedSkill } from '../types.js';
import { JsonCache } from './cache.js';
import { gradeOutputs } from './grade.js';
import { runTrials } from './run.js';
import { pairedObservations, scorePairedObservations, type ScoreSummary } from './score.js';

// Verification and model comparisons need fresh measurements on a fixed suite.
// Neither should replay cached responses or overwrite a pending check's checkpoint.
export async function measureSuite(
  skill: NormalizedSkill,
  tasks: GeneratedTask[],
  trials: number,
  models: { runnerModel: string; graderModel: string },
  client: LlmClient,
  concurrency?: number
): Promise<ScoreSummary> {
  const cache = JsonCache.disabled();
  const outputs = await runTrials(skill, tasks, trials, models, client, cache, undefined, concurrency);
  const graded = await gradeOutputs(tasks, outputs, models, client, cache, undefined, concurrency);
  return scorePairedObservations(pairedObservations(graded));
}
