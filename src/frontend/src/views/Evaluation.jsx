import React, { useEffect, useState } from 'react'
import { api, fmtDate, WINDOWS } from '../api.js'

const pct = (x) => (x == null ? '–' : `${Math.round(x * 100)}%`)
const JUDGE = [['facts', 'Sachverhalt'], ['holding', 'Kernaussage'], ['citations', 'Zitate (E./BGE)'], ['style', 'Suva-Stil'], ['terminology', 'Fachbegriffe']]

function Metrics({ title, m, note }) {
  if (!m) return null
  return (
    <div className="card">
      <h3>{title}</h3>
      {note && <div className="faint">{note}</div>}
      <div className="grid g4" style={{ marginTop: 12 }}>
        <div className="metric"><div className="v">{pct(m.recall)}</div><div className="k">Recall</div></div>
        <div className="metric"><div className="v">{pct(m.precision)}</div><div className="k">Precision</div></div>
        <div className="metric"><div className="v">{m.f2?.toFixed(2)}</div><div className="k">F2</div></div>
        <div className="metric"><div className="v">{m.tp}/{m.gold}</div><div className="k">gefunden · {m.predicted} markiert</div></div>
      </div>
    </div>
  )
}

function Kpi({ v, k, tone }) {
  return <div className="metric"><div className={`v ${tone || ''}`}>{v ?? '–'}</div><div className="k">{k}</div></div>
}

