# SkillCheck website

The public site serves static HTML, CSS, browser JavaScript and local fonts. The home page and viewer use the same measured reports. The [fixed-suite guide](https://www.skillcheck.page/guides/test-skill-md/) includes a runnable support policy and five deterministic tasks. The [results guide](https://www.skillcheck.page/guides/read-skill-results/) walks through each measured example.

The browser displays [the badge artwork](assets/verified.svg). The CLI packages this same SVG and writes a public summary only after a successful full verification. See [Badges for your repository](../README.md#badges-for-your-repository). Opening a report in the browser never triggers model calls or issues a badge.

From the repository root, run the following to test the CLI-to-browser workflow without a model key.

```bash
npm ci
npm run build
node dist/bin/skillcheck.js demo --output demo.json
npm --prefix dashboard ci
npm --prefix dashboard run typecheck
npm --prefix dashboard test
python3 -m http.server 4281 --bind 127.0.0.1 --directory dashboard
```

Open [the local viewer](http://127.0.0.1:4281/#leaderboard), choose **Open JSON** and select `demo.json`. You can also select one or more `check --output` or `eval` reports, up to 8 MiB each. When comparing edits to the same skill, save each revision under a distinct filename. The viewer shows the filename in the row and report and lets you search for it. Files stay in memory in this tab. Clear files or refresh to return to the benchmarks. Unsupported reports show a file-specific error. Use `--explain` to include answer snippets.

Vercel uses `dashboard` as the root directory and the Other framework preset. No environment variables are needed. The `/leaderboard` rewrite opens the viewer, and `/health` returns static JSON. Keep the browser policy in `vercel.json` in sync with inline scripts and run `npm test` from this folder after edits.

The [Next.js site](../packages/site/) is a separate build that turns selected results into static pages. Publishing that export makes task details public. Demo reports appear as simulated examples and are excluded from measured totals.


## Public benchmarks

On 2026-12-19 we used Claude Code 2.1.353 with `claude-haiku-5-5` for six fixed tasks per skill, three independent requests per task per condition. Each row compares 18 answers with the pinned SKILL.md against 18 answers without it.

| Suite | With | Without | Effect in percentage points | 95% paired bootstrap interval |
| --- | ---: | ---: | ---: | ---: |
| [Anthropic brand tokens](benchmarks/suites/brand-guidelines.json) | 18/18 | 13/18 | +27.78 | +11.11 to +50 |
| [Vercel React priorities](benchmarks/suites/react-best-practices.json) | 16/18 | 12/18 | +22.22 | −5.56 to +50 |
| [Superpowers TDD decisions](benchmarks/suites/test-driven-development.json) | 18/18 | 18/18 | 0 | 0 to 0 |

Only the first interval excludes zero. React and TDD use forced-choice questions. An explanation or Markdown emphasis fails a request for a single letter even when the choice is correct. Both TDD conditions passed every question, so this suite leaves no room to measure improvement. These small samples cover text responses on one model. They cannot establish performance on a real codebase or rank the skills against each other.

Open a report in the viewer to get its pinned GitHub source, task suite and downloadable JSON. The JSON includes all answers, prompt token counts including cache reads and writes, and SkillCheck transcript hashes. The runner uses a fresh process per answer, a shared base prompt, safe mode, no tools and no session persistence. Only the skill arm receives the SKILL.md instructions. Claude Code controls sampling, so the report records a null temperature. SkillCheck grades both arms with the same fixed regex and resamples paired trials. The intervals describe these trials and can understate uncertainty across tasks.

### Repeat the measurement

Running [the benchmark script](../scripts/benchmark.mjs) uses your signed-in Claude Code account for 108 requests and can consume plan allowance or incur charges. It fetches the pinned public source files, uses SkillCheck’s evaluation pipeline and writes fresh JSON to `.cache/benchmarks/`. It leaves the website unchanged. Results can vary between runs.

```bash
npm ci
npm run build
node scripts/benchmark.mjs
```

The checked-in reports use ES modules so the static site can keep its restrictive browser policy. The viewer exports the original report as JSON. Run `npm --prefix dashboard test` to check the recorded answers against their suites without contacting a provider.
