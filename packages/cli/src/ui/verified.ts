import { copyFile, mkdir, realpath, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { IoError } from '../errors.js';
import { currentVersion } from '../version.js';
import { escapeMarkdown } from './markdown-text.js';

export interface VerificationBadge {
  image: string;
  summary: string;
  markdown: string;
}

// Only these fields go into the public summary. The evaluation itself can
// include absolute paths, proprietary prompts, answers and local configuration.
interface Evidence {
  name: string;
  version: string;
  suiteHash: string;
  tasks: number;
  trials: number;
  runner: string;
  grader?: string;
  originalEffect: number;
  originalCi: [number, number];
  verifiedEffect: number;
  verifiedCi: [number, number];
}

function summaryText(data: Evidence): string {
  const row = (run: string, effect: number, ci: [number, number]) =>
    `| ${run} | +${effect} pp | +${ci[0]} to +${ci[1]} pp |`;
  return [
    '![SkillCheck Verified](./badge.svg)',
    '',
    '# ' + escapeMarkdown(data.name),
    '',
    `SkillCheck ${currentVersion()} repeated the full comparison on ${new Date().toISOString().slice(0, 10)}.`,
    `Each run used ${data.tasks} tasks and ${data.trials} ${data.trials === 1 ? 'trial' : 'trials'} per task, both with and without the skill.`,
    '',
    '| Run | Pass rate change | 95% interval |',
    '| --- | ---: | ---: |',
    row('Original', data.originalEffect, data.originalCi),
    row('Verification', data.verifiedEffect, data.verifiedCi),
    '',
    'Both intervals are above zero. The second change falls within the original interval. Values are in percentage points (pp).',
    '',
    '- **Runner model** ' + escapeMarkdown(data.runner),
    data.grader ? '- **Grader model** ' + escapeMarkdown(data.grader) : '- **Grading** Deterministic rules',
    '- **Skill hash** `' + data.version + '`',
    '- **Task suite hash** `' + data.suiteHash + '`',
    '',
    'This self-check covers only the listed inputs and models. It provides no independent certification or safety guarantee.',
    '[How SkillCheck measures the effect](https://github.com/sx4im/skillcheck/blob/main/METHODOLOGY.md)',
    ''
  ].join('\n');
}

export async function writeBadge(directory: string, data: Evidence): Promise<VerificationBadge> {
  // The result path is canonical. Resolve Windows short names in the working
  // directory as well so the Markdown never includes an expanded user profile.
  const base = await realpath(process.cwd());
  const image = path.join(directory, 'badge.svg');
  const summary = path.join(directory, 'README.md');
  const asset = createRequire(import.meta.url).resolve('#verified-badge');
  try {
    // Exclusive directory creation also prevents overwriting an earlier verification.
    await mkdir(directory);
    await writeFile(summary, summaryText(data), { flag: 'wx' });
    await copyFile(asset, image);
  } catch (cause) {
    throw new IoError('Could not write the verification summary and SVG to ' + directory, { cause });
  }
  const link = path.relative(base, directory).split(path.sep)
    .map(part => encodeURIComponent(part).replaceAll('(', '%28').replaceAll(')', '%29')).join('/');
  return { image, summary, markdown: `[![SkillCheck Verified](./${link}/badge.svg)](./${link}/README.md)` };
}
