// Run after npm run build. Only public, pinned SKILL.md text goes to Claude Code.
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { normalizeSkill } from '../dist/src/core/normalize/index.js';
import { evaluateSkill } from '../dist/src/core/pipeline/eval.js';
import { parseTaskSuite } from '../dist/src/core/pipeline/suite.js';
import { trialJobs } from '../dist/src/core/pipeline/run.js';

const sources = [
  ['brand-guidelines', 'anthropics/skills', 'c82f95bc9d46711013adb11f692bcd915f559ce0', 'Anthropic brand colors and typography'],
  ['react-best-practices', 'vercel-labs/agent-skills', '18e8440f8e9eebe072fe1617bf19af957e942a97', 'Vercel React optimization priorities'],
  ['test-driven-development', 'obra/superpowers', '522986dabe61efd8bee711a6ffe30df679cf6195', 'Superpowers TDD workflow decisions']
];
const model = 'claude-haiku-5-5';
const trials = 3;
const run = promisify(execFile);
const root = resolve('dashboard/benchmarks');
const output = resolve('.cache/benchmarks');
const basePrompt = 'Answer the given question directly.';

async function complete(messages) {
  const system = messages.find(m => m.role === 'system');
  const prompt = system ? basePrompt + '\n\n' + system.content : basePrompt;
  const { stdout } = await run('claude', [
    '-p', '--safe-mode', '--strict-mcp-config', '--tools', '', '--no-session-persistence',
    '--output-format', 'json', '--model', model, '--max-budget-usd', '0.08',
    '--system-prompt', prompt, messages.at(-1).content
  ], { timeout: 60_000 });
  const reply = JSON.parse(stdout);
  const usage = reply.modelUsage?.[model];
  if (reply.subtype !== 'success' || reply.is_error || reply.num_turns !== 1 ||
      !usage || Object.keys(reply.modelUsage).length !== 1 || !reply.result?.trim()) {
    throw new Error('Expected one successful, single-model Claude response.');
  }
  const promptTokens = usage.inputTokens + usage.cacheCreationInputTokens + usage.cacheReadInputTokens;
  return {
    model, content: reply.result,
    usage: { promptTokens, completionTokens: usage.outputTokens, totalTokens: promptTokens + usage.outputTokens }
  };
}

async function benchmark([slug, repo, revision, domain], version) {
  const path = repo + '/' + revision + '/skills/' + slug;
  const sourceLabel = 'https://github.com/' + repo + '/blob/' + revision + '/skills/' + slug + '/SKILL.md';
  const taskSuite = 'suites/' + slug + '.json';
  const suite = await readFile(join(root, taskSuite), 'utf8');
  const tasks = parseTaskSuite(suite);
  const jobs = trialJobs(tasks, trials);
  await mkdir(slug);
  for (const file of slug === 'test-driven-development' ? ['SKILL.md', 'writing-good-tests.md'] : ['SKILL.md']) {
    const response = await fetch('https://raw.githubusercontent.com/' + path + '/' + file, {
      signal: AbortSignal.timeout(30000), redirect: 'error'
    });
    if (!response.ok) throw new Error('Could not retrieve ' + file);
    await writeFile(join(slug, file), await response.text());
  }
  await writeFile(taskSuite, suite);
  const skill = await normalizeSkill(slug, { domain });
  const answers = [];
  const report = await evaluateSkill({
    inputPath: slug, taskSuite, sourceLabel, trials, tasks: tasks.length,
    mode: 'forced', explain: true, concurrency: 2
  }, skill, { runnerModel: model, generatorModel: 'fixed-suite', graderModel: 'deterministic' }, {
    async complete({ messages }) {
      const { task, trial, arm } = jobs[answers.length];
      if (task.prompt !== messages.at(-1).content || (arm === 'with_skill') !== (messages.length === 2)) {
        throw new Error('Trial order changed.');
      }
      const answer = { id: task.id, trial, arm };
      answers.push(answer);
      const response = await complete(messages);
      answer.output = response.content;
      answer.prompt_tokens = response.usage.promptTokens;
      console.log(slug, answer.id, trial, arm);
      return response;
    }
  });
  // Claude Code controls sampling. Don't publish the API adapter's requested temperature.
  report.config.temperature = null;
  report.reproducibility.runner = version;
  report.reproducibility.base_prompt = basePrompt;
  report.reproducibility.answers = answers;
  await writeFile(join(output, slug + '.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(slug, report.result);
}

const work = await mkdtemp(join(tmpdir(), 'skillcheck-benchmark-'));
const original = process.cwd();
try {
  await mkdir(output, { recursive: true });
  process.chdir(work);
  await mkdir('suites');
  const { stdout } = await run('claude', ['--version'], { timeout: 10000 });
  for (const source of sources) await benchmark(source, stdout.trim());
} finally {
  process.chdir(original);
  await rm(work, { recursive: true, force: true });
}
