import { ValidationError } from '../../errors.js';
import { readBoundedFile } from '../normalize/files.js';
import type { GeneratedTask } from '../types.js';
import { parseAssertion } from './deterministic.js';
import { tasksArrayFrom } from './generate.js';

export function parseTaskSuite(text: string): GeneratedTask[] {
  let tasks: unknown[];
  try {
    tasks = tasksArrayFrom(JSON.parse(text.replace(/^\uFEFF/, '')));
  } catch (cause) {
    throw new ValidationError('Task suite must be JSON with a tasks array.', { cause });
  }
  if (tasks.length > 500) throw new ValidationError('Task suite is limited to 500 tasks.');
  const ids = new Set<string>();
  return tasks.map((task, index) => {
    if (!task || typeof task !== 'object' || Array.isArray(task)) {
      throw new ValidationError('Task ' + (index + 1) + ' must be an object.');
    }
    const item = task as Record<string, unknown>;
    const criterionType = item.criterionType ?? item.criterion_type ?? 'rubric';
    if (criterionType !== 'rubric' && criterionType !== 'deterministic') {
      throw new ValidationError('Unsupported criterion type in task ' + (index + 1));
    }
    const id = item.id ?? 't' + String(index + 1).padStart(3, '0');
    const { criterion, prompt } = item;
    if (typeof id !== 'string' || !id.trim() || ids.has(id) || typeof prompt !== 'string' || !prompt.trim() ||
        typeof criterion !== 'string' || !criterion.trim()) {
      throw new ValidationError('Task ' + (index + 1) + ' requires a unique string ID, prompt, and criterion.');
    }
    ids.add(id);
    if (criterionType === 'deterministic') parseAssertion(id, criterion);
    return { id, prompt, criterionType, criterion };
  });
}

/**
 * Select tasks from an explicit --task-suite file. When the user hand-writes
 * a suite without passing --tasks, the whole suite is evaluated — silently
 * truncating to the command default would discard their work and widen the
 * confidence interval without explanation.
 */
interface SuiteOptions {
  tasks: number;
  tasksExplicit?: boolean;
  onWarning?: (message: string) => void;
}

export function selectSuiteTasks(suite: GeneratedTask[], options: SuiteOptions): GeneratedTask[] {
  if (!options.tasksExplicit) {
    return suite;
  }
  if (suite.length > options.tasks) {
    options.onWarning?.(
      `[skillcheck] warning: --task-suite has ${suite.length} tasks but --tasks=${options.tasks}; evaluating only the first ${options.tasks}.`
    );
  }
  return suite.slice(0, options.tasks);
}

export async function loadTaskSuite(file: string, options: SuiteOptions): Promise<GeneratedTask[]> {
  const tasks = selectSuiteTasks(parseTaskSuite(await readBoundedFile(file)), options);
  if (tasks.length === 0) throw new ValidationError('No evaluation tasks available — the task suite is empty.');
  return tasks;
}
