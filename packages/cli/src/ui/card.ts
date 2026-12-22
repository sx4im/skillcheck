import process from 'node:process';
import { CancelledError } from '../errors.js';
import { sanitizeTerminal, singleLine } from '../core/security/output.js';
import { LOW_SAMPLE_TASK_THRESHOLD, type EvalResult, type ExplainTask } from '../eval.js';
import { exitOnInterrupt } from './terminal.js';
import {
  SYM, boxEdge, boxRow, epaint, formatPercent, layoutWidth, paint, signedPp,
  truncateDisplay, visibleWidth, wrapText, type Paint
} from './theme.js';

function verdictBadge(verdict: string): string {
  if (verdict === 'helps') {
    return paint.badge('HELPS', 'ok');
  }
  if (verdict === 'harms') {
    return paint.badge('HARMS', 'err');
  }
  return paint.badge(verdict.toUpperCase(), 'warn');
}

function satisfactionBand(score: number): { label: string; paint: Paint } {
  if (score <= 10) return { label: 'Very bad', paint: paint.err };
  if (score <= 30) return { label: 'Bad', paint: paint.err };
  if (score <= 50) return { label: 'Normal', paint: paint.warn };
  if (score <= 60) return { label: 'Decent', paint: paint.warn };
  if (score <= 80) return { label: 'Good', paint: paint.ok };
  return { label: 'Excellent', paint: paint.ok };
}

function plainVerdict(verdict: string, withPass: number, noPass: number): string {
  const w = `${Math.round(withPass * 100)}%`;
  const n = `${Math.round(noPass * 100)}%`;
  if (verdict === 'helps') return `The skill HELPED — model passed ${w} of trials with it vs ${n} without.`;
  if (verdict === 'harms') return `The skill HURT — model passed ${w} of trials with it vs ${n} without.`;
  return 'No measurable difference. The interval includes zero.';
}

function countNoun(value: number, noun: string): string {
  return `${value} ${noun}${value === 1 ? '' : 's'}`;
}

// With very little room, drop the frame and wrap the numbers instead of
// truncating a confidence bound or wrapping the right border onto its own line.
function resultHeaderLines(width: number, result: EvalResult, outputPath?: string): string[] {
  const { skill, config, result: score } = result;
  const [low, high] = score.ci_pp;
  const short = (process.stdout.rows || 24) < 20;
  const compact = width < 54 || short;
  const framed = width >= 26;
  const inner = framed ? width - 4 : width;
  const labelWidth = compact ? 10 : 14;
  const lines: string[] = [];
  const edge = (type: 'top' | 'mid') => { if (framed) lines.push(boxEdge(width, type)); };
  const row = (text: string) => lines.push(framed ? boxRow(width, text) : truncateDisplay(text, width));
  const note = (text: string, style: Paint) => {
    for (const part of text.split('\n')) wrapText(part, inner).forEach((line) => row(style(line)));
  };
  const field = (label: string, value: string, hint = '') => {
    const remainder = inner - labelWidth - visibleWidth(value);
    const extra = hint && remainder >= hint.length + 1 ? paint.dim(' ' + hint) : '';
    if (remainder < 0) {
      row(paint.bold(label));
      note(value, paint.bold);
    } else {
      row(paint.bold(label.padEnd(labelWidth)) + value + extra);
    }
  };

  edge('top');
  if (short) {
    row(`${verdictBadge(score.verdict)}  ${paint.bold(singleLine(skill.name))}`);
  } else {
    row(paint.bold('SKILLCHECK RESULT'));
    edge('mid');
    field('Skill', truncateDisplay(singleLine(skill.name), Math.max(inner - labelWidth, 5)));
    field('Runner', truncateDisplay(singleLine(config.runner_model), Math.max(inner - labelWidth, 5)));
    field('Verdict', verdictBadge(score.verdict));
  }
  const scope = `${countNoun(config.tasks, 'task')} × ${countNoun(config.trials, 'trial')}`;
  field('Run size', scope, 'per arm');
  if (!compact) note(plainVerdict(score.verdict, score.with_skill_pass, score.no_skill_pass), paint.dim);
  if (skill.tool_dependent) {
    note(compact ? 'Text only. Tools were not run.' :
      "Note: this skill's instructions reference script or file execution, results may not reflect real-world performance.", paint.warn);
  }
  if (score.low_sample ?? result.low_sample) {
    note(compact ? 'Small sample. Vary the prompts.' :
      `Small sample (under ${LOW_SAMPLE_TASK_THRESHOLD} distinct prompts). Verdicts can be\nwrong more often than the 95% interval suggests.`, paint.warn);
  }
  if (!short) edge('mid');
  field(compact ? 'With' : 'With skill', formatPercent(score.with_skill_pass), 'passed');
  field(compact ? 'Without' : 'Without skill', formatPercent(score.no_skill_pass), 'passed');
  field(compact ? 'Effect' : 'Skill effect', signedPp(score.effect_pp), 'change in pass rate');
  const bounds = compact ? `${low.toFixed(1)} to ${high.toFixed(1)} pp` : `${signedPp(low)} to ${signedPp(high)}`;
  field(compact ? '95% CI' : 'Confidence', bounds, compact ? '' : '(95% CI)');
  if (low <= 0 && high >= 0 && high - low > 40) {
    note('Wide interval, inconclusive. Try Thorough or add more tasks.', paint.warn);
  }
  field(compact ? 'Tokens' : 'Token cost', `+${score.token_overhead}`, 'tokens per call');
  if (outputPath) field(compact ? 'Saved' : 'Saved JSON', truncateDisplay(singleLine(outputPath), Math.max(inner - labelWidth, 5)));
  if (!short) edge('mid');
  return lines;
}

