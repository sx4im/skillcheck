import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { benchmarks, benchmarkSource } from '../assets/benchmarks.js';
import { parseReport, readReports, searchReports, signed } from '../assets/reports.js';

function localReport() {
  const report = JSON.parse(benchmarkSource(benchmarks[0]).json);
  report.skill.commit_hash = 'simulated';
  return report;
}

test('published scores match the fixed suites and every recorded answer', async () => {
  for (const report of benchmarks) {
    const evidence = benchmarkSource(report);
    const raw = JSON.parse(evidence.json);
    assert.equal(report.simulated, false);
    assert.equal(benchmarkSource(parseReport(evidence.json)), undefined);
    assert.match(evidence.source, /^https:\/\/github.com\/[\w-]+\/[\w-]+\/blob\/[a-f0-9]{40}\/skills\/[\w-]+\/SKILL.md$/);
    const suite = JSON.parse(await readFile(new URL('..' + evidence.suite, import.meta.url), 'utf8'));
    const { answers, transcript_hashes } = raw.reproducibility;
    assert.equal(answers.length, suite.length * report.config.trials * 2);
    assert.equal(transcript_hashes.length, answers.length);
    assert.equal(suite.length, report.tasks.length);
    for (const [i, task] of suite.entries()) {
      const result = report.tasks[i];
      assert.equal(task.id, result.id);
      assert.equal(task.prompt, result.prompt);
      assert.equal(task.criterion, result.criterion);
      assert.equal(task.criterionType, 'deterministic');
      assert.match(task.criterion, /^regex:/);
      const pattern = new RegExp(task.criterion.slice(6), 's');
      for (const arm of ['with_skill', 'no_skill']) {
        const group = answers.filter(a => a.id === task.id && a.arm === arm);
        assert.deepEqual(group.map(a => a.trial), [1, 2, 3]);
        const passed = group.filter(a => pattern.test(a.output)).length;
        assert.ok(Math.abs(result[arm + '_pass_rate'] - passed / group.length) < .0001);
      }
    }
  }
});

test('rounds effects consistently', () => {
  assert.equal(signed(-0), '0');
  assert.equal(signed(3.334), '+3.33');
});

test('preserves a simulation marker, tool and small sample warnings and only displayed fields', () => {
  const report = localReport();
  report.config.api_key = 'discard';
  report.skill.tool_dependent = true;
  report.skill.source = 'discard';
  report.reproducibility = { task_suite_path: 'discard' };
  report.tasks = [{ ...report.tasks[0], no_skill_pass_rate: .5 }];
  report.config.tasks = 1;
  Object.assign(report.result, { with_skill_pass: 1, no_skill_pass: .5, effect_pp: 50, ci_pp: [25, 100] });
  const parsed = parseReport(JSON.stringify(report));
  assert.equal(parsed.simulated, true);
  assert.equal(parsed.result.low_sample, true);
  assert.equal(parsed.skill.tool_dependent, true);
  assert.doesNotMatch(JSON.stringify(parsed), /discard/);
});

test('honors a top-level simulation flag and warns on repeated prompts in old exports', () => {
  const report = JSON.parse(benchmarkSource(benchmarks[0]).json);
  report.simulated = true;
  report.tasks[4].prompt = '  ' + report.tasks[0].prompt;
  report.tasks[5].prompt = report.tasks[0].prompt + '\n';
  const parsed = parseReport(JSON.stringify(report));
  assert.equal(parsed.simulated, true);
  assert.equal(parsed.result.low_sample, true);
  assert.equal(parsed.tasks.length, 6);
});

test('matches explanation snippets by task ID and ignores malformed examples', () => {
  const report = localReport();
  const example = { pass: false, output: '<em>plain text</em>' };
  report.explain = { tasks: [{ id: report.tasks[2].id, example_with: example, example_without: { pass: 1 } }] };
  const { tasks } = parseReport(JSON.stringify(report));
  assert.deepEqual(tasks[2].example_with, example);
  assert.equal(tasks[2].example_without, undefined);
  assert.equal(tasks[0].example_with, undefined);
});

