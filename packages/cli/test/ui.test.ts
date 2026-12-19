import { describe, expect, it } from 'vitest';
import { evalResultFixture } from './eval-result-fixture.js';
import { stripAnsi, visibleWidth } from '../src/ui/theme.js';
import { formatFatalError, formatResultCard, sanitizeCliError } from '../src/ui.js';

describe('sanitizeCliError', () => {
  it('preserves provider diagnostics while redacting credentials', () => {
    const message = sanitizeCliError(new Error('401 Unauthorized: NVIDIA NIM rejected nvapi-test-secret'));
    expect(message).toMatch(/401 Unauthorized: NVIDIA NIM rejected/);
    expect(message).not.toContain('nvapi-test-secret');
  });
});

const SAMPLE_RESULT = evalResultFixture({
  skill: { name: 'Docs Skill' },
  config: { tasks: 3, trials: 2 },
  result: {
    verdict: 'helps',
    effect_pp: 25,
    ci_pp: [5, 45],
    with_skill_pass: 0.75,
    no_skill_pass: 0.5,
    token_overhead: 120
  }
});

describe('result card rendering', () => {
  it('keeps every border perfectly aligned (equal visible width on all lines)', () => {
    const lines = formatResultCard(SAMPLE_RESULT, 'results/long-path-to-a-saved-result-file.json').split('\n');
    const widths = new Set(lines.map((line) => visibleWidth(line)));
    expect(widths.size).toBe(1);
    expect(stripAnsi(lines[0]!).startsWith('╭')).toBe(true);
    expect(stripAnsi(lines.at(-1)!).startsWith('╰')).toBe(true);
  });

  it.each([27, 32, 40, 45, 55, 80])('fits %i columns with Unicode and wide intervals', (columns) => {
    const previous = process.stdout.columns;
    process.stdout.columns = columns;
    try {
      const result = evalResultFixture({
        skill: { name: '測試 👩‍💻'.repeat(12) },
        result: { ci_pp: [-100, 100], satisfaction: 100, verdict: 'placebo' }
      });
      const card = stripAnsi(formatResultCard(result));
      const widths = card.split('\n').map(visibleWidth);
      expect(new Set(widths).size).toBe(1);
      expect(widths[0]).toBeLessThan(columns);
      expect(card).toContain('100.0/100');
      expect(card).toContain('-100.0');
      expect(card).toContain('100.0 pp');
    } finally {
      process.stdout.columns = previous;
    }
  });

  it('word-wraps the verdict explanation inside the card', () => {
    const card = stripAnsi(formatResultCard(SAMPLE_RESULT));
    expect(card).toContain('The skill HELPED');
    // The full sentence is longer than the card, so it must span multiple rows.
    const rows = card.split('\n').filter((line) => /The skill HELPED|without\./.test(line));
    expect(rows.length).toBeGreaterThanOrEqual(2);
  });

  it('flags a wide confidence interval as inconclusive', () => {
    const card = stripAnsi(
      formatResultCard({
        ...SAMPLE_RESULT,
        result: { ...SAMPLE_RESULT.result, ci_pp: [-30, 35] }
      })
    );
    expect(card).toMatch(/inconclusive/i);
    expect(card).toMatch(/Thorough/);
  });

  it('truncates an overlong saved path instead of breaking the box', () => {
    const longPath = `results/${'very-'.repeat(30)}long.json`;
    const lines = formatResultCard(SAMPLE_RESULT, longPath).split('\n');
    const widths = new Set(lines.map((line) => visibleWidth(line)));
    expect(widths.size).toBe(1);
    expect(stripAnsi(lines.join('\n'))).toContain('…');
  });

  it('renders a hedged caveat when a skill is tool_dependent', () => {
    const card = stripAnsi(
      formatResultCard({
        ...SAMPLE_RESULT,
        skill: { ...SAMPLE_RESULT.skill, tool_dependent: true }
      })
    )
      .replace(/[│─╭╮╰╯├┤]/g, ' ')
      .replace(/\s+/g, ' ');
    expect(card).toContain("Note: this skill's instructions reference script or file execution, results may not reflect real-world performance.");
  });
});

describe('fatal error block', () => {
  it('shows a headline with the sanitized message indented beneath', () => {
    const message = formatFatalError(new Error('NVIDIA NIM exploded\nsecond line'));
    expect(stripAnsi(message)).toMatch(/✗ Skillcheck stopped/);
    expect(message).toContain('  NVIDIA NIM exploded');
    expect(message).toContain('  second line');
  });

  it('preserves provider error details without adding a hosted upsell', () => {
    const error = Object.assign(new Error('quota_exceeded'), { status: 402 });
    const message = stripAnsi(formatFatalError(error));
    expect(message).toContain('quota_exceeded');
    expect(message).not.toContain('#pricing');
  });
});
