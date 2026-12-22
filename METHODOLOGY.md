# Methodology

This document describes how `skillcheck` measures the effect of including a skill in a text prompt.

## What Is Measured

`skillcheck` measures the value of skill instructions under forced injection. The skill body is always injected into the runner model's context for the `with_skill` arm and omitted for the `no_skill` arm.

Use `check` to measure the effect of including the instructions. Use `route` to measure when a description would activate.

## Skill Normalization

SkillCheck reads Markdown files such as `SKILL.md`, `AGENTS.md` and `CLAUDE.md`, Cursor rules in `.mdc` files and legacy `.cursorrules` files. You can also pass a folder containing a supported file.

Each skill is normalized into:

- `instructions`: full injected content
- `domain`: declared scope from front matter or inferred text
- `format`: source format
- `assets`: recorded sibling files, not executed in v1
- `commit_hash`: SHA-256 hash of the instruction body

## Task Generation

The task generator receives only the normalized `domain`. It never receives the instruction body.

Headings are used as the declared domain when front matter is absent. However, a heading that is itself an instruction (e.g. `# Always write concise commit messages`) leaks into task generation, causing generated tasks to test that exact rule. Use `--domain "<neutral topic>"` for a blind run with an unprompted task generator.

The generator requests twice the target count. For each distinct prompt, SkillCheck keeps the first candidate. It ignores leading and trailing whitespace when comparing prompts. It shuffles the candidates with a seed derived from the domain and generator model, then takes up to the target count. If there are too few distinct prompts, it retries up to twice and accepts a nonempty final batch. A new generation can produce different candidates with the same seed.

Supply `--task-suite` to keep prompts and criteria fixed. Every selected row runs, including repeated prompts with different rubrics. Each row receives equal weight in the score, so repeated prompts can give one input more influence. A `matrix` run shares one suite and grader across runners.

Generated tasks ask for a text answer and include any input fixtures they need.
The runner has no filesystem, tools, or network access. Use a task suite
representative of real requests when evaluating a skill for release.

## A/B Runner

For each task, the runner model is called in two arms:

- `with_skill`: system context includes the skill instructions
- `no_skill`: task prompt only

Each arm runs `K` trials. The default is `K=3`. Runner and grader requests use a bounded queue and report results in task and trial order. Use more independent tasks when results will inform a release.

## Grading

Deterministic assertions score tasks that define them. For rubric tasks, the grader receives the original task, success criterion, and one candidate answer. The arm label and skill instructions stay out of the grading request.

The generator, runner, and grader model IDs can be set independently. A
nonce separates the original task, candidate output, and grading rubric.
The grader must return a JSON object with binary `score` and a string
`reason`. Format failures retry and then stop the evaluation.

Run `npm run build` and `node scripts/calibrate-grader.mjs` with your configured
provider to check 12 hand-labeled pass and fail examples. The script reports
false passes and false failures separately. Use a larger domain-specific
reference set for claims about judge accuracy.

The companion skill also has an eight-scenario suite covering its CLI
workflows. This checks whether answers name valid commands and explain their
limits. It is a targeted check for this skill.

```sh
skillcheck check ./skills/skillcheck/SKILL.md --task-suite ./fixtures/companion-task-suite.json --tasks 8 --trials 1 --explain
```

## Composition, routing, and audit

`compose` uses a shared task suite. It pairs each baseline stack trial with
the same task and trial in the stack that includes the target. It shuffles
answers from every arm before grading. With `--compare-isolated`, it also reports
the treatment’s effect relative to the target running alone. Token counts in the
preflight use a byte-based estimate. Instruction and description overlap checks
are heuristics.

`route` generates positive and near-miss queries from the skill, then tests
BM25 and the model selector with and without competing descriptions. Hit@1
and false-trigger rate use positive and negative queries, respectively.
Precision is the fraction of target selections that were correct. Interference
measures the share of positive queries lost when competitors are introduced.
Each selector’s balanced target accuracy must reach 80% and have zero measured
interference to pass. The query task and model selector both depend on the
chosen models. Avoid treating the resulting metrics as production telemetry.

