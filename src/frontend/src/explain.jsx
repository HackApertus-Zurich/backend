import React, { useState } from 'react'
import { api, fmtTs, getUser, TIER_LABEL } from './api.js'

const PART_COLOR = { model: 'var(--accent)', rules: 'var(--moderate)', sim: '#7a8ca3' }

export function ConfidenceChip({ c, small }) {
  if (!c) return null
  const cls = c.label === 'hoch' ? 'conf-high' : c.label === 'mittel' ? 'conf-mid' : 'conf-low'
  return <span className={`conf ${cls} ${small ? 'sm' : ''}`} title="Konfidenz: Einigkeit von Modell und Regeln + Abstand zur Schwelle">Konfidenz {c.value}{small ? '' : ` · ${c.label}`}</span>
}

/** "How was this score made?" – every point of the score, traceable. */
export function ScoreExplain({ x }) {
  const [open, setOpen] = useState(false)
  if (!x) return null
  const total = x.parts.reduce((a, p) => a + p.points, 0)
  return (
    <div className="card stack">
      <div className="row spread">
        <h3>Wie entsteht der Score?</h3>
        <ConfidenceChip c={x.confidence} />
      </div>
      <div className="stackbar" title="Anteile am Score">
        {x.parts.map((p) => <span key={p.key} style={{ width: `${(p.points / Math.max(total, 1)) * Math.min(100, total)}%`, background: PART_COLOR[p.key] }} />)}
      </div>
      <table className="mini">
        <tbody>
          {x.parts.map((p) => (
            <tr key={p.key}>
              <td><span className="dotc" style={{ background: PART_COLOR[p.key] }} />{p.label}</td>
              <td className="num">{Math.round(p.value)}</td>
              <td className="num faint">× {p.weight}</td>
              <td className="num"><b>{p.points.toFixed(1)}</b></td>
            </tr>
          ))}
          <tr className="sum"><td>Score</td><td /><td /><td className="num"><b>{x.score}</b></td></tr>
        </tbody>
      </table>
      <div className="faint">
        Stufe: ≥ {x.thresholds.high} hoch · ≥ {x.thresholds.moderate} mittel · sonst gering.
        {!x.prefilter_pass && ' Vorfilter nicht bestanden: höchstens 20 Punkte.'}
      </div>
      {x.confidence.flags.length > 0 && (
        <div className="edgebox">⚠ Grenzfall – bitte prüfen: {x.confidence.flags.join(' · ')}</div>
      )}
      <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(!open)}>{open ? 'Details ausblenden' : 'Details: Teilwerte und Regeln'}</button>
      {open && (
        <div className="stack">
          {x.parts[0]?.sub && (
            <div className="inset">
              <b>Apertus-Teilwerte</b> <span className="faint">(Mittelwert = Modellwert)</span>
              {Object.entries(x.parts[0].sub).map(([k, v]) => <div key={k} className="row spread"><span>{k}</span><b>{v ?? '–'}</b></div>)}
            </div>
          )}
          <div className="inset">
            <b>Regeln</b> <span className="faint">(transparent, 0–100)</span>
            {x.rules.length === 0 ? <div className="faint">Keine Regel trifft zu.</div> : x.rules.map((r) => (
              <div key={r.label} className="row spread"><span>{r.label}</span><b className={r.points < 0 ? 'neg' : ''}>{r.points > 0 ? '+' : ''}{r.points}</b></div>
            ))}
          </div>
          <div className="faint">
            Konfidenz = 50 % Einigkeit Modell/Regeln ({Math.round(x.confidence.agreement * 100)} %) + 50 % Abstand zur nächsten Schwelle ({x.confidence.margin} Punkte, voll ab 12).
          </div>
        </div>
      )}
    </div>
  )
}

