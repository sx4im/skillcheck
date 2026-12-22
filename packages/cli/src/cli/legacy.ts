import { AuthError, ValidationError } from '../errors.js';
import { singleLine, stringifySafe } from '../core/security/output.js';
import { CHECK_VALUE_OPTIONS, MAX_CONCURRENCY, MAX_TASKS, MAX_TRIALS, assertKnownOptions, findInputArgument, hasFlag, readNumberOption, readOption, readOptionalNumberOption } from './args.js';
import { commandUsage } from './command-help.js';
import { existsSync } from 'node:fs';
import { createLlmClient } from '../providers/providers.js';
import type { TaskDifficulty } from '../types.js';
import { logoutUser } from '../config.js';
import type { CorpusRunOptions } from '../corpus.js';
import { evalSkill, previewCheck, type EvalOptions, type EvalResult } from '../eval.js';
import { resolveActiveProvider } from '../env.js';
import type { RotOptions } from '../rot.js';
import { validateSkillInput } from './input.js';
import { findClosestCommand, printCheckHeader } from '../ui/banner.js';
import { printResultCard, formatExplain, printLogout } from '../ui/card.js';
import { startProgress } from '../ui/progress.js';
import { formatMarkdownReport } from '../ui/markdown.js';
import { paint, SYM } from '../ui/theme.js';
import { verifyResult } from '../verify.js';
import { generateCompletionScript, detectShell } from '../completion.js';
import { installGitHook, runPreCommitCheck } from '../hook.js';

// Commands that emit machine-readable output or run unattended — never interrupt
// these with the interactive "update available?" prompt.
const MACHINE_COMMANDS = new Set(['eval', 'm0', 'corpus', 'rot', 'verify', 'matrix', 'compare', 'demo', '--demo', 'completion', 'hook']);

async function ensureProviderConfigured(mode: 'auto' | 'setup' | 'unattended' = 'auto'): Promise<void> {
  if (mode !== 'setup') {
    try {
      resolveActiveProvider();
      return;
    } catch (error) {
      if (mode === 'unattended' || !(error instanceof AuthError) || !process.stdin.isTTY || !process.stdout.isTTY) throw error;
    }
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new AuthError('Run `skillcheck setup` in an interactive terminal, or set your model provider API key.');
  }

  const { runSetup } = await import('./interactive.js');
  await runSetup();
}

// Upper bounds keep a typo like `--tasks 300` from turning one metered run into
// hundreds of model calls. Generous enough for every documented workflow.
function readDifficultyOption(argv: string[]): TaskDifficulty | undefined {
  const value = readOption(argv, '--difficulty');
  if (value === undefined) {
    return undefined;
  }
  if (value !== 'standard' && value !== 'hard' && value !== 'adversarial') {
    throw new ValidationError(`--difficulty must be one of standard, hard, adversarial (got "${value}")`);
  }
  return value;
}

function parseCommonEvalOptions(
  argv: string[],
  defaultTasks: number,
  startIndex: number
): { evalOptions: Omit<EvalOptions, 'inputPath'>; inputPath?: string; inputIndex: number } {
  const { path: inputPath, index: inputIndex } = findInputArgument(argv, startIndex);
  return {
    inputPath,
    inputIndex,
    evalOptions: {
      output: readOption(argv, '--output'),
      tasks: readNumberOption(argv, '--tasks', defaultTasks, MAX_TASKS),
      tasksExplicit: argv.some((token) => token === '--tasks' || token.startsWith('--tasks=')),
      trials: readNumberOption(argv, '--trials', 3, MAX_TRIALS),
      concurrency: readNumberOption(argv, '--concurrency', 4, MAX_CONCURRENCY),
      mode: 'forced',
      runner: readOption(argv, '--runner'),
      grader: readOption(argv, '--grader'),
      generator: readOption(argv, '--generator'),
      taskSuite: readOption(argv, '--task-suite'),
      difficulty: readDifficultyOption(argv),
      domain: readOption(argv, '--domain'),
      explain: hasFlag(argv, '--explain'),
      maxBytes: readOptionalNumberOption(argv, '--max-file-bytes'),
      allowExternalSymlinks: hasFlag(argv, '--allow-external-symlinks')
    }
  };
}

