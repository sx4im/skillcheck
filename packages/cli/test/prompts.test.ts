import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CancelledError } from '../src/ui/picker.js';
import { runMenuSelectionLoop, selectEffort, selectMenuOption } from '../src/ui/prompts.js';
import type { ReadKey } from '../src/ui/terminal.js';

const { readKey } = vi.hoisted(() => ({ readKey: vi.fn<ReadKey>() }));

vi.mock('../src/ui/terminal.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/ui/terminal.js')>();
  return {
    ...actual,
    withRawMode: async <T>(action: (nextKey: ReadKey) => Promise<T>) => action(readKey)
  };
});

describe('prompts menu selection', () => {
  it('falls back to default effort in non-TTY environments', async () => {
    const origStdinTTY = process.stdin.isTTY;
    const origStdoutTTY = process.stdout.isTTY;
    try {
      (process.stdin as { isTTY?: boolean }).isTTY = false;
      (process.stdout as { isTTY?: boolean }).isTTY = false;

      const effort = await selectEffort();
      expect(effort.label).toBe('Standard');
      expect(effort.tasks).toBe(3);
      expect(effort.trials).toBe(3);
    } finally {
      (process.stdin as { isTTY?: boolean }).isTTY = origStdinTTY;
      (process.stdout as { isTTY?: boolean }).isTTY = origStdoutTTY;
    }
  });

  it('falls back to first option in non-TTY environments', async () => {
    const origStdinTTY = process.stdin.isTTY;
    const origStdoutTTY = process.stdout.isTTY;
    try {
      (process.stdin as { isTTY?: boolean }).isTTY = false;
      (process.stdout as { isTTY?: boolean }).isTTY = false;

      const value = await selectMenuOption('Pick a fruit', 'Subtitle', [
        { key: '1', name: 'Apple', value: 'apple' },
        { key: '2', name: 'Banana', value: 'banana' }
      ]);
      expect(value).toBe('apple');
    } finally {
      (process.stdin as { isTTY?: boolean }).isTTY = origStdinTTY;
      (process.stdout as { isTTY?: boolean }).isTTY = origStdoutTTY;
    }
  });

  describe('runMenuSelectionLoop', () => {
    beforeEach(() => {
      vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    });

    afterEach(() => {
      readKey.mockReset();
      vi.restoreAllMocks();
    });

    it('erases the previous wrapped frame, then clears the final frame on selection', async () => {
      readKey
        .mockResolvedValueOnce({ input: '', key: { name: 'down' } })
        .mockResolvedValueOnce({ input: '', key: { name: 'return' } });
      const columns = process.stdout.columns;
      process.stdout.columns = 40;
      try {
        const selected = await runMenuSelectionLoop(2, 0, (index) =>
          index === 0 ? ['A'.repeat(65), 'Next row'] : ['Short frame']
        );

        expect(selected).toBe(1);
        expect(process.stdout.write).toHaveBeenCalledWith('\x1b[3A\r\x1b[0J');
        expect(process.stdout.write).toHaveBeenCalledWith('\x1b[1A\r\x1b[0J');
      } finally {
        process.stdout.columns = columns;
      }
    });

    it('finds a free model beyond the visible window and keeps an empty search open', async () => {
      readKey
        .mockResolvedValueOnce({ input: '/', key: {} })
        .mockResolvedValueOnce({ input: 'missing-model', key: {} })
        .mockResolvedValueOnce({ input: '', key: { name: 'return' } })
        .mockResolvedValueOnce({ input: '', key: { name: 'escape' } })
        .mockResolvedValueOnce({ input: '/', key: {} })
        .mockResolvedValueOnce({ input: ':free', key: {} })
        .mockResolvedValueOnce({ input: '', key: { name: 'return' } });
      const names = [...Array.from({ length: 40 }, (_, index) => `vendor/model-${index}`), 'zeta/model:free'];
      const options = names.map((name, index) => ({ key: String(index + 1), name, value: name }));
      const stdin = process.stdin.isTTY;
      const stdout = process.stdout.isTTY;
      Object.assign(process.stdin, { isTTY: true });
      Object.assign(process.stdout, { isTTY: true });
      try {
        await expect(selectMenuOption('Select a model', '', options, { searchable: true })).resolves.toBe('zeta/model:free');
        expect(process.stdout.write).toHaveBeenCalledWith(expect.stringContaining('No matches'));
      } finally {
        Object.assign(process.stdin, { isTTY: stdin });
        Object.assign(process.stdout, { isTTY: stdout });
      }
    });

    it('navigates with arrows and selects on return', async () => {
      const keys = [
        { input: '', key: { name: 'down' } },
        { input: '', key: { name: 'down' } },
        { input: '', key: { name: 'up' } },
        { input: '', key: { name: 'return' } }
      ];
      readKey.mockImplementation(async () => {
        const next = keys.shift();
        if (!next) throw new Error('Unexpected keypress');
        return next;
      });

      const selected = await runMenuSelectionLoop(
        5,
        0,
        (idx) => [`item ${idx}`]
      );

      // 0 -> down (1) -> down (2) -> up (1) -> return => 1
      expect(selected).toBe(1);
    });

    it('wraps around index on boundaries with j and k', async () => {
      const keys = [
        { input: 'k', key: {} }, // 0 -> wraps to 2
        { input: '', key: { name: 'return' } }
      ];
      readKey.mockImplementation(async () => {
        const next = keys.shift();
        if (!next) throw new Error('Unexpected keypress');
        return next;
      });

      const selected = await runMenuSelectionLoop(
        3,
        0,
        (idx) => [`item ${idx}`]
      );

      expect(selected).toBe(2);
    });

    it('supports direct digit jump via onInput', async () => {
      const keys = [
        { input: '3', key: {} }
      ];
      readKey.mockImplementation(async () => {
        const next = keys.shift();
        if (!next) throw new Error('Unexpected keypress');
        return next;
      });

      const selected = await runMenuSelectionLoop(
        4,
        0,
        (idx) => [`item ${idx}`],
        {
          onInput: (input) => (input === '3' ? 2 : undefined)
        }
      );

      expect(selected).toBe(2);
    });

    it('cancels on Ctrl+C', async () => {
      readKey.mockResolvedValueOnce({
        input: '',
        key: { ctrl: true, name: 'c' }
      });

      await expect(
        runMenuSelectionLoop(3, 0, (idx) => [`item ${idx}`])
      ).rejects.toThrow(CancelledError);
    });

    it('cancels on q when cancelOnQ is true', async () => {
      readKey.mockResolvedValueOnce({
        input: 'q',
        key: {}
      });

      await expect(
        runMenuSelectionLoop(3, 0, (idx) => [`item ${idx}`], { cancelOnQ: true })
      ).rejects.toThrow(CancelledError);
    });
  });
});
