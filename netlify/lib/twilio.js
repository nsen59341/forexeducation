import { createHmac, timingSafeEqual } from 'node:crypto';

// Twilio signs the full public URL plus every form field (sorted by name, name then value) with the auth token.
export function twilioSignature(url, params, authToken) {
  const data = Object.keys(params).sort().reduce((s, k) => s + k + params[k], url);
  return createHmac('sha1', authToken).update(data).digest('base64');
}

export function validSignature(url, params, header, authToken) {
  if (!header || !authToken) return false;
  const expected = Buffer.from(twilioSignature(url, params, authToken));
  const given = Buffer.from(header);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const whatsapp = (number) => `whatsapp:${number.replace(/^whatsapp:/i, '')}`;

// Sends one WhatsApp message. Throws if Twilio refuses it.
export async function sendWhatsApp(to, text) {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_WHATSAPP_FROM: from } = process.env;
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ From: whatsapp(from), To: whatsapp(to), Body: text }),
  });
  if (!res.ok) {
    // Twilio's error code says why (twilio.com/docs/api/errors/<code>). Its message can contain phone numbers, so only the code is kept.
    const { code } = await res.json().catch(() => ({}));
    throw new Error(`Twilio send failed with status ${res.status}, error code ${code ?? 'unknown'}`);
  }
}
