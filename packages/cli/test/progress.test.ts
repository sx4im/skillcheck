import { describe, expect, it, vi } from 'vitest';
import { formatElapsed, formatProgressBar, formatDualArmBar, startProgress } from '../src/ui/progress.js';
import { stripAnsi, visibleWidth } from '../src/ui/theme.js';

describe('progress telemetry', () => {
  it('formats elapsed time into human readable format', () => {
    expect(formatElapsed(500)).toBe('0s');
    expect(formatElapsed(12000)).toBe('12s');
    expect(formatElapsed(65000)).toBe('1m 05s');
    expect(formatElapsed(125000)).toBe('2m 05s');
  });

  it('renders progress bar with exact ratio', () => {
    const half = formatProgressBar(5, 10, 10);
    expect(half).toContain('▰▰▰▰▰');
    expect(half).toContain('▱▱▱▱▱');

    const full = formatProgressBar(10, 10, 10);
    expect(full).toContain('▰▰▰▰▰▰▰▰▰▰');
    expect(full).not.toContain('▱');

    const empty = formatProgressBar(0, 10, 10);
    expect(empty).toContain('▱▱▱▱▱▱▱▱▱▱');
    expect(empty).not.toContain('▰');
  });

  it('renders dual arm bar distinguishing Arm A (with skill) and Arm B (without skill)', () => {
    const dual = formatDualArmBar(4, 2, 8, 8);
    expect(dual).toContain('A:');
    expect(dual).toContain('B:');
  });

  it('keeps both arm counts on a single narrow progress row', () => {
    const { columns, isTTY } = process.stderr;
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    Object.assign(process.stderr, { columns: 32, isTTY: true });
    const progress = startProgress();
    try {
      progress.update({ phase: 'running', completed: 14, total: 30, withSkillCompleted: 7, noSkillCompleted: 7 });
      const frame = String(write.mock.lastCall?.[0]).trimStart();
      expect(visibleWidth(frame)).toBeLessThan(32);
      expect(stripAnsi(frame)).toContain('A:7/15');
      expect(stripAnsi(frame)).toContain('B:7/15');
    } finally {
      progress.finish();
      write.mockRestore();
      Object.assign(process.stderr, { columns, isTTY });
    }
  });

  it.each(['finish', 'fail'] as const)('fits completed rows at 20 columns on %s', (settle) => {
    const { columns, isTTY } = process.stderr;
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    Object.assign(process.stderr, { columns: 20, isTTY: true });
    const progress = startProgress();
    try {
      progress.update({ phase: 'running', completed: 10, total: 10 });
      progress.update({ phase: 'grading' });
      progress[settle]();
      for (const [line] of write.mock.calls) expect(visibleWidth(String(line).trim())).toBeLessThan(20);
    } finally {
      progress.fail();
      write.mockRestore();
      Object.assign(process.stderr, { columns, isTTY });
    }
  });

  it.each([true, false])('ignores late telemetry and duplicate settlement after failure (TTY %s)', (isTTY) => {
    const previous = process.stderr.isTTY;
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    Object.assign(process.stderr, { isTTY });
    vi.useFakeTimers();
    const progress = startProgress();
    try {
      progress.update({ phase: 'running' });
      progress.fail();
      const settled = write.mock.calls.length;
      progress.update({ phase: 'grading' });
      progress.finish();
      progress.fail();
      vi.advanceTimersByTime(200);
      expect(write).toHaveBeenCalledTimes(settled);
    } finally {
      progress.fail();
      vi.useRealTimers();
      write.mockRestore();
      Object.assign(process.stderr, { isTTY: previous });
    }
  });
});
