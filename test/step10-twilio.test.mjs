import test, { beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../netlify/lib/db.js';
import { twilioSignature, validSignature } from '../netlify/lib/twilio.js';
import { envProblems } from '../netlify/lib/env.js';
import webhook from '../netlify/functions/webhook-whatsapp.mjs';
import sim from '../netlify/functions/sim-whatsapp.mjs';
import { call, makeLead, resetDb } from './helpers.mjs';
import { send } from '../netlify/lib/channel.js';

process.env.CHANNEL = 'twilio';
process.env.TWILIO_ACCOUNT_SID = 'ACtest';
process.env.TWILIO_AUTH_TOKEN = 'twilio-test-token';
process.env.TWILIO_WHATSAPP_FROM = '+14155238886';

beforeEach(resetDb);

// Replaces only the calls to Twilio. Calls to the local database go through untouched.
const realFetch = globalThis.fetch;
function fakeTwilio(status = 201) {
  const sent = [];
  mock.method(globalThis, 'fetch', async (url, init) => {
    if (!String(url).startsWith('https://api.twilio.com/')) return realFetch(url, init);
    sent.push({ url: String(url), body: new URLSearchParams(init.body), auth: init.headers.Authorization });
    return new Response('{}', { status });
  });
  return sent;
}

function post(form, { sign = true } = {}) {
  const url = `${process.env.PUBLIC_BASE_URL}/webhooks/whatsapp`;
  const headers = { 'content-type': 'application/x-www-form-urlencoded' };
  if (sign) headers['x-twilio-signature'] = twilioSignature(url, form, process.env.TWILIO_AUTH_TOKEN);
  return webhook(new Request('http://localhost:9999/webhooks/whatsapp', { method: 'POST', headers, body: new URLSearchParams(form).toString() }), {});
}

const messagesOf = async (phone) => {
  const { data: lead } = await db().from('leads').select('*').eq('phone', phone).single();
  const { data } = await db().from('messages').select('*').eq('lead_id', lead.id).order('created_at');
  return { lead, messages: data };
};

// The worked example from Twilio's own documentation.
test('the signature matches the example in Twilio\'s documentation', () => {
  const params = { CallSid: 'CA1234567890ABCDE', Caller: '+12349013030', Digits: '1234', From: '+12349013030', To: '+18005551212' };
  const url = 'https://mycompany.com/myapp.php?foo=1&bar=2';
  assert.equal(twilioSignature(url, params, '12345'), '0/KCTR6DLpKmkAf8muzZqo1nDgQ=');
  assert.ok(validSignature(url, params, '0/KCTR6DLpKmkAf8muzZqo1nDgQ=', '12345'));
  assert.ok(!validSignature(url, params, 'wrong', '12345'));
  assert.ok(!validSignature(url, params, null, '12345'));
});

test('with CHANNEL=twilio the three Twilio variables are required', () => {
  const saved = process.env.TWILIO_AUTH_TOKEN;
  delete process.env.TWILIO_AUTH_TOKEN;
  assert.deepEqual(envProblems(), ['TWILIO_AUTH_TOKEN']);
  process.env.TWILIO_AUTH_TOKEN = saved;
  assert.deepEqual(envProblems(), []);
});

test('a request with a bad or missing signature is refused and stores nothing', async () => {
  const sent = fakeTwilio();
  const form = { From: 'whatsapp:+919800000010', Body: 'Hi', MessageSid: 'SM-bad' };
  assert.equal((await post(form, { sign: false })).status, 403);
  const forged = await webhook(new Request('http://localhost:9999/webhooks/whatsapp', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-twilio-signature': 'nope' }, body: new URLSearchParams(form).toString() }), {});
  assert.equal(forged.status, 403);
  assert.equal((await db().from('leads').select('id')).data.length, 0);
  assert.equal(sent.length, 0);
  mock.restoreAll();
});

test('a message gets one reply, inside the response to Twilio, and is stored with its MessageSid', async () => {
  const sent = fakeTwilio();
  const res = await post({ From: 'whatsapp:+919800000011', Body: 'Hi', MessageSid: 'SM-1' });
  assert.equal(res.status, 200);
  const xml = await res.text();
  assert.equal(xml.match(/<Message>/g).length, 1);
  assert.ok(xml.startsWith('<Response><Message>Hi! Welcome'));
  assert.equal(sent.length, 0);
  const { messages } = await messagesOf('+919800000011');
  assert.deepEqual(messages.map((m) => [m.direction, m.channel, m.external_id]), [['in', 'whatsapp', 'SM-1'], ['out', 'whatsapp', null]]);
  mock.restoreAll();
});

test('the same MessageSid delivered twice gives one reply', async () => {
  const form = { From: 'whatsapp:+919800000012', Body: 'Hi', MessageSid: 'SM-dup' };
  assert.ok((await (await post(form)).text()).includes('<Message>'));
  assert.equal(await (await post(form)).text(), '<Response></Response>');
  const { messages } = await messagesOf('+919800000012');
  assert.equal(messages.length, 2);
});

test('a message with no text is ignored with a success answer', async () => {
  const res = await post({ From: 'whatsapp:+919800000014', Body: '', MessageSid: 'SM-pic' });
  assert.equal(res.status, 200);
  assert.equal(await res.text(), '<Response></Response>');
});

test('with TWILIO_CONTENT_SID set, a staff message is sent as a template with the text in variable 1', async () => {
  const sent = fakeTwilio();
  process.env.TWILIO_CONTENT_SID = 'HXtest';
  const lead = await makeLead('+919800000016');
  await send({ lead, text: 'Your call is confirmed.', reason: 'confirmed' });
  delete process.env.TWILIO_CONTENT_SID;
  assert.equal(sent[0].body.get('ContentSid'), 'HXtest');
  assert.deepEqual(JSON.parse(sent[0].body.get('ContentVariables')), { 1: 'Your call is confirmed.' });
  assert.equal(sent[0].body.get('Body'), null);
  mock.restoreAll();
});

test('a failed send marks the lead needs_help and stores no reply', async () => {
  fakeTwilio(400);
  const lead = await makeLead('+919800000013');
  await send({ lead, text: 'Your call is confirmed.', reason: 'confirmed' });
  const { lead: after, messages } = await messagesOf('+919800000013');
  assert.equal(after.needs_help, true);
  assert.equal(messages.length, 0);
  mock.restoreAll();
});

test('staff messages (Confirm) go out through Twilio too', async () => {
  const sent = fakeTwilio();
  const lead = await makeLead('+919800000015');
  await send({ lead, text: 'Your call is confirmed.', reason: 'confirmed' });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.get('Body'), 'Your call is confirmed.');
  mock.restoreAll();
});

test('the simulated chat is off and the webhook is on when CHANNEL=twilio; the reverse when CHANNEL=sim', async () => {
  assert.equal((await call(sim, '/sim/whatsapp')).status, 404);
  process.env.CHANNEL = 'sim';
  assert.equal((await call(webhook, '/webhooks/whatsapp', { method: 'POST', form: { Body: 'Hi' } })).status, 404);
  process.env.CHANNEL = 'twilio';
});
