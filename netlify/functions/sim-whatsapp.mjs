import { html } from '../lib/html.js';
import { db } from '../lib/db.js';
import { formData, handle, notFound, page, redirect } from '../lib/http.js';
import { handleInbound } from '../lib/inbound.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Only our own messages carry links, so only they are turned into links.
function withLinks(text) {
  return text.split(/(https?:\/\/\S+)/).map((part, i) => (i % 2 ? html`<a href="${part}">${part}</a>` : part));
}

export default handle(async (req) => {
  if (process.env.CHANNEL !== 'sim') return notFound();
  const url = new URL(req.url);

  if (req.method === 'POST') {
    const f = await formData(req);
    const { lead } = await handleInbound({ phone: f.phone, text: f.message });
    return redirect(`/sim/whatsapp?c=${lead.token}`);
  }

  const token = url.searchParams.get('c');
  let lead = null;
  let messages = [];
  if (token && UUID.test(token)) {
    const { data } = await db().from('leads').select('id, phone, token').eq('token', token).maybeSingle();
    lead = data;
    if (lead) {
      const res = await db().from('messages').select('direction, body, created_at').eq('lead_id', lead.id).order('created_at');
      messages = res.data ?? [];
    }
  }

  return page(html`
    <h1>Chat with us</h1>
    <p class="muted">This is a test chat that stands in for WhatsApp.</p>
    <div class="chat-window">
      <div class="chat-title">WhatsApp (simulated)</div>
      <div class="chat">
        ${messages.length
          ? messages.map((m) => html`<div class="bubble ${m.direction === 'in' ? 'me' : ''}">${m.direction === 'out' ? withLinks(m.body) : m.body}</div>`)
          : html`<p class="chat-empty">Say hello, or ask a question such as "How much is the course?"</p>`}
      </div>
      <form class="chat-form" method="post" action="/sim/whatsapp">
        ${lead
          ? html`<input type="hidden" name="phone" value="${lead.phone}">`
          : html`<label for="phone">Your WhatsApp number</label><input id="phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" required>`}
        <label for="message">Message</label>
        <input id="message" name="message" type="text" required>
        <button class="btn block" type="submit">Send</button>
      </form>
    </div>`, { title: 'Chat with us' });
});

export const config = { path: '/sim/whatsapp' };
