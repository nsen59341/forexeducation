import { timingSafeEqual } from 'node:crypto';
import { db } from '../lib/db.js';
import { handle, notFound } from '../lib/http.js';
import { send } from '../lib/channel.js';
import { callLinkText, findOrCreateLead } from '../lib/inbound.js';
import { normalisePhone } from '../lib/phone.js';

const ok = () => new Response('ok', { status: 200 });

function secretMatches(given) {
  const expected = Buffer.from(process.env.VOICE_WEBHOOK_SECRET ?? '');
  const actual = Buffer.from(given ?? '');
  return expected.length > 0 && expected.length === actual.length && timingSafeEqual(expected, actual);
}

// Bolna nests each extraction under a category name chosen in its dashboard, so the category is not assumed.
function extraction(extracted, name) {
  for (const category of Object.values(extracted ?? {})) {
    if (category?.[name]) return category[name];
  }
  return null;
}

// Only an explicit "yes" counts. Anything else, or no such extraction, means no link.
function wantsLink(extracted) {
  const item = extraction(extracted, 'Wants booking link');
  return [item?.objective, item?.subjective].some((v) => typeof v === 'string' && v.trim().toLowerCase() === 'yes');
}

// The number the caller said the link should go to, in the same form as every other number. Null if there is none.
function linkNumber(extracted) {
  const said = extraction(extracted, 'WhatsApp number')?.subjective;
  return typeof said === 'string' ? normalisePhone(said) : null;
}

// Bolna posts here when a call has finished.
export default handle(async (req) => {
  if (req.method !== 'POST') return notFound();
  if (!secretMatches(req.headers.get('x-webhook-secret'))) return new Response('Forbidden', { status: 403 });

  const call = await req.json().catch(() => null);
  if (!call || typeof call !== 'object' || call.status !== 'completed') return ok();

  // The link goes only to the number the caller gave. That person becomes the lead, and the call is recorded on them.
  const yes = wantsLink(call.extracted_data);
  const givenNumber = yes ? linkNumber(call.extracted_data) : null;
  const phone = givenNumber ?? normalisePhone(call.user_number);
  if (!phone || typeof call.id !== 'string') {
    // Names only, never values: what Bolna called each extraction, and whether it answered yes.
    const names = Object.entries(call.extracted_data ?? {}).map(([category, items]) => `${category}: ${Object.keys(items ?? {}).join(' | ')}`);
    console.error('Voice call stored nothing: no usable number, execution', call.id, `wantsLink=${yes}`, `extractions=[${names.join('; ')}]`);
    return ok();
  }

  const lead = await findOrCreateLead(phone);
  // The name the caller gave. It is kept only when the lead has no name yet, so a name they typed themselves is not replaced.
  const name = yes ? extraction(call.extracted_data, 'Customer name')?.subjective : null;
  if (typeof name === 'string' && name.trim() && !lead.name) {
    const { error: nameError } = await db().from('leads').update({ name: name.trim().slice(0, 100) }).eq('id', lead.id);
    if (nameError) throw nameError;
  }
  const summary = typeof call.summary === 'string' ? call.summary : null;
  const { error } = await db().from('calls').insert({ lead_id: lead.id, summary, raw: call, external_id: call.id });
  if (error?.code === '23505') return ok(); // Bolna sends the same call more than once
  if (error) throw error;

  console.log('Voice call stored, execution', call.id, 'lead', lead.id, `wantsLink=${yes}`, `numberGiven=${Boolean(givenNumber)}`);
  if (givenNumber) {
    await send({ lead, text: callLinkText(lead), reason: 'booking_link_after_yes' });
  } else if (yes) {
    // They said yes but no usable number was captured. No link is sent, so staff must follow up.
    await db().from('leads').update({ needs_help: true }).eq('id', lead.id);
  }
  return ok();
});

export const config = { path: '/webhooks/voice' };
