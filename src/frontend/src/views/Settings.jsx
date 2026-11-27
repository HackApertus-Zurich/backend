import React, { useEffect, useState } from 'react'
import { api } from '../api.js'
import { History } from '../explain.jsx'

const PROMPT_LABEL = {
  'triage_system.md': 'Relevanzkriterien (Systemanweisung)',
  'triage_user.md': 'Bewertungsformat',
  'style_de.md': 'Stilrichtlinien Deutsch',
  'style_fr.md': 'Lignes directrices français',
  'glossary.tsv': 'Glossar DE ⇄ FR (Tab-getrennt)',
}


const pct = (x) => (x == null ? '–' : `${Math.round(x * 100)}%`)

/** Explainable weighting: move a slider, see what it does to recall/F2 on Suva's list before saving. */
function WeightsCard({ s, notify, reload }) {
  const [w, setW] = useState(s.weights)
  const [th, setTh] = useState(s.thresholds)
  const [p, setP] = useState(null)
  const [base, setBase] = useState(null)
  useEffect(() => { api.post('/api/preview', { weights: s.weights, thresholds: s.thresholds }).then(setBase) }, [])
  useEffect(() => {
    const t = setTimeout(() => api.post('/api/preview', { weights: w, thresholds: th }).then(setP).catch(() => {}), 200)
    return () => clearTimeout(t)
  }, [w, th])
  const total = w.llm + w.features + w.similarity
  const norm = (k, v) => setW({ ...w, [k]: Math.round(v * 100) / 100 })
  const save = async () => {
    const n = { llm: +(w.llm / total).toFixed(3), features: +(w.features / total).toFixed(3), similarity: +(w.similarity / total).toFixed(3) }
    try { const r = await api.put('/api/settings', { weights: n, thresholds: th }); notify(`Gewichte gespeichert · ${r.retiered} Urteile neu berechnet`); reload() }
    catch (e) { notify(e.message) }
  }
  const reset = () => { setW({ llm: 0.65, features: 0.25, similarity: 0.1 }); setTh({ high: 64, moderate: 45 }) }
  const M = ({ k, label }) => {
    const a = p?.backtest?.[k], b = base?.backtest?.[k]
    const d = (x, y) => (x == null || y == null || Math.abs(x - y) < 0.0005 ? '' : x > y ? ' ▲' : ' ▼')
    return a ? (
      <tr><td>{label}</td><td className="num">{pct(a.recall)}{d(a.recall, b?.recall)}</td><td className="num">{pct(a.precision)}{d(a.precision, b?.precision)}</td>
        <td className="num">{a.f2.toFixed(2)}{d(a.f2, b?.f2)}</td><td className="num">{a.tp}/{a.gold} · {a.predicted}</td></tr>
    ) : null
  }
  return (
    <div className="card stack" style={{ gridColumn: '1 / -1' }}>
      <h3>Gewichtung des Scores</h3>
      <div className="faint">Score = Modell × w₁ + Regeln × w₂ + Ähnlichkeit × w₃ (Gewichte werden auf 100 % normiert). Die Vorschau rechnet sofort auf Suvas Liste Q4 2025 + Q1 2026 nach, ohne neue Modellaufrufe.</div>
      <div className="grid g3">
        {[['llm', 'Apertus-Urteil'], ['features', 'Regeln'], ['similarity', 'Ähnlichkeit zu Suva-Beispielen']].map(([k, l]) => (
          <label key={k} className="field">{l}: <b>{Math.round((w[k] / total) * 100)} %</b>
            <input type="range" min="0" max="1" step="0.05" value={w[k]} onChange={(e) => norm(k, Number(e.target.value))} />
          </label>
        ))}
      </div>
      <div className="grid g2">
        <label className="field">Schwelle «hoch»: <b>{th.high}</b>
          <input type="range" min="40" max="95" value={th.high} onChange={(e) => setTh({ ...th, high: Number(e.target.value) })} />
        </label>
        <label className="field">Schwelle «mittel»: <b>{th.moderate}</b>
          <input type="range" min="10" max="80" value={th.moderate} onChange={(e) => setTh({ ...th, moderate: Number(e.target.value) })} />
        </label>
      </div>
      <table className="mini">
        <thead><tr><th>Vorschau (Backtest)</th><th className="num">Recall</th><th className="num">Precision</th><th className="num">F2</th><th className="num">gefunden · markiert</th></tr></thead>
        <tbody><M k="tier_high" label="Stufe «hoch»" /><M k="tier_high_or_moderate" label="«hoch» + «mittel»" /></tbody>
      </table>
      {p?.q2 && <div className="faint">Q2 2026 mit diesen Werten: {p.q2.high} hoch · {p.q2.moderate} mittel · {p.q2.low} gering (aktuell {base?.q2?.high} / {base?.q2?.moderate} / {base?.q2?.low}).</div>}
      <div className="row"><button className="btn primary" onClick={save}>Gewichte übernehmen</button><button className="btn" onClick={reset}>Standard (65/25/10, 64/45)</button></div>
    </div>
  )
}