export function parseEvalOptions(argv: string[], startIndex = 3): EvalOptions {
  const { inputPath, inputIndex, evalOptions } = parseCommonEvalOptions(argv, 10, startIndex);
  if (!inputPath) {
    throw new ValidationError('Usage: skillcheck eval <path> [--tasks N] [--trials K] [--concurrency C] [--output file.json] [--resume]');
  }
  assertKnownOptions(
    argv,
    startIndex,
    [...CHECK_VALUE_OPTIONS, '--mode'],
    ['--explain', '--resume', '--markdown', '--allow-external-symlinks'],
    inputIndex
  );

  const mode = readOption(argv, '--mode') ?? 'forced';
  if (mode !== 'forced') {
    throw new ValidationError('Only --mode forced is supported in v1');
  }

  readFailOn(argv);
  return {
    inputPath,
    ...evalOptions,
    resume: hasFlag(argv, '--resume')
  };
}

function readFailOn(argv: string[]): 'placebo' | 'harms' | undefined {
  const value = readOption(argv, '--fail-on');
  if (value === undefined || value === 'placebo' || value === 'harms') return value;
  throw new ValidationError('--fail-on must be placebo or harms.');
}

function enforceQuality(verdict: EvalResult['result']['verdict'], failOn?: 'placebo' | 'harms'): void {
  if (verdict === 'harms' || (verdict === 'placebo' && failOn === 'placebo')) process.exitCode = 3;
}

interface CheckOptions {
  evalOptions: EvalOptions;
  dryRun?: boolean;
  json: boolean;
  markdown: boolean;
  output?: string;
  clipboard?: boolean;
  inspect?: boolean;
  effortPinned: boolean;
  failOn?: 'placebo' | 'harms';
}

export function parseCheckOptions(argv: string[], startIndex = 3): CheckOptions {
  const { inputPath, inputIndex, evalOptions } = parseCommonEvalOptions(argv, 3, startIndex);
  if (!inputPath) {
    throw new ValidationError(
      'Usage: skillcheck check <path-to-skill-file-or-folder>\nExample: skillcheck check ./SKILL.md'
    );
  }

  assertKnownOptions(
    argv,
    startIndex,
    CHECK_VALUE_OPTIONS,
    ['--json', '--dry-run', '--explain', '--clipboard', '--resume', '--inspect', '--markdown', '--allow-external-symlinks'],
    inputIndex
  );

  const json = hasFlag(argv, '--json');
  const markdown = hasFlag(argv, '--markdown');
  const dryRun = hasFlag(argv, '--dry-run');
  if (dryRun) {
    const conflict = ['--resume', '--markdown', '--inspect', '--clipboard', '--explain', '--fail-on', '--output']
      .find(flag => argv.some(arg => arg === flag || arg.startsWith(flag + '=')));
    if (conflict) {
      throw new ValidationError(`Cannot combine --dry-run with ${conflict}. Use --json for a machine-readable estimate.`);
    }
  }
  if (json && markdown) {
    throw new ValidationError('Cannot combine --markdown and --json. Choose one output format.');
  }

  return {
    evalOptions: {
      inputPath,
      ...evalOptions,
      resume: hasFlag(argv, '--resume'),
      saveArtifacts: Boolean(evalOptions.output)
    },
    json,
    markdown,
    dryRun,
    failOn: readFailOn(argv),
    output: evalOptions.output,
    clipboard: hasFlag(argv, '--clipboard'),
    inspect: hasFlag(argv, '--inspect'),
    effortPinned: Boolean(evalOptions.taskSuite || evalOptions.tasksExplicit || readOption(argv, '--trials'))
  };
}

function parseRotOptions(argv: string[]): RotOptions {
  assertKnownOptions(argv, 3, ['--results', '--output', '--model', '--corpus', '--tasks', '--trials']);
  return {
    resultsDir: readOption(argv, '--results') ?? 'results',
    output: readOption(argv, '--output') ?? 'results/rot/report.json',
    model: readOption(argv, '--model'),
    corpus: readOption(argv, '--corpus'),
    tasks: readNumberOption(argv, '--tasks', 10, MAX_TASKS),
    trials: readNumberOption(argv, '--trials', 3, MAX_TRIALS)
  };
}