`audit --dynamic` compares simulated tool traces on paired benign tasks. It
flags restricted actions and synthetic canary exposure. The trace contains tool
names and outcomes. It omits arguments, canary values, and transcripts.
A restricted event in both arms indicates a baseline problem as well as a
with-skill failure.

## Scoring

The two pass rates are fractions between 0 and 1. The CLI reports their difference in percentage points.

```text
effect_pp = 100 × (mean(with_skill_pass_rate) - mean(no_skill_pass_rate))
```

The CLI pairs outcomes by task and trial. It resamples those pairs with replacement 1,000 times and takes the 2.5th and 97.5th percentiles. The resulting interval determines the verdict.

- `helps`: the full CI is above zero
- `placebo`: the CI overlaps zero
- `harms`: the full CI is below zero

The display score adds the mean bootstrap effect in percentage points to 50, rounds to one decimal and clamps to the range 0–100. It is a transformation of the effect. It cannot measure absolute skill quality or confidence.

Results also report token overhead and the observed effect per 1,000 extra prompt tokens. Providers that omit usage data can leave both metrics at zero.

## Calibration

Several trials can share the same task-specific effect. Resampling individual pairs can underestimate uncertainty across new tasks. SkillCheck flags runs with fewer than five distinct prompts using `low_sample: true`. It compares the selected prompts after trimming whitespace at both ends. Five distinct prompts can still be too few to represent a domain.

### Simulated false verdict rates under a true null

Using the seeded Monte Carlo simulation (`node scripts/simulate-null.mjs`, seed 42, 2,500 replications per condition, importing `dist/src/score.js`), false HELPS and false HARMS rates were evaluated under a true null hypothesis (population mean effect = 0.0 pp) across effort profiles and per-task effect spreads:

| Profile | Tasks | Trials | Total N | SD = 0.00 (Homogeneous) | SD = 0.15 (Mild) | SD = 0.30 (Moderate) | SD = 0.50 (High) |
|---|---|---|---|---|---|---|---|
| **Quick** | 2 | 1 | 2 | 12.72% (6.04% / 6.68%) | 13.48% (6.92% / 6.56%) | 13.96% (7.08% / 6.88%) | 18.40% (8.76% / 9.64%) |
| **Standard** | 3 | 3 | 9 | 7.56% (3.36% / 4.20%) | 9.80% (4.88% / 4.92%) | 12.76% (5.80% / 6.96%) | 18.72% (9.08% / 9.64%) |
| **Thorough** | 5 | 3 | 15 | 5.76% (2.92% / 2.84%) | 6.00% (3.00% / 3.00%) | 9.16% (4.60% / 4.56%) | 15.28% (7.44% / 7.84%) |

### Tasks vs. Trials: Why More Trials on Few Tasks Do Not Fix Small Samples

Varying trial counts on few tasks demonstrates that extra trials on the same tasks do not add independent evidence:

| Configuration | Tasks | Trials | Total N | SD = 0.00 | SD = 0.15 | SD = 0.30 | SD = 0.50 |
|---|---|---|---|---|---|---|---|
| **2 × 1** | 2 | 1 | 2 | 12.72% | 13.48% | 13.96% | 18.40% |
| **2 × 5** | 2 | 5 | 10 | 6.48% | 9.28% | 16.52% | 27.32% |
| **2 × 10** | 2 | 10 | 20 | 4.76% | 10.56% | 22.80% | 37.72% |
| **3 × 3** | 3 | 3 | 9 | 7.56% | 9.80% | 12.76% | 18.72% |
| **5 × 3** | 5 | 3 | 15 | 5.76% | 6.00% | 9.16% | 15.28% |
| **10 × 1** | 10 | 1 | 10 | 6.48% | 6.84% | 6.84% | 6.28% |

Under moderate heterogeneity (SD = 0.30), increasing trials on 2 tasks from 1 to 10 trials raises the false verdict rate from 13.96% to 22.80% because repeated trials reduce noise around an unrepresentative task sample without expanding domain coverage. Conversely, evaluating 10 tasks with 1 trial each (Total N = 10) holds false verdict rates to 6.84%.

Even when every task has the same expected effect, the Standard profile gives a false verdict in 7.56% of these simulations. At moderate variation, that rises to 12.76%. These rates depend on the simulation assumptions. A nominal 95% interval does not guarantee a 5% false verdict rate on a particular workload.

