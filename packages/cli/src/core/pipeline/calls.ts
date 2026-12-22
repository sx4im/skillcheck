import type { GeneratedTask } from '../types.js';

export interface ModelCalls {
  generator: number;
  runner: number;
  grader: number;
  total: number;
}

/** Count a fresh check before retries. Only rubric answers need a model grader. */
export function estimateCalls(tasks: number | readonly GeneratedTask[], trials: number): ModelCalls {
  const generated = typeof tasks === 'number';
  const generator = generated ? 1 : 0;
  const runner = (generated ? tasks : tasks.length) * trials * 2;
  const grader = generated ? runner : tasks.filter(task => task.criterionType === 'rubric').length * trials * 2;
  return { generator, runner, grader, total: generator + runner + grader };
}
