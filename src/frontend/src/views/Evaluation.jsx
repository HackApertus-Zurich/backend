import React, { useState } from 'react'
import { api } from '../api.js'

const pct = (x) => (x == null ? '–' : `${Math.round(x * 100)}%`)

function Metrics({ title, m }) {
  if (!m) return null
  return (
    <div className="card">
      <h3>{title}</h3>
      <div className="grid g4" style={{ marginTop: 12 }}>
        <div className="metric"><div className="v">{pct(m.recall)}</div><div className="k">Recall</div></div>
        <div className="metric"><div className="v">{pct(m.precision)}</div><div className="k">Precision</div></div>
        <div className="metric"><div className="v">{m.f2?.toFixed(2)}</div><div className="k">F2</div></div>
        <div className="metric"><div className="v">{m.tp}/{m.gold}</div><div className="k">gefunden · {m.predicted} markiert</div></div>
      </div>
    </div>
  )
}

export default function Evaluation({ status, notify }) {
  const b = status?.backtest
  const se = status?.summary_eval
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try { await api.post('/api/jobs/backtest', { start: '2025-10-01', end: '2026-03-31' }); notify('Backtest gestartet') }
    catch (e) { notify(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="stack">
      <div className="row spread">
        <div>
          <h2>Wie gut findet das System die relevanten Urteile?</h2>
          <div className="muted">Backtest gegen die Liste der Suva-Juristen (Q4 2025 und Q1 2026): Wurde jedes Urteil gefunden, das die Suva als relevant markiert hat?</div>
        </div>
        <button className="btn primary" disabled={busy} onClick={run}>Backtest starten</button>
      </div>
      {!b ? <div className="card empty" style={{ marginTop: 18 }}>Noch kein Backtest gelaufen.</div> : (
        <>
          <div className="faint" style={{ marginTop: 12 }}>{b.rulings_in_window} Urteile im Zeitraum {b.window.join(' bis ')}, davon {b.gold_in_window} von der Suva als relevant markiert.</div>
          <Metrics title="Stufe «hoch relevant»" m={b.tier_high} />
          <Metrics title="Stufen «hoch» und «mittel» zusammen" m={b.tier_high_or_moderate} />
          <Metrics title="Vorfilter (darf nichts verlieren)" m={b.prefilter} />
          <div className="card">
            <h3>Beste Schwelle für F2</h3>
            <p>Score ≥ <b>{b.best_cutoff?.threshold}</b>: Recall {pct(b.best_cutoff?.recall)}, Precision {pct(b.best_cutoff?.precision)}, F2 {b.best_cutoff?.f2?.toFixed(2)}</p>
            {b.missed_by_high?.length > 0 && <p className="faint">Nicht als «hoch» erkannt: {b.missed_by_high.join(', ')}</p>}
          </div>
        </>
      )}
      <div className="card">
        <h3>Qualität der Zusammenfassungen</h3>
        {!se ? <div className="faint">Noch nicht ausgewertet (<code>python -m urteilsradar eval-summaries</code>).</div> : (
          <div className="grid g2" style={{ marginTop: 12 }}>
            {Object.entries(se.aggregate).map(([lang, a]) => (
              <div className="inset" key={lang}>
                <b>{lang.toUpperCase()}</b> · {a.n} Urteile · ROUGE-L {a.rouge_l} · Länge {a.len_ratio}× · Zitate korrekt {pct(a.citations_ok)}
                {a.judge_avg && <div className="faint">Juristische Bewertung (1–5): {Object.entries(a.judge_avg).map(([k, v]) => `${k} ${v}`).join(' · ')}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
