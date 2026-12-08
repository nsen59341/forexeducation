import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../netlify/lib/db.js';
import booking from '../netlify/functions/booking.mjs';
import { freeSlots } from '../netlify/lib/slots.js';
import { call, makeLead, resetDb } from './helpers.mjs';

beforeEach(resetDb);
const open = (lead, path = '') => call(booking, `/b/${lead.token}${path}`, { params: { token: lead.token } });
const book = (lead, form) => call(booking, `/b/${lead.token}`, { method: 'POST', form, params: { token: lead.token } });

test('an unknown or malformed link gives a friendly page, not an error', async () => {
  for (const token of ['00000000-0000-0000-0000-000000000000', 'not-a-token']) {
    const { status, text } = await call(booking, `/b/${token}`, { params: { token } });
    assert.equal(status, 404);
    assert.ok(text.includes('This link does not work'));
    assert.ok(!text.toLowerCase().includes('error'));
  }
});

test('the booking page shows free times in IST as radio tiles', async () => {
  const lead = await makeLead();
  const { text, status } = await open(lead);
  assert.equal(status, 200);
  assert.ok(text.includes('type="radio"') && text.includes('IST'));
});

test('booking a time shows "Your call is booked" and saves the name', async () => {
  const lead = await makeLead();
  const [slot] = await freeSlots();
  const r = await book(lead, { name: 'Asha', slot: slot.toISOString() });
  assert.equal(r.status, 303);
  assert.equal(r.location, `/b/${lead.token}/done`);
  const done = await call(booking, r.location, { params: { token: lead.token } });
  assert.ok(done.text.includes('Your call is booked'));
  const { data } = await db().from('leads').select('name').eq('id', lead.id).single();
  assert.equal(data.name, 'Asha');
});

test('two leads booking the same time at once: exactly one wins', async () => {
  const [a, b] = [await makeLead('+919800000001'), await makeLead('+919800000002')];
  const [slot] = await freeSlots();
  const results = await Promise.all([
    book(a, { name: 'A', slot: slot.toISOString() }),
    book(b, { name: 'B', slot: slot.toISOString() }),
  ]);
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [303, 409]);
  const loser = results.find((r) => r.status === 409);
  assert.ok(loser.text.includes('Sorry, that time was just taken. Please pick another time.'));
  const { count } = await db().from('bookings').select('id', { count: 'exact', head: true });
  assert.equal(count, 1);
});

test('after the time is taken, the list no longer offers it', async () => {
  const [a, b] = [await makeLead('+919800000001'), await makeLead('+919800000002')];
  const [slot] = await freeSlots();
  await book(a, { name: 'A', slot: slot.toISOString() });
  const { text } = await open(b);
  assert.ok(!text.includes(`value="${slot.toISOString()}"`));
});

test('an empty name or a made-up time is refused with a friendly message', async () => {
  const lead = await makeLead();
  const [slot] = await freeSlots();
  const noName = await book(lead, { name: '   ', slot: slot.toISOString() });
  assert.equal(noName.status, 400);
  assert.ok(noName.text.includes('Please type your name.'));
  const fake = await book(lead, { name: 'A', slot: '2030-01-01T04:31:00.000Z' });
  assert.equal(fake.status, 409);
  const { count } = await db().from('bookings').select('id', { count: 'exact', head: true });
  assert.equal(count, 0);
});

test('a lead who already has a booking sees it and no time tiles', async () => {
  const lead = await makeLead();
  const [slot, other] = await freeSlots();
  await book(lead, { name: 'A', slot: slot.toISOString() });
  const { text } = await open(lead);
  assert.ok(text.includes('Your call is booked') && !text.includes('type="radio"'));
  const again = await book(lead, { name: 'A', slot: other.toISOString() });
  assert.ok(!again.text.includes('type="radio"'));
  const { data } = await db().from('bookings').select('slot_start').eq('lead_id', lead.id).single();
  assert.equal(new Date(data.slot_start).getTime(), slot.getTime());
});

test('a name with markup is shown as text', async () => {
  const lead = await makeLead();
  const [slot] = await freeSlots();
  await book(lead, { name: '<script>alert(1)</script>', slot: slot.toISOString() });
  const { text } = await open(lead);
  assert.ok(!text.includes('<script>alert(1)'));
});
