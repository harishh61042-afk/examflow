import test from 'node:test'
import assert from 'node:assert/strict'
import { clashKinds, conflicts, generate, initialCycles } from '../src/model.ts'

const exam = (overrides = {}) => ({
  code: 'E1',
  name: 'Sample exam',
  day: '2027-01-11',
  start: 540,
  duration: 120,
  room: 'Hall 1',
  teacher: 'Teacher 1',
  group: 'E1',
  type: 'Regular',
  semester: 1,
  students: ['S1'],
  ...overrides,
})

test('new cycles are empty and contain no demonstration records', () => {
  assert.deepEqual(initialCycles()[0].exams, [])
})

test('conflict analysis counts only overlapping shared students and resources', () => {
  const first = exam()
  const sharedStudent = exam({ code: 'E2', group: 'E2', room: 'Hall 2', teacher: 'Teacher 2' })
  const overlap = conflicts([first, sharedStudent])
  assert.deepEqual(overlap.map((row) => row.kind), [0])
  assert.deepEqual(clashKinds(first, exam({ start: 660 })), [])
})

test('schedule repair preserves unaffected sessions and moves a closed-day exam', () => {
  const original = [exam(), exam({ code: 'E2', name: 'Other exam', group: 'E2', day: '2027-01-12', students: ['S2'] })]
  const preview = generate(original, { kind: 'day', day: '2027-01-11', value: '' })
  assert.notEqual(preview.find((row) => row.code === 'E1').day, '2027-01-11')
  assert.deepEqual(preview.find((row) => row.code === 'E2'), original[1])
  assert.deepEqual(original[0].day, '2027-01-11')
})
