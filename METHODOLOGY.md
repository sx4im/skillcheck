# Methodology

This document describes how `skillcheck` measures skill effectiveness in v1.

## What Is Measured

`skillcheck` measures the value of skill instructions under forced injection. The skill body is always injected into the runner model's context for the `with_skill` arm and omitted for the `no_skill` arm.

Use `check` to measure the effect of including the instructions. Use `route` to measure when a description would activate.

## Skill Normalization

Supported input formats:

- `SKILL.md`
- `AGENTS.md`
- `.cursorrules`
- `CLAUDE.md` for the accessible `awesome-claude-md` seed corpus

Each skill is normalized into:

- `instructions`: full injected content
- `domain`: declared scope from front matter or inferred text
- `format`: source format
- `assets`: recorded sibling files, not executed in v1
- `commit_hash`: SHA-256 hash of the instruction body

## Task Generation

The task generator receives only the normalized `domain`. It never receives the instruction body.

Headings are used as the declared domain when front matter is absent. However, a heading that is itself an instruction (e.g. `# Always write concise commit messages`) leaks into task generation, causing generated tasks to test that exact rule. Use `--domain "<neutral topic>"` for a blind run with an unprompted task generator.

For each run, the generator creates `2N` tasks and `skillcheck` deterministically samples `N` tasks. This reduces dependence on a single generation order while preserving reproducibility for the same domain and generator model.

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

`effect_pp` is:

```text
mean(with_skill_pass_rate) - mean(no_skill_pass_rate)
```

The confidence interval is a paired bootstrap over task/trial observations. Verdicts are:

- `helps`: the full CI is above zero
- `placebo`: the CI overlaps zero
- `harms`: the full CI is below zero

Results also report token overhead and value per 1k extra prompt tokens.

## Calibration

Statistical evaluations based on small numbers of tasks can exhibit elevated false discovery rates (Type I errors). When evaluated tasks are fewer than 5, `skillcheck` emits a warning and sets `low_sample: true` in the JSON result to maintain scientific honesty.

### Empirical False Discovery Rates under True Null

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

The nominal ~5% false discovery rate holds only when every task responds the same way to the skill (SD = 0.00). When per-task effects vary across a domain (SD = 0.15 to 0.50), false verdict rates range from 9.8% to 18.7% for Standard (3 tasks) and 6.0% to 15.3% for Thorough (5 tasks). When fewer than 5 tasks are evaluated, false verdict rates exceed ~11% when effects vary moderately or more (sd 0.30 or higher), so `skillcheck` sets `low_sample: true` and warns that verdicts can be wrong more often than the nominal 95% interval suggests.

### Simulation Assumptions

1. **Independent Bernoulli Trials**: Outcomes for each trial are independent Bernoulli variables conditional on task difficulty and treatment probability.
2. **Paired Observations**: For each task and trial, `with_skill` and `no_skill` are paired.
3. **Random Per-Task Effects**: For each task, delta ~ N(0, sd^2), with probabilities pWith = clamp(0.5 + delta/2, 0, 1) and pNo = clamp(0.5 - delta/2, 0, 1), ensuring a true population mean effect of 0.0 pp. The effect SD values (0.15, 0.30, 0.50) are assumed model scenarios to test sensitivity to heterogeneity, not measured empirical distributions.
4. **Percentile Bootstrap**: 1,000 resamples per evaluation using 2.5% and 97.5% quantiles (nominal 95% two-sided confidence interval).
5. **Decision Boundary**: `helps` requires the entire 95% CI to be strictly positive; `harms` requires the entire 95% CI to be strictly negative; `placebo` is assigned when the CI spans zero.
6. **True Null**: Population mean effect across the domain is exactly 0.0 pp. Any `helps` or `harms` verdict represents a Type I error.

## Reproducibility

Every published result records:

- skill source
- skill instruction hash
- task suite path
- runner, grader, and generator model IDs
- trial count and task count
- transcript hashes
- run date

`skillcheck verify <result.json>` reruns a sample of tasks and checks whether the measured effect remains inside the published confidence interval.

## Rot Detection

Rot detection groups result history by normalized skill name plus instruction hash. A skill is flagged as rot only when a previous result was `helps` and the latest result is `placebo` or `harms`.

The leaderboard renders the latest rot status and the per-skill history timeline.

## Known Limitations

- Forced injection does not measure trigger reliability.
- LLM-graded tasks inherit the limitations of the grader model, even with blind labels.
- Assets are recorded but not executed in v1.
- The v1 launch seed corpus is intentionally capped at 20 skills; it is launch evidence, not a comprehensive public corpus.
- Remote provider availability and network rate limits can affect live corpus runs. Failed or interrupted runs are recorded separately from gate-passing evidence, and benchmark findings report results from verified, completed runs.
