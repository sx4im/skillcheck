<p align="center">
  <img src="https://raw.githubusercontent.com/sx4im/skillcheck/main/.github/assets/skillcheck-wordmark.svg" alt="SkillCheck" width="660">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@sx4im/skillcheck"><img src="https://img.shields.io/npm/v/@sx4im/skillcheck" alt="npm version"></a>
  <a href="https://github.com/sx4im/skillcheck/actions/workflows/ci.yml"><img src="https://github.com/sx4im/skillcheck/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/node-%E2%89%A520-brightgreen" alt="Node ≥20"></a>
  <a href="https://github.com/sx4im/skillcheck/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

# A/B testing for AI agent skills

Does your `SKILL.md` improve the model’s answers? **SkillCheck** runs each task with and without your instructions, grades the answers blind or with exact rules, and reports the change in pass rate with a 95% confidence interval. Test `AGENTS.md`, `CLAUDE.md`, Cursor rules and system prompts using your provider or a local model.

Try the simulated demo with Node.js 20 or later. It needs no model key.

```sh
npx @sx4im/skillcheck@latest demo --output demo.json
```

Choose **Open JSON** in the [report viewer](https://www.skillcheck.page/#leaderboard) and select `demo.json`. The file stays in your browser tab. To inspect real answers first, open one of the three built-in reports.

[Install](#install) · [Quick start](#quick-start) · [Fixed suite](#test-a-fixed-suite) · [Commands](#commands) · [CI](#cicd-integration) · [Badges](#badges-for-your-repository) · [Providers](#configuration) · [Methodology](https://github.com/sx4im/skillcheck/blob/main/METHODOLOGY.md)

## A measured example

In a [six-task test of Anthropic’s brand guidelines](https://www.skillcheck.page/guides/read-skill-results/), Claude Haiku passed **18/18** trials with the skill and **13/18** without it. That’s **+27.78 percentage points** (95% interval +11.11 to +50). Three extra passes came from a single question about the title font.

The [React and TDD examples](https://github.com/sx4im/skillcheck/tree/main/dashboard#public-benchmarks) show why the individual tasks matter. The React interval included zero. Both TDD conditions passed every task, leaving no room to improve. These small, separate suites measure text answers on one model. They cannot rank the skills or tell you how an agent will perform in a repository.

## Install

Use Node.js 20 or later on Linux, macOS or Windows. Development and release builds use Node.js 26 LTS.

```sh
npm install -g @sx4im/skillcheck@latest
skillcheck --version
```

You can also prefix commands with `npx @sx4im/skillcheck@latest` in place of `skillcheck`. Interactive sessions can check npm for updates once a day. Set `SKILLCHECK_NO_UPDATE_CHECK=1` to disable the check.

[Changelog](https://github.com/sx4im/skillcheck/blob/main/CHANGELOG.md) · [Release downloads](https://github.com/sx4im/skillcheck/releases)

## Quick start

### Check your inputs offline

```sh
skillcheck audit ./SKILL.md
skillcheck check ./SKILL.md --tasks 5 --trials 3 --dry-run
```

The static audit checks the file for common problems. The dry run validates the skill and any fixed suite, then estimates the model calls for a fresh check. This example expects **61 calls** before retries (1 generator, 30 runner, 30 grader). Add `--json` to read `estimated_calls` in a script. A dry run sends no requests and writes no report.

### Run an evaluation

```sh
skillcheck setup
skillcheck check ./SKILL.md --tasks 5 --trials 3 --explain --output result.json
```

Setup lists available models and masks your key. Press `/` to search by model ID. It also detects local models served by Ollama, LM Studio or vLLM on their default ports. To browse files and choose an effort level interactively, run `skillcheck` with no arguments.

A live check sends the skill, prompts and answers to your [configured provider](#configuration). Usage may cost money. The runner produces text without access to your tools or workspace. Use `route` to test whether a description triggers on the right requests.

Open `result.json` in the [viewer](https://www.skillcheck.page/#leaderboard) to inspect pass rates and example answers. Give each revision a distinct filename so you can find it by name when comparing reports. The viewer accepts files up to 8 MiB each. Review their contents before sharing.

## Supported formats & agents

Use a Markdown instruction file, a rule file or a directory containing one.

| Tool / Framework | File / Path Convention | Example Command |
|---|---|---|
| **Codex and other agents** | `AGENTS.md` | `skillcheck check ./AGENTS.md` |
| **Cursor** | `.cursorrules`, `.cursor/rules/*.mdc` | `skillcheck check ./.cursorrules` |
| **Claude Code** | `SKILL.md`, `CLAUDE.md`, `.claude/skills/*` | `skillcheck check ./SKILL.md` |
| **GitHub Copilot** | `.github/copilot-instructions.md` | `skillcheck check ./.github/copilot-instructions.md` |
| **System & Agent Prompts** | `SYSTEM_PROMPT.md`, `prompts/*.md` | `skillcheck check ./prompts/coding-agent.md` |
| **Skill Directories** | Any folder with a supported file | `skillcheck ./my-skill-directory/` |

## Why SkillCheck

A skill can make an answer look better and still hurt the task you care about. For example, a customer asks for a refund on an order they never placed. A support team might want suspected fraud sent to security before billing. You can test that exact decision and see what changes when you remove the policy.

## Test a fixed suite

Follow the [five-ticket tutorial](https://www.skillcheck.page/guides/test-skill-md/) or save [SKILL.md](https://www.skillcheck.page/guides/test-skill-md/SKILL.md) and [tasks.json](https://www.skillcheck.page/guides/test-skill-md/tasks.json) in a new directory. Preview the requests, then run the comparison after setup.

```bash
skillcheck check ./SKILL.md --task-suite tasks.json --trials 3 --dry-run
skillcheck check ./SKILL.md --task-suite tasks.json --trials 3 --explain --output result.json
```

The five support tickets have exact grading rules. That means 30 runner responses, no generated tasks and no model grader. Inspect the failures, edit one rule, then repeat with `--output revised.json`. Open both reports and compare each ticket’s **with-skill** pass rate. Each report has its own baseline.

A suite is a JSON array of objects with a `prompt` and a `criterion`. Use plain-language rubrics or set `criterionType` to `deterministic` and prefix the criterion with `includes:`, `excludes:`, `regex:` or `not_regex:`. The CLI uses the full suite unless you explicitly limit it with `--tasks N`.

## How it works

1. **Choose tasks.** Provide a fixed suite or generate tasks from the skill’s domain. The generator gets the domain, which can include text from front matter or headings. Use `--domain` with a neutral topic if those contain the instructions under test.
2. **Run both conditions.** The same runner answers each prompt with and without the skill for each trial. The standard check measures text responses with instructions forced on or off. Use `route` to test discovery separately. The runner cannot invoke your agent’s tools or read your workspace.
3. **Grade the answers.** For rubrics, a grader sees the prompt, criterion and answer with the condition label withheld. It can still misjudge answers. Exact rules run locally.
4. **Compare pass rates.** SkillCheck subtracts the baseline rate and resamples the paired trials 1,000 times to compute a 95% interval. Read the [methodology](METHODOLOGY.md) before using verdicts to block merges.

By default, `check` makes fresh requests. With `--output` it saves the report and a generated suite, or references your existing suite. To continue an interrupted check, repeat the command with `--resume`. Keep the skill, selected tasks, provider endpoint, model IDs, trials, difficulty and generation settings the same. SkillCheck starts fresh if these change or an older checkpoint lacks endpoint information. A fresh run can incur new charges.

## Architecture

`packages/cli/src/core` handles normalization, paired evaluation, routing,
auditing, and repair. The provider adapters validate model responses and handle
request deadlines, pacing, and retries. The CLI loads commands on demand,
formats results, and assigns exit codes. The core accepts an injected model
adapter so tests can run offline.

```mermaid
flowchart LR
    subgraph CLI["skillcheck CLI (local)"]
        direction TB
        A["skillcheck check ./SKILL.md"] --> D["Normalize skill<br/>name · domain · instructions"]
        D --> E["Generate tasks<br/>domain only — never the skill body"]
        E --> F["Run trials<br/>each task × K trials × 2 arms"]
        F --> G["Blind grading<br/>shuffled outputs · temp 0 · JSON verdict"]
        G --> H["Paired bootstrap<br/>1000 resamples → effect · 95% CI · verdict"]
        H --> I{Output mode}
        I -->|terminal| J["Result card<br/>+ animated satisfaction bar"]
        I -->|"--json / --output"| K["JSON result<br/>task suite + transcript hashes"]
    end

    CLI ==>|"Model calls for generation, trials, and grading"| M["Configured provider or local model"]
```

## Commands

```bash
skillcheck                                  # interactive: pick a file, pick effort, run
skillcheck check <path> [--dry-run] [--task-suite tasks.json] [--tasks N] [--trials K] [--domain "<topic>"] [--output file.json] [--json] [--explain]
skillcheck demo [--inspect] [--json] [--output file.json]
skillcheck matrix <path> [--models model-a,model-b] [--task-suite tasks.json] [--json]
skillcheck setup                            # connect a provider or local model
skillcheck logout                           # clear the saved model connection
skillcheck eval <path> [--tasks N] [--trials K] [--domain "<topic>"] [--output file.json]   # raw JSON evaluator
skillcheck compose <path> --with <path1,path2|dir> [--concurrency N] [--compare-isolated] [--json|--markdown]
skillcheck route <path> [--against dir] [--queries N] [--concurrency N] [--json]
skillcheck audit <path> [--dynamic] [--format terminal|json|sarif] [--output file]
skillcheck fix <path> [--dry-run|--write] [--recheck]
skillcheck doctor [--ping]
skillcheck completion [bash|zsh|fish]        # print a shell completion script
skillcheck watch <path> [--tasks N] [--trials K]
skillcheck hook install                      # add a Git pre-commit check
skillcheck hook run [--strict]               # evaluate staged instructions
skillcheck verify <result.json> [--sample N | --badge]
skillcheck corpus run --corpus corpus.json [--results dir]             # batch-evaluate many skills
skillcheck rot [--results dir] [--output report.json] [--corpus corpus.json]
skillcheck --version
```

Use a Markdown file (`.md`, `.mdc`), a `.cursorrules` file or a folder containing one. Explicit `--tasks` values are capped at 50, `--trials` at 10. Fixed suites may contain up to 500 tasks.

`matrix` uses one skill snapshot, task set and grader across all runners. In a terminal, omit `--models` to choose two available models from the active provider. Scripts and `--json` runs must specify the runner IDs. Supply `--task-suite` to repeat the same comparison later.

`verify` uses fresh calls to your active provider. It checks the saved skill hash and selected tasks when present, then tests whether a new measurement on the first `--sample` tasks falls inside the saved interval. Keep the original inputs and run from the same working directory. Model or sampling differences can change the result.

`compose` compares a skill stack with and without the target skill. `route`
tests discovery and false triggers against competing descriptions. Static
`audit` and `doctor` run offline. `audit --dynamic` calls the configured model and
simulates tools against synthetic data. `fix` previews a patch by default.
Even with `fix --dry-run`, it uses the configured model when available.
It applies changes only with `--write`.

`watch` and `hook run` make model calls. The Git hook checks staged content and blocks HARMS or evaluation errors. Use `hook run --strict` to block PLACEBO as well. Review your existing pre-commit hook before installing.

`corpus run` skips results only when the saved report and request match. For results from before 16.1, choose a new `--results` directory to preserve the originals. `rot` reads saved history offline. Adding `--corpus` makes fresh provider calls. Changes to generated tasks can also affect the verdict.

Markdown is limited to 1 MiB per skill by default. Use `--max-file-bytes N`
to change the limit and `--allow-external-symlinks` for explicitly trusted input
symlinks. Linked files inside a skill must stay within its directory.

### Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Success, including PLACEBO unless promoted to a failure |
| 1 | Operational error or invalid provider configuration |
| 2 | Invalid arguments or malformed input |
| 3 | HARMS, a failed routing gate, an unsuccessful badge rerun, or PLACEBO with `--fail-on placebo` |
| 4 | Critical audit or repair finding, including a simulated capability failure |
| 130 | Cancelled |

### Companion skill

Install the authoring and review workflow for agents such as Claude Code,
Codex, or Cursor.

~~~bash
npx skills add sx4im/skillcheck --skill skillcheck
~~~

[Agent Skills specification](https://agentskills.io/specification) · [Skills CLI commands](https://github.com/vercel-labs/skills/blob/main/docs/commands.md)

## CI/CD integration

Use a trusted branch for model-backed checks. This example runs after a change to `SKILL.md` lands on `main`. Store a provider key in GitHub Actions secrets. A HARMS verdict fails the job. Add `--fail-on placebo` to require a positive result. For contributions from forks, run the offline static audit without provider secrets.

```yaml
name: Agent Skill Quality Gate
on:
  push:
    branches: [main]
    paths:
      - 'SKILL.md'

permissions:
  contents: read

jobs:
  eval:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: 26

      - name: Run SkillCheck evaluation
        run: npx --yes @sx4im/skillcheck@16.1.0 check ./SKILL.md --tasks 5 --trials 3 --json --output skillcheck-result.json
        env:
          SKILLCHECK_PROVIDER: nvidia
          NVIDIA_API_KEY: ${{ secrets.NVIDIA_API_KEY }}
```

For static audit findings, grant the upload job `contents: read` and
`security-events: write`. Run both steps even when the audit exits 4 so
Code Scanning receives critical findings and CI still fails.

~~~yaml
- name: Audit SKILL.md
  run: npx --yes @sx4im/skillcheck@16.1.0 audit ./SKILL.md --format sarif --output skillcheck.sarif
- name: Upload findings
  if: always() && hashFiles('skillcheck.sarif') != ''
  uses: github/codeql-action/upload-sarif@536ab0cf61cdc964bbc218ac93b5274e7c297b2c # v4.39.7
  with:
    sarif_file: skillcheck.sarif
~~~

## Badges for your repository

The **SkillCheck Verified** badge links to a summary of two runs. Here is a preview of the artwork.

![Example SkillCheck Verified badge](https://www.skillcheck.page/assets/verified.svg)

Run these commands from the folder containing your README. Choose at least five distinct, representative tasks. For a fixed suite, replace `--tasks 5` with `--task-suite tasks.json` on the first command.

```bash
skillcheck check ./SKILL.md --tasks 5 --output result.json
skillcheck verify result.json --badge
```

The original check must reach **HELPS**. Verification repeats all saved tasks and trials with the same instructions, runner and grader model IDs. This makes fresh provider calls and can incur charges. A second **HELPS** with an effect inside the original 95% interval qualifies. Simulations and `--sample` cannot earn a badge.

Review and commit the two files in `result.verified/`, then paste the returned `badge.markdown` into your README. For this example the link looks like this.

```markdown
[![SkillCheck Verified](./result.verified/badge.svg)](./result.verified/README.md)
```

The summary includes the skill name, version and task hashes, model IDs, verification date and both measurements. Keep the raw result and task files private if they contain sensitive material. The badge records a maintainer-run check. It cannot certify safety or performance on other tasks. Refresh it after changes by using a new result filename or moving the previous badge directory.

To show that you ran a check regardless of the outcome, link this neutral badge to a report you have reviewed for publication.

```markdown
[![Tested with SkillCheck](https://img.shields.io/badge/tested%20with-SkillCheck-0ea5e9?style=flat-square)](./results/check.json)
```

## Reading the result

- **Skill effect** is the with-skill pass rate minus the baseline rate. An increase from 55% to 80% is +25 percentage points (pp).
- **Verdict** is `HELPS` when the whole interval is above zero and `HARMS` when it is below. `PLACEBO` means the interval includes zero. A benefit, a loss or no change may all be consistent with the data.
- **Confidence** describes uncertainty from resampling paired trials. Trials on the same task can be correlated. Small suites can produce overconfident verdicts. Start with diverse, held-out tasks and review grader mistakes.
- **Token cost** estimates the extra prompt tokens per call from provider usage data. Zero can also mean the provider omitted usage.
- **Satisfaction** is a display score. It adds the bootstrap mean effect in percentage points to 50 and clamps the result to 0–100. Use the effect and interval for decisions. The score gives neither a probability of success nor an independent quality measurement.

Add `--explain` to see *why* a verdict landed where it did: a per-task breakdown
of the with/without pass rates, the change, and a contrasting example model output
from each arm — printed below the card, and included in `--json` output under
`explain`. It reuses the outputs the run already produced, so it costs nothing
extra.

```bash
skillcheck check ./SKILL.md --explain
skillcheck check ./SKILL.md --explain --json    # breakdown under result.explain
```

## Effort levels

The effort menu trades cost and time against the number of distinct tasks and repeated trials. For generated rubric tasks, allow for one generation request, two runner calls per trial and one grade per answer. Retries can add calls.

| Level | Tasks × trials per condition | Answers | Expected calls before retries |
|---|---|---|---|
| Quick | 2 × 1 | 4 | 9 |
| Standard | 3 × 3 | 18 | 37 |
| Thorough | 5 × 3 | 30 | 61 |

Treat Quick and Standard as exploratory. A larger set of representative tasks is usually more informative than more repeats of the same few tasks.

For a broader first check, try `skillcheck check ./SKILL.md --tasks 10 --trials 1`. This takes about 41 calls with generated rubric tasks, compared with 37 for Standard. In the [zero-effect simulation](METHODOLOGY.md#calibration) with moderate variation between tasks, this change reduced false verdicts from 12.76% to 6.84%. These figures describe the simulation. Your workload may behave differently.

## Terminal experience

- Run `skillcheck demo --inspect` or add `--inspect` to a check. Use ↑/↓ or `j`/`k` to change tasks and ←/→ to page long prompts. Press `c` to copy PR Markdown in an OSC 52 terminal, or `q` to return.
- The picker, menus, inspector and result card adapt to terminal size. Progress goes to stderr. Use `--json` or `--markdown` for scripts.
- `NO_COLOR=1` disables color. Cancelling a menu with Ctrl+C exits with code 130.
- Setup masks keys and saves credentials to `~/.config/skillcheck/config.json` with `0600` permissions.

## Configuration

Run `skillcheck setup` to save a provider or local model connection. To configure a provider through the environment, use its key variable.

| Provider | Environment variable |
|---|---|
| OpenAI | `OPENAI_API_KEY` |
| Anthropic | `ANTHROPIC_API_KEY` |
| Google Gemini | `GEMINI_API_KEY` or `GOOGLE_API_KEY` |
| Groq | `GROQ_API_KEY` |
| Mistral AI | `MISTRAL_API_KEY` |
| OpenRouter | `OPENROUTER_API_KEY` |
| NVIDIA NIM | `NVIDIA_API_KEY` |

See [`.env.example`](.env.example) for optional settings and examples.

| Variable | Default | Purpose |
|---|---|---|
| `SKILLCHECK_MODEL` | saved model or provider default | Override the model for all three roles |
| `<PROVIDER>_GENERATOR_MODEL` / `<PROVIDER>_RUNNER_MODEL` / `<PROVIDER>_GRADER_MODEL` | — | Per-role model overrides for any provider (e.g. `OPENAI_RUNNER_MODEL`, `ANTHROPIC_RUNNER_MODEL`) |
| `SKILLCHECK_PROVIDER` | automatic | Select a provider with its API key set in the environment, or supply the key with `SKILLCHECK_PROVIDER_KEY` |
| `OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL` / ... | provider default | Custom API base URL per provider |
| `SKILLCHECK_TIMEOUT_MS` / `NVIDIA_TIMEOUT_MS` | `120000` | Per-request timeout |
| `SKILLCHECK_REQUEST_DELAY_MS` / `NVIDIA_REQUEST_DELAY_MS` | `750` | Minimum delay between requests (rate-limit safety) |
| `SKILLCHECK_MAX_ATTEMPTS` | `8` | Retry budget for retryable failures (429/5xx) |
| `SKILLCHECK_NO_UPDATE_CHECK` | — | `1` disables the daily update check |
| `SKILLCHECK_DEBUG` | — | `1` enables verbose per-call logging |
| `NO_COLOR` | — | Any non-empty value disables colour ([spec](https://no-color.org)) |
| `FORCE_COLOR` | — | `1`/`2`/`3` forces colour on, even when piped |

SkillCheck reads provider keys, model overrides, and request tuning from a `.env` file in the current directory. Set provider selection, base URLs, and config paths through your shell environment. An explicit `SKILLCHECK_PROVIDER` takes priority, including over `NVIDIA_API_KEY`. SkillCheck tries that provider’s key, then `SKILLCHECK_PROVIDER_KEY`, then a saved connection for the same provider and endpoint. If none matches, it stops. With automatic selection it tries `NVIDIA_API_KEY`, the saved connection, then other provider keys. Saved model IDs apply only to the matching provider and endpoint.

## Model choice

Setup saves one model for the task generator, runner, and blind grader. Model overrides take priority over that selection. Without an override or a saved model, SkillCheck uses the active provider's default. The NVIDIA NIM default is `nvidia/nemotron-3.5-super-vl-120b-a12b`.

Role model overrides let you benchmark your specific production model while maintaining a strong generator and grader:
`OPENAI_RUNNER_MODEL=gpt-6-luna skillcheck check ./SKILL.md` or `ANTHROPIC_RUNNER_MODEL=claude-haiku-4-5 skillcheck check ./SKILL.md`.

## Development

```bash
npm ci
npm run build          # compile to dist/
npm test               # Vitest suite
npm run test:coverage  # vitest + v8 coverage gate (84% statements/lines, 85% functions, 68% branches)
npm run lint           # eslint (flat config, typescript-eslint)
npm run typecheck      # strict TS, src + tests
```

The CLI lives in [`packages/cli`](packages/cli) (`bin/skillcheck.ts` → `src/cli.ts`).
The static report viewer and guide live in [`dashboard/`](dashboard/). The separate [Next.js leaderboard](packages/site/) exports saved results with `npm run site:build`. Review the selected results before publishing that export. Its detail pages include prompts, criteria, models and file paths.

The offline tests use mock providers for the evaluation pipeline, retries and CLI commands. Test the interactive terminal separately. For web changes, run `npm --prefix dashboard ci`, `npm --prefix dashboard run typecheck`, `npm --prefix dashboard test` and `npm run site:build`. See the [website guide](dashboard/README.md) for local browser checks.

Each push to main and each pull request runs [`ci.yml`](.github/workflows/ci.yml) (lint,
typecheck, coverage, a clean build on Node 20, 22, 24 and 26, full test suite execution
on Windows and macOS, a packed CLI smoke test, and offline website tests). It
makes no model calls, so it runs on forks too.

Pushing a matching version tag for a commit on `main` triggers
[`release.yml`](.github/workflows/release.yml). The workflow uses
[npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) and verifies
the signed provenance against the tested tarball. Maintainers can select
**Actions → release → Run workflow** on `main` to test authentication without
uploading a package.

The weekly [rot workflow](.github/workflows/rot.yml) checks simulated drift and the demo in the static export. It also runs on relevant pull requests. It uses fixtures and requires no provider key.

## Star history

Track interest in the project over time.

<a href="https://star-history.com/#sx4im/skillcheck&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=sx4im/skillcheck&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=sx4im/skillcheck&type=Date" />
    <img alt="Star history chart for sx4im/skillcheck" src="https://api.star-history.com/svg?repos=sx4im/skillcheck&type=Date" />
  </picture>
</a>

## Contributing

Contributions are welcome! Check out our open [**Good First Issues**](https://github.com/sx4im/skillcheck/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) to get started.

Please see [CONTRIBUTING.md](CONTRIBUTING.md) for local development setup and testing guidelines.

## License

[MIT](LICENSE)
