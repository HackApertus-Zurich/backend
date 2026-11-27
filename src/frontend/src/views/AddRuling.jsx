import React, { useState } from 'react'
import { api } from '../api.js'

export default function AddRuling({ notify }) {
  const [mode, setMode] = useState('number')
  const [caseId, setCaseId] = useState('')
  const [date, setDate] = useState('')
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [summ, setSumm] = useState(true)

  const go = async () => {
    setBusy(true)
    try {
      let res
      if (mode === 'file' && file) {
        const fd = new FormData()
        fd.append('file', file)
        res = await api.post(`/api/rulings/upload${caseId ? `?case_id=${encodeURIComponent(caseId)}` : ''}`, fd)
        if (summ) await api.post(`/api/summarise/${res.case_id}`, {})
      } else {
        res = await api.post('/api/rulings', {
          case_id: caseId || null, decision_date: date || null, url: mode === 'url' ? url : null,
          text: mode === 'text' ? text : null, summarise: summ,
        })
      }
      notify(`${res.case_id} bewertet${summ ? ' und zusammengefasst' : ''}`)
      window.location.hash = `#/r/${encodeURIComponent(res.case_id)}`
    } catch (e) { notify(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="card stack" style={{ maxWidth: 820 }}>
      <h2>Weiteres Urteil zusammenfassen</h2>
      <div className="muted">Jedes Urteil durchläuft dieselbe Bewertung und erhält eine deutsche und eine französische Zusammenfassung.</div>
      <div className="tabs">
        {[['number', 'Urteilsnummer'], ['url', 'Link bger.ch'], ['text', 'Text einfügen'], ['file', 'Datei hochladen']].map(([k, l]) => (
          <button key={k} className={`btn ${mode === k ? 'active' : ''}`} onClick={() => setMode(k)}>{l}</button>
        ))}
      </div>
      <div className="grid g2">
        <label className="field">Urteilsnummer
          <input placeholder="8C_123/2025" value={caseId} onChange={(e) => setCaseId(e.target.value)} />
        </label>
        {mode === 'number' && (
          <label className="field">Entscheiddatum
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        )}
      </div>
      {mode === 'url' && (
        <label className="field">Link zum Urteil
          <input placeholder="https://search.bger.ch/…highlight_docid=aza://…" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
      )}
      {mode === 'text' && (
        <label className="field">Urteilstext
          <textarea placeholder="Vollständigen Urteilstext hier einfügen…" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      )}
      {mode === 'file' && (
        <label className="field">Datei (.html oder .txt)
          <input type="file" accept=".html,.htm,.txt" onChange={(e) => setFile(e.target.files[0])} />
        </label>
      )}
      <label className="row" style={{ fontWeight: 600 }}>
        <input type="checkbox" checked={summ} onChange={(e) => setSumm(e.target.checked)} /> gleich zusammenfassen (DE + FR)
      </label>
      <div><button className="btn primary" disabled={busy} onClick={go}>{busy ? 'Wird verarbeitet…' : 'Bewerten und zusammenfassen'}</button></div>
    </div>
  )
}
