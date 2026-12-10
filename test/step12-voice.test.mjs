import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../netlify/lib/db.js';
import { sessionCookie } from '../netlify/lib/session.js';
import voice from '../netlify/functions/webhook-voice.mjs';
import staff from '../netlify/functions/staff.mjs';
import demoCall from '../netlify/functions/staff-demo-call.mjs';
import { resetDb } from './helpers.mjs';

process.env.VOICE_WEBHOOK_SECRET = 'voice-test-secret';
beforeEach(resetDb);

const CALLER = '+919800000031';
const GIVEN = '+919800000032';

// The shape follows Bolna's published execution payload. The category name ("Booking") is chosen in Bolna's dashboard.
const extracted = (answer = 'Yes', number = '98000 00032') => ({
  Booking: {
    'Wants booking link': { objective: answer, subjective: null, status: 'completed' },
    'WhatsApp number': { objective: null, subjective: number, status: 'completed' },
  },
});
const payload = (over = {}) => ({
  id: 'exec-1',
  status: 'completed',
  user_number: CALLER,
  summary: 'The caller asked about the price.',
  transcript: 'assistant: Hello\nuser: How much is it?',
  extracted_data: extracted(),
  ...over,
});

const post = (body, secret = 'voice-test-secret') =>
  voice(new Request('http://localhost:8888/webhooks/voice', { method: 'POST', headers: { 'content-type': 'application/json', ...(secret === null ? {} : { 'x-webhook-secret': secret }) }, body: JSON.stringify(body) }), {});

const lead = async (phone) => (await db().from('leads').select('*').eq('phone', phone).maybeSingle()).data;
const outOf = async (id) => (await db().from('messages').select('*').eq('lead_id', id).eq('direction', 'out')).data;
const callsOf = async (id) => (await db().from('calls').select('*').eq('lead_id', id)).data;

test('a request with a missing or wrong secret is refused and stores nothing', async () => {
  assert.equal((await post(payload(), null)).status, 403);
  assert.equal((await post(payload(), 'wrong-secret')).status, 403);
  assert.equal((await post(payload(), 'voice-test-secret-and-more')).status, 403);
  assert.equal((await db().from('leads').select('id')).data.length, 0);
});

test('with no VOICE_WEBHOOK_SECRET set, every request is refused', async () => {
  const saved = process.env.VOICE_WEBHOOK_SECRET;
  delete process.env.VOICE_WEBHOOK_SECRET;
  assert.equal((await post(payload(), '')).status, 403);
  process.env.VOICE_WEBHOOK_SECRET = saved;
});

test('a payload with another status is ignored with a success answer', async () => {
  for (const status of ['in-progress', 'ringing', 'no-answer']) {
    assert.equal((await post(payload({ status }))).status, 200);
  }
  assert.equal((await db().from('calls').select('id')).data.length, 0);
});

test('a yes sends one link, only to the number the caller gave, and the call is recorded on that lead', async () => {
  assert.equal((await post(payload())).status, 200);
  const l = await lead(GIVEN);
  const out = await outOf(l.id);
  assert.equal(out.length, 1);
  assert.equal(out[0].reason, 'booking_link_after_yes');
  assert.ok(out[0].body.includes(`/b/${l.token}`));
  assert.equal(await lead(CALLER), null, 'the number the call came from is not used');
  const [row] = await callsOf(l.id);
  assert.equal(row.external_id, 'exec-1');
  assert.equal(row.summary, 'The caller asked about the price.');
  assert.deepEqual(row.raw, payload());
});

test('the same call delivered twice makes one calls row and one link', async () => {
  await post(payload());
  assert.equal((await post(payload())).status, 200);
  const l = await lead(GIVEN);
  assert.equal((await callsOf(l.id)).length, 1);
  assert.equal((await outOf(l.id)).length, 1);
});

test('anything other than an explicit yes sends no link, even if a number was given', async () => {
  const cases = [
    payload({ id: 'a', extracted_data: extracted('No') }),
    payload({ id: 'b', extracted_data: extracted('Maybe') }),
    payload({ id: 'c', extracted_data: extracted(null) }),
    payload({ id: 'd', extracted_data: {} }),
    payload({ id: 'e', extracted_data: null }),
    payload({ id: 'f', extracted_data: { Booking: { 'Something else': { objective: 'Yes' } } } }),
  ];
  for (const c of cases) assert.equal((await post(c)).status, 200);
  const l = await lead(CALLER);
  assert.equal((await outOf(l.id)).length, 0);
  assert.equal((await callsOf(l.id)).length, cases.length);
  assert.equal(await lead(GIVEN), null);
});

test('a yes written by the model as free text counts only if it is exactly yes', async () => {
  const free = (v) => ({ Booking: { 'Wants booking link': { objective: null, subjective: v }, 'WhatsApp number': { subjective: '9800000032' } } });
  await post(payload({ id: 'g', extracted_data: free(' yes ') }));
  const l = await lead(GIVEN);
  assert.equal((await outOf(l.id)).length, 1);
  await post(payload({ id: 'h', extracted_data: free('yes, but not now') }));
  assert.equal((await outOf(l.id)).length, 1);
});

test('a yes with no usable number sends nothing, keeps the call on the caller, and marks the lead for staff', async () => {
  for (const [id, number] of [['n1', null], ['n2', ''], ['n3', 'my number'], ['n4', '12345']]) {
    assert.equal((await post(payload({ id, extracted_data: extracted('Yes', number) }))).status, 200);
  }
  const l = await lead(CALLER);
  assert.equal((await outOf(l.id)).length, 0);
  assert.equal(l.needs_help, true);
  assert.equal((await callsOf(l.id)).length, 4);
});

test('a masked caller number is fine when a WhatsApp number was given, and stores nothing when it was not', async () => {
  assert.equal((await post(payload({ id: 'm1', user_number: '+919*******10' }))).status, 200);
  const l = await lead(GIVEN);
  assert.equal((await outOf(l.id)).length, 1);

  for (const [id, user_number] of [['m2', undefined], ['m3', null], ['m4', ''], ['m5', '+919*******10']]) {
    assert.equal((await post(payload({ id, user_number, extracted_data: extracted('No') }))).status, 200);
  }
  assert.equal((await db().from('leads').select('id')).data.length, 1);
  assert.equal((await db().from('calls').select('id')).data.length, 1);
});

test('a body that is not JSON is ignored', async () => {
  const res = await voice(new Request('http://localhost:8888/webhooks/voice', { method: 'POST', headers: { 'x-webhook-secret': 'voice-test-secret' }, body: 'not json' }), {});
  assert.equal(res.status, 200);
});

test('the summary and transcript show on lead details as plain text, and a simulated call shows the same way', async () => {
  const cookie = sessionCookie().split(';')[0];
  await post(payload({ transcript: 'user: <script>alert(1)</script>' }));
  await demoCall(new Request('http://localhost:8888/staff/demo-call', { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: 'phone=%2B919800000032&link=no', redirect: 'manual' }), {});
  const l = await lead(GIVEN);
  const page = await (await staff(new Request(`http://localhost:8888/staff/leads/${l.id}`, { headers: { cookie } }), {})).text();
  assert.ok(page.includes('The caller asked about the price.'));
  assert.ok(page.includes('A simulated call took place.'));
  assert.ok(page.includes('&lt;script&gt;') && !page.includes('<script>alert(1)'));
});
