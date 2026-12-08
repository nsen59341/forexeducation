import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import faq from '../content/faq.json' with { type: 'json' };
import { db } from '../netlify/lib/db.js';
import { handleInbound } from '../netlify/lib/inbound.js';
import { HANDOFF } from '../netlify/lib/faq.js';
import sim from '../netlify/functions/sim-whatsapp.mjs';
import { call, resetDb } from './helpers.mjs';

beforeEach(resetDb);
const out = async (leadId) => (await db().from('messages').select('*').eq('lead_id', leadId).eq('direction', 'out').order('created_at')).data;

const LINK = (lead) => `${process.env.PUBLIC_BASE_URL}/b/${lead.token}`;
const needsHelp = async (id) => (await db().from('leads').select('needs_help').eq('id', id).single()).data.needs_help;

test('a greeting gets a friendly hello that asks what they need, with no link', async () => {
  const { lead } = await handleInbound({ phone: '98765 43210', text: 'Hi' });
  const [reply, ...rest] = await out(lead.id);
  assert.equal(rest.length, 0);
  assert.equal(reply.reason, 'first_reply');
  assert.ok(reply.body.includes('What would you like to know?') && reply.body.includes(faq[0].question));
  assert.ok(!reply.body.includes('/b/'));
  assert.equal(await needsHelp(lead.id), false);
});

test('a common question gets its answer, with no link', async () => {
  const { lead } = await handleInbound({ phone: '+919876543210', text: 'How much is the course?' });
  const [reply] = await out(lead.id);
  assert.equal(reply.reason, 'first_reply');
  assert.ok(reply.body.includes(faq[0].answer) && reply.body.includes('anything else'));
  assert.ok(!reply.body.includes('/b/'));
  assert.equal(await needsHelp(lead.id), false);
});

test('a question we cannot answer gets the handoff line and the booking link, and staff are told', async () => {
  const { lead } = await handleInbound({ phone: '+919876543210', text: 'Is the price of bitcoin rising?' });
  const [reply] = await out(lead.id);
  assert.ok(reply.body.includes(HANDOFF) && reply.body.includes(LINK(lead)));
  assert.equal(await needsHelp(lead.id), true);
});

test('asking to book gets the booking link', async () => {
  for (const text of ['I want to book a call', 'can I schedule a meeting', 'appointment please']) {
    const { lead } = await handleInbound({ phone: '+919876543210', text });
    const replies = await out(lead.id);
    assert.ok(replies.at(-1).body.includes(LINK(lead)), text);
    assert.equal(await needsHelp(lead.id), false, text);
    await resetDb();
  }
});

test('thanks gets a polite reply, with no link', async () => {
  const { lead } = await handleInbound({ phone: '+919876543210', text: 'Thank you' });
  const [reply] = await out(lead.id);
  assert.ok(reply.body.includes("You're welcome") && !reply.body.includes('/b/'));
});

test('a real conversation: hello, a question, a thank you, then something unknown', async () => {
  const phone = '+919876543210';
  const { lead } = await handleInbound({ phone, text: 'hello' });
  await handleInbound({ phone, text: 'Do I need experience?' });
  await handleInbound({ phone, text: 'ok thanks' });
  await handleInbound({ phone, text: 'Do you offer crypto signals?' });
  const replies = await out(lead.id);
  assert.deepEqual(replies.map((r) => r.reason), ['first_reply', 'answer', 'answer', 'answer']);
  assert.ok(replies[1].body.includes(faq[1].answer));
  assert.equal(replies.filter((r) => r.body.includes('/b/')).length, 1);
  assert.ok(replies[3].body.includes(LINK(lead)));
});

test('the same lead is never created twice', async () => {
  await handleInbound({ phone: '+919876543210', text: 'hi' });
  await handleInbound({ phone: '9876543210', text: 'hello' });
  const { count } = await db().from('leads').select('id', { count: 'exact', head: true });
  assert.equal(count, 1);
});

test('the same inbound message delivered twice gets one reply', async () => {
  const args = { phone: '+919876543210', text: 'hi', externalId: 'SMabc' };
  const { lead } = await handleInbound(args);
  const again = await handleInbound(args);
  assert.equal(again.duplicate, true);
  assert.equal((await out(lead.id)).length, 1);
});

test('two messages arriving together produce exactly one first reply', async () => {
  const phone = '+919876543210';
  await handleInbound({ phone, text: 'hi' });
  await db().from('leads').update({ first_reply_sent_at: null }).eq('phone', phone);
  await db().from('messages').delete().eq('direction', 'out');
  await Promise.all([handleInbound({ phone, text: 'hello' }), handleInbound({ phone, text: 'hey there' })]);
  const { data: lead } = await db().from('leads').select('id').eq('phone', phone).single();
  const reasons = (await out(lead.id)).map((r) => r.reason).sort();
  assert.deepEqual(reasons, ['answer', 'first_reply']);
});

test('the simulated chat works end to end and shows the link', async () => {
  const post = await call(sim, '/sim/whatsapp', { method: 'POST', form: { phone: '9876543210', message: 'How much is the course?' } });
  assert.equal(post.status, 303);
  const first = await call(sim, post.location);
  assert.ok(first.text.includes(faq[0].answer) && !first.text.includes('/b/'));
  const lead = post.location.split('c=')[1];
  const again = await call(sim, '/sim/whatsapp', { method: 'POST', form: { phone: '9876543210', message: 'I want to book a call' } });
  assert.ok((await call(sim, again.location)).text.includes(`/b/${lead}`));
});

test('the simulated chat is a 404 unless CHANNEL=sim', async () => {
  const saved = process.env.CHANNEL;
  process.env.CHANNEL = 'twilio';
  const { status } = await call(sim, '/sim/whatsapp');
  process.env.CHANNEL = saved;
  assert.ok(status === 404 || status === 503);
});

test('a bad phone number gets a friendly message, not an error code', async () => {
  const { text, status } = await call(sim, '/sim/whatsapp', { method: 'POST', form: { phone: '123', message: 'hi' } });
  assert.equal(status, 400);
  assert.ok(text.includes('phone number does not look right'));
});
