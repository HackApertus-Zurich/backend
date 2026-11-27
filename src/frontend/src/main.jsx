import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './styles.css'

// Browser auto-translation rewrites the DOM under React and crashes it ("removeChild" NotFoundError).
// index.html opts out of translation; this boundary keeps any remaining error from blanking the page.
class Boundary extends React.Component {
  constructor(p) { super(p); this.state = { err: null } }
  static getDerivedStateFromError(err) { return { err } }
  componentDidCatch(err) { console.error(err) }
  render() {
    if (!this.state.err) return this.props.children
    return (
      <div className="app"><div className="card stack" style={{ maxWidth: 640, margin: '60px auto' }}>
        <h2>Diese Ansicht konnte nicht angezeigt werden</h2>
        <div className="muted">{String(this.state.err.message || this.state.err)}</div>
        <div className="muted">Falls der Browser die Seite übersetzt, bitte die Übersetzung für diese Seite ausschalten.</div>
        <div className="row">
          <button className="btn primary" onClick={() => { this.setState({ err: null }) }}>Erneut versuchen</button>
          <a className="btn" href="#/" onClick={() => this.setState({ err: null })}>Zur Triage</a>
        </div>
      </div></div>
    )
  }
}

createRoot(document.getElementById('root')).render(<Boundary><App /></Boundary>)