/** Four-eyes review: a second lawyer agrees or disagrees, with a comment. */
export function ReviewPanel({ path, review, tier, onDone, notify }) {
  const [comment, setComment] = useState('')
  const user = getUser()
  const send = async (verdict) => {
    try {
      await api.post(`/api/review/${path}`, { user, verdict, comment, tier })
      setComment(''); notify(verdict === 'agree' ? 'Bestätigt' : 'Widerspruch erfasst'); onDone()
    } catch (e) { notify(e.message) }
  }
  const people = [...new Set([...(review?.approved_by || []), ...(review?.agree || [])])]
  return (
    <div className="card stack">
      <div className="row spread">
        <h3>Vier-Augen-Prüfung</h3>
        <VerifiedBadge n={people.length} disputed={review?.disputed} />
      </div>
      <div className="faint">Eine zweite Juristin / ein zweiter Jurist prüft Einstufung und Zusammenfassung unabhängig. Erst zwei übereinstimmende Personen gelten als doppelt geprüft.</div>
      {people.length > 0 && <div className="faint">Bestätigt von: {people.join(', ')}</div>}
      {review?.disagree?.length > 0 && <div className="faint neg">Widerspruch von: {review.disagree.join(', ')}</div>}
      {!user ? <div className="faint">Bitte oben rechts Ihren Namen eintragen.</div> : (
        <>
          <input placeholder={`Kommentar von ${user} (optional)`} value={comment} onChange={(e) => setComment(e.target.value)} />
          <div className="row">
            <button className="btn primary" onClick={() => send('agree')}>✓ Einverstanden ({TIER_LABEL[tier]})</button>
            <button className="btn" onClick={() => send('disagree')}>✗ Nicht einverstanden</button>
          </div>
        </>
      )}
    </div>
  )
}

export function VerifiedBadge({ n, disputed, compact }) {
  if (disputed) return <span className="vbadge disputed" title="Widerspruch einer prüfenden Person">⚑ {compact ? '' : 'umstritten'}</span>
  if (!n) return compact ? null : <span className="vbadge none">nicht geprüft</span>
  return <span className={`vbadge ${n >= 2 ? 'double' : 'single'}`} title={n >= 2 ? 'von zwei Personen geprüft' : 'von einer Person geprüft'}>
    {n >= 2 ? '✓✓' : '✓'} {compact ? '' : n >= 2 ? 'doppelt geprüft' : 'geprüft'}
  </span>
}

const KIND = {
  summary_edit: 'Zusammenfassung bearbeitet', summary_approve: 'Zusammenfassung freigegeben', review: 'Prüfung',
  relevance_override: 'Einstufung geändert', settings: 'Einstellungen geändert',
}

/** Who did what, when and why. */
export function History({ items, title = 'Verlauf', withCase }) {
  if (!items?.length) return <div className="card"><h3>{title}</h3><div className="faint">Noch keine Änderungen.</div></div>
  return (
    <div className="card stack">
      <h3>{title}</h3>
      <div className="timeline">
        {items.map((h) => {
          const d = h.detail || {}
          let what = KIND[h.kind] || h.kind
          if (h.kind === 'review') what = d.verdict === 'agree' ? 'Bestätigt' : 'Widerspruch'
          if (h.kind === 'relevance_override') what = `Einstufung → ${TIER_LABEL[d.tier] || 'Modell'}`
          if (h.kind === 'summary_edit') what = `Bearbeitet (${Object.keys(d.changed || {}).join(', ').toUpperCase()})${d.approved ? ' und freigegeben' : ''}`
          return (
            <div key={h.id} className="tl">
              <div className="tl-dot" />
              <div>
                <b>{what}</b>{withCase && h.case_id ? <> · <a className="case" href={`#/r/${encodeURIComponent(h.case_id)}`}>{h.case_id}</a></> : null} <span className="faint">· {d.user || 'unbekannt'} · {fmtTs(h.ts)}</span>
                {(d.comment || d.note) && <div className="tl-c">«{d.comment || d.note}»</div>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
