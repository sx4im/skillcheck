import process from 'node:process';
import { exitOnInterrupt, terminalColumns } from './terminal.js';
import { SPINNER_FRAMES, SYM, epaint, truncateDisplay, visibleWidth } from './theme.js';
import type { ProgressPhase, ProgressUpdate } from '../types.js';

const PHASE_LABELS: Record<ProgressPhase, { active: string; done: string; short: string }> = {
  generating: { active: 'Generating evaluation tasks', done: 'Evaluation tasks ready', short: 'Tasks' },
  running: { active: 'Running trials', done: 'Trials complete', short: 'Trials' },
  grading: { active: 'Grading outputs', done: 'Grading complete', short: 'Grading' },
  scoring: { active: 'Scoring results', done: 'Results scored', short: 'Scoring' }
};

export function formatElapsed(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes}m ${String(seconds % 60).padStart(2, '0')}s` : `${seconds}s`;
}

export function formatProgressBar(completed: number, total: number, width = 16): string {
  const ratio = total > 0 ? completed / total : 0;
  const filled = Math.max(0, Math.min(width, Math.floor(ratio * width)));
  return `${epaint.accent(SYM.barOn.repeat(filled))}${epaint.dim(SYM.barOff.repeat(width - filled))}`;
}

export function formatDualArmBar(withCompleted: number, noCompleted: number, armTotal: number, width = 8): string {
  const barA = formatProgressBar(withCompleted, armTotal, width);
  const barB = formatProgressBar(noCompleted, armTotal, width);
  return `A:${barA} ${withCompleted}/${armTotal} ${SYM.dot} B:${barB} ${noCompleted}/${armTotal}`;
}

function indeterminateBar(frame: number, width = 16): string {
  const cycle = (width - 2) * 2;
  const pos = cycle > 0 ? frame % cycle : 0;
  const idx = pos < width - 2 ? pos : cycle - pos;
  const chars = Array.from({ length: width }, (_, i) => (i >= idx && i <= idx + 2 ? SYM.barOn : SYM.barOff));
  return `${epaint.accent(chars.join(''))}`;
}

export interface ProgressController {
  update: (event: ProgressUpdate) => void;
  finish: () => void;
  fail: () => void;
}

export function startProgress(): ProgressController {
  const stream = process.stderr;
  const startedAt = Date.now();
  let phaseStartedAt = startedAt;
  let current: ProgressUpdate = { phase: 'generating' };
  let settled = false;

  const doneLine = (update: ProgressUpdate, duration: number): string => {
    const count =
      typeof update.total === 'number' && update.total > 0 && (update.phase === 'running' || update.phase === 'grading')
        ? ` (${update.total}/${update.total})`
        : '';
    return `${epaint.ok(SYM.tick)} ${PHASE_LABELS[update.phase].done}${epaint.dim(`${count} ${SYM.dot} ${formatElapsed(duration)}`)}`;
  };

  if (!stream.isTTY) {
    let lastPhase: ProgressPhase | undefined;
    return {
      update: (event) => {
        if (!settled && event.phase !== lastPhase) {
          lastPhase = event.phase;
          stream.write(`${SYM.dot} ${PHASE_LABELS[event.phase].active}\n`);
        }
      },
      finish: () => {
        if (settled) return;
        settled = true;
        stream.write(`${SYM.tick} Analysis complete ${SYM.dot} ${formatElapsed(Date.now() - startedAt)}\n`);
      },
      fail: () => { settled = true; }
    };
  }

  const finishLine = (line: string) => {
    stream.write(`\r\x1b[2K${truncateDisplay(line, terminalColumns(stream) - 1)}\n`);
  };
  let frame = 0;
  const render = () => {
    const spinner = epaint.accent(SPINNER_FRAMES[frame % SPINNER_FRAMES.length]!);
    const labels = PHASE_LABELS[current.phase];
    const counted = typeof current.completed === 'number' && typeof current.total === 'number' && current.total > 0;
    const pct = counted ? Math.floor((current.completed! / current.total!) * 100) : 0;
    const hasDual =
      typeof current.withSkillCompleted === 'number' &&
      typeof current.noSkillCompleted === 'number' &&
      typeof current.total === 'number' &&
      current.total > 0;
    const armTotal = Math.floor((current.total ?? 0) / 2);

    let bar: string;
    let counts = '';
    if (hasDual && armTotal > 0) {
      bar = ` ${formatDualArmBar(current.withSkillCompleted!, current.noSkillCompleted!, armTotal, 6)}`;
      counts = ` A:${current.withSkillCompleted}/${armTotal} B:${current.noSkillCompleted}/${armTotal}`;
    } else if (counted) {
      bar = ` ${formatProgressBar(current.completed!, current.total!)} ${epaint.dim(`${current.completed}/${current.total} (${pct}%)`)}`;
      counts = ` ${current.completed}/${current.total}`;
    } else {
      bar = ` ${indeterminateBar(frame)}`;
    }
    const elapsed = epaint.dim(` ${SYM.dot} ${formatElapsed(Date.now() - startedAt)}`);
    const width = Math.max(1, terminalColumns(stream) - 1);
    let line = `${spinner} ${epaint.bold(labels.active)}${bar}${elapsed}`;
    if (visibleWidth(line) > width) {
      const compact = `${spinner} ${epaint.bold(labels.short)}${counts}`;
      const timed = compact + elapsed;
      line = visibleWidth(timed) <= width ? timed : truncateDisplay(compact, width);
    }
    stream.write(`\r\x1b[2K${line}`);
  };

  const timer = setInterval(() => {
    frame += 1;
    render();
  }, 80);

  const unregisterInterrupt = exitOnInterrupt(() => {
    clearInterval(timer);
    stream.write('\r\x1b[2K\x1b[?25h');
  });
  const settle = (): boolean => {
    if (settled) return false;
    settled = true;
    clearInterval(timer);
    unregisterInterrupt();
    return true;
  };

  stream.write('\x1b[?25l');
  render();

  return {
    update: (event: ProgressUpdate) => {
      if (settled) return;
      if (event.phase !== current.phase) {
        const now = Date.now();
        if (current.phase !== 'scoring') {
          finishLine(doneLine(current, now - phaseStartedAt));
        }
        phaseStartedAt = now;
      }
      current = event;
      render();
    },
    finish: () => {
      if (!settle()) return;
      finishLine(`${epaint.ok(SYM.tick)} ${epaint.bold('Analysis complete')} ${epaint.dim(`${SYM.dot} ${formatElapsed(Date.now() - startedAt)}`)}`);
      stream.write('\x1b[?25h');
    },
    fail: () => {
      if (!settle()) return;
      const phase = PHASE_LABELS[current.phase].active.toLowerCase();
      finishLine(`${epaint.err(SYM.cross)} ${epaint.dim(`Stopped while ${phase} ${SYM.dot} ${formatElapsed(Date.now() - startedAt)}`)}`);
      stream.write('\x1b[?25h');
    }
  };
}
