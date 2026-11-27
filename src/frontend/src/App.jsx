import React, { useEffect, useState } from 'react'
import { api, getUser, setUser } from './api.js'
import { Toast } from './components.jsx'
import Triage from './views/Triage.jsx'
import Detail from './views/Detail.jsx'
import AddRuling from './views/AddRuling.jsx'
import Settings from './views/Settings.jsx'
import Evaluation from './views/Evaluation.jsx'

function useHash() {
  const [hash, setHash] = useState(window.location.hash || '#/')
  useEffect(() => {
    const on = () => setHash(window.location.hash || '#/')
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return hash
}

export default function App() {
  const [who, setWho] = useState(getUser())
  const hash = useHash()
  const [status, setStatus] = useState(null)
  const [toast, setToast] = useState('')
  const notify = (m) => { setToast(m); setTimeout(() => setToast(''), 3500) }

  useEffect(() => {
    const load = () => api.get('/api/status').then(setStatus).catch(() => {})
    load()
    const t = setInterval(load, 5000)
    return () => clearInterval(t)
  }, [])

  const route = hash.replace(/^#/, '')
  let view
  if (route.startsWith('/r/')) view = <Detail caseId={decodeURIComponent(route.slice(3))} notify={notify} />
  else if (route === '/add') view = <AddRuling notify={notify} />
  else if (route === '/settings') view = <Settings notify={notify} />
  else if (route === '/eval') view = <Evaluation status={status} notify={notify} />
  else view = <Triage status={status} notify={notify} />

  const nav = [['#/', 'Triage'], ['#/add', 'Urteil hinzufügen'], ['#/settings', 'Relevanz & Stil'], ['#/eval', 'Auswertung']]
  return (
    <div className="app">
      <header className="topbar">
        <a href="#/" className="brand" style={{ color: 'var(--ink)', textDecoration: 'none' }}>
          <span className="logo">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4.5" /><path d="M12 12 L19 6" />
            </svg>
          </span>
          Urteilsradar
        </a>
        <span className="faint meta">
          {status ? `${status.model}${status.mock ? ' · Offline-Modus' : ''} · ${status.rulings} Urteile · ${status.summaries} Zusammenfassungen` : 'verbinde…'}
        </span>
        <label className="who" title="Ihr Name erscheint im Verlauf bei jeder Änderung, Freigabe und Prüfung">
          <span className="faint">Name</span>
          <input value={who} placeholder="z.B. A. Muster" onChange={(e) => { setWho(e.target.value); setUser(e.target.value) }} />
        </label>
        <nav className="nav">
          {nav.map(([h, l]) => (
            <a key={h} href={h} className={`btn ${(h === '#/' ? route === '/' || route === '' : hash.startsWith(h)) ? 'active' : ''}`}>{l}</a>
          ))}
        </nav>
      </header>
      {view}
      <Toast msg={toast} />
    </div>
  )
}
