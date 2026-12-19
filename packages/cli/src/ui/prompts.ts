import { singleLine } from '../core/security/output.js';
import process from 'node:process';
import { createInterface } from 'node:readline/promises';
import { SYM, layoutWidth, padDisplay, paint, truncateDisplay, visibleWidth } from './theme.js';
import { CancelledError, visibleWindow, wrapIndex } from './picker.js';
import { clearFrame, drawLines, terminalColumns, withRawMode } from './terminal.js';

export async function promptText(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

export async function promptSecret(question: string): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    return promptText(question);
  }

  return new Promise<string>((resolve, reject) => {
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw === true;
    stdin.resume();
    stdin.setRawMode(true);
    let value = '';

    const render = () => {
      const width = Math.max(1, terminalColumns(process.stdout) - 1);
      const label = visibleWidth(question) <= width ? question : truncateDisplay('API key: ', width);
      const masked = '•'.repeat(Math.min(value.length, 48, width - visibleWidth(label)));
      process.stdout.write(`\r\x1b[2K${label}${paint.dim(masked)}`);
    };

    const settle = (error?: Error) => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(wasRaw);
      stdin.pause();
      process.stdout.write('\n');
      if (error) {
        reject(error);
      } else {
        resolve(value.trim());
      }
    };

    const onData = (chunk: Buffer) => {
      for (const char of chunk.toString('utf8')) {
        if (char === '\u0003') {
          settle(new CancelledError('Setup cancelled.'));
          return;
        }
        if (char === '\r' || char === '\n') {
          settle();
          return;
        }
        if (char === '\u007f' || char === '\b') {
          value = value.slice(0, -1);
          continue;
        }
        if (char >= ' ') {
          value += char;
        }
      }
      render();
    };

    render();
    stdin.on('data', onData);
  });
}

export function printKeyChecking(): void {
  process.stdout.write(`${paint.dim('Verifying your key…')} `);
}

interface EffortLevel {
  key: string;
  name: string;
  tasks: number;
  trials: number;
  blurb: string;
}

const BASE_SECONDS = 120;
const SECONDS_PER_CALL = 4.8;

function callsFor(tasks: number, trials: number): number {
  return 1 + tasks * trials * 4;
}

export function estimateLabel(tasks: number, trials: number): string {
  const seconds = BASE_SECONDS + callsFor(tasks, trials) * SECONDS_PER_CALL;
  if (seconds < 60) {
    return `~${Math.max(15, Math.round(seconds / 10) * 10)} sec`;
  }
  const minutes = seconds / 60;
  const low = Math.max(1, Math.floor(minutes));
  const high = Math.max(low, Math.ceil(minutes));
  return low === high ? `~${low} min` : `~${low}–${high} min`;
}

const EFFORT_LEVELS: EffortLevel[] = [
  { key: '1', name: 'Quick', tasks: 2, trials: 1, blurb: 'exploratory' },
  { key: '2', name: 'Standard', tasks: 3, trials: 3, blurb: 'small sample' },
  { key: '3', name: 'Thorough', tasks: 5, trials: 3, blurb: 'broader coverage' }
];

export interface EffortChoice {
  tasks: number;
  trials: number;
  label: string;
  estimate: string;
}

function effortChoice(level: EffortLevel): EffortChoice {
  return { tasks: level.tasks, trials: level.trials, label: level.name, estimate: estimateLabel(level.tasks, level.trials) };
}

function effortMenuLines(selected: number, eyebrow: string): string[] {
  const width = layoutWidth(process.stdout, 100);
  const height = process.stdout.rows || 24;
  const lines = [`  ${paint.accent(eyebrow)}  ${paint.bold('Choose effort')}`];
  if (height >= 9) lines.push(`  ${paint.dim('More tasks cover more cases and use more model calls.')}`, '');
  for (const [index, level] of EFFORT_LEVELS.entries()) {
    const active = index === selected;
    const pointer = active ? paint.accent(SYM.pointer) : ' ';
    const name = (active ? paint.bold : paint.dim)(level.name.padEnd(9));
    const scope = width < 48 ? `${level.tasks} × ${level.trials}` : `${level.tasks} tasks × ${level.trials} trial${level.trials > 1 ? 's' : ''}`.padEnd(19);
    const cost = width < 48 ? `${callsFor(level.tasks, level.trials)} calls` : estimateLabel(level.tasks, level.trials);
    const blurb = active && width >= 66 ? paint.dim('  ' + level.blurb) : '';
    lines.push(`  ${pointer} ${name} ${scope}  ${paint.accent(cost)}${blurb}`);
  }
  if (height >= 9) lines.push('');
  lines.push(paint.dim('  ↑↓ choose · Enter run · Esc quit'));
  return lines.map((line) => truncateDisplay(line, width));
}

