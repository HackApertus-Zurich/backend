import React, { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { api, WINDOWS, fmtDate, getUser } from '../api.js'
import { ScoreBar, TierChip } from '../components.jsx'
import { VerifiedBadge } from '../explain.jsx'

const COLS = [
  ['case_id', 'Ruling'], ['decision_date', 'Decided'], ['publication_date', 'Published'],
  ['score', 'Score'], ['tier', 'Relevance'], ['reason', 'Reason'], ['summary_status', 'Summary'],
]
const TIER_ORDER = { high: 0, moderate: 1, low: 2 }
const PAGE = 60
const cache = {} // window -> rows, so switching quarters back is instant

const Row = memo(function Row({ r }) {
  return (
    <tr className="r" onClick={() => (window.location.hash = `#/r/${encodeURIComponent(r.case_id)}`)}>
      <td className="c-case">
        <div className="case">{r.case_id}{r.is_new && <span className="newtag" title="Arrived with a daily update in the last 7 days">NEW</span>}</div>
        <div className="faint">{r.legal_field || r.language?.toUpperCase() || ''}</div>
        {r.suva_party && <span className="tag">Suva is party</span>}
      </td>
      <td className="c-dec">{fmtDate(r.decision_date)}</td>
      <td className="c-pub">{fmtDate(r.publication_date)}</td>
      <td className="c-score"><ScoreBar score={r.score} tier={r.tier} />
        <div className="row" style={{ gap: 6, marginTop: 4 }}>
          <span className={`conf sm ${r.confidence >= 70 ? 'conf-high' : r.confidence >= 45 ? 'conf-mid' : 'conf-low'}`} title="Confidence">C {r.confidence}</span>
          {r.edge && r.tier !== 'low' && <span className="conf sm conf-low" title="Edge case: close to a cutoff, or model and rules disagree">Edge case</span>}
        </div>
      </td>
      <td className="c-tier"><TierChip tier={r.tier} override={r.override} /></td>
      <td className="c-reason">
        <div className="reason">{r.reason}</div>
        <div>{(r.topics || []).slice(0, 4).map((t) => <span key={t} className="tag">{t}</span>)}</div>
      </td>
      <td className="c-sum">
        <VerifiedBadge n={r.verified_by} disputed={r.disputed} compact />{' '}
        {r.summary_status === 'approved' ? <span className="badge-ok">✓ approved</span>
          : r.summary_status ? <span className={r.verified ? 'badge-ok' : 'badge-warn'}>{r.verified ? 'Draft · checked' : 'Draft · review'}</span>
          : <span className="faint">on click</span>}
      </td>
    </tr>
  )
})

/** Daily update: when it last ran, what it found, when it runs next, and a button to run it now. */
function DailyBar({ status, notify, onDone }) {
  const [d, setD] = useState(null)
  const running = status?.jobs?.daily?.running
  const load = () => api.get('/api/daily').then(setD).catch(() => {})
  useEffect(() => { load() }, [])
  const was = useRef(false)
  useEffect(() => { if (was.current && !running) { load(); onDone() } was.current = !!running }, [running])
  if (!d) return null
  const last = d.last_run
  const fmt = (ts) => (ts ? new Date(ts).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Zurich' }) : '–')
  const run = () => api.post('/api/jobs/daily', { user: getUser() }).then(() => notify('Checking the court for new rulings…')).catch((e) => notify(e.message))
  return (
    <div className="card daily row spread" style={{ marginTop: 14 }}>
      <div>
        <b>Daily update</b>{' '}
        <span className="muted">
          {running ? 'running now: fetching new rulings, scoring and summarising…'
            : last ? <>last run {fmt(last.finished)}: <b>{last.new.length}</b> new rulings, <b className="tier-high">{last.high.length}</b> highly relevant, {last.moderate.length} moderate, {last.summarised.length} summarised{last.integrity_ok === true ? ' · no duplicates' : last.integrity_ok === false ? ' · ⚠ duplicate check failed' : ''}{last.error ? ` · error: ${last.error}` : ''}</>
            : 'not run yet'}
        </span>
        <div className="faint">{d.enabled ? `Runs automatically every day at ${d.at} (Zurich) and looks at rulings ${d.lookback_mode === 'since_last' ? 'published since the last run' : `published in the last ${d.lookback_days} days`}. Next run: ${fmt(d.next_run)}.` : 'Automatic daily run is switched off.'} <a href="#/settings">Change</a></div>
      </div>
      <button className="btn primary" disabled={running} onClick={run}>{running ? 'Checking…' : 'Check for new rulings now'}</button>
    </div>
  )
}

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
    const c = { high: 0, moderate: 0, low: 0, edge: 0, verified: 0, new: 0, audit: 0, labelled: 0 }
    ;(rows || []).forEach((r) => {
      c[r.tier] = (c[r.tier] || 0) + 1
      if (r.edge && r.tier !== 'low') c.edge++
      if (r.verified_by > 0) c.verified++
      if (r.is_new) c.new++
      if (r.is_known_positive) c.labelled++
      if (r.tier === 'high' && !r.is_known_positive) c.audit++
    })
    if (!c.labelled) c.audit = 0 // the label audit only makes sense in quarters Suva has labelled
    return c
  }, [rows])

  const view = useMemo(() => {
    let v = (rows || []).filter((r) => tier === 'all' || (tier === 'edge' ? r.edge && r.tier !== 'low' : tier === 'verified' ? r.verified_by > 0 : tier === 'new' ? r.is_new : tier === 'audit' ? r.tier === 'high' && !r.is_known_positive : r.tier === tier))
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
    .then(() => notify(`${name} started`)).catch((e) => notify(e.message))
  const copyHits = async (mod) => {
    const txt = await api.get(`/api/hits?start=${w.start || '2000-01-01'}&end=${w.end || '2100-01-01'}&include_moderate=${mod}`)
    try { await navigator.clipboard.writeText(txt) } catch {}
    notify(`Hit list copied (${txt ? txt.split(',').length : 0} rulings)`)
  }

  return (
    <div className="stack">
      <div className="row spread">
        <div>
          <h2>Federal Supreme Court rulings – {w.label}</h2>
          <div className="muted">Decided in the selected quarter, sorted by relevance for Suva. Every tier comes with a reason and quotes from the ruling.</div>
        </div>
        <div className="tabs">
          {Object.entries(WINDOWS).map(([k, v]) => (
            <button key={k} className={`btn ${win === k ? 'active' : ''}`} onClick={() => setWin(k)}>{v.label}</button>
          ))}
        </div>
      </div>

      <DailyBar status={status} notify={notify} onDone={load} />

      <div className={`grid ${['new', 'audit'].filter((k) => counts[k]).length === 2 ? 'g8' : counts.new || counts.audit ? 'g7' : 'g6'}`} style={{ marginTop: 18 }}>
        {[['all', 'All rulings', rows?.length || 0], ['high', 'Highly relevant', counts.high], ['moderate', 'Moderate', counts.moderate], ['low', 'Low', counts.low],
          ['edge', 'Edge cases to check', counts.edge], ['verified', 'Checked by a lawyer', counts.verified]].concat(counts.new ? [['new', 'New', counts.new]] : [])
          .concat(counts.audit ? [['audit', 'Label audit: high, not on Suva\'s list', counts.audit]] : []).map(([k, l, n]) => (
          <div key={k} className={`stat ${tier === k ? 'active' : ''}`} onClick={() => setTier(k)}>
            <div className={`n ${k !== 'all' ? 'tier-' + k : ''}`}>{n}</div>
            <div className="l">{l}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ marginTop: 22 }}>
        <div className="row spread">
          <div className="row search-row">
            <input type="search" className="search" placeholder="Search: ruling, topic, keyword…" value={q} onChange={(e) => setQ(e.target.value)} />
            <label className="datef" title="Decision date from">from <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="datef" title="Decision date to">to <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
            {(from || to) && <button className="btn sm" onClick={() => { setFrom(''); setTo('') }}>×</button>}
            <select className="mobile-sort" value={sort.join(':')} onChange={(e) => { const [k, d] = e.target.value.split(':'); setSort([k, +d]) }}>
              <option value="score:-1">Score ↓</option>
              <option value="decision_date:-1">Decided ↓</option>
              <option value="publication_date:-1">Published ↓</option>
              <option value="case_id:1">Ruling A–Z</option>
            </select>
          </div>
          <div className="row actions">
            <button className="btn" onClick={() => copyHits(false)}>Copy hit list</button>
            <button className="btn" onClick={() => copyHits(true)}>+ moderate</button>
            <a className="btn" href={`/api/export?start=${w.start || '2000-01-01'}&end=${w.end || '2100-01-01'}`} target="_blank" rel="noreferrer">Export</a>
            <button className="btn admin" disabled={running} onClick={() => job('crawl')}>Fetch rulings</button>
            <button className="btn admin" disabled={running} onClick={() => job('triage')}>Re-score</button>
            <button className="btn primary" disabled={running} onClick={() => job('summarise')}>Summarise top 30</button>
          </div>
        </div>
        {running && (
          <div className="inset log" style={{ marginTop: 14 }}>
            {Object.entries(status.jobs).filter(([, j]) => j.running).map(([k, j]) => `${k}…\n${j.log.join('\n')}`).join('\n')}
          </div>
        )}
        {rows === null ? <div className="empty">Loading…</div> : view.length === 0 ? (
          <div className="empty">No rulings in this period. Fetch from bger.ch or add a ruling.</div>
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
            <button className="btn" onClick={() => setLimit((l) => l + PAGE)}>Show {Math.min(PAGE, view.length - limit)} more of {view.length - limit}</button>
          </div>
        )}
        {rows && view.length > 0 && <div className="faint" style={{ textAlign: 'center', marginTop: 10 }}>{Math.min(limit, view.length)} of {view.length} rulings{dq ? ` for “${dq}”` : ''}</div>}
      </div>
    </div>
  )
}
