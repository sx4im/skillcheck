import { singleLine } from '../core/security/output.js';
import { CancelledError } from '../errors.js';
import { directoryHasMarkdown, isMarkdownFile, supportedSkillFilesText, validateSkillInput } from '../cli/input.js';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { exitOnInterrupt, withRawMode } from './terminal.js';
import { SYM, layoutWidth, padDisplay, paint, truncateDisplay, visibleWidth } from './theme.js';
import { bannerLines, printBanner } from './banner.js';

export { validateSkillInput, directoryHasMarkdown, supportedSkillFilesText };

export { CancelledError, exitOnInterrupt };

export interface PickerEntry {
  label: string;
  fullPath: string;
  kind: 'parent' | 'directory' | 'file';
  runnable: boolean;
  note: string;
}

async function listPickerEntries(currentDir: string): Promise<PickerEntry[]> {
  const entries = await readdir(currentDir, { withFileTypes: true });
  const parent = path.dirname(currentDir);
  const mapped = await Promise.all(
    entries
      .filter((entry) => entry.name !== 'node_modules' && entry.name !== '.git')
      .map(async (entry): Promise<PickerEntry> => {
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          const hasMd = await directoryHasMarkdown(fullPath);
          return {
            label: `${entry.name}/`,
            fullPath,
            kind: 'directory',
            runnable: false,
            note: hasMd ? 'folder · has .md' : 'folder'
          };
        }
        const isMd = entry.isFile() && isMarkdownFile(entry.name);
        return {
          label: entry.name,
          fullPath,
          kind: 'file',
          runnable: isMd,
          note: isMd ? 'markdown' : 'not .md'
        };
      })
  );

  return [
    {
      label: '../',
      fullPath: parent,
      kind: 'parent',
      runnable: false,
      note: 'back'
    },
    ...mapped.sort((a, b) => {
      if (a.kind !== b.kind) {
        return a.kind === 'directory' ? -1 : 1;
      }
      if (a.kind === 'file' && a.runnable !== b.runnable) {
        return a.runnable ? -1 : 1;
      }
      return a.label.localeCompare(b.label);
    })
  ];
}

export function visibleWindow<T>(items: T[], selected: number, size: number): { items: T[]; offset: number } {
  const offset = Math.max(0, Math.min(selected - Math.floor(size / 2), Math.max(0, items.length - size)));
  return { items: items.slice(offset, offset + size), offset };
}

// Move a selection by delta with wraparound past either end. The one navigation
// primitive behind every list UI (picker, effort menu, generic menu).
export function wrapIndex(selected: number, delta: number, length: number): number {
  return (selected + delta + length) % length;
}

export function filterPickerEntries(entries: PickerEntry[], query: string): PickerEntry[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return entries;

  return entries.filter((entry) => {
    if (entry.kind === 'parent') return true;
    return entry.label.toLowerCase().includes(clean);
  });
}

