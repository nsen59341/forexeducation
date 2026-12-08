import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../netlify/lib/db.js';
import signIn from '../netlify/functions/staff-sign-in.mjs';
import staff from '../netlify/functions/staff.mjs';
import booking from '../netlify/functions/booking.mjs';
import { sessionCookie } from '../netlify/lib/session.js';
import { handleInbound } from '../netlify/lib/inbound.js';
import { freeSlots } from '../netlify/lib/slots.js';
import { call, makeLead, resetDb } from './helpers.mjs';

beforeEach(resetDb);
const cookie = () => sessionCookie().split(';')[0];
const asStaff = (path, opts = {}) => call(staff, path, { cookie: cookie(), ...opts });
const attempt = (passcode, ip = '9.9.9.9') => call(signIn, '/staff/sign-in', { method: 'POST', form: { passcode }, ip });
const bookFor = (lead, slot, name = 'Asha') => call(booking, `/b/${lead.token}`, { method: 'POST', form: { name, slot: slot.toISOString() }, params: { token: lead.token } });
const outbound = async (leadId) => (await db().from('messages').select('reason, body').eq('lead_id', leadId).eq('direction', 'out').order('created_at')).data;
const bookingOf = async (leadId) => (await db().from('bookings').select('*').eq('lead_id', leadId).single()).data;

// ---- Step 7: sign-in ----
test('signed out, every staff page goes to sign-in', async () => {
  const lead = await makeLead();
  for (const path of ['/staff', `/staff/leads/${lead.id}`, '/staff/nothing-here']) {
    const r = await call(staff, path);
    assert.equal(r.status, 303);
    assert.equal(r.location, '/staff/sign-in');
    assert.ok(!r.text.includes(lead.phone));
  }
  const post = await call(staff, `/staff/leads/${lead.id}/confirm`, { method: 'POST' });
  assert.equal(post.status, 303);
});

test('the right passcode signs in, with a safe cookie', async () => {
  const r = await attempt(process.env.STAFF_PASSCODE);
  assert.equal(r.status, 303);
  assert.equal(r.location, '/staff');
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax']) assert.ok(r.setCookie.includes(flag));
  const home = await call(staff, '/staff', { cookie: r.setCookie.split(';')[0] });
  assert.equal(home.status, 200);
  assert.ok(home.text.includes('Leads'));
});

test('a wrong passcode is refused and does not say how close it was', async () => {
  const r = await attempt('wrong');
  assert.equal(r.status, 401);
  assert.ok(r.text.includes('That passcode is not right') && !r.setCookie);
});

test('after five wrong tries, even the right passcode is locked out', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await attempt('wrong')).status, 401);
  const r = await attempt(process.env.STAFF_PASSCODE);
  assert.equal(r.status, 429);
  assert.ok(r.text.includes('Too many tries') && !r.setCookie);
  assert.equal((await attempt(process.env.STAFF_PASSCODE, '8.8.8.8')).status, 303);
});

test('forged, altered and expired cookies are refused', async () => {
  const good = cookie();
  const [name, value] = good.split('=');
  const [expires, sig] = value.split('.');
  const forged = [
    `${name}=${expires}.${'0'.repeat(sig.length)}`,
    `${name}=${Number(expires) + 99999}.${sig}`,
    `${name}=${Date.now() - 1000}.${sig}`,
    `${name}=garbage`,
    `${name}=`,
  ];
  for (const c of forged) assert.equal((await call(staff, '/staff', { cookie: c })).status, 303, c);
});

// ---- Step 8: leads list and details ----
test('staff see a lead\'s name, questions and time', async () => {
  const { lead } = await handleInbound({ phone: '+919876543210', text: 'How much is the course?' });
  const [slot] = await freeSlots();
  await bookFor(lead, slot, 'Asha');
  const list = await asStaff('/staff');
  assert.ok(list.text.includes('Asha') && list.text.includes('How much is the course?') && list.text.includes('IST'));
  const details = await asStaff(`/staff/leads/${lead.id}`);
  assert.ok(details.text.includes('Asha') && details.text.includes('+919876543210') && details.text.includes('Booked'));
});

