import { on } from 'node:events';
import process from 'node:process';
import { emitKeypressEvents } from 'node:readline';
import { visibleWidth } from './theme.js';

export function terminalColumns(stream: { columns?: number }): number {
  return stream.columns || 80;
}

export function clearFrame(rows: number): void {
  if (rows > 0) process.stdout.write(`\x1b[${rows}A\r\x1b[0J`);
}

export function drawLines(lines: string[], previousRows: number): number {
  clearFrame(previousRows);
  process.stdout.write(lines.map((line) => `\x1b[2K${line}`).join('\n') + '\n');
  const columns = terminalColumns(process.stdout);
  // ponytail: These menus use fixed copy and model IDs. Count display cells
  // with a Unicode width library if menu labels start needing wide glyphs.
  return lines.reduce((rows, line) => rows + Math.max(1, Math.ceil(visibleWidth(line) / columns)), 0);
}

interface Keypress {
  name?: string;
  ctrl?: boolean;
}

export type ReadKey = () => Promise<{ input: string; key: Keypress }>;

export async function withRawMode<T>(
  action: (readKey: ReadKey) => Promise<T>,
  options: { altScreen?: boolean } = {}
): Promise<T> {
  const stdin = process.stdin;
  const wasRaw = stdin.isRaw === true;
  emitKeypressEvents(stdin);
  // A single paste can emit several keypresses before the current frame redraws.
  const keypresses = on(stdin, 'keypress');
  const readKey: ReadKey = async () => {
    const { value } = await keypresses.next();
    const [input, key] = value as [string | undefined, Keypress];
    return { input: input ?? '', key };
  };

  try {
    stdin.setRawMode(true);
    stdin.resume();
    process.stdout.write(options.altScreen ? '\x1b[?1049h\x1b[?25l' : '\x1b[?25l');
    return await action(readKey);
  } finally {
    await keypresses.return?.();
    stdin.setRawMode(wasRaw);
    stdin.pause();
    process.stdout.write(options.altScreen ? '\x1b[?25h\x1b[?1049l' : '\x1b[?25h');
  }
}

// Register Ctrl-C cleanup that exits with the conventional "user backed out"
// code; returns an unregister for normal completion paths.
export function exitOnInterrupt(cleanup: () => void): () => void {
  const onInterrupt = () => {
    cleanup();
    process.exit(130);
  };
  process.once('SIGINT', onInterrupt);
  return () => process.removeListener('SIGINT', onInterrupt);
}
