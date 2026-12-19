import brand from '../benchmarks/brand-guidelines.js';
import react from '../benchmarks/react-best-practices.js';
import tdd from '../benchmarks/test-driven-development.js';
import { parseReport } from './reports.js';

// Only bundled reports can supply outbound links. Local imports never enter this map.
const sources = new Map();

function benchmark(data, title, publisher) {
  const json = JSON.stringify(data, null, 2);
  const report = parseReport(json);
  const suite = '/benchmarks/' + data.reproducibility.task_suite_path;
  sources.set(report, {
    publisher, title, suite, source: data.skill.source,
    json, filename: suite.slice(suite.lastIndexOf('/') + 1)
  });
  return report;
}

export const benchmarks = [
  benchmark(brand, 'Brand guidelines', 'Anthropic'),
  benchmark(react, 'React best practices', 'Vercel'),
  benchmark(tdd, 'Test-driven development', 'Superpowers')
];

/** @param {import('./reports.js').Report} report */
export function benchmarkSource(report) {
  return sources.get(report);
}
