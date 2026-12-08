import test from 'node:test';
import assert from 'node:assert/strict';
import { normalisePhone } from '../netlify/lib/phone.js';
import { send, REASONS } from '../netlify/lib/channel.js';

test('phone numbers are normalised to one form', () => {
  assert.equal(normalisePhone('98765 43210'), '+919876543210');
  assert.equal(normalisePhone('+91 98765-43210'), '+919876543210');
  assert.equal(normalisePhone('whatsapp:+919876543210'), '+919876543210');
  assert.equal(normalisePhone('+14155238886'), '+14155238886');
  assert.equal(normalisePhone('12345'), null);
  assert.equal(normalisePhone('hello'), null);
  assert.equal(normalisePhone(''), null);
});

test('send rejects a reason that is not on the list', async () => {
  await assert.rejects(send({ lead: { id: 'x' }, text: 'hi', reason: 'follow_up' }), /not allowed/);
  assert.equal(REASONS.length, 5);
});

test('first_reply and answer are refused outside the inbound handler', async () => {
  for (const reason of ['first_reply', 'answer']) {
    await assert.rejects(send({ lead: { id: 'x' }, text: 'hi', reason }), /just sent/);
  }
});
