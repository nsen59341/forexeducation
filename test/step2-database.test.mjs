import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { db } from '../netlify/lib/db.js';
import handler from '../netlify/functions/health.mjs';
import { call, makeLead, psql, resetDb } from './helpers.mjs';

const TABLES = ['leads', 'messages', 'bookings', 'calls', 'login_attempts'];
beforeEach(resetDb);

test('every table in the public schema has Row Level Security on', () => {
  const rows = psql("select relname || ':' || relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'").split('\n');
  assert.ok(rows.length >= TABLES.length);
  for (const r of rows) assert.ok(r.endsWith(':true'), `RLS is off for ${r}`);
});

test('the anon key can neither read nor write any table', async () => {
  const lead = await makeLead();
  const anon = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  for (const t of TABLES) {
    const read = await anon.from(t).select('*');
    assert.ok(read.error || read.data.length === 0, `anon could read ${t}`);
  }
  const write = await anon.from('leads').insert({ phone: '+919800000099' });
  assert.ok(write.error, 'anon could write leads');
  const upd = await anon.from('leads').update({ name: 'x' }).eq('id', lead.id).select();
  assert.ok(upd.error || upd.data.length === 0, 'anon could update leads');
});

test('two bookings cannot have the same slot_start (23505)', async () => {
  const a = await makeLead('+919800000001');
  const b = await makeLead('+919800000002');
  const slot = '2030-01-01T04:30:00Z';
  const first = await db().from('bookings').insert({ lead_id: a.id, slot_start: slot, status: 'booked' });
  assert.equal(first.error, null);
  const second = await db().from('bookings').insert({ lead_id: b.id, slot_start: slot, status: 'booked' });
  assert.equal(second.error?.code, '23505');
});

test('many bookings may have a NULL slot_start (moves)', async () => {
  for (const p of ['+919800000001', '+919800000002', '+919800000003']) {
    const l = await makeLead(p);
    const { error } = await db().from('bookings').insert({ lead_id: l.id, slot_start: null, status: 'move_requested' });
    assert.equal(error, null);
  }
});

test('a lead can have only one booking', async () => {
  const l = await makeLead();
  await db().from('bookings').insert({ lead_id: l.id, slot_start: '2030-01-01T04:30:00Z', status: 'booked' });
  const { error } = await db().from('bookings').insert({ lead_id: l.id, slot_start: '2030-01-02T04:30:00Z', status: 'booked' });
  assert.equal(error?.code, '23505');
});

test('two messages cannot share an external_id', async () => {
  const l = await makeLead();
  const row = { lead_id: l.id, direction: 'in', channel: 'whatsapp', body: 'hi', external_id: 'SM1' };
  assert.equal((await db().from('messages').insert(row)).error, null);
  assert.equal((await db().from('messages').insert(row)).error?.code, '23505');
});

test('an inbound message cannot carry a reason, and a reason must be on the list', async () => {
  const l = await makeLead();
  const base = { lead_id: l.id, channel: 'sim', body: 'x' };
  assert.ok((await db().from('messages').insert({ ...base, direction: 'in', reason: 'answer' })).error);
  assert.ok((await db().from('messages').insert({ ...base, direction: 'out', reason: 'follow_up' })).error);
});

test('the status page says database: ok', async () => {
  const { text } = await call(handler, '/health');
  assert.ok(text.includes('database: ok'));
});
