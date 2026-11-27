import React, { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { api, WINDOWS, fmtDate } from '../api.js'
import { ScoreBar, TierChip } from '../components.jsx'
import { VerifiedBadge } from '../explain.jsx'

const COLS = [
  ['case_id', 'Urteil'], ['decision_date', 'Entscheid'], ['publication_date', 'Publiziert'],
  ['score', 'Score'], ['tier', 'Relevanz'], ['reason', 'Begründung'], ['summary_status', 'Zusammenfassung'],
]
const TIER_ORDER = { high: 0, moderate: 1, low: 2 }
const PAGE = 60
const cache = {} // window -> rows, so switching quarters back is instant

const Row = memo(function Row({ r }) {
  return (
    <tr className="r" onClick={() => (window.location.hash = `#/r/${encodeURIComponent(r.case_id)}`)}>
      <td className="c-case">
        <div className="case">{r.case_id}</div>
        <div className="faint">{r.legal_field || r.language?.toUpperCase() || ''}</div>
        {r.suva_party && <span className="tag">Suva Partei</span>}
      </td>
      <td className="c-dec">{fmtDate(r.decision_date)}</td>
      <td className="c-pub">{fmtDate(r.publication_date)}</td>
      <td className="c-score"><ScoreBar score={r.score} tier={r.tier} />
        <div className="row" style={{ gap: 6, marginTop: 4 }}>
          <span className={`conf sm ${r.confidence >= 70 ? 'conf-high' : r.confidence >= 45 ? 'conf-mid' : 'conf-low'}`} title="Konfidenz">K {r.confidence}</span>
          {r.edge && r.tier !== 'low' && <span className="conf sm conf-low" title="Grenzfall: knapp an der Schwelle oder Modell und Regeln uneinig">Grenzfall</span>}
        </div>
      </td>
      <td className="c-tier"><TierChip tier={r.tier} override={r.override} /></td>
      <td className="c-reason">
        <div className="reason">{r.reason}</div>
        <div>{(r.topics || []).slice(0, 4).map((t) => <span key={t} className="tag">{t}</span>)}</div>
      </td>
      <td className="c-sum">
        <VerifiedBadge n={r.verified_by} disputed={r.disputed} compact />{' '}
        {r.summary_status === 'approved' ? <span className="badge-ok">✓ freigegeben</span>
          : r.summary_status ? <span className={r.verified ? 'badge-ok' : 'badge-warn'}>{r.verified ? 'Entwurf · geprüft' : 'Entwurf · prüfen'}</span>
          : <span className="faint">auf Klick</span>}
      </td>
    </tr>
  )
})

export default function Triage({ status, notify }) {
  const [win, setWin] = useState(() => localStorage.getItem('win') || 'q2')
  const [rows, setRows] = useState(() => cache[localStorage.getItem('win') || 'q2'] || null)
  const [limit, setLimit] = useState(PAGE)
  const more = useRef(null)
  const [tier, setTier] = useState('all')
  const [q, setQ] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sort, setSort] = useState(['score', -1])
  const w = WINDOWS[win]

  const load = () => {
    const qs = w.start ? `?start=${w.start}&end=${w.end}` : ''
    api.get('/api/rulings' + qs).then((d) => {
      // precompute the search text once per load instead of on every keystroke
      d.forEach((r) => { r._q = [r.case_id, r.reason, r.legal_field, r.subject, ...(r.topics || [])].join(' ').toLowerCase() })
      cache[win] = d; setRows(d)
    }).catch((e) => notify(e.message))
  }
  useEffect(() => { try { localStorage.setItem('win', win) } catch {} ; setRows(cache[win] || null); load() }, [win])
  const dq = useDeferredValue(q)
  const running = status && Object.values(status.jobs || {}).some((j) => j.running)
  useEffect(() => { if (running) { const t = setInterval(load, 4000); return () => clearInterval(t) } }, [running, win])

  const counts = useMemo(() => {
    const c = { high: 0, moderate: 0, low: 0, edge: 0, verified: 0 }
    ;(rows || []).forEach((r) => {
      c[r.tier] = (c[r.tier] || 0) + 1
      if (r.edge && r.tier !== 'low') c.edge++
      if (r.verified_by > 0) c.verified++
    })
    return c
  }, [rows])

  const view = useMemo(() => {
    let v = (rows || []).filter((r) => tier === 'all' || (tier === 'edge' ? r.edge && r.tier !== 'low' : tier === 'verified' ? r.verified_by > 0 : r.tier === tier))
    if (from) v = v.filter((r) => (r.decision_date || '') >= from)
    if (to) v = v.filter((r) => (r.decision_date || '') <= to)
    if (dq) {
      const terms = dq.toLowerCase().split(/\s+/).filter(Boolean)
      v = v.filter((r) => terms.every((t) => r._q.includes(t)))
    }
    const [k, dir] = sort
    return [...v].sort((a, b) => {
      let x = a[k], y = b[k]
      if (k === 'tier') { x = TIER_ORDER[x]; y = TIER_ORDER[y] }
      if (x == null) return 1
      if (y == null) return -1
      return (x > y ? 1 : x < y ? -1 : 0) * dir
    })
  }, [rows, tier, dq, sort, from, to])

  // render the list in pages of 60 and add more as the user scrolls
  useEffect(() => setLimit(PAGE), [win, tier, dq, sort, from, to])
  useEffect(() => {
    const el = more.current
    if (!el) return
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) setLimit((l) => l + PAGE) }, { rootMargin: '600px' })
    io.observe(el)
    return () => io.disconnect()
  }, [view, limit])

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

      <div className="grid g6" style={{ marginTop: 18 }}>
        {[['all', 'Alle Urteile', rows?.length || 0], ['high', 'Hoch relevant', counts.high], ['moderate', 'Mittel', counts.moderate], ['low', 'Gering', counts.low],
          ['edge', 'Grenzfälle prüfen', counts.edge], ['verified', 'Von Jurist/in geprüft', counts.verified]].map(([k, l, n]) => (
          <div key={k} className={`stat ${tier === k ? 'active' : ''}`} onClick={() => setTier(k)}>
            <div className={`n ${k !== 'all' ? 'tier-' + k : ''}`}>{n}</div>
            <div className="l">{l}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ marginTop: 22 }}>
        <div className="row spread">
          <div className="row search-row">
            <input type="search" className="search" placeholder="Suchen: Urteil, Thema, Stichwort…" value={q} onChange={(e) => setQ(e.target.value)} />
            <label className="datef" title="Entscheiddatum von">von <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="datef" title="Entscheiddatum bis">bis <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
            {(from || to) && <button className="btn sm" onClick={() => { setFrom(''); setTo('') }}>×</button>}
            <select className="mobile-sort" value={sort.join(':')} onChange={(e) => { const [k, d] = e.target.value.split(':'); setSort([k, +d]) }}>
              <option value="score:-1">Score ↓</option>
              <option value="decision_date:-1">Entscheid ↓</option>
              <option value="publication_date:-1">Publiziert ↓</option>
              <option value="case_id:1">Urteil A–Z</option>
            </select>
          </div>
          <div className="row actions">
            <button className="btn" onClick={() => copyHits(false)}>Trefferliste kopieren</button>
            <button className="btn" onClick={() => copyHits(true)}>+ mittlere</button>
            <a className="btn" href={`/api/export?start=${w.start || '2000-01-01'}&end=${w.end || '2100-01-01'}`} target="_blank" rel="noreferrer">Export</a>
            <button className="btn admin" disabled={running} onClick={() => job('crawl')}>bger.ch abrufen</button>
            <button className="btn admin" disabled={running} onClick={() => job('triage')}>Neu bewerten</button>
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
              {view.slice(0, limit).map((r) => <Row key={r.case_id} r={r} />)}
            </tbody>
          </table>
        )}
        {rows && view.length > limit && (
          <div ref={more} className="row" style={{ justifyContent: 'center', marginTop: 14 }}>
            <button className="btn" onClick={() => setLimit((l) => l + PAGE)}>Weitere {Math.min(PAGE, view.length - limit)} von {view.length - limit} anzeigen</button>
          </div>
        )}
        {rows && view.length > 0 && <div className="faint" style={{ textAlign: 'center', marginTop: 10 }}>{Math.min(limit, view.length)} von {view.length} Urteilen{dq ? ` für «${dq}»` : ''}</div>}
      </div>
    </div>
  )
}
