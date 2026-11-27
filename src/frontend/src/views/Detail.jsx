import React, { useEffect, useMemo, useState } from 'react'
import { api, fmtDate, getUser } from '../api.js'
import { Check, Dial, Paragraphs, TierChip } from '../components.jsx'
import { ConfidenceChip, History, ReviewPanel, ScoreExplain } from '../explain.jsx'

function highlight(text, quotes) {
  if (!text) return []
  const marks = (quotes || []).map((q) => q.passage.slice(0, 80)).filter(Boolean)
  if (!marks.length) return [text]
  const norm = text
  const parts = []
  let i = 0
  const positions = marks
    .map((m) => ({ m, at: norm.replace(/\s+/g, ' ').indexOf(m) }))
    .filter((p) => p.at >= 0)
  if (!positions.length) return [text]
  // map normalised positions back onto the raw text by searching a whitespace-tolerant regex
  const out = []
  let rest = text
  for (const { m } of positions) {
    const re = new RegExp(m.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'))
    const hit = rest.match(re)
    if (!hit) continue
    out.push(rest.slice(0, hit.index))
    out.push(<mark key={i++}>{hit[0]}</mark>)
    rest = rest.slice(hit.index + hit[0].length)
  }
  out.push(rest)
  return out
}

export default function Detail({ caseId, notify }) {
  const [d, setD] = useState(null)
  const [busy, setBusy] = useState('')
  const [layout, setLayout] = useState('both')
  const [edit, setEdit] = useState(false)
  const [de, setDe] = useState('')
  const [fr, setFr] = useState('')
  const [instruction, setInstruction] = useState('')
  const [reasonLang, setReasonLang] = useState('de')
  const [ovTier, setOvTier] = useState('')
  const [ovNote, setOvNote] = useState('')
  const [showText, setShowText] = useState(false)
  const [x, setX] = useState(null)
  const [comment, setComment] = useState('')
  const path = caseId.replace('/', '/')

  const load = () => api.get(`/api/rulings/${path}`).then((x) => {
    setD(x)
    setDe(x.summary?.summary_de || '')
    setFr(x.summary?.summary_fr || '')
    setOvTier(x.triage?.override_tier || '')
    setOvNote(x.triage?.override_note || '')
  }).catch((e) => notify(e.message))
  const loadX = () => api.get(`/api/explain/${path}`).then(setX).catch(() => setX(null))
  useEffect(() => { load(); loadX() }, [caseId])

  const t = d?.triage || {}
  const s = d?.summary
  const r = d?.ruling || {}
  const tier = t.override_tier || t.tier
  const body = useMemo(() => highlight(r.text, t.quotes), [r.text, t.quotes])

  const summarise = async () => {
    setBusy('sum')
    try { await api.post(`/api/summarise/${path}`, { instruction }); await load(); notify('Zusammenfassung erstellt') }
    catch (e) { notify(e.message) } finally { setBusy('') }
  }
  const save = async (approve) => {
    setBusy('save')
    try {
      await api.put(`/api/summary/${path}`, { summary_de: de, summary_fr: fr, approve, user: getUser(), comment })
      setEdit(false); setComment(''); await load(); loadX()
      notify(approve ? 'Freigegeben – dient ab jetzt als Stilbeispiel' : 'Gespeichert')
    } catch (e) { notify(e.message) } finally { setBusy('') }
  }
  const saveOverride = async () => {
    try { await api.put(`/api/triage/${path}`, { tier: ovTier || null, note: ovNote, user: getUser() }); await load(); loadX(); notify('Einstufung gespeichert – fliesst in künftige Bewertungen ein') }
    catch (e) { notify(e.message) }
  }

  if (!d) return <div className="card empty">Lade {caseId}…</div>
  const f = t.features || {}
  const reasonFr = f.reason_fr

  return (
    <div className="stack">
      <div className="row spread">
        <div>
          <a href="#/" className="faint">← zurück zur Triage</a>
          <h2 style={{ marginTop: 6 }}><span className="case" style={{ fontSize: 22 }}>{caseId}</span></h2>
          <div className="muted">
            Entscheid {fmtDate(r.decision_date)} · publiziert {fmtDate(r.publication_date)} {r.legal_field ? `· ${r.legal_field}` : ''} {r.subject ? `· ${r.subject}` : ''}
          </div>
        </div>
        <div className="row">
          {r.url && <a className="btn" href={r.url} target="_blank" rel="noreferrer">Original auf bger.ch</a>}
          {s && <a className="btn" href={`/api/export/summary/${path}`} target="_blank" rel="noreferrer">Export (Suva-Format)</a>}
        </div>
      </div>

      <div className="grid detail-grid" style={{ marginTop: 18 }}>
        <div className="stack">
          <div className="card">
            <div className="row" style={{ gap: 18 }}>
              <Dial score={t.score} tier={tier} />
              <div className="stack" style={{ marginTop: 0 }}>
                <TierChip tier={tier} override={!!t.override_tier} />
                <ConfidenceChip c={x?.confidence} />
                <div className="faint">Modell {t.llm_score != null ? Math.round(t.llm_score) : '–'} · Regeln {f.feature_score != null ? Math.round(f.feature_score) : '–'} · Ähnlichkeit {f.sim_score != null ? Math.round(f.sim_score) : '–'}</div>
              </div>
            </div>
            <div className="row spread" style={{ marginTop: 16 }}>
              <h3>Warum?</h3>
              {reasonFr && (
                <div className="tabs">
                  <button className={`btn sm ${reasonLang === 'de' ? 'active' : ''}`} onClick={() => setReasonLang('de')}>DE</button>
                  <button className={`btn sm ${reasonLang === 'fr' ? 'active' : ''}`} onClick={() => setReasonLang('fr')}>FR</button>
                </div>
              )}
            </div>
            <p>{reasonLang === 'fr' && reasonFr ? reasonFr : t.reason}</p>
            {(t.quotes || []).map((q, i) => (
              <div className="quote" key={i}>«{q.passage}» {q.consideration && <span className="faint">(E. {q.consideration})</span>}</div>
            ))}
            <div style={{ marginTop: 8 }}>{(t.topics || []).map((x) => <span key={x} className="tag">{x}</span>)}</div>
            <dl className="kv" style={{ marginTop: 14 }}>
              <dt>Suva Partei</dt><dd>{f.suva_party ? 'ja' : 'nein'}</dd>
              <dt>UVG/UVV-Artikel</dt><dd>{f.uvg_articles ?? '–'}</dd>
              <dt>Kammer</dt><dd>{f.chamber || '–'}</dd>
              <dt>Vorfilter</dt><dd>{t.prefilter_pass ? 'bestanden' : 'nicht bestanden'}</dd>
            </dl>
          </div>

          <ScoreExplain x={x} />

          <div className="card stack">
            <h3>Einstufung korrigieren</h3>
            <div className="faint">Ihre Korrektur und Begründung werden bei künftigen Bewertungen als Hinweis berücksichtigt.</div>
            <select value={ovTier} onChange={(e) => setOvTier(e.target.value)}>
              <option value="">Modell übernehmen</option>
              <option value="high">Hoch relevant</option>
              <option value="moderate">Mittel</option>
              <option value="low">Gering</option>
            </select>
            <input placeholder="Begründung (z.B. 'Praxisänderung zu Art. 6 Abs. 2 UVG')" value={ovNote} onChange={(e) => setOvNote(e.target.value)} />
            <button className="btn" onClick={saveOverride}>Speichern</button>
          </div>

          <ReviewPanel path={path} review={x?.review} tier={tier} onDone={loadX} notify={notify} />
          <History items={x?.history} />
        </div>

        <div className="stack">
          <div className="card">
            <div className="row spread">
              <h3>Zusammenfassung {s?.status === 'approved' && <span className="badge-ok">· freigegeben</span>}</h3>
              <div className="row">
                <div className="tabs">
                  {[['both', 'DE | FR'], ['de', 'Deutsch'], ['fr', 'Français']].map(([k, l]) => (
                    <button key={k} className={`btn sm ${layout === k ? 'active' : ''}`} onClick={() => setLayout(k)}>{l}</button>
                  ))}
                </div>
                {s && !edit && <button className="btn sm" onClick={() => setEdit(true)}>Bearbeiten</button>}
              </div>
            </div>
            {!s && !busy && (
              <div className="empty">
                Noch keine Zusammenfassung.<br /><br />
                <button className="btn primary" onClick={summarise}>Deutsch und Französisch erstellen</button>
              </div>
            )}
            {busy === 'sum' && <div className="empty">Apertus schreibt die deutsche und die französische Fassung… (ca. 1 Minute)</div>}
            {s && busy !== 'sum' && (
              <>
                <div className="row" style={{ margin: '8px 0 14px' }}>
                  <Check report={s.checks?.de} lang="de" /> <Check report={s.checks?.fr} lang="fr" />
                </div>
                <div className={`grid ${layout === 'both' ? 'g2' : ''}`}>
                  {(layout === 'both' || layout === 'de') && (
                    <div className="inset">
                      <div className="faint" style={{ marginBottom: 6 }}>Text DE</div>
                      {edit ? <textarea value={de} onChange={(e) => setDe(e.target.value)} /> : <Paragraphs text={s.summary_de} />}
                    </div>
                  )}
                  {(layout === 'both' || layout === 'fr') && (
                    <div className="inset">
                      <div className="faint" style={{ marginBottom: 6 }}>Text FR</div>
                      {edit ? <textarea value={fr} onChange={(e) => setFr(e.target.value)} /> : <Paragraphs text={s.summary_fr} />}
                    </div>
                  )}
                </div>
                <div className="row spread" style={{ marginTop: 16 }}>
                  <div className="row">
                    <input placeholder="Anweisung, z.B. 'kürzer' oder 'Fokus auf E. 4'" value={instruction} onChange={(e) => setInstruction(e.target.value)} style={{ minWidth: 280 }} />
                    <button className="btn" disabled={!!busy} onClick={summarise}>Neu erstellen</button>
                  </div>
                  <div className="row">
                    <input placeholder="Kommentar zur Änderung / Freigabe" value={comment} onChange={(e) => setComment(e.target.value)} style={{ minWidth: 220 }} />
                    {edit && <button className="btn" onClick={() => { setEdit(false); setDe(s.summary_de); setFr(s.summary_fr) }}>Abbrechen</button>}
                    {edit && <button className="btn" disabled={!!busy} onClick={() => save(false)}>Speichern</button>}
                    <button className="btn primary" disabled={!!busy} onClick={() => save(true)}>Freigeben</button>
                  </div>
                </div>
              </>
            )}
          </div>

          {d.suva_example && d.suva_example.source === 'suva' && (
            <div className="card">
              <h3>Zusammenfassung der Suva (Referenz)</h3>
              <div className="faint">{d.suva_example.author}</div>
              <div className={`grid ${layout === 'both' ? 'g2' : ''}`} style={{ marginTop: 10 }}>
                {(layout !== 'fr') && <div className="inset"><Paragraphs text={d.suva_example.text_de} /></div>}
                {(layout !== 'de') && <div className="inset"><Paragraphs text={d.suva_example.text_fr} /></div>}
              </div>
            </div>
          )}

          <div className="card">
            <div className="row spread">
              <h3>Originalurteil {r.language ? `(${r.language.toUpperCase()})` : ''}</h3>
              <button className="btn sm" onClick={() => setShowText(!showText)}>{showText ? 'Einklappen' : 'Volltext anzeigen'}</button>
            </div>
            <div className="faint">Zitierte Stellen der Begründung sind markiert.</div>
            {showText && <div className="inset source" style={{ marginTop: 12 }}>{body}</div>}
          </div>
        </div>
      </div>
    </div>
  )
}
