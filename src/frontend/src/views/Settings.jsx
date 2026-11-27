import React, { useEffect, useRef, useState } from 'react'
import { api, getUser } from '../api.js'
import { History } from '../explain.jsx'

const PROMPT_LABEL = {
  'triage_system.md': 'Relevance criteria (system prompt)',
  'triage_user.md': 'Scoring format',
  'style_de.md': 'Style guide German',
  'style_fr.md': 'Style guide French',
  'glossary.tsv': 'Glossary DE ⇄ FR (tab-separated)',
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
    try { const r = await api.put('/api/settings', { weights: n, thresholds: th }); notify(`Weights saved · ${r.retiered} rulings re-scored`); reload() }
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
      <h3>Score weights</h3>
      <div className="faint">Score = model × w₁ + rules × w₂ + similarity × w₃ (weights are normalised to 100 %). The preview recomputes instantly against Suva's list for Q4 2025 + Q1 2026, with no new model calls.</div>
      <div className="grid g3">
        {[['llm', 'Apertus judgement'], ['features', 'Rules'], ['similarity', 'Similarity to Suva examples']].map(([k, l]) => (
          <label key={k} className="field">{l}: <b>{Math.round((w[k] / total) * 100)} %</b>
            <input type="range" min="0" max="1" step="0.05" value={w[k]} onChange={(e) => norm(k, Number(e.target.value))} />
          </label>
        ))}
      </div>
      <div className="grid g2">
        <label className="field">Cutoff “high”: <b>{th.high}</b>
          <input type="range" min="40" max="95" value={th.high} onChange={(e) => setTh({ ...th, high: Number(e.target.value) })} />
        </label>
        <label className="field">Cutoff “moderate”: <b>{th.moderate}</b>
          <input type="range" min="10" max="80" value={th.moderate} onChange={(e) => setTh({ ...th, moderate: Number(e.target.value) })} />
        </label>
      </div>
      <table className="mini">
        <thead><tr><th>Preview (backtest)</th><th className="num">Recall</th><th className="num">Precision</th><th className="num">F2</th><th className="num">found · flagged</th></tr></thead>
        <tbody><M k="tier_high" label="Tier “high”" /><M k="tier_high_or_moderate" label="“high” + “moderate”" /></tbody>
      </table>
      {p?.q2 && <div className="faint">Q2 2026 with these values: {p.q2.high} high · {p.q2.moderate} moderate · {p.q2.low} low (currently {base?.q2?.high} / {base?.q2?.moderate} / {base?.q2?.low}).</div>}
      <div className="row"><button className="btn primary" onClick={save}>Apply weights</button><button className="btn" onClick={reset}>Default (65/25/10, 64/45)</button></div>
    </div>
  )
}


const zfmt = (ts, opt = { dateStyle: 'medium', timeStyle: 'short' }) => (ts ? new Date(ts.endsWith('Z') || ts.includes('+') ? ts : ts + 'Z').toLocaleString('en-GB', { ...opt, timeZone: 'Europe/Zurich' }) : '–')
const PRESETS = [7, 30, 60]

