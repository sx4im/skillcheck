/** @typedef {{output: string, pass: boolean}} Example */
/** @typedef {{example_with?: Example, example_without?: Example, id: string, prompt: string, criterion: string, with_skill_pass_rate: number, no_skill_pass_rate: number}} Task */
/**
 * Only the displayed fields are retained. Never follow paths or URLs from a report.
 * @typedef {{
 *   skill: {name: string, domain: string, tool_dependent?: boolean},
 *   config: {runner_model: string, tasks: number, trials: number},
 *   result: {verdict: string, effect_pp: number, ci_pp: number[], with_skill_pass: number,
 *     no_skill_pass: number, token_overhead: number, low_sample?: boolean},
 *   tasks: Task[], simulated: boolean, run_date?: string, filename?: string
 * }} Report
 */

const text = value => typeof value === 'string' && value.trim().length > 0;
const rate = value => Number.isFinite(value) && value >= 0 && value <= 1;
const points = value => Number.isFinite(value) && Math.abs(value) <= 100;

function validTask(task) {
  return text(task?.id) && text(task.prompt) && text(task.criterion)
    && rate(task.with_skill_pass_rate) && rate(task.no_skill_pass_rate);
}

function example(value) {
  if (text(value?.output) && typeof value.pass === 'boolean') return { output: value.output, pass: value.pass };
}

// A report can include --explain snippets. Match them by ID, independent of order.
function taskDetails(tasks, explanations) {
  const byId = new Map();
  if (Array.isArray(explanations)) {
    for (const item of explanations) if (text(item?.id)) byId.set(item.id, item);
  }
  return tasks.map(({ id, prompt, criterion, with_skill_pass_rate, no_skill_pass_rate }) => {
    const detail = byId.get(id);
    return {
      id, prompt, criterion, with_skill_pass_rate, no_skill_pass_rate,
      example_with: example(detail?.example_with), example_without: example(detail?.example_without)
    };
  });
}

function isTaskSuite(data) {
  return Array.isArray(data) && data.length > 0
    && data.every(item => item && typeof item === 'object' && !Array.isArray(item)
      && text(item.id) && text(item.prompt) && text(item.criterion));
}

/** @returns {Report} */
export function parseReport(source) {
  let data;
  try {
    data = JSON.parse(source);
  } catch {
    throw new Error('Invalid JSON. Choose a saved SkillCheck report.');
  }
  if (isTaskSuite(data)) {
    throw new Error('This file contains a task suite. Open the report saved by --output, such as result.json.');
  }
  const { skill, config, result, tasks } = data ?? {};
  if (!text(skill?.name) || !text(skill.domain) || !text(config?.runner_model)
      || !Number.isSafeInteger(config.trials) || config.trials < 1
      || !Array.isArray(tasks) || !tasks.length || tasks.length > 500
      || tasks.length !== config.tasks || !tasks.every(validTask)
      || !rate(result?.with_skill_pass) || !rate(result.no_skill_pass)
      || !Number.isSafeInteger(result.token_overhead) || result.token_overhead < 0
      || !points(result.effect_pp) || !Array.isArray(result.ci_pp) || result.ci_pp.length !== 2
      || !result.ci_pp.every(points) || result.ci_pp[0] > result.ci_pp[1]) {
    throw new Error('Choose a result from skillcheck check --output or skillcheck eval.');
  }
  const [low, high] = result.ci_pp;
  const verdict = low > 0 ? 'helps' : high < 0 ? 'harms' : 'placebo';
  // Each published rate is rounded to four decimals and the effect to two.
  const delta = 100 * (result.with_skill_pass - result.no_skill_pass);
  const average = field => tasks.reduce((sum, task) => sum + task[field], 0) / tasks.length;
  if (new Set(tasks.map(task => task.id)).size !== tasks.length
      || Math.abs(average('with_skill_pass_rate') - result.with_skill_pass) > 0.0001
      || Math.abs(average('no_skill_pass_rate') - result.no_skill_pass) > 0.0001
      || result.verdict !== verdict || Math.abs(result.effect_pp - delta) > 0.016) {
    throw new Error('The verdict, interval or pass rates disagree. Check the original result.');
  }
  return {
    skill: { name: skill.name, domain: skill.domain, tool_dependent: skill.tool_dependent === true },
    config: { runner_model: config.runner_model, tasks: config.tasks, trials: config.trials },
    result: {
      verdict, effect_pp: result.effect_pp, ci_pp: result.ci_pp, token_overhead: result.token_overhead,
      with_skill_pass: result.with_skill_pass, no_skill_pass: result.no_skill_pass,
      low_sample: result.low_sample === true || data.low_sample === true
        || new Set(tasks.map(task => task.prompt.trim())).size < 5
    },
    tasks: taskDetails(tasks, data.explain?.tasks),
    simulated: skill.commit_hash === 'simulated' || data.simulated === true,
    run_date: text(data.run_date) ? data.run_date : undefined
  };
}

// Only the file picker supplies this label. Keep both ends of long revision names.
function fileLabel(name) {
  const chars = Array.from(name.replace(/[\p{Cc}\p{Bidi_Control}]/gu, '�'));
  return chars.length > 80 ? chars.slice(0, 39).join('') + '…' + chars.slice(-40).join('') : chars.join('');
}

/** @param {File[]} files */
export async function readReports(files) {
  const loaded = [];
  const errors = [];
  for (const file of files) {
    const filename = fileLabel(file.name);
    try {
      if (file.size === 0) throw new Error('The report is empty. Export it again and retry.');
      if (file.size > 8 * 1024 * 1024) throw new Error('Choose a report of 8 MiB or less.');
      loaded.push({ ...parseReport(await file.text()), filename });
    } catch (cause) {
      errors.push(filename + ' — ' + (cause instanceof Error ? cause.message : 'Could not read file.'));
    }
  }
  return { loaded, errors };
}

/** @param {Report[]} reports */
export function searchReports(reports, query) {
  // Match the readable titles on screen as well as hyphenated skill IDs.
  const normalize = value => value.trim().toLowerCase().replace(/[-_\s]+/g, ' ');
  const terms = normalize(query).split(' ').filter(Boolean);
  return reports.filter(({ skill, config, filename }) => {
    const fields = [skill.name, skill.domain, config.runner_model, filename ?? ''].map(normalize);
    return terms.every(term => fields.some(field => field.includes(term)));
  });
}

export function percent(value) {
  return Number((value * 100).toFixed(1)) + '%';
}

export function signed(value) {
  const rounded = Number(value.toFixed(2));
  return (rounded > 0 ? '+' : '') + rounded;
}
