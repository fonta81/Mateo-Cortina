import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')

test('_headers aplica CSP a todas las rutas con listas exactas por directiva', () => {
  assert.match(headers, /^\/\*\s*$/m)
  const csp = headers.match(/Content-Security-Policy:\s*(.+)/)?.[1] ?? ''
  const directives = Object.fromEntries(
    csp
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [name, ...tokens] = part.split(/\s+/)
        return [name, tokens]
      }),
  )

  assert.deepEqual(directives['default-src'], ["'self'"])
  assert.deepEqual(directives['script-src'], ["'self'", 'https://cdn.gtranslate.net'])
  assert.deepEqual(directives['connect-src'], [
    "'self'",
    'https://translate-pa.googleapis.com',
    'https://translate.googleapis.com',
  ])
  assert.deepEqual(directives['img-src'], ["'self'", 'data:', 'https://cdn.gtranslate.net'])
  assert.deepEqual(directives['style-src'], ["'self'", "'unsafe-inline'"])
  assert.deepEqual(directives['font-src'], ["'self'"])
  assert.deepEqual(directives['object-src'], ["'none'"])
  assert.deepEqual(directives['base-uri'], ["'self'"])
  assert.deepEqual(directives['form-action'], ["'self'"])
  assert.deepEqual(directives['frame-ancestors'], ["'none'"])
  assert.equal(directives['script-src'].includes("'unsafe-inline'"), false)
  assert.equal(Object.values(directives).flat().some((token) => token.includes('unsafe-eval')), false)
})
