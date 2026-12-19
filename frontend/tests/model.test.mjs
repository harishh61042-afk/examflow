import test from 'node:test'
import assert from 'node:assert/strict'
import {
  initialCycles,
  conflicts,
  generate,
  affected,
  clashKinds,
  uniqueStudents,
} from '../src/model.ts'

const exams = initialCycles()[0].exams
test('The first cycle contains one overlap of each type', () => {
  assert.equal(uniqueStudents(exams), 1248)
  assert.deepEqual(
    conflicts(exams).map((c) => c.kind),
    [0, 1, 2],
  )
})
test('Back-to-back exams are allowed', () => {
  assert.deepEqual(clashKinds(exams[0], { ...exams[0], start: exams[0].start + 120 }), [])
})
test('Resolving a separate conflict never moves an exam onto a closed date', () => {
  const sessions = Array.from({ length: 4 }, (_, i) => ({ ...exams[0], code: 'T' + i }))
  const draft = generate(sessions, { kind: 'day', day: '2027-01-12', value: '' })
  assert.equal(conflicts(draft).length, 0)
  assert.ok(draft.every((e) => e.day !== '2027-01-12'))
})
test('Preview preserves the input and removes conflicts', () => {
  const before = structuredClone(exams)
  const preview = generate(exams)
  assert.deepEqual(before, exams)
  assert.equal(preview.length, 48)
  assert.equal(conflicts(preview).length, 0)
  assert.equal(preview.filter((e) => !exams.includes(e)).length, 3)
})
for (const [kind, value] of [
  ['room', '0'],
  ['teacher', '1'],
  ['day', ''],
  ['paper', 'CS301'],
]) {
  test('Scenario: ' + kind, () => {
    const base = generate(exams)
    const rule = { kind, value, day: '2027-01-11' }
    const preview = generate(base, rule)
    assert.equal(conflicts(preview).length, 0)
    assert.ok(preview.every((e) => !affected(e, rule) || e.day > rule.day))
    assert.ok(base.filter((e) => !affected(e, rule)).every((e) => preview.includes(e)))
  })
}