test('a lead we could not answer is marked, and markup is shown as text', async () => {
  const { lead } = await handleInbound({ phone: '+919876543210', text: '<script>alert(1)</script> bitcoin' });
  const list = await asStaff('/staff');
  assert.ok(list.text.includes('Needs help'));
  assert.ok(!list.text.includes('<script>alert(1)'));
  assert.ok(!(await asStaff(`/staff/leads/${lead.id}`)).text.includes('<script>alert(1)'));
});

test('staff pages are never cached and an unknown lead is a friendly 404', async () => {
  const r = await asStaff('/staff');
  assert.equal(r.res.headers.get('cache-control'), 'no-store');
  const missing = await asStaff('/staff/leads/00000000-0000-0000-0000-000000000000');
  assert.equal(missing.status, 404);
});

// ---- Step 9: confirm and ask to move ----
test('Confirm tells the lead once and marks the booking confirmed', async () => {
  const { lead } = await handleInbound({ phone: '+919876543210', text: 'hi' });
  const [slot] = await freeSlots();
  await bookFor(lead, slot);
  await asStaff(`/staff/leads/${lead.id}/confirm`, { method: 'POST' });
  await asStaff(`/staff/leads/${lead.id}/confirm`, { method: 'POST' });
  assert.equal((await bookingOf(lead.id)).status, 'confirmed');
  const sent = (await outbound(lead.id)).filter((m) => m.reason === 'confirmed');
  assert.equal(sent.length, 1);
  assert.ok(sent[0].body.includes('IST'));
});

test('Ask to move frees the time, tells the lead once, and the lead picks again', async () => {
  const { lead } = await handleInbound({ phone: '+919876543210', text: 'hi' });
  const other = await makeLead('+919800000002');
  const [slot, newSlot] = await freeSlots();
  await bookFor(lead, slot);

  await asStaff(`/staff/leads/${lead.id}/move`, { method: 'POST' });
  await asStaff(`/staff/leads/${lead.id}/move`, { method: 'POST' });
  const moved = await bookingOf(lead.id);
  assert.equal(moved.status, 'move_requested');
  assert.equal(moved.slot_start, null);
  assert.equal(new Date(moved.previous_slot_start).getTime(), slot.getTime());
  const asks = (await outbound(lead.id)).filter((m) => m.reason === 'ask_to_move');
  assert.equal(asks.length, 1);
  assert.ok(asks[0].body.includes(`/b/${lead.token}`));

  // The freed time can go to someone else.
  assert.equal((await bookFor(other, slot, 'Other')).status, 303);
  // The lead tries the time that was just given away: nothing changes.
  const taken = await bookFor(lead, slot);
  assert.equal(taken.status, 409);
  assert.equal((await bookingOf(lead.id)).status, 'move_requested');
  // The lead picks a new one.
  assert.equal((await bookFor(lead, newSlot)).status, 303);
  const after = await bookingOf(lead.id);
  assert.equal(after.status, 'booked');
  assert.equal(new Date(after.slot_start).getTime(), newSlot.getTime());
  assert.ok((await asStaff(`/staff/leads/${lead.id}`)).text.includes('Booked'));
});

test('a lead whose booking is booked or confirmed cannot change it', async () => {
  const { lead } = await handleInbound({ phone: '+919876543210', text: 'hi' });
  const [slot, other] = await freeSlots();
  await bookFor(lead, slot);
  await asStaff(`/staff/leads/${lead.id}/confirm`, { method: 'POST' });
  await bookFor(lead, other);
  const b = await bookingOf(lead.id);
  assert.equal(new Date(b.slot_start).getTime(), slot.getTime());
  assert.equal(b.status, 'confirmed');
});

test('the buttons only appear when they make sense', async () => {
  const { lead } = await handleInbound({ phone: '+919876543210', text: 'hi' });
  assert.ok(!(await asStaff(`/staff/leads/${lead.id}`)).text.includes('/confirm'));
  const [slot] = await freeSlots();
  await bookFor(lead, slot);
  const d = (await asStaff(`/staff/leads/${lead.id}`)).text;
  assert.ok(d.includes('/confirm') && d.includes('/move'));
});
