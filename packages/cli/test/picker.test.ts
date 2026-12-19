import { describe, expect, it } from 'vitest';
import { visibleWidth } from '../src/ui/theme.js';
import { filterPickerEntries, pickerLines, type PickerEntry } from '../src/ui/picker.js';

describe('picker fuzzy filtering', () => {
  const sampleEntries: PickerEntry[] = [
    { label: '../', fullPath: '/root', kind: 'parent', runnable: false, note: 'back' },
    { label: 'skills/', fullPath: '/root/skills', kind: 'directory', runnable: false, note: 'folder' },
    { label: 'CLAUDE.md', fullPath: '/root/CLAUDE.md', kind: 'file', runnable: true, note: 'markdown' },
    { label: '.cursorrules', fullPath: '/root/.cursorrules', kind: 'file', runnable: true, note: 'markdown' },
    { label: 'package.json', fullPath: '/root/package.json', kind: 'file', runnable: false, note: 'not .md' },
    { label: 'auth-skill.md', fullPath: '/root/auth-skill.md', kind: 'file', runnable: true, note: 'markdown' }
  ];

  it('returns all entries when filter query is empty', () => {
    const res = filterPickerEntries(sampleEntries, '');
    expect(res).toEqual(sampleEntries);
  });

  it('filters entries matching substring case-insensitively and preserves parent back navigation', () => {
    const res = filterPickerEntries(sampleEntries, 'claude');
    expect(res.map((e) => e.label)).toEqual(['../', 'CLAUDE.md']);
  });

  it('filters for cursor or auth correctly', () => {
    const res = filterPickerEntries(sampleEntries, 'auth');
    expect(res.map((e) => e.label)).toEqual(['../', 'auth-skill.md']);
  });

  it('returns only parent entry if no match exists', () => {
    const res = filterPickerEntries(sampleEntries, 'nonexistent');
    expect(res.map((e) => e.label)).toEqual(['../']);
  });

  it.each([[31, 10], [60, 16], [100, 32]])('keeps the selection and controls in a %i by %i pane', (width, height) => {
    const entries = Array.from({ length: 60 }, (_, i) => ({ ...sampleEntries[2]!, label: `file${i}測試${'a'.repeat(70)}.md` }));
    const lines = pickerLines('/' + 'dir/'.repeat(100), entries, 49, 'Pick a file', 'file', width, height);
    expect(lines.length).toBeLessThanOrEqual(height);
    expect(lines.every((line) => visibleWidth(line) <= width)).toBe(true);
    expect(lines.join('')).toContain('file49');
    expect(lines.at(-1)).toContain('50/60');
  });
});