export default function Evaluation({ status, notify }) {
  const b = status?.backtest
  const [k, setK] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { api.get(`/api/kpi?start=${WINDOWS.q2.start}&end=${WINDOWS.q2.end}`).then(setK).catch((e) => notify(e.message)) }, [])
  const run = async () => {
    setBusy(true)
    try { await api.post('/api/jobs/backtest', { start: '2025-10-01', end: '2026-03-31' }); notify('Backtest gestartet') }
    catch (e) { notify(e.message) } finally { setBusy(false) }
  }
  const se = k?.summary_eval
  const cov = k?.coverage
  const rel = k ? (k.tiers.high || 0) + (k.tiers.moderate || 0) : 0
  return (
    <div className="stack">
      <div className="row spread">
        <div>
          <h2>Kennzahlen und Methodik</h2>
          <div className="muted">Was das System im Quartal geleistet hat, wie gut es Suvas eigene Auswahl trifft und wie es sich über die Versionen verbessert hat.</div>
        </div>
        <button className="btn" disabled={busy} onClick={run}>Backtest neu rechnen</button>
      </div>

      {k && (
        <div className="card">
          <h3>Q2 2026 auf einen Blick</h3>
          <div className="grid g6" style={{ marginTop: 12 }}>
            <Kpi v={k.rulings.toLocaleString('de-CH')} k="Urteile gelesen" />
            <Kpi v={k.tiers.high || 0} k="hoch relevant" tone="tier-high" />
            <Kpi v={k.tiers.moderate || 0} k="mittel" tone="tier-moderate" />
            <Kpi v={k.summaries} k="DE + FR Zusammenfassungen" />
            <Kpi v={`${k.confidence.avg_relevant ?? '–'}`} k="Ø Konfidenz (relevante)" />
            <Kpi v={k.confidence.edge_cases_relevant} k={`Grenzfälle von ${rel}`} />
          </div>
          <div className="grid g6" style={{ marginTop: 12 }}>
            <Kpi v={`${k.summaries_verified_checks}/${k.summaries}`} k="Zitate automatisch geprüft" />
            <Kpi v={k.approved} k="freigegeben" />
            <Kpi v={k.lawyer_verified} k="von Jurist/in geprüft" />
            <Kpi v={k.double_checked} k="doppelt geprüft (4 Augen)" />
            <Kpi v={k.disputed} k="umstritten" />
            <Kpi v={k.log_entries} k="Einträge im Verlauf" />
          </div>
        </div>
      )}

      {!b ? <div className="card empty">Noch kein Backtest gelaufen.</div> : (
        <>
          <div className="card">
            <h3>Woher kommt die Bewertung?</h3>
            <p>Wir lassen dieselbe Pipeline auf alle {b.rulings_in_window.toLocaleString('de-CH')} Urteile laufen, die zwischen {fmtDate(b.window[0])} und {fmtDate(b.window[1])} entschieden wurden, und vergleichen mit der Liste, die Suvas Juristinnen und Juristen für diese Quartale geführt haben ({b.gold_in_window} Bundesgerichtsurteile). <b>Recall</b> = Anteil von Suvas Urteilen, die wir markieren. <b>Precision</b> = Anteil unserer Markierungen, die auf Suvas Liste stehen. <b>F2</b> gewichtet Recall doppelt, weil ein verpasstes Urteil teurer ist als ein zusätzlich gelesenes.</p>
          </div>
          <Metrics title="Stufe «hoch relevant» (unsere Trefferliste)" m={b.tier_high} />
          <Metrics title="Stufen «hoch» und «mittel» zusammen" m={b.tier_high_or_moderate} />
          <Metrics title="Vorfilter (Regeln, darf nichts verlieren)" m={b.prefilter} />
          {b.missed_by_high?.length > 0 && <div className="card"><h3>Nicht als «hoch» erkannt</h3><p className="faint">{b.missed_by_high.join(', ')}</p></div>}
        </>
      )}

      <div className="card">
        <h3>Beide Sprachen im Vergleich</h3>
        <div className="faint">Leave-one-out: Für Urteile, die Suva selbst zusammengefasst hat, schreiben wir DE und FR ohne Suvas Text als Beispiel und lassen Apertus beide Fassungen gegen Suvas Original bewerten (1–5). Zitate werden zusätzlich automatisch gegen das Urteil geprüft.</div>
        {!se ? <div className="faint">Noch nicht ausgewertet.</div> : (
          <table className="mini" style={{ marginTop: 10 }}>
            <thead><tr><th>Kriterium</th><th className="num">Deutsch</th><th className="num">Français</th></tr></thead>
            <tbody>
              {JUDGE.map(([key, l]) => (
                <tr key={key}><td>{l} (1–5)</td><td className="num"><b>{se.de?.judge_avg?.[key] ?? '–'}</b></td><td className="num"><b>{se.fr?.judge_avg?.[key] ?? '–'}</b></td></tr>
              ))}
              <tr><td>Zitate im Urteil vorhanden</td><td className="num">{pct(se.de?.citations_ok)}</td><td className="num">{pct(se.fr?.citations_ok)}</td></tr>
              <tr><td>Länge im Verhältnis zu Suva</td><td className="num">{se.de?.len_ratio}×</td><td className="num">{se.fr?.len_ratio}×</td></tr>
              <tr><td>ROUGE-L (Wortüberlapp)</td><td className="num">{se.de?.rouge_l}</td><td className="num">{se.fr?.rouge_l}</td></tr>
              <tr><td>Anzahl Urteile</td><td className="num">{se.de?.n}</td><td className="num">{se.fr?.n}</td></tr>
            </tbody>
          </table>
        )}
      </div>

      {cov && (
        <div className="card">
          <h3>Wurden alle Urteile abgerufen?</h3>
          <p>{cov.total_rulings.toLocaleString('de-CH')} Bundesgerichtsurteile mit Entscheid zwischen {fmtDate(cov.decided_from)} und {fmtDate(cov.decided_to)} (Quelle: entscheidsuche.ch, Open-Data-Spiegel des Bundesgerichts; bger.ch als Rückfall). Von Suvas {cov.suva_listed} Listeneinträgen sind <b>{cov.suva_listed_found}</b> in unserem Bestand; die übrigen sind keine Bundesgerichtsurteile{cov.suva_listed_missing.length ? ` (${cov.suva_listed_missing.join('; ')})` : ''}.</p>
          <div className="row" style={{ gap: 8 }}>
            {Object.entries(cov.per_month).map(([m, n]) => <span key={m} className="tag">Q2 · {m}: {n}</span>)}
          </div>
        </div>
      )}

      {k?.changelog?.length > 0 && (
        <div className="card">
          <h3>Versionen von Prompts und Rubrik</h3>
          <div className="faint">Jede Änderung mit Anlass und gemessener Wirkung (Backtest bzw. Bewertung der Zusammenfassungen). Änderungen in «Relevanz & Stil» werden zusätzlich im Verlauf protokolliert.</div>
          <div className="timeline" style={{ marginTop: 10 }}>
            {k.changelog.map((c) => (
              <div className="tl" key={c.version}>
                <div className="tl-dot" />
                <div>
                  <b>{c.version}</b> <span className="faint">· {c.area} · {c.commit}</span>
                  <div>{c.change}</div>
                  <div className="faint">Befund: {c.finding}</div>
                  {c.metrics?.recall_high != null && <div className="faint">Recall «hoch» {pct(c.metrics.recall_high)} · F2 {c.metrics.f2_high} · Recall «hoch+mittel» {pct(c.metrics.recall_high_moderate)}</div>}
                  {c.metrics?.de_holding != null && <div className="faint">DE Kernaussage {c.metrics.de_holding} · Zitate {c.metrics.de_citations} · Stil {c.metrics.de_style} | FR Kernaussage {c.metrics.fr_holding} · Zitate {c.metrics.fr_citations} · Stil {c.metrics.fr_style}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
