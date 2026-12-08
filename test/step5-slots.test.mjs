import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../netlify/lib/db.js';
import { generateSlots, freeSlots } from '../netlify/lib/slots.js';
import { clockLabel, fullLabel } from '../netlify/lib/time.js';
import { makeLead, resetDb } from './helpers.mjs';

beforeEach(resetDb);
// Monday 2030-01-07, 05:00 UTC = 10:30 IST
const NOW = new Date('2030-01-07T05:00:00Z');

test('10:00 IST is 04:30 UTC', () => {
  const first = generateSlots(new Date('2030-01-06T20:00:00Z')); // Monday 01:30 IST
  assert.equal(first[0].toISOString(), '2030-01-07T04:30:00.000Z');
  assert.equal(clockLabel(first[0]), '10:00 AM');
  assert.ok(fullLabel(first[0]).endsWith('IST'));
});

test('times before the minimum notice are left out', () => {
  const slots = generateSlots(NOW).map((s) => s.toISOString());
  assert.ok(!slots.includes('2030-01-07T04:30:00.000Z')); // 10:00 IST has passed
  assert.ok(!slots.includes('2030-01-07T05:30:00.000Z')); // 11:00 IST is inside the 60 minute notice
  assert.ok(slots.includes('2030-01-07T06:00:00.000Z')); // 11:30 IST is the first free time
});

test('Sundays are left out and the last start leaves room for a full slot', () => {
  const slots = generateSlots(NOW);
  assert.ok(slots.every((s) => new Date(s.getTime() + 330 * 60000).getUTCDay() !== 0));
  assert.ok(slots.some((s) => s.toISOString() === '2030-01-07T12:00:00.000Z')); // 17:30 IST
  assert.ok(!slots.some((s) => s.toISOString() === '2030-01-07T12:30:00.000Z')); // 18:00 IST would end late
});

test('a booked time is no longer free', async () => {
  const lead = await makeLead();
  await db().from('bookings').insert({ lead_id: lead.id, slot_start: '2030-01-07T06:00:00Z', status: 'booked' });
  const slots = (await freeSlots(NOW)).map((s) => s.toISOString());
  assert.ok(!slots.includes('2030-01-07T06:00:00.000Z'));
  assert.ok(slots.includes('2030-01-07T06:30:00.000Z'));
});
