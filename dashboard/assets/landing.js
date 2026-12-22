import { enableCopyButtons } from './clipboard.js';
import { benchmarks, benchmarkSource } from './benchmarks.js';
import { readReports, percent, searchReports, signed } from './reports.js';

/** @typedef {import('./reports.js').Report} Report */

function byId(id) {
  const node = document.getElementById(id);
  if (!node) throw new Error('Missing viewer element ' + id);
  return node;
}

const dialog = /** @type {HTMLDialogElement} */ (byId('report'));
const body = byId('report-body');

// Labels, prompts and criteria come from untrusted files. Use text nodes throughout.
function element(tag, className = '', content = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = content;
  return node;
}

function verdictBadge(verdict) {
  return element('span', 'verdict ' + verdict, verdict);
}

/** @param {Report} report */
function reportTitle(node, report) {
  node.textContent = benchmarkSource(report)?.title ?? report.skill.name;
  if (report.filename) node.append(element('bdi', 'secondary', report.filename));
}

function interval(result) {
  return result.ci_pp.map(signed).join(' to ') + ' pp';
}

function appendExamples(item, task) {
  if (!task.example_with && !task.example_without) return;
  const examples = element('details');
  examples.append(element('summary', '', 'Example answers'));
  for (const [arm, answer] of [['With skill', task.example_with], ['Without skill', task.example_without]]) {
    if (!answer) continue;
    examples.append(element('strong', answer.pass ? 'helps' : 'harms', arm + (answer.pass ? ' · Pass' : ' · Fail')),
      element('p', '', answer.output));
  }
  item.append(examples);
}

/** @param {Report} report */
function openReport(report, taskIndex = -1) {
  const { skill, result, tasks, config } = report;
  const evidence = benchmarkSource(report);
  reportTitle(byId('report-name'), report);
  const source = report.simulated ? 'Simulated run' : report.run_date ?? 'Local report';
  const summary = element('div', 'summary');
  summary.append(verdictBadge(result.verdict), element('strong', result.verdict, signed(result.effect_pp) + ' pp'),
    element('span', '', '95% interval ' + interval(result)));
  if (!evidence && !report.simulated && !result.low_sample && result.verdict === 'helps') {
    const link = document.createElement('a');
    link.href = '#badge';
    link.textContent = 'How to earn the badge';
    link.className = 'link';
    link.addEventListener('click', () => dialog.close());
    summary.append(link);
  }
  body.replaceChildren(summary, element('p', 'metadata',
    `${source} · ${config.runner_model} · ${tasks.length} tasks × ${config.trials} trials per arm · +${result.token_overhead} tokens`));
  if (evidence) {
    const links = element('div', 'evidence');
    const download = URL.createObjectURL(new Blob([evidence.json], { type: 'application/json' }));
    dialog.addEventListener('close', () => URL.revokeObjectURL(download), { once: true });
    for (const [label, url] of [['View SKILL.md', evidence.source], ['Task suite', evidence.suite], ['Download report', download]]) {
      const link = document.createElement('a');
      link.textContent = label;
      link.href = url;
      if (url === download) link.download = evidence.filename;
      links.append(link);
    }
    const count = tasks.length * config.trials;
    const passed = rate => Math.round(count * rate) + '/' + count;
    const outcome = result.with_skill_pass === 1 && result.no_skill_pass === 1
      ? 'Both conditions passed every trial. Harder tasks could reveal a difference.'
      : 'Scoring required the exact answer format. Tools were disabled.';
    body.append(element('p', 'metadata',
      `${skill.domain}. Passed ${passed(result.with_skill_pass)} with the skill and ${passed(result.no_skill_pass)} without it. ${outcome}`), links);
  }
  if (result.low_sample) body.append(element('p', 'warning', 'Small sample. Test more distinct tasks before drawing conclusions.'));
  if (skill.tool_dependent) body.append(element('p', 'warning', 'This skill references tools. The runner only produced text.'));
  for (const [i, task] of tasks.entries()) {
    const item = element('article', i === taskIndex ? 'task selected' : 'task');
    const scores = element('div', 'task-scores');
    scores.append(element('strong', '', 'Task ' + (i + 1)),
      element('span', '', 'With skill ' + percent(task.with_skill_pass_rate)),
      element('span', '', 'Without ' + percent(task.no_skill_pass_rate)));
    const criterion = element('p', 'criterion');
    criterion.append(element('strong', '', 'Criterion  '), task.criterion);
    item.append(scores, element('p', 'prompt', task.prompt), criterion);
    appendExamples(item, task);
    body.append(item);
  }
  dialog.showModal();
  const target = body.querySelector('.task.selected');
  dialog.scrollTop = target instanceof HTMLElement ? target.offsetTop - byId('report-header').offsetHeight : 0;
}

