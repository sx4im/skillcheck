import { singleLine } from '../core/security/output.js';
import type { EvalResult } from '../eval.js';
import { copyToClipboardOsc52, formatPrMarkdown } from './clipboard.js';
import { visibleWindow, wrapIndex } from './picker.js';
import { withRawMode } from './terminal.js';
import {
  SYM, boxEdge, boxRow, formatPercent, layoutWidth, padDisplay, paint, signedPp,
  truncateDisplay, visibleWidth, wrapText
} from './theme.js';

function taskList(result: EvalResult, selected: number, count: number, width: number): string[] {
  const { items, offset } = visibleWindow(result.tasks, selected, count);
  return items.map((task, index) => {
    const active = offset + index === selected;
    const delta = (task.with_skill_pass_rate - task.no_skill_pass_rate) * 100;
    const color = delta > 0 ? paint.ok : delta < 0 ? paint.err : paint.dim;
    const change = color(signedPp(delta));
    const room = width - visibleWidth(change) - 4;
    const label = truncateDisplay(`${offset + index + 1}  ${singleLine(task.prompt)}`, room);
    const pointer = active ? paint.accent(SYM.pointer) : ' ';
    return `${pointer} ${padDisplay(active ? paint.bold(label) : label, room)}  ${change}`;
  });
}

function inspectorPage(result: EvalResult, selected: number, width: number, height: number, page: number) {
  const task = result.tasks[selected];
  const inner = width - 4;
  const position = `Task ${selected + 1}/${result.tasks.length}`;
  if (!task || height < 9 || width < 26) {
    const lines = [task ? position : 'No tasks', 'Enlarge terminal', 'q return'];
    return { lines: lines.slice(0, height).map((line) => truncateDisplay(line, width)), pages: 1 };
  }

  const withRate = formatPercent(task.with_skill_pass_rate);
  const withoutRate = formatPercent(task.no_skill_pass_rate);
  const delta = signedPp((task.with_skill_pass_rate - task.no_skill_pass_rate) * 100);
  const rates = inner >= 45 ? `With Skill  ${withRate}    Without Skill  ${withoutRate}` : `A ${withRate}  B ${withoutRate}`;
  const header = `${paint.bold('Skillcheck Lens')}  ${singleLine(result.skill.name)}`;
  const lines = [boxEdge(width, 'top'), boxRow(width, header)];
  const listSize = Math.min(10, Math.floor((height - 9) / 2));
  if (listSize > 0) {
    for (const text of taskList(result, selected, listSize, inner)) lines.push(boxRow(width, text));
    lines.push(boxEdge(width, 'mid'));
  }
  lines.push(boxRow(width, paint.bold(`${position}  ${delta}`)), boxRow(width, paint.accent(rates)));

  const detail = [
    ...wrapText('Prompt  ' + singleLine(task.prompt), inner),
    ...wrapText('Criterion  ' + singleLine(task.criterion), inner)
  ];
  // Keep the footer stationary and page arbitrarily long prompts inside the frame.
  const room = Math.min(height - lines.length - 2, Math.max(5, detail.length));
  const pages = Math.ceil(detail.length / room);
  const current = Math.min(page, pages - 1);
  for (let i = 0; i < room; i++) lines.push(boxRow(width, detail[current * room + i] ?? ''));
  lines.push(boxEdge(width, 'bottom'));
  const paging = pages > 1 ? `  ←→ ${current + 1}/${pages}` : '';
  const controls = width >= 59 ? '↑↓ or j/k task  c copy PR markdown  q return' : '↑↓ task  c copy  q quit';
  lines.push(paint.dim(truncateDisplay(pages > 1 && width < 38 ? `↑↓ task  q quit${paging}` : controls + paging, width)));
  return { lines, pages };
}

export function renderInspectorScreen(
  result: EvalResult, selected: number, width = layoutWidth(process.stdout, 110), height = process.stdout.rows || 24, page = 0
): string[] {
  return inspectorPage(result, selected, width, height, page).lines;
}

export async function openInspector(result: EvalResult): Promise<void> {
  if (!process.stdin.isTTY || !process.stdout.isTTY || !result.tasks.length) return;

  await withRawMode(async (readKey) => {
    let selected = 0;
    let page = 0;
    let pages = 1;
    const draw = () => {
      const view = inspectorPage(result, selected, layoutWidth(process.stdout, 110), process.stdout.rows || 24, page);
      pages = view.pages;
      page = Math.min(page, pages - 1);
      process.stdout.write(`\x1b[2J\x1b[H${view.lines.join('\n')}`);
    };
    process.stdout.on('resize', draw);
    try {
      for (;;) {
        draw();
        const { input, key } = await readKey();
        if ((key.ctrl && key.name === 'c') || key.name === 'escape' || input === 'q') break;
        const up = key.name === 'up' || input === 'k';
        if (up || key.name === 'down' || input === 'j') {
          selected = wrapIndex(selected, up ? -1 : 1, result.tasks.length);
          page = 0;
        } else if (key.name === 'left' || key.name === 'right') {
          page = wrapIndex(page, key.name === 'left' ? -1 : 1, pages);
        } else if (input === 'c') {
          copyToClipboardOsc52(formatPrMarkdown(result));
        }
      }
    } finally {
      process.stdout.off('resize', draw);
    }
  }, { altScreen: true });
}
