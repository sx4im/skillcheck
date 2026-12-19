import { writeJson } from './core/pipeline/hash.js';
import { scorePairedObservations } from './core/pipeline/score.js';
import { LOW_SAMPLE_TASK_THRESHOLD, summarizeScore, type EvalResult } from './core/pipeline/eval.js';
import { stringifySafe } from './core/security/output.js';
import { sleep } from './providers/transport.js';
import { printResultCard } from './ui/card.js';
import { openInspector } from './ui/inspector.js';
import { startProgress } from './ui/progress.js';
import { layoutWidth, paint, wrapText } from './ui/theme.js';

// Each count is the number of passing trials, in order, out of four.
// Keeping the simulated observations here lets the real scorer decide the
// interval, verdict and satisfaction, exactly as it would for a live check.
const cases = [
  ['Document GET /books with page and limit parameters.', 'Describe both parameters and show a request.', 4, 2],
  ['Explain a 429 response with Retry-After: 30.', 'Tell the caller to wait 30 seconds before retrying.', 3, 2],
  ['Write an example for POST /books with a required title.', 'Show a JSON body and the required content type.', 4, 3],
  ['Document an optional cursor for GET /authors.', 'Explain how to request the first and next pages.', 3, 2],
  ['Describe DELETE /books/42 returning 204.', 'Explain that success has no response body.', 2, 2]
] as const;

export function demoResult(): EvalResult {
  const trials = 4;
  const tasks = cases.map(([prompt, criterion, withCount, withoutCount], index) => ({
    id: `t00${index + 1}`, prompt, criterion, criterion_type: 'rubric' as const,
    with_skill_pass_rate: withCount / trials, no_skill_pass_rate: withoutCount / trials
  }));
  const observations = cases.flatMap(([, , withCount, withoutCount]) =>
    Array.from({ length: trials }, (_, i) => ({ withSkillPass: i < withCount, noSkillPass: i < withoutCount }))
  );
  const lowSample = tasks.length < LOW_SAMPLE_TASK_THRESHOLD;
  return {
    skill: {
      name: 'API Documentation', source: 'demo/SKILL.md', format: 'SKILL.md',
      commit_hash: 'simulated', domain: 'API documentation', tool_dependent: false
    },
    config: {
      runner_model: 'demo-runner', grader_model: 'demo-grader', generator_model: 'demo-generator',
      trials, tasks: tasks.length, temperature: 0.7, mode: 'forced'
    },
    result: summarizeScore(scorePairedObservations(observations), 480, lowSample),
    low_sample: lowSample,
    tasks,
    reproducibility: { transcript_hashes: [] },
    history: [],
    run_date: new Date().toISOString().slice(0, 10)
  };
}

async function simulateProgress({ tasks, trials }: EvalResult['config']): Promise<void> {
  const progress = startProgress();
  const total = tasks * trials * 2;
  await sleep(300);
  for (const phase of ['running', 'grading'] as const) {
    for (let completed = 0; completed <= total; completed += 2) {
      const arms = phase === 'running' ? { withSkillCompleted: completed / 2, noSkillCompleted: completed / 2 } : {};
      progress.update({ phase, completed, total, ...arms });
      await sleep(40);
    }
  }
  progress.update({ phase: 'scoring' });
  progress.finish();
}

export async function runDemo(options: { output?: string; json: boolean; inspect: boolean }): Promise<void> {
  const result = demoResult();
  if (options.output) await writeJson(options.output, result);
  if (options.json) {
    console.log(stringifySafe(result));
    return;
  }
  const width = layoutWidth();
  console.log(paint.bold(wrapText('SkillCheck demo · Simulated data', width).join('\n')));
  if (process.stderr.isTTY && process.env.TERM !== 'dumb') await simulateProgress(result.config);
  await printResultCard(result, options.output);
  if (options.inspect) await openInspector(result);
  console.log(paint.dim(wrapText('Try your own skill with skillcheck check ./SKILL.md', width).join('\n')));
}
