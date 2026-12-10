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
// Only an explicit "yes" counts. Anything else, or no such extraction, means no link.
function wantsLink(extracted) {
  for (const category of Object.values(extracted ?? {})) {
    const item = category?.['Wants booking link'];
    if (item) return [item.objective, item.subjective].some((v) => typeof v === 'string' && v.trim().toLowerCase() === 'yes');
  }
  return false;
}

// Bolna posts here when a call has finished.
export default handle(async (req) => {
  if (req.method !== 'POST') return notFound();
  if (!secretMatches(req.headers.get('x-webhook-secret'))) return new Response('Forbidden', { status: 403 });

  const call = await req.json().catch(() => null);
  if (!call || typeof call !== 'object' || call.status !== 'completed') return ok();

  const phone = normalisePhone(call.user_number);
  if (!phone || typeof call.id !== 'string') {
    console.error('Voice call stored nothing: no usable caller number, execution', call.id);
    return ok();
  }

  const lead = await findOrCreateLead(phone);
  const summary = typeof call.summary === 'string' ? call.summary : null;
  const { error } = await db().from('calls').insert({ lead_id: lead.id, summary, raw: call, external_id: call.id });
  if (error?.code === '23505') return ok(); // Bolna sends the same call more than once
  if (error) throw error;

  if (wantsLink(call.extracted_data)) {
    await send({ lead, text: callLinkText(lead), reason: 'booking_link_after_yes' });
  }
  return ok();
});

export const config = { path: '/webhooks/voice' };
