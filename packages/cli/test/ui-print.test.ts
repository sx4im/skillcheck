import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EvalResult } from '../src/eval.js';
import { evalResultFixture } from './eval-result-fixture.js';
import { visibleWidth } from '../src/ui/theme.js';
import {
  bannerLines,
  formatExplain,
  formatMarkdownReport,
  formatResultCard,
  printBanner,
  printCheckHeader,
  printHelpUi,
  printLogout,
  printUpdateApplied,
  printUpdateAvailable,
  printUpdateFailed,
  printUpdateSkipped,
  supportedSkillFilesText
} from '../src/ui.js';

function capture(fn: () => void): string {
  const out: string[] = [];
  const spy = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => {
    out.push(a.map(String).join(' '));
  });
  try {
    fn();
  } finally {
    spy.mockRestore();
  }
  return out.join('\n');
}

function card(withPass: number, noPass: number, verdict: EvalResult['result']['verdict']): string {
  return formatResultCard(evalResultFixture({
    skill: { name: 'Demo' },
    config: { tasks: 3, trials: 2 },
    result: { verdict, effect_pp: (withPass - noPass) * 100, ci_pp: [0, 0], with_skill_pass: withPass, no_skill_pass: noPass, token_overhead: 40 }
  }));
}

describe('ui formatters', () => {
  let prevNoColor: string | undefined;
  beforeEach(() => {
    prevNoColor = process.env.NO_COLOR;
    process.env.NO_COLOR = '1'; // assert on plain text, not escape codes
  });
  afterEach(() => {
    if (prevNoColor === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = prevNoColor;
  });

  it('renders the banner with the tagline and version', () => {
    const lines = bannerLines();
    const text = lines.join('\n');
    expect(text).toMatch(/Is your skill actually helping the model\?/);
    expect(text).toMatch(/v\d+\.\d+\.\d+/);
    expect(capture(printBanner)).toContain('Is your skill actually helping');
  });

  it.each([32, 72, 87, 120])('uses a readable interactive heading at %i columns', (columns) => {
    const previous = process.stdout.columns;
    process.stdout.columns = columns;
    try {
      const lines = bannerLines();
      const text = lines.join('\n');
      expect(text).toContain('SkillCheck');
      expect(text).toMatch(/v\d+\.\d+\.\d+/);
      expect(text).not.toContain('█');
      expect(lines.every((line) => visibleWidth(line) < columns)).toBe(true);
    } finally {
      process.stdout.columns = previous;
    }
  });

  it('reserves the artwork for help in a roomy terminal', () => {
    const { columns, rows, isTTY } = process.stdout;
    try {
      Object.assign(process.stdout, { columns: 120, rows: 32, isTTY: true });
      expect(capture(printHelpUi)).toContain('█');

      Object.assign(process.stdout, { columns: 87 });
      expect(capture(printHelpUi)).not.toContain('█');

      Object.assign(process.stdout, { columns: 120, rows: 14 });
      expect(capture(printHelpUi)).not.toContain('█');

      Object.assign(process.stdout, { columns: undefined, rows: undefined, isTTY: undefined });
      expect(capture(printHelpUi)).not.toContain('█');
    } finally {
      Object.assign(process.stdout, { columns, rows, isTTY });
    }
  });

  it('prints help with usage, commands, and options', () => {
    const text = capture(printHelpUi);
    expect(text).toMatch(/Usage/);
    expect(text).toMatch(/Commands/);
    expect(text).toMatch(/check <path>/);
    expect(text).toMatch(/--help/);
  });

  it('prints a compact check header', () => {
    const text = capture(() => printCheckHeader('./SKILL.md', 3, 2));
    expect(text).toContain('./SKILL.md');
    expect(text).toMatch(/3 tasks × 2 trials/);
  });

  it('describes a HELPS, HARMS, and PLACEBO verdict in plain language', () => {
    expect(card(0.8, 0.5, 'helps')).toContain('The skill HELPED');
    expect(card(0.3, 0.6, 'harms')).toContain('The skill HURT');
    expect(card(0.5, 0.5, 'placebo')).toContain('No measurable difference');
  });

  it('renders the update prompts and logout confirmations', () => {
    expect(capture(() => printUpdateAvailable('0.5.0', '0.6.0'))).toMatch(/Update available/);
    expect(capture(() => printUpdateApplied('0.6.0'))).toMatch(/Updated to v0\.6\.0/);
    expect(capture(() => printUpdateSkipped('0.6.0'))).toMatch(/Skipped/);
    expect(capture(printUpdateFailed)).toMatch(/Could not update/);
    expect(capture(() => printLogout({ removed: true }))).toMatch(/Saved provider API key removed/);
    expect(capture(() => printLogout({ removed: false }))).toMatch(/No saved provider API key/);
  });

  it('exposes a human description of supported inputs', () => {
    expect(supportedSkillFilesText()).toMatch(/Markdown/);
  });

  it('formats a per-task explain breakdown and returns empty when absent', () => {
    expect(formatExplain(evalResultFixture())).toBe('');
    expect(formatExplain(evalResultFixture({ explain: { tasks: [] } }))).toBe('');
    const text = formatExplain(evalResultFixture({
      explain: {
        tasks: [
          {
            id: 't001',
            prompt: 'Write a clear commit message',
            criterion: 'explains the why',
            with_skill_pass_rate: 1,
            no_skill_pass_rate: 0.33,
            delta_pp: 67,
            label: 'helped',
            example_with: { output: 'fix(api): handle null user because the proxy can omit it', pass: true },
            example_without: { output: 'fix bug', pass: false }
          }
        ]
      }
    }));
    expect(text).toContain('Per-task breakdown');
    expect(text).toContain('t001');
    expect(text).toContain('helped');
    expect(text).toContain('with skill');
    expect(text).toContain('handle null user');
  });
});

describe('formatMarkdownReport', () => {
  function markdownResult(verdict: EvalResult['result']['verdict']): string {
    return formatMarkdownReport(evalResultFixture({
      result: {
        verdict,
        effect_pp: 25,
        satisfaction: 75,
        ci_pp: [5, 45],
        with_skill_pass: 0.75,
        no_skill_pass: 0.5,
        token_overhead: 120
      },
      tasks: [
        {
          id: 't001',
          prompt: 'Write a function that reverses a string without using built-in reverse helpers',
          criterion_type: 'rubric',
          criterion: 'Output reverses the string',
          with_skill_pass_rate: 1,
          no_skill_pass_rate: 0.5
        }
      ]
    }));
  }

  it('renders a GFM report with verdict headline, stats, task table, and metadata', () => {
    const report = markdownResult('helps');

    expect(report).toContain('# Skillcheck Evaluation');
    expect(report).toContain(':white_check_mark:');
    expect(report).toContain('HELPS');
    expect(report).toContain('75.0/100');
    expect(report).toContain('+25.0 pp');
    expect(report).toContain('[5.0, 45.0]');
    expect(report).toContain('75.0%');
    expect(report).toContain('50.0%');
    expect(report).toContain('+120 tokens');
    expect(report).toContain('| Task | Prompt | With Skill | Without Skill | Delta |');
    expect(report).toContain('Write a function that reverses a string');
    expect(report).toContain('| t001 |');
    expect(report).toContain('runner');
    expect(report).toContain('abc');
    expect(report).toContain('2026-01-01');
  });

  it('renders the placebo badge', () => {
    const report = markdownResult('placebo');

    expect(report).toContain(':heavy_minus_sign:');
    expect(report).toContain('PLACEBO');
  });

  it('renders the harms badge', () => {
    const report = markdownResult('harms');

    expect(report).toContain(':x:');
    expect(report).toContain('HARMS');
  });

  it('escapes pipe characters in table cells so the GFM table stays valid', () => {
    const report = formatMarkdownReport(evalResultFixture({
      tasks: [
        {
          id: 't001',
          prompt: 'Handle a | b choice',
          criterion_type: 'rubric',
          criterion: ' Picks correctly ',
          with_skill_pass_rate: 1,
          no_skill_pass_rate: 1
        }
      ]
    }));

    expect(report).toContain('Handle a \\| b choice');
  });

  it('escapes model IDs, commit metadata and task IDs as single-line Markdown text', () => {
    const untrusted = 'model`|_<b>*\r\n[link](https://example.test) &lt;event&gt;';
    const report = formatMarkdownReport(evalResultFixture({
      config: { runner_model: untrusted, grader_model: untrusted, generator_model: untrusted },
      skill: { commit_hash: untrusted },
      run_date: untrusted,
      tasks: [{
        id: untrusted,
        prompt: 'Summary',
        criterion: 'Criterion',
        criterion_type: 'rubric',
        with_skill_pass_rate: 1,
        no_skill_pass_rate: 0
      }]
    }));

    expect(report).not.toContain(untrusted);
    expect(report).not.toMatch(/<b>|\[link\]|https:\/\/example/);
    expect(report.match(/model\\`\\\|\\_&lt;b&gt;\\\*/g)).toHaveLength(6);
    expect(report).toContain('&amp;lt;event&amp;gt;');
    expect(report.split('\n').filter((line) => line.includes('Summary |'))).toHaveLength(1);
  });

  it('renders a visible warning note under the verdict when low_sample is true', () => {
    const report = formatMarkdownReport(evalResultFixture({
      config: { tasks: 3, trials: 3 },
      result: {
        verdict: 'helps',
        low_sample: true
      },
      low_sample: true
    }));

    expect(report).toContain('## :white_check_mark: HELPS');
    expect(report).toContain('> :warning: **Small sample:**');
    expect(report).toMatch(/fewer than 5 distinct prompts/i);
    expect(report).toMatch(/wrong more often than the 95% interval suggests/i);
  });

  it('does not render small sample warning note when low_sample is false', () => {
    const report = formatMarkdownReport(evalResultFixture({
      config: { tasks: 5, trials: 3 },
      result: {
        verdict: 'helps',
        low_sample: false
      },
      low_sample: false
    }));

    expect(report).not.toContain(':warning:');
    expect(report).not.toContain('Small sample');
  });

  it('escapes user mentions, links, HTML tags, backticks, pipes, and newlines in skill name', () => {
    const report = formatMarkdownReport(evalResultFixture({
      skill: {
        name: 'Docs @octocat [claim your prize](http://evil.example) <script> `test` | other\nheading'
      }
    }));

    expect(report).toContain('# Skillcheck Evaluation: Docs @​octocat \\[claim your prize\\](http&#58;//evil.example) &lt;script&gt; \\`test\\` \\| other heading');
    expect(report).not.toContain('@octocat');
    expect(report).not.toContain('[claim your prize]');
    expect(report).not.toContain('<script>');
  });

  it('escapes user mentions, links, HTML tags, backticks, pipes, and newlines in task prompt excerpts', () => {
    const report = formatMarkdownReport(evalResultFixture({
      tasks: [
        {
          id: 't001',
          prompt: 'Review @octocat [bad link](http://evil.example) <danger> `drop db` | choice\nnext line',
          criterion_type: 'rubric',
          criterion: 'Picks correctly',
          with_skill_pass_rate: 1,
          no_skill_pass_rate: 0
        }
      ]
    }));

    expect(report).toContain('@​octocat');
    expect(report).toContain('\\[bad link\\]');
    expect(report).toContain('&lt;danger&gt;');
    expect(report).toContain('\\`drop db\\`');
    expect(report).toContain('\\| choice');
    expect(report).not.toContain('@octocat');
    expect(report).not.toContain('[bad link]');
    expect(report).not.toContain('<danger>');
  });
});