export async function runMenuSelectionLoop(
  itemCount: number,
  initialIndex: number,
  render: (selected: number, query?: string) => string[],
  options?: {
    cancelOnQ?: boolean;
    onInput?: (input: string) => number | undefined;
    filter?: (query: string) => number;
  }
): Promise<number> {
  let selected = initialIndex;
  let available = itemCount;
  let query: string | undefined;
  let frameRows = 0;
  const draw = () => {
    frameRows = drawLines(render(selected, query), frameRows);
  };
  const applyFilter = (text?: string) => {
    query = text;
    available = options?.filter?.(query ?? '') ?? itemCount;
    selected = 0;
    draw();
  };

  await withRawMode(async (readKey) => {
    try {
      draw();
      for (;;) {
        const { input, key } = await readKey();
        if (key.ctrl && key.name === 'c') {
          throw new CancelledError('Selection cancelled.');
        }
        if (query === undefined && (key.name === 'escape' || (options?.cancelOnQ && input === 'q'))) {
          throw new CancelledError('Selection cancelled.');
        }
        if (options?.filter) {
          if (query === undefined && input === '/') {
            applyFilter('');
            continue;
          }
          if (query !== undefined) {
            if (key.name === 'escape') {
              applyFilter();
              continue;
            }
            if (key.name === 'backspace') {
              applyFilter(query.slice(0, -1));
              continue;
            }
            if (!key.ctrl && input && /^[\p{L}\p{N}_ .:/+-]+$/u.test(input)) {
              applyFilter(query + input);
              continue;
            }
          }
        }
        if (available === 0) continue;
        const up = key.name === 'up' || (query === undefined && input === 'k');
        const down = key.name === 'down' || (query === undefined && input === 'j');
        if (up || down) {
          selected = wrapIndex(selected, up ? -1 : 1, available);
          draw();
          continue;
        }
        const jump = query === undefined ? options?.onInput?.(input) : undefined;
        if (jump !== undefined) {
          selected = jump;
          break;
        }
        if (key.name === 'return') {
          break;
        }
      }
    } finally {
      clearFrame(frameRows);
    }
  });

  return selected;
}

export async function selectEffort(eyebrow = 'Step 2 of 2'): Promise<EffortChoice> {
  const defaultIndex = 1;
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    return effortChoice(EFFORT_LEVELS[defaultIndex]!);
  }

  const selected = await runMenuSelectionLoop(
    EFFORT_LEVELS.length,
    defaultIndex,
    (index) => effortMenuLines(index, eyebrow),
    {
      cancelOnQ: true,
      onInput: (input) => {
        const jump = EFFORT_LEVELS.findIndex((level) => level.key === input);
        return jump === -1 ? undefined : jump;
      }
    }
  );

  const chosen = EFFORT_LEVELS[selected]!;
  const choice = effortChoice(chosen);
  const scope = `${chosen.tasks} tasks × ${chosen.trials} trial${chosen.trials > 1 ? 's' : ''}`;
  console.log(`  ${paint.ok(SYM.tick)} ${paint.bold('Effort')}      ${singleLine(chosen.name)} ${paint.dim(`${SYM.dot} ${scope}`)} ${paint.accent(`[${choice.estimate}]`)}\n`);
  return choice;
}

export interface MenuOption<T = string> {
  key: string;
  name: string;
  value: T;
  blurb?: string;
}

export async function selectMenuOption<T = string>(
  title: string,
  subtitle: string,
  options: MenuOption<T>[],
  settings?: { searchable: boolean }
): Promise<T> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    return options[0]!.value;
  }

  let matching = options;
  const filter = (query: string): number => {
    const needle = query.trim().toLowerCase();
    matching = needle ? options.filter(({ name }) => name.toLowerCase().includes(needle)) : options;
    return matching.length;
  };
  const renderLines = (selected: number, query?: string): string[] => {
    const width = layoutWidth(process.stdout, 108);
    const height = process.stdout.rows || 24;
    const lines: string[] = [];
    lines.push(`  ${paint.accent(SYM.diamond)} ${paint.bold(title)}`);
    if (subtitle && height >= 10) {
      lines.push(`  ${paint.dim(subtitle)}`);
    }
    if (query !== undefined) {
      lines.push(`  ${paint.accent('Search')} ${paint.bold(singleLine(query))} ${paint.dim(`${SYM.dot} ${matching.length} matches`)}`);
    }
    if (height >= 10) lines.push('');

    const maxLines = Math.max(1, Math.min(14, height - lines.length - 3));
    const window = visibleWindow(matching, selected, maxLines);
    const offset = window.offset;
    const visible = window.items;
    if (matching.length === 0) lines.push(`  ${paint.dim('No matches')}`);

    for (const [index, option] of visible.entries()) {
      const realIndex = offset + index;
      const active = realIndex === selected;
      const pointer = active ? paint.accent(SYM.pointer) : ' ';
      const name = active ? paint.bold(singleLine(option.name)) : paint.dim(singleLine(option.name));
      const blurb = option.blurb ? ` ${paint.dim(`(${option.blurb})`)}` : '';
      lines.push(`  ${pointer} ${blurb ? padDisplay(name, 28) + blurb : name}`);
    }

    const position = matching.length ? `${selected + 1}/${matching.length}  ` : '';
    const searchHelp = query !== undefined ? 'Esc clear' : settings?.searchable ? '/ search' : 'Esc quit';
    lines.push(paint.dim(`  ${position}${searchHelp} · ↑↓ move · Enter choose`));
    return lines.map((line) => truncateDisplay(line, width));
  };

  const selected = await runMenuSelectionLoop(
    options.length,
    0,
    renderLines,
    {
      cancelOnQ: true,
      filter: settings?.searchable ? filter : undefined,
      onInput: (input) => {
        const jump = options.findIndex((opt) => opt.key === input);
        return jump === -1 ? undefined : jump;
      }
    }
  );

  const chosen = matching[selected]!;
  console.log(`  ${paint.ok(SYM.tick)} ${paint.bold(title)}  ${singleLine(chosen.name)}\n`);
  return chosen.value;
}