function satisfactionLine(width: number, finalScore: number, atScore: number): string {
  const current = satisfactionBand(atScore);
  const settled = satisfactionBand(finalScore);
  const number = current.paint(`${atScore.toFixed(1).padStart(5)}/100`);
  if (width < 26) return truncateDisplay(`Score ${number}`, width);
  const label = width < 44 ? 'Score' : 'Satisfaction';
  const band = width >= 44 ? '  ' + settled.paint(settled.label.toUpperCase()) : '';
  const room = width - 4 - label.length - visibleWidth(number + band) - 3;
  const filled = Math.round(room * atScore / 100);
  const bar = current.paint(SYM.blockOn.repeat(filled)) + paint.dim(SYM.blockOff.repeat(room - filled));
  return boxRow(width, `${paint.bold(label)}  ${bar} ${number}${band}`);
}

export function formatResultCard(result: EvalResult, outputPath?: string): string {
  const width = layoutWidth();
  const sat = Math.max(0, Math.min(100, result.result.satisfaction));
  const lines = resultHeaderLines(width, result, outputPath);
  lines.push(satisfactionLine(width, sat, sat));
  if (width >= 26) lines.push(boxEdge(width, 'bottom'));
  return lines.join('\n');
}

function explainExampleLines(armLabel: string, mark: Paint, example: ExplainTask['example_with'], width: number): string[] {
  if (example === null || example.output.length === 0) {
    return [];
  }
  const verdict = example.pass ? paint.ok('pass') : paint.err('fail');
  const lines = [`      ${mark(armLabel)} ${paint.dim(SYM.dot)} ${verdict}`];
  for (const wrapped of wrapText(sanitizeTerminal(example.output), width - 8)) {
    lines.push(`        ${paint.dim(wrapped)}`);
  }
  return lines;
}