export default function Settings({ notify }) {
  const [s, setS] = useState(null)
  const [prompt, setPrompt] = useState('triage_system.md')
  const [kw, setKw] = useState('')

  const load = () => api.get('/api/settings').then((x) => {
    setS(x)
    setKw(Object.entries(x.custom_keywords || {}).map(([k, v]) => `${k}: ${v}`).join('\n'))
  })
  useEffect(() => { load() }, [])
  if (!s) return <div className="card empty">Lade…</div>
  const set = (k, v) => setS({ ...s, [k]: v })

  const save = async (part) => {
    const body = {}
    if (part === 'relevance') {
      body.custom_keywords = Object.fromEntries(kw.split('\n').map((l) => l.split(':')).filter((p) => p[0]?.trim())
        .map(([k, v]) => [k.trim().toLowerCase(), Number(v ?? 2) || 2]))
      body.relevance_notes = s.relevance_notes
    }
    if (part === 'style') { body.style_note_de = s.style_note_de; body.style_note_fr = s.style_note_fr }
    if (part === 'prompt') body.prompts = { [prompt]: s.prompts[prompt] }
    try { const r = await api.put('/api/settings', body); notify(`Gespeichert${r.retiered ? ` · ${r.retiered} Urteile neu eingestuft` : ''}`); load() }
    catch (e) { notify(e.message) }
  }

  return (
    <div className="stack">
      <h2>Relevanz und Stil anpassen</h2>
      <div className="muted">Was als relevant gilt und wie Zusammenfassungen klingen, bestimmen die Juristinnen und Juristen der Suva. Jede Freigabe und Korrektur fliesst automatisch zurück.</div>
      <div className="grid g2" style={{ marginTop: 18 }}>
        <WeightsCard s={s} notify={notify} reload={load} />
        <div className="card stack">
          <h3>Relevanz neu definieren</h3>
          <label className="field">Zusätzliche Stichworte (eines pro Zeile, «Wort: Gewicht 1–3»)
            <textarea style={{ minHeight: 110 }} placeholder={'schleudertrauma: 3\nmilitärversicherung: 2'} value={kw} onChange={(e) => setKw(e.target.value)} />
          </label>
          <label className="field">Gelernte Hinweise aus Korrekturen ({s.relevance_notes.length})
            <textarea style={{ minHeight: 110 }} value={s.relevance_notes.join('\n')} onChange={(e) => set('relevance_notes', e.target.value.split('\n').filter(Boolean))} />
          </label>
          <div><button className="btn primary" onClick={() => save('relevance')}>Relevanz speichern</button></div>
        </div>

        <div className="card stack">
          <h3>Zusammenfassungen anpassen</h3>
          <label className="field">Zusätzliche Vorgaben Deutsch
            <textarea style={{ minHeight: 110 }} placeholder="z.B. immer mit dem Ergebnis beginnen; BGE-Zitate vollständig" value={s.style_note_de} onChange={(e) => set('style_note_de', e.target.value)} />
          </label>
          <label className="field">Consignes supplémentaires français
            <textarea style={{ minHeight: 110 }} placeholder="p. ex. toujours indiquer l'issue de la procédure" value={s.style_note_fr} onChange={(e) => set('style_note_fr', e.target.value)} />
          </label>
          <div><button className="btn primary" onClick={() => save('style')}>Stil speichern</button></div>
          <div className="faint">Freigegebene Zusammenfassungen werden automatisch zu Stilbeispielen für ähnliche Urteile.</div>
        </div>
      </div>

      <div className="card stack" style={{ marginTop: 22 }}>
        <div className="row spread">
          <h3>Anweisungen an das Modell</h3>
          <select value={prompt} onChange={(e) => setPrompt(e.target.value)}>
            {Object.keys(s.prompts).map((k) => <option key={k} value={k}>{PROMPT_LABEL[k] || k}</option>)}
          </select>
        </div>
        <textarea style={{ minHeight: 280, fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 13 }}
          value={s.prompts[prompt]} onChange={(e) => set('prompts', { ...s.prompts, [prompt]: e.target.value })} />
        <div><button className="btn" onClick={() => save('prompt')}>Anweisung speichern</button></div>
      </div>

      <div style={{ marginTop: 22 }}>
        <History items={s.history} title="Verlauf: wer hat wann was geändert" withCase />
      </div>
    </div>
  )
}
