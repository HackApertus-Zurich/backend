import React, { useEffect, useState } from 'react'
import { api } from '../api.js'

const PROMPT_LABEL = {
  'triage_system.md': 'Relevanzkriterien (Systemanweisung)',
  'triage_user.md': 'Bewertungsformat',
  'style_de.md': 'Stilrichtlinien Deutsch',
  'style_fr.md': 'Lignes directrices français',
  'glossary.tsv': 'Glossar DE ⇄ FR (Tab-getrennt)',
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
      body.thresholds = { high: Number(s.thresholds.high), moderate: Number(s.thresholds.moderate) }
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
        <div className="card stack">
          <h3>Relevanz neu definieren</h3>
          <div className="grid g2">
            <label className="field">Schwelle «hoch relevant»: {s.thresholds.high}
              <input type="range" min="40" max="95" value={s.thresholds.high} onChange={(e) => set('thresholds', { ...s.thresholds, high: Number(e.target.value) })} />
            </label>
            <label className="field">Schwelle «mittel»: {s.thresholds.moderate}
              <input type="range" min="10" max="80" value={s.thresholds.moderate} onChange={(e) => set('thresholds', { ...s.thresholds, moderate: Number(e.target.value) })} />
            </label>
          </div>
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

      <div className="card" style={{ marginTop: 22 }}>
        <h3>Was das System gelernt hat</h3>
        {s.history.length === 0 ? <div className="faint">Noch keine Änderungen.</div> : (
          <table className="table">
            <tbody>
              {s.history.map((h) => (
                <tr key={h.id} className="r"><td className="faint">{h.ts?.replace('T', ' ').slice(0, 16)}</td><td>{{
                  summary_edit: 'Zusammenfassung bearbeitet', summary_approve: 'Zusammenfassung freigegeben',
                  relevance_override: 'Einstufung korrigiert', settings: 'Einstellungen geändert',
                }[h.kind] || h.kind}</td><td className="case">{h.case_id || ''}</td><td className="faint">{h.detail}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
