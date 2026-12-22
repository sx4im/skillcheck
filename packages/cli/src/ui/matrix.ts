import type { MatrixEntry } from '../cli/matrix.js';
import { singleLine } from '../core/security/output.js';
import { layoutWidth, padDisplay, paint, signedPp, truncateDisplay, wrapText } from './theme.js';

export function formatMatrix(entries: MatrixEntry[], tasks: number, trials: number, lowSample: boolean): string {
  const width = layoutWidth(process.stdout, 100);
  const lines = [
    paint.bold('SkillCheck matrix'),
    ...wrapText(`${tasks} shared tasks × ${trials} trials per model and arm`, width)
  ];
  if (lowSample) lines.push(...wrapText('Small sample. Test more distinct prompts before deciding.', width).map(paint.warn));
  const nameWidth = width - 51;
  const wide = nameWidth >= 18;
  if (wide) lines.push('', paint.dim('Model'.padEnd(nameWidth) + '  Verdict    Effect       95% interval        Score'));
  for (const entry of entries) {
    const name = singleLine(entry.model);
    const effect = signedPp(entry.effectPp);
    const interval = entry.ciPp.map((value) => value.toFixed(1)).join(' to ');
    const score = entry.score.toFixed(1);
    const color = entry.verdict === 'helps' ? paint.ok : entry.verdict === 'harms' ? paint.err : paint.warn;
    const verdict = color(entry.verdict.toUpperCase());
    if (wide) {
      lines.push(`${padDisplay(truncateDisplay(name, nameWidth), nameWidth)}  ${padDisplay(verdict, 11)}${effect.padEnd(13)}${interval.padEnd(20)}${score.padStart(5)}`);
    } else {
      lines.push('', ...wrapText(name, width).map(paint.bold), `${verdict}  ${effect}`,
        ...wrapText(`95% CI ${interval} pp · Score ${score}/100`, width).map(paint.dim));
    }
  }
  return lines.map((line) => truncateDisplay(line, width)).join('\n');
}
