import React, { useEffect, useMemo, useState } from 'react'
import { api, WINDOWS, fmtDate } from '../api.js'
import { ScoreBar, TierChip } from '../components.jsx'

const COLS = [
  ['case_id', 'Urteil'], ['decision_date', 'Entscheid'], ['publication_date', 'Publiziert'],
  ['score', 'Score'], ['tier', 'Relevanz'], ['reason', 'Begründung'], ['summary_status', 'Zusammenfassung'],
]
const TIER_ORDER = { high: 0, moderate: 1, low: 2 }

export default function Triage({ status, notify }) {
  const [win, setWin] = useState(() => localStorage.getItem('win') || 'q2')
  const [rows, setRows] = useState(null)
  const [tier, setTier] = useState('all')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState(['score', -1])
  const w = WINDOWS[win]

  const load = () => {
    const qs = w.start ? `?start=${w.start}&end=${w.end}` : ''
    api.get('/api/rulings' + qs).then(setRows).catch((e) => notify(e.message))
  }
  useEffect(() => { try { localStorage.setItem('win', win) } catch {} ; load() }, [win])
  const running = status && Object.values(status.jobs || {}).some((j) => j.running)
  useEffect(() => { if (running) { const t = setInterval(load, 4000); return () => clearInterval(t) } }, [running, win])

  const counts = useMemo(() => {
    const c = { high: 0, moderate: 0, low: 0 }
    ;(rows || []).forEach((r) => (c[r.tier] = (c[r.tier] || 0) + 1))
    return c
  }, [rows])

  const view = useMemo(() => {
    let v = (rows || []).filter((r) => tier === 'all' || r.tier === tier)
    if (q) {
      const s = q.toLowerCase()
      v = v.filter((r) => [r.case_id, r.reason, r.legal_field, r.subject, ...(r.topics || [])].join(' ').toLowerCase().includes(s))
    }
    const [k, dir] = sort
    return [...v].sort((a, b) => {
      let x = a[k], y = b[k]
      if (k === 'tier') { x = TIER_ORDER[x]; y = TIER_ORDER[y] }
      if (x == null) return 1
      if (y == null) return -1
      return (x > y ? 1 : x < y ? -1 : 0) * dir
    })
  }, [rows, tier, q, sort])

  const job = (name) => api.post(`/api/jobs/${name}`, { start: w.start || '2026-04-01', end: w.end || '2026-06-30', top: 30 })
    .then(() => notify(`${name} gestartet`)).catch((e) => notify(e.message))
  const copyHits = async (mod) => {
    const txt = await api.get(`/api/hits?start=${w.start || '2000-01-01'}&end=${w.end || '2100-01-01'}&include_moderate=${mod}`)
    try { await navigator.clipboard.writeText(txt) } catch {}
    notify(`Trefferliste kopiert (${txt ? txt.split(',').length : 0} Urteile)`)
  }

  return (
    <div className="stack">
      <div className="row spread">
        <div>
          <h2>Bundesgerichtsurteile – {w.label}</h2>
          <div className="muted">Entschieden im gewählten Quartal, nach Relevanz für die Suva sortiert. Jede Einstufung ist begründet und mit Zitaten aus dem Urteil belegt.</div>
        </div>
        <div className="tabs">
          {Object.entries(WINDOWS).map(([k, v]) => (
            <button key={k} className={`btn ${win === k ? 'active' : ''}`} onClick={() => setWin(k)}>{v.label}</button>
          ))}
        </div>
      </div>

      <div className="grid g4" style={{ marginTop: 18 }}>
        {[['all', 'Alle Urteile', rows?.length || 0], ['high', 'Hoch relevant', counts.high], ['moderate', 'Mittel', counts.moderate], ['low', 'Gering', counts.low]].map(([k, l, n]) => (
          <div key={k} className={`stat ${tier === k ? 'active' : ''}`} onClick={() => setTier(k)}>
            <div className={`n ${k !== 'all' ? 'tier-' + k : ''}`}>{n}</div>
            <div className="l">{l}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ marginTop: 22 }}>
        <div className="row spread">
          <input placeholder="Suchen: Urteil, Thema, Stichwort…" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 300 }} />
          <div className="row">
            <button className="btn" onClick={() => copyHits(false)}>Trefferliste kopieren</button>
            <button className="btn" onClick={() => copyHits(true)}>+ mittlere</button>
            <a className="btn" href={`/api/export?start=${w.start || '2000-01-01'}&end=${w.end || '2100-01-01'}`} target="_blank" rel="noreferrer">Export</a>
            <button className="btn" disabled={running} onClick={() => job('crawl')}>bger.ch abrufen</button>
            <button className="btn" disabled={running} onClick={() => job('triage')}>Neu bewerten</button>
            <button className="btn primary" disabled={running} onClick={() => job('summarise')}>Top 30 zusammenfassen</button>
          </div>
        </div>
        {running && (
          <div className="inset log" style={{ marginTop: 14 }}>
            {Object.entries(status.jobs).filter(([, j]) => j.running).map(([k, j]) => `${k}…\n${j.log.join('\n')}`).join('\n')}
          </div>
        )}
        {rows === null ? <div className="empty">Lade…</div> : view.length === 0 ? (
          <div className="empty">Keine Urteile in diesem Zeitraum. Rufen Sie bger.ch ab oder fügen Sie ein Urteil hinzu.</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                {COLS.map(([k, l]) => (
                  <th key={k} className={sort[0] === k ? 'sorted' : ''} onClick={() => setSort([k, sort[0] === k ? -sort[1] : k === 'score' ? -1 : 1])}>
                    {l} {sort[0] === k ? (sort[1] > 0 ? '▲' : '▼') : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.map((r) => (
                <tr key={r.case_id} className="r" onClick={() => (window.location.hash = `#/r/${encodeURIComponent(r.case_id)}`)}>
                  <td>
                    <div className="case">{r.case_id}</div>
                    <div className="faint">{r.legal_field || r.language?.toUpperCase() || ''}</div>
                    {r.suva_party && <span className="tag">Suva Partei</span>}
                  </td>
                  <td>{fmtDate(r.decision_date)}</td>
                  <td>{fmtDate(r.publication_date)}</td>
                  <td><ScoreBar score={r.score} tier={r.tier} /></td>
                  <td><TierChip tier={r.tier} override={r.override} /></td>
                  <td>
                    <div className="reason">{r.reason}</div>
                    <div>{(r.topics || []).slice(0, 4).map((t) => <span key={t} className="tag">{t}</span>)}</div>
                  </td>
                  <td>
                    {r.summary_status === 'approved' ? <span className="badge-ok">✓ freigegeben</span>
                      : r.summary_status ? <span className={r.verified ? 'badge-ok' : 'badge-warn'}>{r.verified ? 'Entwurf · geprüft' : 'Entwurf · prüfen'}</span>
                      : <span className="faint">auf Klick</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