function parseCorpusRunOptions(argv: string[]): CorpusRunOptions {
  assertKnownOptions(argv, 4, ['--corpus', '--results', '--tasks', '--trials', '--concurrency', '--runner', '--limit']);
  const corpus = readOption(argv, '--corpus');
  if (!corpus) {
    throw new ValidationError('Usage: skillcheck corpus run --corpus corpus.json [--results dir]');
  }

  return {
    corpus,
    outputDir: readOption(argv, '--results') ?? 'results/corpus',
    tasks: readNumberOption(argv, '--tasks', 10, MAX_TASKS),
    trials: readNumberOption(argv, '--trials', 3, MAX_TRIALS),
    concurrency: readNumberOption(argv, '--concurrency', 2, MAX_CONCURRENCY),
    runner: readOption(argv, '--runner'),
    limit: readOptionalNumberOption(argv, '--limit')
  };
}

// Direct invocations (`skillcheck check ./SKILL.md`) get a compact one-line
// header; the interactive flow already showed the hero banner, so it passes
// 'none'. Validation runs first so a bad path fails before any UI is drawn.
async function runCheck(options: CheckOptions, header: 'compact' | 'none' = 'compact'): Promise<void> {
  await validateSkillInput(options.evalOptions.inputPath);
  if (options.dryRun) {
    const preview = await previewCheck(options.evalOptions);
    const calls = preview.estimated_calls;
    console.log(options.json ? stringifySafe(preview) : [
      'SkillCheck dry run · No requests sent',
      `${preview.tasks} task${preview.tasks === 1 ? '' : 's'} × ${preview.trials} trial${preview.trials === 1 ? '' : 's'} per condition`,
      `Estimated ${calls.total} model calls before retries (${calls.generator} generator, ${calls.runner} runner, ${calls.grader} grader).`
    ].join('\n'));
    return;
  }
  const interactive = !options.json && !options.markdown && process.stdin.isTTY === true && process.stdout.isTTY === true;
  await ensureProviderConfigured(interactive ? 'auto' : 'unattended');

  // An explicit suite can have many more tasks than any preset. Never show
  // a preset's time or task count for a run that will use the entire file.
  let pickedEffort = false;
  if (interactive && !options.effortPinned) {
    const { selectEffort } = await import('../ui/prompts.js');
    const effort = await selectEffort('Effort');
    options.evalOptions.tasks = effort.tasks;
    options.evalOptions.trials = effort.trials;
    pickedEffort = true;
  }

  // Skip the compact header when we just showed the effort menu — its confirmation
  // line ("✓ Effort  Standard · 3 tasks × 3 trials") already states the run size.
  if (header === 'compact' && !options.json && !options.markdown && !pickedEffort) {
    const { inputPath, taskSuite, tasks, trials } = options.evalOptions;
    printCheckHeader(inputPath, taskSuite ? undefined : tasks, trials);
  }

  // The per-task breakdown reuses the outputs the run already produced (no extra
  // model calls), so for an interactive human run we always compute it and then
  // OFFER it after the card. `--explain` shows it straight away, unprompted.
  const explicitExplain = options.evalOptions.explain === true;
  options.evalOptions.explain = explicitExplain || interactive;

  const progress = options.json ? undefined : startProgress();
  // Avoid writing warnings through a live spinner. Keep machine-mode
  // warnings on stderr even when stdout is redirected to a report file.
  const warnings: string[] = [];
  let result: EvalResult;
  try {
    result = await evalSkill({
      ...options.evalOptions,
      onWarning: message => warnings.push(singleLine(message)),
      onProgress: progress ? (event) => progress.update(event) : undefined
    });
    progress?.finish();
  } catch (error) {
    progress?.fail();
    throw error;
  } finally {
    for (const warning of warnings) console.error(warning);
  }
  enforceQuality(result.result.verdict, options.failOn);
  if (options.json) {
    console.log(stringifySafe(result));
    return;
  }
  if (options.markdown) {
    console.log(formatMarkdownReport(result));
    return;
  }
  const safeResult = JSON.parse(stringifySafe(result)) as EvalResult;
  await printResultCard(safeResult, options.output);

  if (options.clipboard) {
    const { copyToClipboardOsc52, formatPrMarkdown } = await import('../ui/clipboard.js');
    const prMd = formatPrMarkdown(safeResult);
    if (copyToClipboardOsc52(prMd)) {
      console.log(`\n  ${paint.ok(SYM.tick)} ${paint.bold('Copied GitHub PR review comment to clipboard')} ${paint.dim('(via OSC 52)')}\n`);
    }
  }

  if (options.inspect && interactive) {
    const { openInspector } = await import('../ui/inspector.js');
    await openInspector(safeResult);
  }

  const breakdown = formatExplain(safeResult);
  if (!breakdown) {
    return;
  }
  if (explicitExplain) {
    console.log(breakdown);
    return;
  }
  if (interactive && !options.inspect) {
    const { promptText } = await import('../ui/prompts.js');
    const answer = (await promptText('[i] Inspect  [y] Explain  [Enter] Finish  ')).trim().toLowerCase();
    if (answer === 'i' || answer === 'inspect') {
      const { openInspector } = await import('../ui/inspector.js');
      await openInspector(safeResult);
    } else if (answer === 'y' || answer === 'yes') {
      console.log(breakdown);
    }
  }
}