// Horizontal tangents keep the curve between the two observed rates, even
// when consecutive tasks tie. Reverse the baseline to close the shaded gap.
function curve(points) {
  let path = `${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const mid = (a.x + b.x) / 2;
    path += ` C${mid} ${a.y} ${mid} ${b.y} ${b.x} ${b.y}`;
  }
  return path;
}

/** @param {Report} report */
function drawComparison(report) {
  const { result, tasks } = report;
  const labels = byId('task-points');
  const line = field => tasks.map((task, index) => ({
    x: (index + .5) * 400 / tasks.length,
    y: 100 * (1 - task[field])
  }));
  const withSkill = line('with_skill_pass_rate');
  const baseline = line('no_skill_pass_rate');
  const skillPath = curve(withSkill);
  byId('with-line').setAttribute('d', 'M' + skillPath);
  byId('without-line').setAttribute('d', 'M' + curve(baseline));
  byId('difference').setAttribute('d', 'M' + skillPath + ' L' + curve(baseline.slice().reverse()) + ' Z');

  function showRates(withRate, withoutRate, label, effect) {
    byId('with-rate').textContent = percent(withRate);
    byId('without-rate').textContent = percent(withoutRate);
    byId('demo-effect').replaceChildren(label, signed(effect) + ' pp');
  }
  const overall = () => showRates(result.with_skill_pass, result.no_skill_pass,
    verdictBadge(result.verdict), result.effect_pp);

  labels.replaceChildren(...tasks.map((task, i) => {
    const { with_skill_pass_rate: a, no_skill_pass_rate: b } = task;
    const name = 'Task ' + (i + 1);
    const button = element('button', a === b ? 'point tie' : 'point');
    button.append(element('span', '', name));
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-label', `${name}. With skill ${percent(a)}, without skill ${percent(b)}. View task`);
    button.style.setProperty('--with', withSkill[i].y + '%');
    button.style.setProperty('--without', baseline[i].y + '%');
    const inspect = () => showRates(a, b, element('span', 'task-label', name), (a - b) * 100);
    button.addEventListener('pointerenter', inspect);
    button.addEventListener('pointerleave', overall);
    button.addEventListener('focus', inspect);
    button.addEventListener('blur', overall);
    button.addEventListener('click', () => openReport(report, i));
    return button;
  }));
  overall();
  if (matchMedia('(prefers-reduced-motion: no-preference)').matches) {
    byId('curves').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, easing: 'ease-out' });
  }
}

function initPreview() {
  let index = 0;
  function show(offset) {
    index = (index + offset + benchmarks.length) % benchmarks.length;
    const report = benchmarks[index];
    const { skill, result, config } = report;
    const { title, publisher } = benchmarkSource(report);
    byId('demo-name').textContent = title;
    byId('trial-count').textContent = publisher + ' · ' + config.tasks + ' tasks × ' + config.trials + ' trials';
    drawComparison(report);
    byId('demo-status').textContent = `${skill.name}. Without skill ${percent(result.no_skill_pass)}, with skill ${percent(result.with_skill_pass)}. ${result.verdict}, ${signed(result.effect_pp)} pp.`;
  }
  byId('previous').addEventListener('click', () => show(-1));
  byId('next').addEventListener('click', () => show(1));
  byId('view-demo').addEventListener('click', () => openReport(benchmarks[index]));
  show(0);
}

function initNavigation() {
  const menu = byId('menu');
  const closeMenu = () => menu.setAttribute('aria-expanded', 'false');
  menu.addEventListener('click', () => {
    menu.setAttribute('aria-expanded', String(menu.getAttribute('aria-expanded') !== 'true'));
  });
  document.addEventListener('click', event => {
    if (event.target instanceof Node && !menu.contains(event.target)) closeMenu();
  });
  document.addEventListener('focusin', event => {
    if (event.target instanceof Node && !menu.contains(event.target) && !byId('navigation').contains(event.target)) closeMenu();
  });
  matchMedia('(max-width: 900px)').addEventListener('change', closeMenu);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      closeMenu();
      menu.focus();
    }
  });
  if (!matchMedia('(prefers-reduced-motion: no-preference)').matches) return;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('entered');
      observer.unobserve(entry.target);
    }
  });
  for (const section of document.querySelectorAll('.reports, .split')) observer.observe(section);
}

/** @param {Report} report */
function reportRow(report) {
  const { skill, config, result } = report;
  const row = element('tr');
  const evidence = benchmarkSource(report);
  const name = element('button', 'name');
  reportTitle(name, report);
  name.setAttribute('aria-haspopup', 'dialog');
  name.addEventListener('click', () => openReport(report));
  const title = element('td', 'skill');
  title.append(name, element('span', 'secondary', evidence?.publisher ?? (report.simulated ? 'Simulated run' : report.run_date ?? skill.domain)));
  const rates = element('td', 'rates');
  rates.append(element('span', '', percent(result.with_skill_pass)), ' / ', element('span', '', percent(result.no_skill_pass)));
  const effect = element('td', 'effect');
  effect.append(element('strong', result.verdict, signed(result.effect_pp) + ' pp'), element('span', 'secondary', interval(result)));
  const verdict = element('td', 'outcome');
  verdict.append(verdictBadge(result.verdict));
  if (result.low_sample) verdict.append(element('span', 'secondary warning', 'Small sample'));
  const arrow = element('td', 'arrow');
  arrow.setAttribute('aria-hidden', 'true');
  row.append(title, element('td', 'model', config.runner_model), rates, effect,
    element('td', 'tokens', '+' + result.token_overhead.toLocaleString('en-US')), verdict, arrow);
  return row;
}

function initViewer() {
  const files = /** @type {HTMLInputElement} */ (document.querySelector('#files'));
  const open = /** @type {HTMLButtonElement} */ (document.querySelector('#open'));
  const search = /** @type {HTMLInputElement} */ (document.querySelector('#search'));
  const filters = document.querySelectorAll('button[data-filter]');
  const reset = /** @type {HTMLButtonElement} */ (byId('reset'));
  const rows = byId('runs');
  const empty = byId('empty');
  const error = byId('file-error');
  const source = byId('report-source');
  const status = byId('status');
  /** @type {Report[]} */
  let reports = benchmarks;
  const originalSource = source.textContent;
  let filter = 'all';

  function render() {
    const matching = searchReports(reports, search.value);
    const byVerdict = verdict => verdict === 'all' ? matching : matching.filter(r => r.result.verdict === verdict);
    for (const button of filters) {
      const verdict = button.getAttribute('data-filter');
      button.setAttribute('aria-pressed', String(filter === verdict));
      button.children[0].textContent = String(byVerdict(verdict).length);
    }
    const visible = byVerdict(filter);
    rows.replaceChildren(...visible.map(reportRow));
    empty.hidden = visible.length > 0;
    status.textContent = `Showing ${visible.length} of ${reports.length} ${reports.length === 1 ? 'report' : 'reports'}`;
  }

  function clearSearch() {
    filter = 'all';
    search.value = '';
    render();
  }

  function showReports(next) {
    reports = next;
    reset.hidden = reports === benchmarks;
    source.textContent = reset.hidden
      ? originalSource
      : 'Viewing local files only. Search by filename or clear files to return to the public benchmarks.';
    clearSearch();
  }

  open.addEventListener('click', () => files.click());
  files.addEventListener('change', async () => {
    const selection = Array.from(files.files ?? []);
    if (!selection.length) return;
    files.value = '';
    const restoreFocus = document.activeElement === open;
    open.disabled = true;
    reset.disabled = true;
    const { loaded, errors } = await readReports(selection);
    error.textContent = errors.join('\n');
    if (loaded.length) showReports(reports === benchmarks ? loaded : [...reports, ...loaded]);
    open.disabled = false;
    reset.disabled = false;
    // Disabling the picker drops keyboard focus. Leave it alone if the user moved on.
    if (restoreFocus && document.activeElement === document.body) open.focus({ preventScroll: true });
  });

  reset.addEventListener('click', () => {
    error.textContent = '';
    showReports(benchmarks);
    open.focus();
  });
  byId('clear-search').addEventListener('click', () => { clearSearch(); search.focus(); });
  search.addEventListener('input', render);
  for (const button of filters) {
    button.addEventListener('click', () => {
      filter = button.getAttribute('data-filter') ?? 'all';
      render();
    });
  }
  byId('close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    byId('report-name').textContent = '';
    body.replaceChildren();
  });
  render();
}

enableCopyButtons();
initNavigation();
initPreview();
initViewer();
if (location.pathname.startsWith('/leaderboard') && !location.hash) byId('leaderboard').scrollIntoView({ behavior: 'instant' });