test('rejects malformed or contradictory reports', () => {
  for (const invalid of ['{', 'null', '[]', '{"result":{}}']) assert.throws(() => parseReport(invalid));
  for (const change of [
    r => { r.tasks[0].with_skill_pass_rate = -.1; },
    r => { r.tasks[0].with_skill_pass_rate = .5; },
    r => { r.tasks[0].id = r.tasks[1].id; },
    r => { r.result.effect_pp = 90; },
    r => { r.result.verdict = 'harms'; },
    r => { r.result.ci_pp = [80, 50]; },
    r => { r.config.trials = 0; },
    r => { r.config.tasks++; }
  ]) {
    const report = localReport();
    change(report);
    assert.throws(() => parseReport(JSON.stringify(report)));
  }
});

test('keeps valid files if others fail and enforces the size limit before reading', async () => {
  const { loaded, errors } = await readReports([
    new File(['not-json'], 'bad.json'),
    new File([JSON.stringify(localReport())], 'demo.json'),
    { name: 'large.json', size: 8388609, text: () => assert.fail('too large') }
  ]);
  assert.equal(loaded.length, 1);
  assert.equal(errors.length, 2);
  assert.match(errors[0], /bad.json.*Invalid JSON/);
  assert.match(errors[1], /large.json.*8 MiB/);
});

test('distinguishes revisions by the selected filename, regardless of report contents', async () => {
  const json = JSON.stringify({ ...localReport(), filename: 'untrusted.json' });
  const { loaded } = await readReports([new File([json], 'initial.json'), new File([json], 'rev-2.json')]);
  assert.deepEqual(loaded.map(report => report.filename), ['initial.json', 'rev-2.json']);
  assert.deepEqual(searchReports(loaded, 'brand REV_2'), [loaded[1]]);
  assert.deepEqual(searchReports(loaded, 'untrusted.json'), []);
});

test('bounds file labels and keeps controls out of success and error messages', async () => {
  const name = 'a'.repeat(100) + '\u202E\n-revised.json';
  const { loaded, errors } = await readReports([
    new File([JSON.stringify(localReport())], name), new File([], name)
  ]);
  const label = loaded[0].filename;
  assert.equal(label.length, 80);
  assert.match(label, /^a+…a+��-revised\.json$/);
  assert.ok(errors[0].startsWith(label));
});

test('names an empty report and suggests a new export without reading it', async () => {
  const { loaded, errors } = await readReports([
    { name: 'empty.json', size: 0, text: () => assert.fail('empty report was read') },
    new File([JSON.stringify(localReport())], 'demo.json')
  ]);
  assert.equal(loaded.length, 1);
  assert.deepEqual(errors, ['empty.json — The report is empty. Export it again and retry.']);
});

test('explains what to open when a task suite JSON is selected instead of a report', async () => {
  const suite = await readFile(new URL('../guides/test-skill-md/tasks.json', import.meta.url), 'utf8');
  const { loaded, errors } = await readReports([
    new File([suite], 'renamed-input.json'),
    new File([JSON.stringify(localReport())], 'demo.json')
  ]);
  assert.equal(loaded.length, 1);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^renamed-input\.json — This file contains a task suite\. Open the report saved by --output, such as result\.json\.$/);
});

test('finds skills, domains and models without changing the source array', () => {
  assert.deepEqual(searchReports(benchmarks, 'React best practices'), [benchmarks[1]]);
  assert.deepEqual(searchReports(benchmarks, 'test-driven development'), [benchmarks[2]]);
  assert.deepEqual(searchReports(benchmarks, '  VERCEL '), [benchmarks[1]]);
  assert.deepEqual(searchReports(benchmarks, 'workflow decisions'), [benchmarks[2]]);
  assert.deepEqual(searchReports(benchmarks, 'claude-haiku'), benchmarks);
  assert.deepEqual(searchReports(benchmarks, 'react haiku'), [benchmarks[1]]);
  assert.deepEqual(searchReports(benchmarks, '  HAIKU   react '), [benchmarks[1]]);
  assert.deepEqual(searchReports(benchmarks, 'haiku react_best-practices'), [benchmarks[1]]);
  assert.deepEqual(searchReports(benchmarks, 'react absent'), []);
  assert.deepEqual(searchReports(benchmarks, '  '), benchmarks);
  assert.equal(searchReports(benchmarks, 'absent').length, 0);
});
