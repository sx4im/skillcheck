export const LOW_SAMPLE_TASK_THRESHOLD = 5;

// A repeated prompt can have another rubric, but adds no new input coverage.
// Keep the first rubric when sampling generated candidates.
export function distinctPromptTasks<T extends { prompt: string }>(tasks: readonly T[]): T[] {
  const seen = new Set<string>();
  return tasks.filter(task => {
    const prompt = task.prompt.trim();
    if (seen.has(prompt)) return false;
    seen.add(prompt);
    return true;
  });
}