export function formatExplain(result: EvalResult): string {
  const tasks = result.explain?.tasks ?? [];
  if (tasks.length === 0) {
    return '';
  }
  const width = layoutWidth(process.stdout, 78);
  const lines: string[] = ['', `  ${paint.bold('Per-task breakdown')}`];

  for (const task of tasks) {
    const withPct = Math.round(task.with_skill_pass_rate * 100);
    const noPct = Math.round(task.no_skill_pass_rate * 100);
    const label = task.label;
    const labelPaint = label === 'helped' ? paint.ok : label === 'hurt' ? paint.err : paint.dim;
    const rates = `with ${withPct}%  without ${noPct}%`;
    const delta = `${signedPp(task.delta_pp)}  ${labelPaint(label)}`;
    const id = paint.accent(singleLine(task.id));
    const header = `  ${id}  ${rates}  ${delta}`;
    if (visibleWidth(header) <= width) lines.push(header);
    else lines.push(`  ${truncateDisplay(id, width - 2)}`, `  ${rates}`, `  ${delta}`);
    for (const wrapped of wrapText(sanitizeTerminal(task.prompt), width - 6)) {
      lines.push(`      ${paint.dim(wrapped)}`);
    }
    lines.push(...explainExampleLines('with skill', paint.ok, task.example_with, width));
    lines.push(...explainExampleLines('without', paint.accent, task.example_without, width));
  }
  return lines.map((line) => truncateDisplay(line, width)).join('\n');
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function printResultCard(result: EvalResult, outputPath?: string): Promise<void> {
  const width = layoutWidth();
  const finalScore = Math.max(0, Math.min(100, result.result.satisfaction));

  if (!process.stdout.isTTY || width < 44 || process.env.TERM === 'dumb') {
    console.log(formatResultCard(result, outputPath));
    return;
  }

  console.log(resultHeaderLines(width, result, outputPath).join('\n'));
  const unregisterInterrupt = exitOnInterrupt(() => process.stdout.write('\x1b[?25h\n'));
  process.stdout.write('\x1b[?25l');
  try {
    const frames = 14;
    for (let i = 0; i <= frames; i += 1) {
      const at = finalScore * easeOutCubic(i / frames);
      process.stdout.write(`\r\x1b[2K${satisfactionLine(width, finalScore, at)}`);
      await sleep(24);
    }
    process.stdout.write(`\r\x1b[2K${satisfactionLine(width, finalScore, finalScore)}\n`);
  } finally {
    unregisterInterrupt();
    process.stdout.write('\x1b[?25h');
  }
  console.log(boxEdge(width, 'bottom'));
}

export function sanitizeCliError(error: unknown): string {
  return sanitizeTerminal(error instanceof Error ? error.message : String(error));
}

export function formatFatalError(error: unknown): string {
  if (error instanceof CancelledError) {
    return epaint.dim(error.message);
  }
  const message = sanitizeCliError(error);
  const body = message
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n');
  return `${epaint.err(SYM.cross)} ${epaint.bold('Skillcheck stopped')}\n${body}`;
}

export function printUpdateAvailable(current: string, latest: string): void {
  const width = layoutWidth();
  if (width < 26) {
    console.log(wrapText(`Update available v${singleLine(latest)}`, width).join('\n'));
    return;
  }
  console.log('');
  console.log(boxEdge(width, 'top'));
  console.log(boxRow(width, `${paint.bold('Update available')}   ${paint.dim(`v${singleLine(current)}`)} ${paint.accent(SYM.arrow)} ${paint.ok(`v${singleLine(latest)}`)}`));
  console.log(boxRow(width, paint.dim('A newer version of Skillcheck is ready to install.')));
  console.log(boxEdge(width, 'bottom'));
}

export function printUpdateApplied(latest: string): void {
  console.log(`${paint.ok(SYM.tick)} ${paint.bold(`Updated to v${singleLine(latest)}.`)} ${paint.dim('Re-run skillcheck to use the new version.')}\n`);
}

export function printUpdateSkipped(latest: string): void {
  console.log(`${paint.dim('Skipped. Update any time with')} ${paint.bold('npm install -g @sx4im/skillcheck@latest')}${paint.dim(`  (v${singleLine(latest)})`)}\n`);
}

export function printUpdateFailed(): void {
  console.log(`${paint.warn('Could not update automatically.')} ${paint.dim('Run')} ${paint.bold('npm install -g @sx4im/skillcheck@latest')} ${paint.dim('yourself.')}\n`);
}

export function printLogout(result: { removed: boolean }): void {
  console.log(result.removed
    ? `${paint.ok(SYM.tick)} Saved provider API key removed.`
    : 'No saved provider API key to remove.');
  console.log(`Run ${paint.bold('skillcheck setup')} to connect a provider again.`);
}
