# SkillCheck workflow and state map

This inventory covers the CLI, the public landing page, and the benchmark site. A row describes a workflow whose behavior depends on what has happened so far.

## CLI and terminal

| Workflow | States and transitions | Source |
| --- | --- | --- |
| Command entry and output | Arguments → help, version, command, or interactive picker → result or typed error. Report mode goes directly to evaluation once credentials are available. | [Entry](../packages/cli/src/cli/entry.ts), [check](../packages/cli/src/cli/legacy.ts), [exit codes](../packages/cli/bin/skillcheck.ts) |
| Startup update | Cached or due → registry result → current, skipped, or offered → install succeeds or reports failure. | [Update](../packages/cli/src/update.ts) |
| Provider configuration | Environment, saved connection, or missing credentials → local probe or hosted setup → verify key → select model → save. Logout removes the saved connection. | [Provider resolution](../packages/cli/src/env.ts), [setup](../packages/cli/src/cli/interactive.ts), [config](../packages/cli/src/config.ts) |
| Model catalog | Request → validate and collect the page → follow a new cursor or finish → deduplicate and sort by ID. A failed page fails the whole request. | [Provider catalog](../packages/cli/src/providers/providers.ts) |
| Skill picker | Discover a single workspace skill or browse folders → filter and navigate → accept a supported file, recover from an unreadable folder, or cancel. | [Discovery](../packages/cli/src/discovery.ts), [picker](../packages/cli/src/ui/picker.ts) |
| Effort, provider, and model menus | Browse → move, select a shortcut, or enter search → update matches → choose or cancel. An empty search waits for a new query or Escape. | [Prompts](../packages/cli/src/ui/prompts.ts) |
| Masked key entry | Raw input → append or erase characters → submit or cancel → restore the terminal. | [Prompts](../packages/cli/src/ui/prompts.ts) |
| Terminal presentation | Live heading or roomy help/demo artwork. Raw input sessions queue keypresses and restore the cursor and screen when they finish. Inline menus erase the last rendered frame. | [Banner](../packages/cli/src/ui/banner.ts), [terminal](../packages/cli/src/ui/terminal.ts) |
| Run feedback | Generating → running → grading → scoring → complete or stopped. The active row switches to compact counts when space is tight. A settled tracker ignores late updates. | [Progress](../packages/cli/src/ui/progress.ts) |
| Result exploration | Report or interactive card → optional explanation, clipboard copy, or task inspector → finish. The inspector moves among tasks and restores the screen on exit. | [Check](../packages/cli/src/cli/legacy.ts), [card](../packages/cli/src/ui/card.ts), [inspector](../packages/cli/src/ui/inspector.ts) |
| Watch mode | Subscribe before the first run → idle or evaluating → at most one queued rerun → settle progress and continue watching, or stop on cancellation. | [Watch](../packages/cli/src/watch.ts) |

## Evaluation and persistence

| Workflow | States and transitions | Source |
| --- | --- | --- |
| Offline preview | `check --dry-run` validates the skill and selected tasks → counts generation, runner and rubric grading requests → prints an estimate without setup, network calls or saved results. | [Preview](../packages/cli/src/eval.ts) |
| Input and task preparation | Resolve and normalize the file → validate or reject → reuse a compatible stored suite, load an explicit suite, or generate tasks. | [Normalization](../packages/cli/src/core/normalize/index.ts), [evaluation](../packages/cli/src/core/pipeline/eval.ts) |
| Trials, grading, and scoring | Queue paired jobs → run bounded workers → record results in trial order → grade deterministic criteria or use a blind judge → compute and report the paired result. A failed worker stops new jobs and waits for in-flight jobs. | [Trials](../packages/cli/src/core/pipeline/run.ts), [grading](../packages/cli/src/core/pipeline/grade.ts), [scoring](../packages/cli/src/core/pipeline/score.ts) |
| Checkpoint | Absent or unreadable → start fresh. Compatible checkpoint → skip completed jobs. Trial completions write ordered snapshots and successful grading clears the checkpoint. | [Checkpoint](../packages/cli/src/core/pipeline/checkpoint.ts), [evaluation](../packages/cli/src/core/pipeline/eval.ts) |
| Evaluation cache | Disabled, miss, or hit → run the provider request or reuse its stored result. The verify command runs with the cache disabled. | [Cache](../packages/cli/src/core/pipeline/cache.ts), [verify](../packages/cli/src/verify.ts) |
| README badge | `verify --badge` checks a saved HELPS result and matching inputs → reruns the full selection → writes an SVG and summary only if the positive effect repeats inside the original interval. | [Eligibility](../packages/cli/src/verify.ts), [summary and Markdown](../packages/cli/src/ui/verified.ts) |
| Provider request | Wait for the next allowed start → send with a deadline → succeed, back off and retry, or fail. Authentication rejection blocks later requests on the same client. | [Request policy](../packages/cli/src/providers/http.ts), [transport](../packages/cli/src/providers/transport.ts) |
| Composition and routing | Preflight and prepare shared tasks or queries → run composition arms or compare deterministic and model routing → calculate verdict and emit report. | [Composition](../packages/cli/src/core/compose/index.ts), [routing](../packages/cli/src/core/routing/index.ts) |
| Audit and repair | Run a static audit → optionally simulate behavior → report. Repair checks the input, previews a diff, and applies it only after an explicit write request and a fresh file comparison. | [Command handlers](../packages/cli/src/cli/commands.ts), [repair](../packages/cli/src/core/repair/index.ts) |
| Batch and historical checks | Matrix runs each model on the same tasks with a fixed grader. Corpus prepares sources, reuses valid results, and fills a summary. Rot compares saved runs. Verify replays a sample and compares the effect with the saved interval. | [Matrix](../packages/cli/src/cli/matrix.ts), [corpus](../packages/cli/src/corpus.ts), [rot](../packages/cli/src/rot.ts), [verify](../packages/cli/src/verify.ts) |
| Git gate | Examine staged prompt files → check each eligible file → permit or block the commit according to the verdict and strictness. | [Pre-commit hook](../packages/cli/src/hook.ts) |

## Web

| Workflow | States and transitions | Source |
| --- | --- | --- |
| Report selection | Public benchmarks → choose local JSON files → validate each file → show accepted reports and explain rejections. Clear files or reload to restore the benchmarks. | [Benchmarks](../dashboard/assets/benchmarks.js), [report validation](../dashboard/assets/reports.js) |
| Task detail | Select a task or report → inspect prompts, scoring criteria, rates and answer snippets → close to return to the chart or filtered table. Only bundled benchmarks can link to a pinned skill, task suite and downloadable report. | [Viewer](../dashboard/assets/landing.js) |
| Clipboard and FAQ | Copy with the browser API or select the command for manual copying. Native disclosure elements handle FAQ navigation. | [Clipboard](../dashboard/assets/clipboard.js), [FAQ](../dashboard/index.html) |
| Example report and benchmark browser | Change search or verdict → recompute visible rows → show matches or empty state. Benchmark results also support sorting and a per-skill route. | [Static report](../dashboard/index.html), [benchmark table](../packages/site/components/LeaderboardTable.tsx), [result loading](../packages/site/lib/results.ts) |

The boundaries worth testing together are the ones that share resources. Setup owns the model catalog and its selection. A terminal session owns input and frame cleanup. An evaluation owns progress until it settles. JSON and Markdown callers get a result or an error without entering terminal prompts.
