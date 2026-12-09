import { db } from './db.js';
import { sendWhatsApp } from './twilio.js';

export const REASONS = ['first_reply', 'answer', 'booking_link_after_yes', 'confirmed', 'ask_to_move'];
const ONLY_WHEN_LEAD_WROTE = ['first_reply', 'answer'];

// The one way a message leaves the app. Every message is stored, whatever the channel.
// `inline` (an array) is passed by the WhatsApp webhook: the text is put in it to go back in Twilio's own response, not through the API.
export async function send({ lead, text, reason, inboundMessageId, inline }) {
  if (!REASONS.includes(reason)) throw new Error(`Message reason not allowed: ${reason}`);
  if (ONLY_WHEN_LEAD_WROTE.includes(reason) && !inboundMessageId) {
    throw new Error(`${reason} can only be sent in reply to a message the lead just sent`);
  }

  // CHANNEL=sim delivers nothing. The message is only stored, and the simulated chat page shows it.
  const channel = process.env.CHANNEL === 'twilio' ? 'whatsapp' : 'sim';
  if (channel === 'whatsapp' && inline) {
    inline.push(text);
  } else if (channel === 'whatsapp') {
    try {
      await sendWhatsApp(lead.phone, text);
    } catch (e) {
      // No retry. Staff see the lead as needing help, and nothing is stored because nothing was sent.
      console.error('WhatsApp send failed for lead', lead.id, e?.message);
      await db().from('leads').update({ needs_help: true }).eq('id', lead.id);
      return;
    }
  }

  const { error } = await db().from('messages').insert({
    lead_id: lead.id,
    direction: 'out',
    channel,
    reason,
    body: text,
  });
  if (error) throw error;
}
