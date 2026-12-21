import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
const csp = headers.match(/Content-Security-Policy:\s*(.+)/)?.[1] ?? ''
const allowedOrigins = new Set(
  [...csp.matchAll(/https?:\/\/[^\s;]+/g)].map((match) => new URL(match[0]).origin),
)

function collectFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    return statSync(full).isDirectory() ? collectFiles(full) : [full]
  })
}

test('ningún recurso externo de src queda fuera de la CSP', () => {
  const extensions = new Set(['.js', '.jsx', '.css'])
  const violations = []
  for (const file of collectFiles(join(root, 'src'))) {
    if (!extensions.has(extname(file))) continue
    const lines = readFileSync(file, 'utf8').split('\n')
    for (const [index, line] of lines.entries()) {
      if (/(href|link)\s*[:=]/.test(line)) continue
      for (const match of line.matchAll(/https?:\/\/[^\s'"`)]+/g)) {
        const url = match[0]
        if (url.includes('www.w3.org')) continue
        if (!allowedOrigins.has(new URL(url).origin)) {
          violations.push(`${file}:${index + 1} ${url}`)
        }
      }
    }
  }
  assert.deepEqual(violations, [])
})
