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
export const WINDOWS = {
  q2: { label: 'Q2 2026', start: '2026-04-01', end: '2026-06-30' },
  q1: { label: 'Q1 2026', start: '2026-01-01', end: '2026-03-31' },
  q4: { label: 'Q4 2025', start: '2025-10-01', end: '2025-12-31' },
  all: { label: 'Alle', start: '', end: '' },
}
export const TIER_LABEL = { high: 'Hoch relevant', moderate: 'Mittel', low: 'Gering' }
export const fmtDate = (d) => (d ? d.split('-').reverse().join('.') : '–')
