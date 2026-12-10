import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../netlify/lib/db.js';
import { sessionCookie } from '../netlify/lib/session.js';
import demoCall from '../netlify/functions/staff-demo-call.mjs';
import staff from '../netlify/functions/staff.mjs';
import faq from '../content/faq.json' with { type: 'json' };
import { call, resetDb } from './helpers.mjs';

beforeEach(resetDb);

const cookie = () => sessionCookie().split(';')[0];
const asStaff = (opts = {}) => call(demoCall, '/staff/demo-call', { cookie: cookie(), ...opts });
const lead = async (phone) => (await db().from('leads').select('*').eq('phone', phone).single()).data;
const messagesOf = async (id) => (await db().from('messages').select('*').eq('lead_id', id)).data;
const callsOf = async (id) => (await db().from('calls').select('*').eq('lead_id', id)).data;

test('the call page refuses a signed-out request, for both GET and POST', async () => {
  for (const method of ['GET', 'POST']) {
    const r = await call(demoCall, '/staff/demo-call', { method, form: method === 'POST' ? { phone: '9800000021', whatsapp: '9800000021', link: 'yes' } : undefined });
    assert.equal(r.status, 303);
    assert.equal(r.location, '/staff/sign-in');
  }
  assert.equal((await db().from('leads').select('id')).data.length, 0);
});

test('the page offers every FAQ question as a button', async () => {
  const r = await asStaff();
  assert.equal(r.status, 200);
  for (const e of faq) assert.ok(r.text.includes(e.question.replace(/'/g, '&#39;')), e.question);
});

test('Yes sends exactly one link, only to the number the caller gives, and the call is recorded on that lead', async () => {
  const r = await asStaff({ method: 'POST', form: { phone: '9800000022', whatsapp: '98000 00099', asked: `${faq[0].question}\nSomething else`, other: '1', link: 'yes' } });
  assert.equal(r.status, 303);
  const l = await lead('+919800000099');
  assert.equal(r.location, `/staff/leads/${l.id}`);
  assert.equal(await lead('+919800000022'), null, 'the caller\'s own number is not used');

  const out = (await messagesOf(l.id)).filter((m) => m.direction === 'out');
  assert.equal(out.length, 1);
  assert.equal(out[0].reason, 'booking_link_after_yes');
  assert.ok(out[0].body.includes(`/b/${l.token}`));
  assert.equal(l.needs_help, true);

  const [row] = await callsOf(l.id);
  assert.deepEqual(row.raw, { source: 'sim' });
  assert.ok(row.summary.includes('simulated call') && row.summary.includes('yes'));

  const details = await call(staff, r.location, { cookie: cookie() });
  assert.ok(details.text.includes('Phone calls') && details.text.includes('A simulated call took place.'));
});

test('Yes without a usable WhatsApp number is refused and stores nothing', async () => {
  for (const whatsapp of [undefined, '', 'hello']) {
    const r = await asStaff({ method: 'POST', form: { phone: '9800000026', whatsapp, link: 'yes' } });
    assert.equal(r.status, 400);
  }
  assert.equal((await db().from('leads').select('id')).data.length, 0);
  assert.equal((await db().from('calls').select('id')).data.length, 0);
});

test('No sends nothing, but the call is still recorded', async () => {
  const r = await asStaff({ method: 'POST', form: { phone: '9800000023', whatsapp: '9800000098', asked: faq[0].question, link: 'no' } });
  assert.equal(r.status, 303);
  const l = await lead('+919800000023');
  assert.equal((await messagesOf(l.id)).length, 0);
  assert.equal(await lead('+919800000098'), null);
  assert.equal(l.needs_help, false);
  assert.equal((await callsOf(l.id)).length, 1);
});

test('a number that is not a phone number is refused and stores nothing', async () => {
  const r = await asStaff({ method: 'POST', form: { phone: 'hello', link: 'yes' } });
  assert.equal(r.status, 400);
  assert.equal((await db().from('leads').select('id')).data.length, 0);
  assert.equal((await db().from('calls').select('id')).data.length, 0);
});

test('an existing lead is found, not duplicated', async () => {
  await asStaff({ method: 'POST', form: { phone: '9800000024', link: 'no' } });
  await asStaff({ method: 'POST', form: { phone: '+91 98000 00024', link: 'no' } });
  assert.equal((await db().from('leads').select('id')).data.length, 1);
  assert.equal((await db().from('calls').select('id')).data.length, 2);
});

test('text a staff member typed shows as text on lead details, not as a tag', async () => {
  await asStaff({ method: 'POST', form: { phone: '9800000025', asked: '<script>alert(1)</script>', link: 'no' } });
  const l = await lead('+919800000025');
  const details = await call(staff, `/staff/leads/${l.id}`, { cookie: cookie() });
  assert.ok(!details.text.includes('<script>alert(1)'));
  assert.ok(details.text.includes('&lt;script&gt;'));
});
