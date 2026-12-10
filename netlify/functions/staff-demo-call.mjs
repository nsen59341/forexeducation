import { html } from '../lib/html.js';
import { db } from '../lib/db.js';
import { formData, handle, page, redirect, UserError } from '../lib/http.js';
import { isSignedIn } from '../lib/session.js';
import { HANDOFF, questions } from '../lib/faq.js';
import { send } from '../lib/channel.js';
import { callLinkText, findOrCreateLead } from '../lib/inbound.js';
import { normalisePhone } from '../lib/phone.js';

const GREETING = 'Hello, you have reached Client Instants. How can I help you?';
const OFFER = 'Would you like me to send you a link on WhatsApp to book a call with our team?';
const ASK_NUMBER = 'Sure. Which WhatsApp number should I send it to?';

function callPage() {
  return page(html`
    <h1>Simulated phone call</h1>
    <p class="muted">A stand-in for the voice agent. Your browser speaks for the agent, and you tap what the caller asks. Turn your sound on.</p>
    <form id="call" method="post" action="/staff/demo-call" data-greeting="${GREETING}" data-offer="${OFFER}" data-handoff="${HANDOFF}" data-ask-number="${ASK_NUMBER}">
      <label for="phone">The caller's phone number</label>
      <input id="phone" name="phone" type="tel" inputmode="tel" autocomplete="off" required>
      <input type="hidden" name="asked" value="">
      <input type="hidden" name="other" value="">
      <button class="btn" type="button" id="start">Start call</button>

      <div id="live" hidden>
        <div class="chat-window"><div class="chat-title">Call in progress</div><div class="chat" id="log"></div></div>
        <h2 style="margin-top: 24px">The caller asks…</h2>
        <div class="actions">
          ${questions.map((q) => html`<button class="btn secondary" type="button" data-answer="${q.answer}">${q.question}</button>`)}
          <button class="btn secondary" type="button" id="other-question">Something else</button>
        </div>
        <div id="offer" hidden>
          <h2 style="margin-top: 24px">The caller says…</h2>
          <div class="actions">
            <button class="btn" type="button" id="yes">Yes, send the link</button>
            <button class="btn secondary" type="submit" name="link" value="no" formnovalidate>No, thanks</button>
          </div>
        </div>
        <div id="send-to" hidden>
          <label for="whatsapp" style="margin-top: 24px">The WhatsApp number the caller gives</label>
          <input id="whatsapp" name="whatsapp" type="tel" inputmode="tel" autocomplete="off">
          <button class="btn" type="submit" name="link" value="yes">Send the link to this number</button>
        </div>
      </div>
    </form>
    <script src="/demo-call.js" defer></script>`, { title: 'Simulated call', area: 'staff' });
}

// Ends the call. The link is sent only on Yes, and only to the number the caller gave, who becomes the lead.
async function endCall(f) {
  const callerPhone = normalisePhone(f.phone);
  if (!callerPhone) throw new UserError('That phone number does not look right. Please check it and try again.');
  const wantsLink = f.link === 'yes';
  const linkPhone = wantsLink ? normalisePhone(f.whatsapp) : null;
  if (wantsLink && !linkPhone) throw new UserError('The WhatsApp number does not look right. Please check it and try again.');

  const lead = await findOrCreateLead(linkPhone ?? callerPhone);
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
