import { LeaderboardTable } from '../components/LeaderboardTable';
import { leaderboardRow, loadResults } from '../lib/results';

export default async function HomePage() {
  const results = await loadResults();
  const measured = results.filter(run => !run.simulated);
  const counts = { helps: 0, placebo: 0, harms: 0 };
  const rot = new Set<string>();
  for (const run of measured) {
    counts[run.result.verdict]++;
    if (run.rot?.status === 'rot') rot.add(run.rot.key);
  }

  return (
    <main className="shell">
      <header>
        <h1>Evaluation results</h1>
        <p>Compare pass rates with and without each skill. Select a run to inspect its tasks, models and reproducibility details.</p>
      </header>
      {results.length ? (
        <>
          {measured.length !== results.length && <p>Simulated runs are examples and do not count toward measured totals.</p>}
          {measured.length > 0 && <div className="grid">
            <div><strong>{measured.length}</strong>Measured runs</div>
            <div><strong className="helps">{counts.helps}</strong>Helps</div>
            <div><strong className="placebo">{counts.placebo}</strong>Placebo</div>
            <div><strong className="harms">{counts.harms}</strong>Harms</div>
            {measured.some(run => run.rot) && <div><strong>{rot.size}</strong>Rot flags</div>}
          </div>}
          <LeaderboardTable results={results.map(leaderboardRow)} />
        </>
      ) : (
        <section className="panel">
          <h2>No saved runs yet</h2>
          <p>Save an evaluation in the results directory and rebuild the leaderboard.</p>
          <pre>skillcheck check ./SKILL.md --tasks 5 --output results/check.json{'\n'}npm run site:build</pre>
          <a href="https://www.skillcheck.page/#leaderboard">Explore sample reports</a>
        </section>
      )}
    </main>
  );
}
