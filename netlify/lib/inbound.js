import { db } from './db.js';
import { send } from './channel.js';
import { classify, HANDOFF, suggestions } from './faq.js';
import { normalisePhone } from './phone.js';
import { UserError } from './http.js';

export const bookingLink = (lead) => `${process.env.PUBLIC_BASE_URL}/b/${lead.token}`;

// What a caller who said yes to the link is sent, for both the simulated and the real voice call.
export const callLinkText = (lead) => `Thanks for calling XYZ Forex education! You can pick a time for a call with our team here: ${bookingLink(lead)}`;

export async function findOrCreateLead(phone) {
  const { error } = await db().from('leads').upsert({ phone }, { onConflict: 'phone', ignoreDuplicates: true });
  if (error) throw error;
  const { data, error: e2 } = await db().from('leads').select('*').eq('phone', phone).single();
  if (e2) throw e2;
  return data;
}

// A lead wrote to us. Store it, and reply like a simple chatbot: greet, answer, or offer the booking link.
export async function handleInbound({ phone: rawPhone, text, externalId = null, channel = 'sim', inline }) {
  const phone = normalisePhone(rawPhone);
  if (!phone) throw new UserError('That phone number does not look right. Please check it and try again.');
  const body = String(text ?? '').trim();
  if (!body) throw new UserError('Please type a message first.');

  const lead = await findOrCreateLead(phone);

  const { data: inbound, error } = await db()
    .from('messages')
    .insert({ lead_id: lead.id, direction: 'in', channel, body, external_id: externalId })
    .select('id')
    .single();
  if (error?.code === '23505') return { lead, duplicate: true };
  if (error) throw error;

  const intent = classify(body);
  if (intent.kind === 'unknown') await db().from('leads').update({ needs_help: true }).eq('id', lead.id);

  // Only the request that sets first_reply_sent_at while it is still empty may send the first reply.
  const { data: claimed } = await db()
    .from('leads')
    .update({ first_reply_sent_at: new Date().toISOString() })
    .eq('id', lead.id)
    .is('first_reply_sent_at', null)
    .select('id');
  const isFirst = claimed?.length > 0;

  const link = bookingLink(lead);
  const reply = {
    greeting: `Hi! Welcome to XYZ Forex education. What would you like to know?\n\nYou can ask me things like:\n${suggestions.map((q) => `• ${q}`).join('\n')}`,
    thanks: "You're welcome! If you have any other questions, just ask.",
    answer: `${intent.text}\n\nIs there anything else I can help you with?`,
    booking: `Sure! You can pick a time for a call with our team here: ${link}`,
    unknown: `Sorry, I do not have an answer for that. ${HANDOFF}\n\nYou can also pick a time for a call with our team here: ${link}`,
  }[intent.kind];

  await send({ lead, text: reply, reason: isFirst ? 'first_reply' : 'answer', inboundMessageId: inbound.id, inline });
  return { lead, duplicate: false };
}
