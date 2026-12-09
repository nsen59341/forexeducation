import { formData, handle, notFound, UserError } from '../lib/http.js';
import { handleInbound } from '../lib/inbound.js';
import { validSignature } from '../lib/twilio.js';

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const twiml = (texts) => new Response(`<Response>${texts.map((t) => `<Message>${xml(t)}</Message>`).join('')}</Response>`, { status: 200, headers: { 'Content-Type': 'text/xml' } });

// Twilio posts here when a lead writes to the sandbox number.
export default handle(async (req) => {
  if (process.env.CHANNEL !== 'twilio' || req.method !== 'POST') return notFound();

  const f = await formData(req);
  // The URL Twilio signed is the public one, not the address this function sees.
  const url = `${process.env.PUBLIC_BASE_URL.replace(/\/$/, '')}/webhooks/whatsapp`;
  if (!validSignature(url, f, req.headers.get('x-twilio-signature'), process.env.TWILIO_AUTH_TOKEN)) {
    return new Response('Forbidden', { status: 403 });
  }

  // With no template set, the reply goes back inside this response. Twilio's trial sandbox refuses free-form messages
  // sent through its API (error 21654), but a failure of the in-response reply only shows up in Twilio, not here.
  // With TWILIO_CONTENT_SID set, the reply is sent through the API like staff messages, and a failure is logged.
  const inline = process.env.TWILIO_CONTENT_SID ? undefined : [];
  try {
    await handleInbound({ phone: f.From, text: f.Body, externalId: f.MessageSid, channel: 'whatsapp', inline });
  } catch (e) {
    // A picture with no text, or an odd number: nothing to answer, and Twilio must not send it again.
    if (!(e instanceof UserError)) throw e;
  }
  return twiml(inline ?? []);
});

export const config = { path: '/webhooks/whatsapp' };
