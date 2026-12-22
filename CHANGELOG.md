# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres
to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [16.1.0] - 2026-12-22

### Added

- Run `skillcheck check ./SKILL.md --dry-run` to validate inputs offline and estimate generator, runner and grader calls before retries. Add `--json` for a script or `--task-suite tasks.json` to account for exact checks.
- Search local reports by filename, distinguish revisions in the viewer and [learn how to read a measured result](https://www.skillcheck.page/guides/read-skill-results/). The static export now includes demos, labels them as simulated and excludes them from measured totals.

### Changed

- **Provider selection** — An explicit `SKILLCHECK_PROVIDER` wins over `NVIDIA_API_KEY`. SkillCheck stops if it cannot find a key for the selected provider and endpoint. Saved model IDs apply only to the matching connection.
- **Resuming runs** — A different endpoint or a checkpoint from an older release starts a fresh evaluation. Concurrent responses can share a checkpoint write. For `corpus run`, use a new `--results` directory if older reports lack `corpus_hash`. Existing files are preserved.
- **Model usage** — `rot --corpus` makes fresh calls even if earlier answers are cached. Run `rot` without `--corpus` to inspect saved history offline.
- Generated suites retry duplicate prompts. Fixed suites retain every selected row and run repeated prompts independently. The small-sample warning counts distinct prompts.

### Fixed

- Gemini sends keys in the request header only and accepts `GOOGLE_API_KEY` as a fallback. OpenAI-compatible clients handle either order of temperature and token-limit errors.
- Git hooks check the staged contents of renamed files and paths with spaces or Unicode. They report Git failures instead of silently skipping the check.
- Drift history orders same-day reruns correctly and ignores simulated demos. The weekly workflow checks both model observations and the exported demo.
- Completions support `--domain`, `.mdc` and filenames with spaces. Unsupported shells exit with code 2. Help explains `matrix` and `compare` task suites, noninteractive model selection and `--concurrency` for `route` and `compose`.
- The viewer identifies empty exports and explains how to replace them. Closing a report restores keyboard focus.
- Static exports keep separate links for reports such as `first draft.json` and `first-draft.json`. Search by filename, skill and runner to find a revision.
- Anthropic routing now allows up to 4,096 tokens for each selection or description suggestion so thinking can finish before the JSON answer. Routing also accepts a single Markdown code fence around a JSON object ([#163](https://github.com/sx4im/skillcheck/issues/163)).
- Report searches can combine terms across skill names, domains and runner models. For example, `react haiku` finds the Vercel React report ([#167](https://github.com/sx4im/skillcheck/issues/167)).

### Release automation

- Use npm trusted publishing for version tags. Maintainers can test authentication from the **release** workflow on `main` without publishing a version.
- Allow time for both the tarball and provenance to reach the npm registry. CI now rehearses publication with a temporary version so checks keep working after a release.

## [16.0.0] - 2026-12-19

### Breaking change for scripts

`matrix` and its alias `compare` now require `--models` in noninteractive runs and whenever you use `--json`. Replace `model-a` and `model-b` with model IDs from your provider.

```sh
skillcheck matrix ./SKILL.md --models model-a,model-b --json
```

### Added

- Choose two available models interactively. Each runner receives the same skill snapshot and tasks, and the grader stays fixed. Use `--task-suite tasks.json` to repeat the comparison later.
- Run `skillcheck verify result.json --badge` to generate a **SkillCheck Verified** SVG and a summary of both runs. The full rerun must reproduce a **HELPS** verdict with an effect inside the original 95% interval. [See the eligibility rules](README.md#badges-for-your-repository).
- Inspect local JSON reports in the [report viewer](https://www.skillcheck.page/#leaderboard) alongside [three measured benchmarks](dashboard/README.md#public-benchmarks). The CLI demo remains an offline simulation.

### Changed

- The terminal layout adapts to narrow windows and shows progress for paired trials.
- Development and packaging use Node.js 26.15.1 LTS. The CLI still supports Node.js 20 and later.

### Fixed

- Resuming an interrupted evaluation preserves repeated trials. Badge links resolve correctly on Windows paths with short names.
- Task suites can start with a UTF-8 byte order mark ([#155](https://github.com/sx4im/skillcheck/pull/155)).
- When a provider explicitly rejects a sampling or token parameter, SkillCheck retries with compatible settings ([#153](https://github.com/sx4im/skillcheck/pull/153)).

## [15.0.1] - 2026-11-30

- SkillCheck connects directly to your model provider or compatible local server. If you used a SkillCheck Cloud key, run `skillcheck setup` with a provider key instead.
- The website no longer requires an account. The hosted proxy, key issuance, usage quotas, and checkout have been removed.
- Blind grading includes the original task and isolates its cache by task prompt. Generated tasks include the evidence needed for text-only evaluation.
- Scheduled rot CI runs without a model-provider secret. Result pages use task difficulty to match the corresponding rot report.

## [0.14.0] - 2026-11-29

### Added

- `compose` measures how adding one skill changes pass rates for an existing stack.
- `route` compares BM25 and model-based discovery, reports false triggers, and proposes a description patch when routing fails.
- `audit` adds offline checks, SARIF, and an optional simulated tool audit. `fix` previews a repair patch. `doctor` checks local configuration and can verify the provider connection.
- Added the `skillcheck` companion skill for agents that author and review skills.

### Changed

- `check` and `eval` return exit 3 for HARMS. Add `--fail-on placebo` to require measurable improvement in CI.
- The CLI loads commands on demand. Providers share request pacing, timed retries, and response validation.
- The dashboard validates requests before metering and limits traffic by API key and IP. New keys are shown once and stored as hashes.

### Fixed

- Escaped model IDs, task text, and other untrusted fields in Markdown reports and PR clipboard output (#97).
- The npm tarball smoke test now routes requests by model role and verifies that every trial reaches the grader (#96).
- Config writes are atomic. Provider requests block redirects and link-local addresses. Graders reject responses outside the required JSON format.

### Security

- CI audits both lockfiles and runs CodeQL. npm releases verify the published provenance against the smoke-tested tarball.

## [0.13.1] - 2026-10-09

### Added

- Support for `.cursorrules` and `.cursor/rules/*.mdc` files: evaluate Cursor rules directly as Markdown skills without renaming.
- `--domain` CLI option to override automatic domain inference, capped by Unicode code points to preserve multi-byte character and emoji boundaries.
- `low_sample` field in result JSON and small-sample warning in CLI, result cards, and markdown reports when evaluating fewer than 5 tasks (Standard profile 3-task runs now warn by default).

### Changed

- Replaced "double-blind" wording with "blind grading" across CLI help text, error messages, and documentation to accurately reflect single-blind grader evaluation.
- Removed unreproducible leaderboard ranking and corpus lift percentage claims from the README, landing page, and dashboard, replacing rankings with clearly labeled example reports (illustrative output, not real runs).
- Refined methodology documentation to clarify that false-verdict rates exceed ~11% when fewer than 5 tasks are evaluated and effects vary moderately or more (sd 0.30 or higher).

### Fixed

- Prevented automatic domain inference from using sentences from headingless skill body text as the domain.
- Escaped Markdown formatting and user mentions (`@`, `[`, `]`, `<`, `>`, backticks, pipes, and newlines) in skill names and task excerpts in Markdown reports to prevent PR mention pings and table breakout.
- Exited with a clear error when combining `--markdown` and `--json` flags instead of silently selecting JSON.

### Dependencies

- Updated dotenv to 18.0.5.

## [0.13.0] - 2026-10-01

### Added

- Watch mode (`skillcheck watch`): re-evaluates the skill whenever its file is saved, with `r` to re-run manually and `q` to quit.
- Git pre-commit hook (`skillcheck hook install`): regression guard that evaluates staged skill files before a commit lands.
- Skillcheck Lens: alternate-screen trial inspector for drilling into per-trial outputs and grades.
- Atomic checkpointing for resumable evaluations: `--resume` on `skillcheck eval` picks up where an interrupted run stopped.
- Dashboard leaderboard of community skills, with an embedded demo video.
- 21 regression tests covering adapter error/retry paths (Anthropic/Gemini payload shaping and HTTP error mapping, `Retry-After` handling in seconds/HTTP-date/Headers forms, request pacing, `fetchWithRetry` retry and degenerate `maxAttempts: 0`) and grader edge cases (unclosed/non-numeric grader JSON, explicit `score: 0` marker, unknown task reference, deterministic grading without an LLM call).
- CLI option `--difficulty` to control task-generation difficulty (standard, hard, adversarial) (omitted from 0.13.0 release notes).
- CLI `--markdown` flag to generate GitHub-Flavored Markdown evaluation reports (omitted from 0.13.0 release notes).

### Changed

- Refreshed default provider models to current generations (verified 2026-09-26): OpenAI `gpt-6-sol`, Anthropic `claude-opus-5-5`, Gemini `gemini-3.8-flash`, Groq `openai/gpt-oss-120b`, OpenRouter `anthropic/claude-opus-5.5`; default matrix models updated to match. Mistral/NVIDIA/Cloud defaults unchanged.

### Fixed

- Merged a duplicate `generate.js` import in the eval pipeline.
- Corrected docs: `packages/site` is the Next.js leaderboard site (not static), refreshed stale model examples and test count.
- Pre-commit hook now evaluates the staged blob (`git show :0:<path>`) instead of the working-tree file, so it grades exactly what is being committed.
- Pre-commit hook fails closed: an evaluation error blocks the commit instead of reporting a false pass.
- `skillcheck eval` accepts `--resume`; checkpoints flush atomically after every trial, resume skips only already-completed (task, trial, arm) jobs, and checkpoints record the runner/grader/generator models and invalidate when any of them change.
- An explicit `--task-suite` file is evaluated in full unless `--tasks` was passed explicitly; explicit truncation prints a warning to stderr.
- Checkpoints store the evaluated task list, so `--resume` reuses the interrupted run's tasks verbatim instead of asking the generator for a fresh (different) set. Checkpoints written before this change are treated as absent.
- A `.env` file in the working directory now uses an allow-list instead of a deny-list: only provider API keys, `SKILLCHECK_TOKEN` / `SKILLCHECK_API_KEY`, model settings, and timeout settings are read from the file. Everything else is ignored, so a hostile `.env` cannot redirect API traffic or point the CLI at an attacker-written config file. Shell exports and the saved user config are unaffected, and dotenv's "injected env" banner no longer prints.
- Watch mode implements the advertised `r` (re-run) and `q` (quit) keys, survives atomic-save inode replacement, and queues saves that arrive mid-evaluation.
- Shell completions include the `watch` and `hook` commands.
- Dashboard leaderboard updated to the top 10 featured community skills.
- Checkpoints now record and validate the `--difficulty` level, preventing `--resume` from reusing tasks generated under a different difficulty (#88).
- Published `EvalResult.config` records `difficulty` and rot detection groups history series by difficulty level (#89).
- Output and `transcript_hashes` ordering strictly follows canonical job sequence, ensuring deterministic reproducibility under concurrent execution (#90).

## [0.12.0] - 2026-10-01

### Added

- Dedicated per-subcommand help, command aliases, and fuzzy command matching.
- Smart workspace skill discovery and zero-config local LLM auto-discovery.
- Native shell completions generator (`skillcheck completion`).
- Real-time fuzzy filter in the alternate-screen file picker.
- Live dual-arm telemetry tracking during evaluation runs.
- Zero-binary OSC 52 clipboard export and PR markdown formatter.

### Fixed

- Security hardening: quota race at the metering boundary, git option handling, and path traversal; plus a no-network demo mode.

### Changed

- Published the architecture and feature roadmap covering v0.12 through v1.0.

## [0.11.0] - 2026-09-12

### Added

- Support standard `--option=value` arguments alongside space-separated options across all commands (e.g. `--tasks=5`, `--trials=3`, `--output=result.json`, and preserving equals signs in values/paths).
- Zero-dependency cross-platform build script (`scripts/build.mjs`) replacing Unix-specific `rm -rf` / `chmod` shell pipelines, enabling native `npm run build` on Windows default shells (`cmd.exe` / PowerShell).
- Windows CI smoke test job validating build and binary execution on `windows-latest`.

### Changed

- Consolidated NVIDIA NIM provider execution into `OpenAiCompatClient` with `sendChatTemplateKwargs`, eliminating the single-implementation `NvidiaNimClient` wrapper and redundant `NvidiaConfig` types.
- Typed result card formatting directly against the `EvalResult` contract, removing defensive `asRecord` object guards and loose runtime fallbacks.
- Tightened landing page hero heading to *"Does your skill actually help?"* for improved punchiness and cleaner 2-line layout.

## [0.10.0] - 2026-08-16

### Fixed

- `skillcheck matrix` crashed while rendering its table (verdict/score were read from a shape the result never had). It now reads the typed result, and its default model list only applies on multi-vendor providers (NIM, Cloud, OpenRouter) — on other providers it asks for `--models` up front instead of failing mid-run.
- `skillcheck verify` re-runs through your configured provider instead of always NVIDIA NIM, so BYOK keys are no longer sent to the wrong upstream.
- Skill files with multi-line YAML front-matter descriptions (`>` and `|` block scalars — a common authoring style) no longer extract a garbage domain; tasks are now generated from the full folded description.
- The non-JSON grader fallback no longer zeroes clear passes when unrelated negation words appear elsewhere in the grader's explanation; only a negation near the pass-word counts.
- A corrupted `~/.config/skillcheck/config.json` now logs a warning instead of silently resetting to an empty config.

### Changed

- Result JSON cleanup — **breaking for external consumers of `--json` output**: removed duplicate keys (`runner_version`, `grader_version`, and the `toolDependent` spelling of `tool_dependent`); per-task pass rates renamed `arm_a_pass_rate`/`arm_b_pass_rate` → `with_skill_pass_rate`/`no_skill_pass_rate`; `history` entries carry `runner_model`. In-repo consumers (rot, leaderboard, verify) are updated and still read older result files.
- The `m0` calibration gate now runs the exact production runner prompt instead of a hand-rolled variant.

### Dashboard (self-hosted)

- Run metering is atomic at the quota boundary, and each run id is capped at 200 model calls — replaying one `x-skillcheck-run` id can no longer bypass metering.
- All outbound calls (Upstash, NVIDIA, Clerk, Stripe) carry request timeouts; billing confirm is POST-only; Stripe errors are reported by status instead of crashing on HTML; `TOKEN_PEPPER` no longer falls back to a public constant.
- The dashboard API is now statically type-checked (JSDoc + `tsc --checkJs`) in CI.

## [0.9.3] - 2026-07-23

### Fixed

- Pass session `x-skillcheck-run` header on all model completion calls in `evalSkill` so an entire evaluation run is metered as 1 single run instead of charging per call.
- Monthly automatic quota reset: free tier 10 runs auto-refresh on the 1st of every calendar month.
- Immediately refreshed 10/10 free runs for all existing users affected by the previous header bug.

## [0.9.1] - 2026-07-23

### Fixed

- Allow explicit re-configuration via `skillcheck setup` even when direct provider environment variables are set.
- Add `--setup` and `--config` command aliases to `skillcheck setup`.
- Comprehensive `--help` UI documentation for multi-provider BYOK, `matrix` benchmarking, and `--concurrency`.

## [0.9.0] - 2026-07-23

### Added

- Zero-dependency async pool concurrency for trial execution (`--concurrency N`), speeding up evaluation runs by 60–75%.
- `skillcheck matrix <path>` command to benchmark skills across multiple models/providers side-by-side in one command.

## [0.8.0] - 2026-07-23

### Added

- Multi-provider Bring Your Own Key (BYOK) support for direct mode: OpenAI, Anthropic, Google Gemini, Groq, Mistral AI, OpenRouter, and NVIDIA NIM.
- Live model listing & verification during interactive `skillcheck setup`.
- Role-based model overrides per provider (`OPENAI_RUNNER_MODEL`, `ANTHROPIC_RUNNER_MODEL`, etc.).
- Refactored CLI UI modules under `packages/cli/src/ui/`.

## 0.7.1 - 2026-06-16

### Added

- Interactive per-task breakdown offer: after a human `check` run the CLI now asks
  "See the per-task breakdown?" instead of exiting — answer yes to print it with no
  re-run (the data is computed from the run's own outputs). `--explain` still shows
  it straight away, unprompted.

### Changed

- Progress bar fills by floor — it never reads "full" while work remains — and shows
  a precise percentage next to the count.

### Fixed

- `skillcheck check <path>` on an interactive terminal now asks for an effort level
  (Quick / Standard / Thorough) when you don't pass `--tasks`/`--trials`, instead of
  silently running at the defaults. Pinning `--tasks`/`--trials`, `--json`, and
  non-interactive sessions are unaffected.

## 0.7.0 - 2026-06-16

### Added

- `--explain` flag for `check`/`eval`: prints a per-task breakdown (with/without
  pass rates, the change, and a contrasting example output from each arm) below the
  result card, and includes it in `--json` output under `explain`. Reuses the run's
  existing outputs, so it makes no extra model calls.

## 0.6.0 - 2026-06-16

### Added

- End-to-end tests that drive the command router (`main()`) through the full
  normalize → generate → run → grade → score → render pipeline against a mocked
  model, plus unit suites for the retry adapter, the M0 gate, corpus
  orchestration, rot status classification, cloud-key verification, and the UI
  formatters (74 → 131 tests).
- Enforced code-coverage gate (`npm run test:coverage`, Vitest + v8) at 85%
  statements / functions / lines and 70% branches over the decision-making logic.
- ESLint (flat config, typescript-eslint) with `npm run lint`.
- Continuous integration on every push and pull request (`.github/workflows/ci.yml`):
  lint, typecheck, coverage, and a clean build on Node 20 and 22, plus the
  dashboard's offline test suite and a published-package validation job.
- Provenance-signed release workflow (`.github/workflows/release.yml`) that
  publishes to npm on a `v*` tag.
- Dependabot updates for npm and GitHub Actions.

### Changed

- `skillcheck <command> --help` now prints usage instead of erroring on a missing
  path; `--help` is honoured anywhere on the command line.
- `prepublishOnly` now runs lint, typecheck, build, and the coverage gate before a
  publish.

## 0.5.3

- Recalibrated effort-level time estimates to observed `gpt-oss-120b` runs.

[Unreleased]: https://github.com/sx4im/skillcheck/compare/v16.1.0...HEAD
[16.1.0]: https://github.com/sx4im/skillcheck/compare/v16.0.0...v16.1.0
[16.0.0]: https://github.com/sx4im/skillcheck/compare/v15.0.1...v16.0.0
[15.0.1]: https://github.com/sx4im/skillcheck/compare/v0.14.0...v15.0.1
[0.14.0]: https://github.com/sx4im/skillcheck/compare/v0.13.1...v0.14.0
[0.13.1]: https://github.com/sx4im/skillcheck/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/sx4im/skillcheck/compare/v0.11.0...v0.13.0
[0.12.0]: https://github.com/sx4im/skillcheck/commit/6fbd1505f6cb347b77606bfaf762cf8afdfcc580
[0.11.0]: https://github.com/sx4im/skillcheck/compare/v0.9.7...v0.11.0
[0.10.0]: https://github.com/sx4im/skillcheck/commit/b500a9253dfeeb445911c8cc0de2af17e83d4a77
[0.9.3]: https://github.com/sx4im/skillcheck/compare/v0.9.1...v0.9.3
[0.9.1]: https://github.com/sx4im/skillcheck/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/sx4im/skillcheck/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/sx4im/skillcheck/releases/tag/v0.8.0