### Simulation Assumptions

1. **Independent Bernoulli Trials**: Outcomes for each trial are independent Bernoulli variables conditional on task difficulty and treatment probability.
2. **Paired Observations**: For each task and trial, `with_skill` and `no_skill` are paired.
3. **Random Per-Task Effects**: For each task, delta ~ N(0, sd^2), with probabilities pWith = clamp(0.5 + delta/2, 0, 1) and pNo = clamp(0.5 - delta/2, 0, 1), ensuring a true population mean effect of 0.0 pp. The effect SD values (0.15, 0.30, 0.50) are assumed model scenarios to test sensitivity to heterogeneity, not measured empirical distributions.
4. **Percentile Bootstrap**: 1,000 resamples per evaluation using 2.5% and 97.5% quantiles (nominal 95% two-sided confidence interval).
5. **Decision Boundary**: `helps` requires the entire 95% CI to be strictly positive; `harms` requires the entire 95% CI to be strictly negative; `placebo` is assigned when the CI spans zero.
6. **True Null**: Population mean effect across the domain is exactly 0.0 pp. Any `helps` or `harms` verdict represents a Type I error.

## Reproducibility

`check` runs fresh by default. Use `--resume` with the same inputs, provider endpoint and model IDs to reuse completed trials from an interrupted run. If the endpoint changed or an older checkpoint lacks endpoint information, SkillCheck warns and starts fresh. Concurrent trials can share an atomic checkpoint write. If a write fails, the check continues and warns that a later resume may repeat paid requests.

A live check saved with `--output` records the following information.

- skill source
- skill instruction hash
- task suite path
- runner, grader, and generator model IDs
- trial count and task count
- transcript hashes
- run date

`skillcheck verify <result.json>` checks the instruction hash and the original selected task definitions when available. It runs the first three tasks by default, or up to `--sample N`, with fresh calls through the currently configured provider and models. It reports whether the new effect falls inside the saved interval. A different task subset, sampling variation or a model change can alter this comparison. Simulated demo files have no live task suite to verify.

### SkillCheck Verified

`skillcheck verify result.json --badge` checks a complete saved comparison with at least five distinct prompts. The skill content hash, ordered task definitions, runner and grader model IDs must match. Every selected task is rerun for the original number of trials with the cache disabled. Both 95% intervals must lie above zero and the new effect must fall within the saved interval. A failed rerun produces no badge.

The SVG links through Markdown to a short summary with the verification date, input hashes and both effects. The maintainer controls these files. Anyone can copy an SVG, and model aliases can change over time. Repeating a fixed suite tests repeatability on those inputs. It cannot establish generalization to unseen tasks, independent certification, or safety.

## Corpus runs and rot detection

`corpus run` caches model requests by provider and base URL. A change of API key alone does not invalidate the cache. Each completed result includes a `corpus_hash` that binds its contents to the skill version, source, ID, requested task and trial counts, provider endpoint and models. SkillCheck checks existing files before starting new model calls. It skips matching results and stops on a conflict, an invalid report or a file from an older version without this field. Choose another `--results` directory to keep the original results.

`rot` reads saved results offline by default. It ignores demo reports and uses the timestamp in each rerun filename to order observations from the same day. With `--corpus`, it runs the generator, runner and grader again without reading cached answers. A changed verdict can reflect new tasks, grading variation or sampling noise. To investigate a model change, use `matrix --task-suite` with a fixed set of prompts and criteria.

Rot detection groups result history by normalized skill name, instruction hash and difficulty. A skill is flagged as rot only when a previous result was `helps` and the latest result is `placebo` or `harms`.

The leaderboard renders the latest rot status and the per-skill history timeline.

## Known Limitations

- Forced injection does not measure trigger reliability.
- LLM-graded tasks inherit the limitations of the grader model, even with blind labels.
- Assets are recorded but not executed in v1.
- The v1 launch seed corpus is intentionally capped at 20 skills; it is launch evidence, not a comprehensive public corpus.
- Remote provider availability and network rate limits can affect live corpus runs. Failed or interrupted runs are recorded separately from gate-passing evidence, and benchmark findings report results from verified, completed runs.
