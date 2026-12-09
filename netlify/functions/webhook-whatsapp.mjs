import { formData, handle, notFound, UserError } from '../lib/http.js';
import { handleInbound } from '../lib/inbound.js';
import { validSignature } from '../lib/twilio.js';

const EMPTY_REPLY = () => new Response('<Response/>', { status: 200, headers: { 'Content-Type': 'text/xml' } });

// Twilio posts here when a lead writes to the sandbox number.
export default handle(async (req) => {
  if (process.env.CHANNEL !== 'twilio' || req.method !== 'POST') return notFound();

  const f = await formData(req);
  // The URL Twilio signed is the public one, not the address this function sees.
  const url = `${process.env.PUBLIC_BASE_URL.replace(/\/$/, '')}/webhooks/whatsapp`;
  if (!validSignature(url, f, req.headers.get('x-twilio-signature'), process.env.TWILIO_AUTH_TOKEN)) {
    return new Response('Forbidden', { status: 403 });
  }

  try {
    await handleInbound({ phone: f.From, text: f.Body, externalId: f.MessageSid, channel: 'whatsapp' });
  } catch (e) {
    // A picture with no text, or an odd number: nothing to answer, and Twilio must not send it again.
    if (!(e instanceof UserError)) throw e;
  }
  return EMPTY_REPLY();
});

export const config = { path: '/webhooks/whatsapp' };
