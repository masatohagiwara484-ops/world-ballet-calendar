/**
 * Typeahead ranking self-test (src/lib/search-index.ts) — offline, runs in CI.
 *   npm run search:selftest
 */
import assert from 'node:assert/strict'
import { fold, searchEntries, type EntryType, type SearchEntry } from '../src/lib/search-index'

const E = (type: EntryType, label: string, count = 0, also = ''): SearchEntry => ({ type, label, sub: '', href: `/${label}`, count, also })
const entries = [
  E('city', 'Paris', 30, 'France'),
  E('city', 'Prague', 4, 'Czechia'),
  E('city', 'London', 25, 'United Kingdom'),
  E('company', 'Paris Opera Ballet', 12, 'Paris France Palais Garnier'),
  E('company', 'Opéra national de Paris', 18, 'Paris France'),
  E('company', 'The Royal Ballet', 9, 'London'),
  E('company', 'Teatro alla Scala', 5, 'Milan Italy'),
  E('work', 'Pulcinella', 1),
  E('performance', 'Turandot', 0, 'Opéra national de Paris Paris Puccini'),
  E('person', 'Giacomo Puccini'),
]
const labels = (q: string) => searchEntries(entries, q).map((g) => [g.type, g.items.map((i) => i.label)] as const)
let passed = 0
const t = (name: string, fn: () => void) => {
  fn()
  passed++
  console.log(`  ✓ ${name}`)
}

t('fold strips accents and punctuation', () => assert.equal(fold('Opéra-Comique’s'), 'opera comiques'))
t('one letter: names only, cities first ("p" → Paris, Prague, the Paris houses)', () => {
  const r = labels('p')
  assert.deepEqual(r[0], ['city', ['Paris', 'Prague']])
  // A name that starts with the letter ranks above one where a later word does.
  assert.deepEqual(r[1], ['company', ['Paris Opera Ballet', 'Opéra national de Paris']])
  assert.ok(!r.some(([type]) => type === 'performance'), 'no performance via its city on one letter')
})
t('accent-insensitive, any word order', () => {
  assert.deepEqual(labels('opera paris')[0], ['company', ['Opéra national de Paris', 'Paris Opera Ballet']])
  assert.deepEqual(labels('opéra')[0][0], 'company')
})
t('3+ letters reach secondary words (composer → performance)', () => {
  assert.ok(labels('puccini').some(([type, l]) => type === 'performance' && l.includes('Turandot')))
})
t('word prefixes across words; no match is empty', () => {
  assert.deepEqual(labels('royal b'), [['company', ['The Royal Ballet']]])
  assert.deepEqual(labels('zzz'), [])
  assert.deepEqual(labels('   '), [])
})

console.log(`\n✓ search self-test passed (${passed} checks)`)