export function pickerLines(
  currentDir: string, entries: PickerEntry[], selected: number, message?: string, filter = '',
  width = layoutWidth(process.stdout, 100), height = process.stdout.rows || 24
): string[] {
  const lines: string[] = [];
  const compact = width < 52;
  if (height >= 18) lines.push(...bannerLines());
  if (height >= 6) lines.push(`  ${paint.accent('1/2')}  ${paint.bold('Choose a skill file')}`);
  if (height >= 8) {
    const dir = singleLine(currentDir);
    lines.push(paint.dim('  ' + (visibleWidth(dir) <= width - 2 ? dir : '…/' + path.basename(dir))));
  }
  if (filter) lines.push(`  ${paint.accent('Filter')}  ${paint.bold(filter)}`);
  if (message) lines.push(`  ${paint.warn(message)}`);
  if (height >= 12) lines.push('');
  const count = Math.max(1, Math.min(20, height - lines.length - 2));
  const window = visibleWindow(entries, selected, count);
  const labelWidth = Math.min(64, width - (compact ? 4 : 22));
  for (const [index, entry] of window.items.entries()) {
    const active = window.offset + index === selected;
    const pointer = active ? paint.accent(SYM.pointer) : ' ';
    const style = entry.kind !== 'file' ? paint.accent : entry.runnable ? paint.ok : paint.dim;
    const label = truncateDisplay(singleLine(entry.label), labelWidth);
    const note = compact ? '' : '  ' + paint.dim(entry.note);
    lines.push(`  ${pointer} ${padDisplay(active ? paint.bold(label) : style(label), labelWidth)}${note}`);
  }
  if (lines.length + 1 < height) lines.push('');
  const position = `${selected + 1}/${entries.length}`;
  const keys = compact ? '↑↓ Enter Esc' : '↑↓ move · Enter select · Esc ' + (filter ? 'clear' : 'quit');
  const hint = width >= 65 ? 'Type to filter · ' : '';
  lines.push(`  ${paint.accent(position)}  ${paint.dim(hint + keys)}`);
  return lines.slice(-height).map((line) => truncateDisplay(line, width));
}

export async function selectSkillPath(startDir = process.cwd()): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error(`Please give me a path to ${supportedSkillFilesText()}.`);
  }

  let currentDir = path.resolve(startDir);
  let rawEntries = await listPickerEntries(currentDir);
  let selected = 0;
  let message: string | undefined;
  let chosen: string | undefined;
  let filter = '';

  await withRawMode(async (readKey) => {
    const draw = () => {
      const entries = filterPickerEntries(rawEntries, filter);
      const lines = pickerLines(currentDir, entries, selected, message, filter);
      process.stdout.write(`\x1b[2J\x1b[H${lines.join('\n')}`);
      return entries;
    };
    process.stdout.on('resize', draw);
    try {
      for (;;) {
        const entries = draw();
        const { input, key } = await readKey();
        message = undefined;
        if ((key.ctrl && key.name === 'c') || (filter === '' && input === 'q') || (filter === '' && key.name === 'escape')) {
          throw new CancelledError('Selection cancelled.');
        }
        if (key.name === 'escape') {
          filter = '';
          selected = 0;
          continue;
        }
        if (key.name === 'backspace') {
          filter = filter.slice(0, -1);
          selected = 0;
          continue;
        }
        if (key.name === 'up' || (filter === '' && input === 'k')) {
          selected = wrapIndex(selected, -1, Math.max(1, entries.length));
          continue;
        }
        if (key.name === 'down' || (filter === '' && input === 'j')) {
          selected = wrapIndex(selected, 1, Math.max(1, entries.length));
          continue;
        }
        if (key.name !== 'return') {
          if (input && input.length === 1 && !key.ctrl && /^[\w.\- /]$/.test(input)) {
            filter += input;
            // The parent stays reachable, but Enter should open the first match.
            selected = filterPickerEntries(rawEntries, filter).length > 1 ? 1 : 0;
          }
          continue;
        }

        const entry = entries[selected];
        if (!entry) {
          continue;
        }
        if (entry.kind === 'parent' || entry.kind === 'directory') {
          try {
            rawEntries = await listPickerEntries(entry.fullPath);
            currentDir = entry.fullPath;
            selected = 0;
            filter = '';
          } catch (error) {
            const denied = (error as NodeJS.ErrnoException).code === 'EACCES';
            message = denied ? 'Permission denied.' : 'Cannot open that folder.';
          }
          continue;
        }
        if (entry.runnable) {
          chosen = entry.fullPath;
          break;
        }
        message = 'Pick .md, .mdc or .cursorrules.';
      }
    } finally {
      process.stdout.off('resize', draw);
    }
  }, { altScreen: true });

  printBanner();
  const shown = path.relative(process.cwd(), chosen!) || chosen!;
  console.log(`  ${paint.ok(SYM.tick)} ${paint.bold('Skill file')}  ${singleLine(shown)}\n`);
  return chosen!;
}
