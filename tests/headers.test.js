import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')

test('_headers aplica CSP a todas las rutas', () => {
  assert.match(headers, /^\/\*\s*$/m)
  const csp = headers.match(/Content-Security-Policy:\s*(.+)/)?.[1] ?? ''
  assert.match(csp, /default-src 'self'/)
  assert.match(csp, /script-src 'self' https:\/\/cdn\.gtranslate\.net/)
  assert.match(csp, /connect-src [^;]*https:\/\/translate-pa\.googleapis\.com/)
  assert.match(csp, /img-src [^;]*https:\/\/cdn\.gtranslate\.net/)
  assert.doesNotMatch(csp, /unsafe-eval/)
})