async function runInteractiveCheck(): Promise<void> {
  await ensureProviderConfigured();

  const { chooseSkill } = await import('./interactive.js');
  const { selectedPath, effort } = await chooseSkill();
  // Same defaults parseCheckOptions would produce for a direct `check <path>`;
  // built directly because there is no argv to parse in the interactive flow.
  const options: CheckOptions = {
    evalOptions: {
      inputPath: selectedPath,
      tasks: effort.tasks,
      trials: effort.trials,
      concurrency: 4,
      mode: 'forced',
      explain: false,
      saveArtifacts: false
    },
    json: false,
    markdown: false,
    effortPinned: true // already chosen above — don't let runCheck re-ask
  };
  await runCheck(options, 'none');
}

export async function runLegacy(argv: string[]): Promise<void> {
  const command = argv[2];

  // Offer an update when a newer version is on npm — but only for interactive,
  // human-facing invocations.
  const skipUpdate = argv.includes('--json') || argv.includes('--markdown') || argv.includes('--dry-run');
  if (process.stdin.isTTY && process.stdout.isTTY && !skipUpdate && !MACHINE_COMMANDS.has(command ?? '')) {
    const { maybeNotifyUpdate } = await import('../update.js');
    await maybeNotifyUpdate();
  }

  if (!command) {
    await runInteractiveCheck();
    return;
  }

  if (command === 'demo' || command === '--demo') {
    const { runDemo } = await import('../demo.js');
    assertKnownOptions(argv, 3, ['--output'], ['--json', '--inspect']);
    await runDemo({ output: readOption(argv, '--output'), json: hasFlag(argv, '--json'), inspect: hasFlag(argv, '--inspect') });
    return;
  }

  if (
    command === 'setup' ||
    command === '--setup' ||
    command === 'config' ||
    command === '--config' ||
    command === 'login' ||
    command === 'auth' ||
    command === 'init'
  ) {
    await ensureProviderConfigured('setup');
    return;
  }

  if (command === 'logout' || command === 'signout' || command === 'deauth') {
    printLogout(logoutUser());
    return;
  }

  if (command === 'm0') {
    const { runM0Gate } = await import('../m0/run.js');
    const report = await runM0Gate(createLlmClient);
    console.log(stringifySafe(report));
    process.exitCode = report.passed ? 0 : 1;
    return;
  }

  if (command === 'check' || command === 'c' || command === 'run' || command === 'test') {
    await runCheck(parseCheckOptions(argv, 3));
    return;
  }

  if (command === 'eval') {
    const evalOptions = parseEvalOptions(argv, 3);
    const result = await evalSkill(evalOptions);
    enforceQuality(result.result.verdict, readFailOn(argv));
    if (argv.includes('--markdown')) {
      console.log(formatMarkdownReport(result));
    } else {
      console.log(stringifySafe(result));
    }
    return;
  }

  if (command === 'verify') {
    const { path: resultPath, index: inputIndex } = findInputArgument(argv, 3);
    if (!resultPath) {
      throw new ValidationError('Usage: skillcheck verify <result.json> [--sample N | --badge]');
    }
    assertKnownOptions(argv, 3, ['--sample'], ['--badge'], inputIndex);
    const badge = hasFlag(argv, '--badge');
    if (badge && readOption(argv, '--sample') !== undefined) {
      throw new ValidationError('--badge reruns the full saved suite. Remove --sample to continue.');
    }
    const result = await verifyResult(badge
      ? { resultPath, badge }
      : { resultPath, sample: readNumberOption(argv, '--sample', 3, MAX_TASKS) });
    console.log(stringifySafe(result));
    if (badge && !result.passed) {
      console.error('No badge issued. The rerun must reach HELPS with an effect inside the saved interval.');
      process.exitCode = 3;
    }
    return;
  }

  if (command === 'corpus') {
    const subcommand = argv[3];
    if (subcommand !== 'run') {
      throw new ValidationError('Usage: skillcheck corpus run --corpus corpus.json [--results dir]');
    }
    const { runCorpus } = await import('../corpus.js');
    const result = await runCorpus(parseCorpusRunOptions(argv));
    console.log(stringifySafe(result));
    return;
  }

  if (command === 'rot') {
    const { runRot } = await import('../rot.js');
    const result = await runRot(parseRotOptions(argv));
    console.log(stringifySafe(result));
    return;
  }

  if (command === 'matrix' || command === 'compare') {
    const { parseMatrixOptions, runMatrix } = await import('./matrix.js');
    const options = parseMatrixOptions(argv);
    await validateSkillInput(options.inputPath);
    await ensureProviderConfigured(options.json ? 'unattended' : 'auto');
    await runMatrix(options);
    return;
  }

  if (command === 'watch') {
    const { path: inputPath, index: inputIndex } = findInputArgument(argv, 3);
    if (!inputPath) {
      throw new ValidationError('Usage: skillcheck watch <path-to-skill-file>\nExample: skillcheck watch ./SKILL.md');
    }
    assertKnownOptions(argv, 3, ['--tasks', '--trials'], [], inputIndex);
    const { runWatch } = await import('../watch.js');
    await runWatch({
      inputPath,
      tasks: readNumberOption(argv, '--tasks', 3, MAX_TASKS),
      trials: readNumberOption(argv, '--trials', 2, MAX_TRIALS)
    });
    return;
  }

  if (command === 'hook') {
    const subcommand = argv[3];
    if (subcommand === 'install') {
      const res = installGitHook();
      console.log(`\n  ${paint.ok(SYM.tick)} ${paint.bold('Git hook installed')} ${paint.dim(`at ${singleLine(res.path)}`)}`);
      console.log(`  ${paint.dim('Pre-commit will now automatically evaluate staged agent prompts and reject regressions.')}\n`);
      return;
    }
    if (subcommand === 'run') {
      const check = await runPreCommitCheck({ strict: hasFlag(argv, '--strict') });
      if (!check.passed) {
        console.error(`\n  ${paint.err(SYM.cross)} ${paint.bold('Pre-commit check failed')}\n  ${singleLine(check.message)}\n`);
        process.exitCode = 1;
        return;
      }
      console.log(`\n  ${paint.ok(SYM.tick)} ${singleLine(check.message)}\n`);
      return;
    }
    throw new ValidationError('Usage: skillcheck hook [install|run] [--strict]');
  }

  if (command === 'completion') {
    const shell = argv[3] ?? detectShell();
    if (shell !== 'bash' && shell !== 'zsh' && shell !== 'fish') {
      throw new ValidationError(`Completion shell must be one of bash, zsh, fish (got "${shell}")`);
    }
    process.stdout.write(generateCompletionScript(shell));
    return;
  }

  // Not an explicit subcommand: handle `skillcheck ./SKILL.md` or `skillcheck --explain ./SKILL.md`
  const { path: inputPath } = findInputArgument(argv, 2);
  if (inputPath) {
    if (existsSync(inputPath)) {
      await runCheck(parseCheckOptions(argv, 2));
      return;
    }
    const looksLikePath =
      inputPath.includes('/') || inputPath.includes('\\') || inputPath.startsWith('.') || /\.md$/i.test(inputPath);
    if (looksLikePath) {
      throw new ValidationError(`Path not found: ${inputPath}\nGive me a Markdown (.md) skill file, or a folder containing one.`);
    }
  }

  if (command.startsWith('-')) {
    await runCheck(parseCheckOptions(argv, 2));
    return;
  }

  const KNOWN_COMMANDS = ['check', 'demo', 'matrix', 'setup', 'logout', 'eval', 'verify', 'corpus', 'rot', 'help', 'version', ...Object.keys(commandUsage)];
  const suggestion = findClosestCommand(command, KNOWN_COMMANDS);
  const didYouMean = suggestion ? `\nDid you mean: \`skillcheck ${suggestion}\`?` : '';

  throw new ValidationError(`Unknown command: ${command}${didYouMean}\nRun \`skillcheck --help\` to see available commands.`);
}
