import assert from 'node:assert/strict'
import test from 'node:test'
import { atTime, dayKey, shiftDay, validDay, weekdayIndex } from '../src/lib/calendar'
import { validateHoliday, validateHours, validateService } from '../src/lib/management'
import { contactDetails } from '../src/lib/schedule'

test('Indian local calendar is independent of the client time zone', () => {
  assert.equal(dayKey(new Date('2026-12-31T18:31:00Z')), '2027-01-01')
  assert.equal(atTime('2027-01-01', 330).toISOString(), '2027-01-01T00:00:00.000Z')
  assert.equal(shiftDay('2028-03-01', -1), '2028-02-29')
  assert.equal(weekdayIndex('2026-12-12'), 6)
  assert.equal(validDay('2026-02-29'), false)
  assert.equal(validDay('2026-04-31'), false)
  assert.equal(validDay(''), false)
})

test('contact validation supports Unicode names and Indian numbers', () => {
  assert.equal(contactDetails('  Riya   Shah ', '+91 90000 00555').name, 'Riya Shah')
  assert.equal(contactDetails('राहुल वर्मा', '+91 90000 00555').nameError, '')
  assert.equal(contactDetails('Riya Shah', '+91 90000 00555').phone, '9000000555')
  for (const name of ['', '  ', '123', 'Name123', 'A']) assert.ok(contactDetails(name, '').nameError)
  for (const phone of ['', '1234567890', '70000', '9876abcd12']) assert.ok(contactDetails('', phone).phoneError)
})

test('owner input validation rejects bad prices, durations, duplicates, past holidays and invalid hours', () => {
  const item = { id: 'a', name: 'Haircut', price: 500, duration: 45 }
  assert.throws(() => validateService([], { ...item, price: -20 }))
  assert.throws(() => validateService([], { ...item, duration: 0 }))
  assert.throws(() => validateService([item], { ...item, id: 'duplicate' }))
  assert.throws(() => validateHours(Array(7).fill(null)))
  assert.throws(() => validateHours(Array(7).fill({ open: 660, close: 660 })))
  assert.throws(() => validateHoliday({ name: 'Holiday', date: '2000-01-01' }))
})
