import { ValidationError } from '../../errors.js';
import type { GeneratedTask } from '../types.js';

export interface DeterministicGrade {
  score: number;
  reason: string;
  pass: boolean;
}

// Use the same parser for suite validation and grading. A typo in a matcher
// should fail before the first paid trial, even if the task is graded last.
export interface Assertion {
  operator: 'includes' | 'excludes' | 'regex' | 'not_regex';
  value: string;
  pattern?: RegExp;
}

export function parseAssertion(id: string, criterion: string): Assertion {
  const separator = criterion.indexOf(':');
  const operator = criterion.slice(0, separator);
  const value = criterion.slice(separator + 1);
  if (separator > 0 && (operator === 'includes' || operator === 'excludes')) {
    return { operator, value };
  }
  if (separator > 0 && (operator === 'regex' || operator === 'not_regex')) {
    try {
      return { operator, value, pattern: new RegExp(value, 's') };
    } catch (cause) {
      throw new ValidationError(`Invalid regex in deterministic criterion of task ${id}: ${String(cause)}`, { cause });
    }
  }
  throw new ValidationError(`Unsupported deterministic criterion for ${id}. Use includes:, excludes:, regex: or not_regex:.`);
}

export function gradeDeterministically(task: GeneratedTask, output: string): DeterministicGrade {
  if (task.criterionType !== 'deterministic') {
    throw new Error(`Task ${task.id} is not deterministic`);
  }

  const assertion = parseAssertion(task.id, task.criterion);
  const { operator, value } = assertion;
  const match = assertion.pattern ? assertion.pattern.test(output) : output.includes(value);
  const pass = operator === 'not_regex' || operator === 'excludes' ? !match : match;
  const reasons = {
    regex: pass ? 'matched regex ' : 'did not match regex ',
    not_regex: pass ? 'did not match regex ' : 'matched forbidden regex ',
    includes: pass ? 'included ' : 'did not include ',
    excludes: pass ? 'did not include ' : 'forbidden text found: '
  };
  return { score: pass ? 1 : 0, reason: reasons[operator] + value, pass };
}
