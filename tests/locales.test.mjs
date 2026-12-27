import test from 'node:test'
import assert from 'node:assert/strict'
import { messages, names } from '../src/locales/index.ts'
import { adminCopy } from '../src/locales/admin.ts'

test('all 17 languages have a distinct name and a matching dictionary', () => {
  const codes = Object.keys(names)
  assert.equal(codes.length, 17)
  assert.equal(new Set(Object.values(names)).size, 17)
  assert.deepEqual(Object.keys(messages), codes)
  assert.deepEqual(Intl.getCanonicalLocales(codes), codes)
})

function placeholders(value) {
  return (value.match(/\{[\w.]+\}/g) || []).sort()
}

function compare(copy, reference, path) {
  if (typeof reference === 'string') {
    assert.equal(typeof copy, 'string', path)
    assert.ok(copy.trim().length, path)
    assert.deepEqual(placeholders(copy), placeholders(reference), path)
    return
  }
  assert.deepEqual(Object.keys(copy).sort(), Object.keys(reference).sort(), path)
  for (const key of Object.keys(reference)) {
    compare(copy[key], reference[key], path + '.' + key)
  }
}

for (const [code, copy] of Object.entries(messages)) {
  test(code + ' includes every public message and preserves placeholders', () => {
    compare(copy, messages.en, code)
    if (code !== 'en') assert.notDeepEqual(copy, messages.en)
  })
  test(code + ' includes every admin message and preserves placeholders', () => {
    const admin = adminCopy(code)
    compare(admin, adminCopy('en'), code + '.admin')
    if (code !== 'en') assert.notDeepEqual(admin, adminCopy('en'))
  })
}
