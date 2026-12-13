import { html } from '../lib/html.js';
import { db } from '../lib/db.js';
import { formData, handle, page, redirect, UserError } from '../lib/http.js';
import { isSignedIn } from '../lib/session.js';
import { HANDOFF, questions } from '../lib/faq.js';
import { send } from '../lib/channel.js';
import { callLinkText, findOrCreateLead } from '../lib/inbound.js';
import { normalisePhone } from '../lib/phone.js';

// The lines the agent says. The call page reads them aloud, so they match the Bolna agent's prompt.
const GREETING = 'Hello, you have reached Forex Educator. How can I help you?';
const ANYTHING_ELSE = 'Is there anything else I can help you with?';
const OFFER = 'Before you go, would you like me to send you a link on WhatsApp to book a call with our team?';
const ASK_NUMBER = 'Which WhatsApp number should I send it to?';
const ASK_NAME = 'And may I have your name, please?';

function callPage() {
  return page(html`
    <h1>Phone call demo</h1>
    <p class="muted">The caller speaks and the agent answers out loud. Use Chrome and allow the microphone. If the microphone does not work, type what the caller says below.</p>
    <form id="call" method="post" action="/staff/demo-call"
      data-faq="${JSON.stringify(questions)}"
      data-greeting="${GREETING}" data-anything-else="${ANYTHING_ELSE}" data-offer="${OFFER}" data-ask-number="${ASK_NUMBER}" data-ask-name="${ASK_NAME}" data-handoff="${HANDOFF}">
      <label for="phone">The caller's phone number (for our records)</label>
      <input id="phone" name="phone" type="tel" inputmode="tel" autocomplete="off" required>
      <input type="hidden" name="asked" value="">
      <input type="hidden" name="other" value="">
      <input type="hidden" name="link" value="no">
      <input type="hidden" name="whatsapp" value="">
      <input type="hidden" name="name" value="">
      <button class="btn" type="button" id="start">Start call</button>

      <div id="live" hidden>
        <div class="chat-window"><div class="chat-title">Call in progress</div><div class="chat" id="log"></div></div>
        <p class="muted" id="listening" aria-live="polite"></p>
        <label for="typed-input">Or type what the caller says</label>
        <div class="actions">
          <input id="typed-input" type="text" autocomplete="off">
          <button class="btn secondary" type="button" id="typed-send">Send</button>
        </div>
      </div>
    </form>
    <script src="/demo-call.js" defer></script>`, { title: 'Phone call demo', area: 'staff' });
}

// Ends the call. The link is sent only on Yes, and only to the number the caller gave, who becomes the lead.
async function endCall(f) {
  const callerPhone = normalisePhone(f.phone);
  if (!callerPhone) throw new UserError('That phone number does not look right. Please check it and try again.');
  const wantsLink = f.link === 'yes';
  const linkPhone = wantsLink ? normalisePhone(f.whatsapp) : null;
  if (wantsLink && !linkPhone) throw new UserError('The WhatsApp number does not look right. Please check it and try again.');

  const lead = await findOrCreateLead(linkPhone ?? callerPhone);
  const name = wantsLink ? String(f.name ?? '').trim().slice(0, 100) : '';
  if (name && !lead.name) await db().from('leads').update({ name }).eq('id', lead.id);
  const asked = String(f.asked ?? '').split('\n').filter(Boolean).slice(0, 10).map((q) => q.slice(0, 200));

  const summary = [
    'A simulated call took place.',
    asked.length ? `The caller asked: ${asked.join(' / ')}` : 'The caller asked nothing.',
    wantsLink ? 'The caller said yes to the booking link and gave a WhatsApp number for it.' : 'The caller did not want the booking link.',
  ].join(' ');
  const { error } = await db().from('calls').insert({ lead_id: lead.id, summary, raw: { source: 'sim' } });
  if (error) throw error;

  if (f.other === '1') await db().from('leads').update({ needs_help: true }).eq('id', lead.id);
  if (linkPhone) await send({ lead, text: callLinkText(lead), reason: 'booking_link_after_yes' });
  return redirect(`/staff/leads/${lead.id}`);
}

export default handle(async (req) => {
  if (!isSignedIn(req)) return redirect('/staff/sign-in');
  return req.method === 'POST' ? endCall(await formData(req)) : callPage();
});

export const config = { path: '/staff/demo-call' };
