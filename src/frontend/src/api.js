async function req(method, url, body) {
  const r = await fetch(url, {
    method,
    headers: body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  })
  const ct = r.headers.get('content-type') || ''
  const data = ct.includes('json') ? await r.json() : await r.text()
  if (!r.ok) throw new Error((data && data.detail) || data || r.statusText)
  return data
}
export const api = {
  get: (u) => req('GET', u),
  post: (u, b) => req('POST', u, b || {}),
  put: (u, b) => req('PUT', u, b || {}),
}
const iso = (d) => d.toISOString().slice(0, 10)
const daysAgo = (n) => iso(new Date(Date.now() - n * 864e5))
export const WINDOWS = {
  latest: { label: 'Latest (60 days)', start: daysAgo(60), end: iso(new Date()) },
  q2: { label: 'Q2 2026', start: '2026-04-01', end: '2026-06-30' },
  q1: { label: 'Q1 2026', start: '2026-01-01', end: '2026-03-31' },
  q4: { label: 'Q4 2025', start: '2025-10-01', end: '2025-12-31' },
  all: { label: 'All', start: '', end: '' },
}
export const TIER_LABEL = { high: 'Highly relevant', moderate: 'Moderate', low: 'Low' }
export const fmtDate = (d) => (d ? d.split('-').reverse().join('.') : '–')

// Who is working: stored per browser, sent with every edit, approval, override and review (audit log).
export const getUser = () => { try { return localStorage.getItem('user') || '' } catch { return '' } }
export const setUser = (u) => { try { localStorage.setItem('user', u) } catch {} }
export const fmtTs = (ts) => { if (!ts) return '–'; const d = new Date(ts.endsWith('Z') || ts.includes('+') ? ts : ts + 'Z'); return isNaN(d) ? ts : d.toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) }
