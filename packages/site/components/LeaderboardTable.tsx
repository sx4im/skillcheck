'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { LeaderboardRow } from '../lib/results';
import { effect } from '../lib/format';

const columns = {
  name: 'Skill', effect: 'Effect (95% CI)', verdict: 'Verdict',
  model: 'Runner', tokens: 'Tokens', value: 'Value / 1k', rot: 'Rot', date: 'Run date'
};

type SortKey = keyof typeof columns;

export function LeaderboardTable({ results }: { results: LeaderboardRow[] }) {
  const [query, setQuery] = useState('');
  const [verdict, setVerdict] = useState('all');
  const [sort, setSort] = useState<SortKey>('effect');
  const [descending, setDescending] = useState(true);
  const terms = query.trim().toLowerCase().split(/\s+/);
  const filtered = results.filter(run => {
    if (verdict !== 'all' && run.verdict !== verdict) return false;
    const text = [run.name, run.filename, run.domain, run.source, run.model, run.rot].join(' ').toLowerCase();
    return terms.every(term => text.includes(term));
  }).sort((left, right) => {
    const a = left[sort];
    const b = right[sort];
    const order = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b));
    return descending ? -order : order;
  });

  function toggleSort(key: SortKey) {
    setDescending(sort === key ? !descending : ['effect', 'value', 'date'].includes(key));
    setSort(key);
  }

  return (
    <section className="panel">
      <div className="toolbar">
        <input type="search" aria-label="Filter skills" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search skills, files or models" />
        <select aria-label="Filter by verdict" value={verdict} onChange={event => setVerdict(event.target.value)}>
          <option value="all">All verdicts</option>
          <option value="helps">Helps</option>
          <option value="placebo">Placebo</option>
          <option value="harms">Harms</option>
        </select>
      </div>
      {filtered.length ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Evaluation results">
          <table>
            <thead><tr>
              {(Object.keys(columns) as SortKey[]).map(key => (
                <th key={key} aria-sort={sort === key ? (descending ? 'descending' : 'ascending') : undefined}>
                  <button onClick={() => toggleSort(key)}>
                    {columns[key]}
                  </button>
                </th>
              ))}
            </tr></thead>
            <tbody>
              {filtered.map(run => (
                <tr key={run.id}>
                  <td>
                    <Link href={`/skill/${run.id}/`}>{run.name}{run.simulated && ' (simulated)'}</Link>
                    <small>{run.domain}</small>
                    <small>{run.filename}</small>
                  </td>
                  <td>{effect(run.effect)}<small>{run.interval.join(' to ')} pp</small></td>
                  <td className={run.verdict}>{run.verdict}{run.smallSample && <small>Small sample</small>}</td>
                  <td>{run.model}</td>
                  <td>+{run.tokens}</td>
                  <td>{run.value}</td>
                  <td>{run.rot}</td>
                  <td>{run.date}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p role="status">No matching runs. Try another skill or verdict.</p>}
    </section>
  );
}
