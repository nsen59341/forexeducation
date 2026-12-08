import { db } from './db.js';

export const REASONS = ['first_reply', 'answer', 'booking_link_after_yes', 'confirmed', 'ask_to_move'];
const ONLY_WHEN_LEAD_WROTE = ['first_reply', 'answer'];

// The one way a message leaves the app. Every message is stored, whatever the channel.
export async function send({ lead, text, reason, inboundMessageId }) {
  if (!REASONS.includes(reason)) throw new Error(`Message reason not allowed: ${reason}`);
  if (ONLY_WHEN_LEAD_WROTE.includes(reason) && !inboundMessageId) {
    throw new Error(`${reason} can only be sent in reply to a message the lead just sent`);
  }

  // CHANNEL=sim delivers nothing. The message is only stored, and the simulated chat page shows it.
  const { error } = await db().from('messages').insert({
    lead_id: lead.id,
    direction: 'out',
    channel: 'sim',
    reason,
    body: text,
  });
  if (error) throw error;
}