/** When and how far the app checks the court for newly published rulings. Saved in the database, no restart needed. */
function DailyCard({ status, notify, reload }) {
  const [d, setD] = useState(null)
  const [c, setC] = useState(null)
  const [custom, setCustom] = useState('')
  const running = status?.jobs?.daily?.running
  const load = () => api.get('/api/daily').then((x) => {
    setD(x); setC(x.settings)
    setCustom(x.settings.lookback_mode === 'days' && !PRESETS.includes(x.settings.lookback_days) ? String(x.settings.lookback_days) : '')
  }).catch((e) => notify(e.message))
  useEffect(() => { load() }, [])
  const was = useRef(false)
  useEffect(() => { if (was.current && !running) { load(); reload() } was.current = !!running }, [running])
  if (!d || !c) return null
  const set = (k, v) => setC({ ...c, [k]: v })
  const since = c.lookback_mode === 'since_last'
  const pick = (n) => { setCustom(''); setC({ ...c, lookback_mode: n ? 'days' : 'since_last', lookback_days: n || c.lookback_days }) }
  const tier = (t, on) => set('summarise_tiers', on ? [...new Set([...c.summarise_tiers, t])] : c.summarise_tiers.filter((x) => x !== t))
  const dirty = JSON.stringify(c) !== JSON.stringify(d.settings)
  const save = async () => {
    try { const r = await api.put('/api/daily/settings', { ...c, user: getUser() }); setD(r); setC(r.settings); notify('Daily update settings saved'); reload() }
    catch (e) { notify(e.message) }
  }
  const run = () => api.post('/api/jobs/daily', { user: getUser() }).then(() => notify('Checking the court for new rulings…')).catch((e) => notify(e.message))
  const lookedAt = (r) => r.since ? `published since ${r.since.split('-').reverse().join('.')}` : `decided ${r.window?.[0]} – ${r.window?.[1]}`
  return (
    <>
      <div className="card stack" style={{ gridColumn: '1 / -1' }}>
        <div className="row spread" style={{ alignItems: 'flex-start' }}>
          <div>
            <h3>Daily update</h3>
            <div className="muted" style={{ maxWidth: 720 }}>Every day the app checks the Federal Supreme Court for newly published rulings, scores them and summarises the relevant ones. Already stored rulings are never fetched twice.</div>
          </div>
          <label className="check"><input type="checkbox" checked={c.enabled} onChange={(e) => set('enabled', e.target.checked)} /> Automatic daily check on</label>
        </div>
        <div className="grid daily-g">
          <div className="inset stack">
            <label className="field cap" htmlFor="daily-at">Run every day at</label>
            <div className="row"><input id="daily-at" type="time" value={c.at} onChange={(e) => set('at', e.target.value)} disabled={!c.enabled} /><span className="muted">Zurich time</span></div>
            <div className="faint">{c.enabled ? <>Next run: {zfmt(d.next_run, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</> : 'Switched off: only “Check now” runs it.'}</div>
          </div>
          <div className="inset stack span2">
            <span className="field cap">Look back</span>
            <div className="row wrap" role="radiogroup" aria-label="Look back">
              <button type="button" role="radio" aria-checked={since} className={`btn ${since ? 'primary' : ''}`} onClick={() => pick(0)}>Since last run (1 day)</button>
              {PRESETS.map((n) => { const on = !since && !custom && c.lookback_days === n; return <button key={n} type="button" role="radio" aria-checked={on} className={`btn ${on ? 'primary' : ''}`} onClick={() => pick(n)}>{n} days</button> })}
              <label className="row muted" style={{ gap: 8 }}>Custom
                <input type="number" min="1" max="365" style={{ width: 70 }} value={custom} placeholder="–"
                  onChange={(e) => { setCustom(e.target.value); const n = parseInt(e.target.value, 10); if (n > 0) setC({ ...c, lookback_mode: 'days', lookback_days: n }) }} /> days
              </label>
            </div>
            <div className="faint">Counted by <b>publication date</b>, not decision date: a ruling decided in September but published yesterday is still caught.{since ? ' If the server was off, the next run automatically catches up to the last successful run.' : ''} {since ? `Next run looks at rulings published since ${d.next_since.split("-").reverse().join(".")}.` : `Each run looks at rulings published in the ${c.lookback_days} days before it.`}</div>
          </div>
          <div className="inset stack" role="group" aria-labelledby="daily-sum">
            <span id="daily-sum" className="field cap">Summarise automatically</span>
            <label className="check"><input type="checkbox" checked={c.summarise_tiers.includes('high')} onChange={(e) => tier('high', e.target.checked)} /> Highly relevant</label>
            <label className="check"><input type="checkbox" checked={c.summarise_tiers.includes('moderate')} onChange={(e) => tier('moderate', e.target.checked)} /> Moderate</label>
          </div>
          <div className="inset stack">
            <label className="field cap" htmlFor="daily-new">Mark as new for</label>
            <div className="row"><input id="daily-new" type="number" min="1" max="60" style={{ width: 70 }} value={c.new_for_days} onChange={(e) => set('new_for_days', parseInt(e.target.value, 10) || 1)} /> days <span className="newtag">NEW</span></div>
          </div>
          <div className="inset stack">
            <span className="field cap">Data check</span>
            <div>After every run: {d.last_run?.integrity_ok === false ? <b className="tier-high">duplicates found</b> : <b className="ok">no duplicates</b>}</div>
            <div className="faint">{status?.rulings?.toLocaleString('en-GB')} rulings, each stored once</div>
          </div>
        </div>
        <div className="row spread wrap">
          <span className="faint">{running ? 'Running now: fetching new rulings, scoring and summarising…' : dirty ? 'Unsaved changes' : ''}</span>
          <div className="row">
            <button className="btn" disabled={running} onClick={run}>{running ? 'Checking…' : 'Check for new rulings now'}</button>
            <button className="btn primary" disabled={!dirty} onClick={save}>Save settings</button>
          </div>
        </div>
      </div>

      <div className="card stack" style={{ gridColumn: '1 / -1' }}>
        <h3>Recent runs</h3>
        {d.runs.length ? (
          <table className="mini">
            <thead><tr><th>Run</th><th>Looked at</th><th className="num">New</th><th className="num">Highly relevant</th><th className="num">Moderate</th><th className="num">Summarised</th><th>Status</th></tr></thead>
            <tbody>{d.runs.map((r) => (
              <tr key={r.started}>
                <td>{zfmt(r.started)}{r.trigger === 'manual' ? ` (manual${r.user ? ', ' + r.user : ''})` : ''}</td>
                <td>{lookedAt(r)}</td>
                <td className="num">{r.new.length}</td><td className="num tier-high"><b>{r.high.length}</b></td><td className="num">{r.moderate.length}</td><td className="num">{r.summarised.length}</td>
                <td>{r.error ? <span className="tier-high">error: {r.error}</span> : !r.finished ? 'running' : r.integrity_ok === false ? <span className="tier-high">duplicate check failed</span> : <span className="ok">ok · no duplicates</span>}</td>
              </tr>))}
            </tbody>
          </table>
        ) : <div className="faint">No runs yet.</div>}
      </div>
    </>
  )
}

export default function Settings({ status, notify }) {
  const [s, setS] = useState(null)
  const [prompt, setPrompt] = useState('triage_system.md')
  const [kw, setKw] = useState('')

  const load = () => api.get('/api/settings').then((x) => {
    setS(x)
    setKw(Object.entries(x.custom_keywords || {}).map(([k, v]) => `${k}: ${v}`).join('\n'))
  })
  useEffect(() => { load() }, [])
  if (!s) return <div className="card empty">Loading…</div>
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
    try { const r = await api.put('/api/settings', body); notify(`Saved${r.retiered ? ` · ${r.retiered} rulings re-tiered` : ''}`); load() }
    catch (e) { notify(e.message) }
  }

  return (
    <div className="stack">
      <h2>Adjust relevance and style</h2>
      <div className="muted">Suva's lawyers decide what counts as relevant and how summaries read. Every approval and correction feeds back automatically.</div>
      <div className="grid g2" style={{ marginTop: 18 }}>
        <DailyCard status={status} notify={notify} reload={load} />
        <WeightsCard s={s} notify={notify} reload={load} />
        <div className="card stack">
          <h3>Redefine relevance</h3>
          <label className="field">Extra keywords (one per line, “word: weight 1–3”)
            <textarea style={{ minHeight: 110 }} placeholder={'schleudertrauma: 3\nmilitärversicherung: 2'} value={kw} onChange={(e) => setKw(e.target.value)} />
          </label>
          <label className="field">Guidance learned from corrections ({s.relevance_notes.length})
            <textarea style={{ minHeight: 110 }} value={s.relevance_notes.join('\n')} onChange={(e) => set('relevance_notes', e.target.value.split('\n').filter(Boolean))} />
          </label>
          <div><button className="btn primary" onClick={() => save('relevance')}>Save relevance</button></div>
        </div>

        <div className="card stack">
          <h3>Adjust summaries</h3>
          <label className="field">Extra instructions for German summaries
            <textarea style={{ minHeight: 110 }} placeholder="e.g. always start with the outcome; full BGE citations" value={s.style_note_de} onChange={(e) => set('style_note_de', e.target.value)} />
          </label>
          <label className="field">Extra instructions for French summaries
            <textarea style={{ minHeight: 110 }} placeholder="e.g. always state the outcome of the proceedings" value={s.style_note_fr} onChange={(e) => set('style_note_fr', e.target.value)} />
          </label>
          <div><button className="btn primary" onClick={() => save('style')}>Save style</button></div>
          <div className="faint">Approved summaries automatically become style examples for similar rulings.</div>
        </div>
      </div>

      <div className="card stack" style={{ marginTop: 22 }}>
        <div className="row spread">
          <h3>Model instructions</h3>
          <select value={prompt} onChange={(e) => setPrompt(e.target.value)}>
            {Object.keys(s.prompts).map((k) => <option key={k} value={k}>{PROMPT_LABEL[k] || k}</option>)}
          </select>
        </div>
        <textarea style={{ minHeight: 280, fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 13 }}
          value={s.prompts[prompt]} onChange={(e) => set('prompts', { ...s.prompts, [prompt]: e.target.value })} />
        <div><button className="btn" onClick={() => save('prompt')}>Save instruction</button></div>
      </div>

      <div style={{ marginTop: 22 }}>
        <History items={s.history} title="History: who changed what, and when" withCase />
      </div>
    </div>
  )
}
