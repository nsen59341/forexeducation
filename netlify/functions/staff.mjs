import { html } from '../lib/html.js';
import { db } from '../lib/db.js';
import { handle, notFound, page, redirect } from '../lib/http.js';
import { isSignedIn } from '../lib/session.js';
import { hasSampleAnswers } from '../lib/faq.js';
import { fullLabel } from '../lib/time.js';
import { send } from '../lib/channel.js';
import { bookingLink } from '../lib/inbound.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const one = (v) => (Array.isArray(v) ? v[0] : v) ?? null;
const shorten = (s) => (s.length > 80 ? `${s.slice(0, 80)}…` : s);

function badge(b) {
  if (!b) return html`<span class="badge">No call booked</span>`;
  if (b.status === 'move_requested') return html`<span class="badge wait">Waiting for a new time</span>`;
  return b.status === 'confirmed' ? html`<span class="badge ok">Confirmed</span>` : html`<span class="badge">Booked</span>`;
}

function whenText(b) {
  if (!b) return 'The lead has not picked a time yet.';
  if (b.status === 'move_requested') return `The lead is picking a new time. It was ${fullLabel(b.previous_slot_start)}.`;
  return fullLabel(b.slot_start);
}

async function leadsList() {
  const { data: leads, error } = await db().from('leads').select('id, name, phone, needs_help, bookings(slot_start, previous_slot_start, status)').order('created_at', { ascending: false });
  if (error) throw error;
  const { data: questions } = await db().from('messages').select('lead_id, body, created_at').eq('direction', 'in').order('created_at');
  const byLead = Map.groupBy(questions ?? [], (q) => q.lead_id);

  return page(html`
    <div class="page-head"><h1>Leads</h1><span class="muted">${leads.length} ${leads.length === 1 ? 'lead' : 'leads'}</span></div>
    ${leads.length ? '' : html`<div class="panel"><p>No leads yet. They appear here as soon as someone messages us.</p></div>`}
    <div class="leads">
      ${leads.map((l) => {
        const b = one(l.bookings);
        const qs = (byLead.get(l.id) ?? []).slice(-3);
        return html`<a class="lead-card" href="/staff/leads/${l.id}">
          <div class="top"><span class="name">${l.name ?? l.phone}</span>${badge(b)}${l.needs_help ? html`<span class="badge bad">Needs help</span>` : ''}</div>
          <div class="when">${whenText(b)}</div>
          ${qs.map((q) => html`<div class="q">${shorten(q.body)}</div>`)}
        </a>`;
      })}
    </div>`, { title: 'Leads', area: 'staff', wide: true });
}

async function leadDetails(id) {
  if (!UUID.test(id)) return notFound();
  const { data: lead } = await db().from('leads').select('id, name, phone, needs_help, bookings(slot_start, previous_slot_start, status)').eq('id', id).maybeSingle();
  if (!lead) return notFound();
  const { data: messages } = await db().from('messages').select('direction, body, created_at').eq('lead_id', id).order('created_at');
  const { data: calls } = await db().from('calls').select('summary, raw, created_at').eq('lead_id', id).order('created_at');
  const b = one(lead.bookings);

  return page(html`
    <a class="back" href="/staff">← All leads</a>
    <div class="page-head"><h1>${lead.name ?? 'No name yet'}</h1>${badge(b)}</div>
    ${lead.needs_help ? html`<p class="notice">This lead asked something we could not answer. Please reply to them.</p>` : ''}
    <div class="facts">
      <div class="fact"><div class="k">Phone</div><div class="v">${lead.phone}</div></div>
      <div class="fact"><div class="k">Call</div><div class="v">${whenText(b)}</div></div>
    </div>
    <div class="actions">
      ${b?.status === 'booked' ? html`<form method="post" action="/staff/leads/${lead.id}/confirm"><button class="btn" type="submit">Confirm</button></form>` : ''}
      ${b?.status === 'booked' || b?.status === 'confirmed' ? html`<form method="post" action="/staff/leads/${lead.id}/move"><button class="btn secondary" type="submit">Ask to move</button></form>` : ''}
    </div>
    ${calls?.length
      ? html`<h2 style="margin-top: 32px">Phone calls</h2>
        ${calls.map((c) => html`<div class="panel" style="margin-bottom: 12px"><div class="muted">${fullLabel(c.created_at)}</div><p>${c.summary ?? 'No summary.'}</p>${typeof c.raw?.transcript === 'string' && c.raw.transcript ? html`<div class="muted" style="white-space: pre-wrap">${c.raw.transcript}</div>` : ''}</div>`)}`
      : ''}
    <h2 style="margin-top: 32px">Messages</h2>
    <div class="chat-window"><div class="chat">
      ${(messages ?? []).map((m) => html`<div class="bubble ${m.direction === 'in' ? 'me' : ''}">${m.body}</div>`)}
    </div></div>`, { title: 'Lead', area: 'staff', wide: true });
}

async function getLead(id) {
  if (!UUID.test(id)) return null;
  const { data } = await db().from('leads').select('*').eq('id', id).maybeSingle();
  return data;
}

// Each button changes the booking with one conditional update, then sends exactly one message.
async function confirm(lead) {
  const { data } = await db().from('bookings').update({ status: 'confirmed', updated_at: new Date().toISOString() }).eq('lead_id', lead.id).eq('status', 'booked').select('slot_start');
  if (data?.length) {
    await send({ lead, text: `Good news! Your call is confirmed for ${fullLabel(data[0].slot_start)}. We look forward to speaking with you.`, reason: 'confirmed' });
  }
}

async function askToMove(lead) {
  const { data: current } = await db().from('bookings').select('slot_start, status').eq('lead_id', lead.id).maybeSingle();
  if (!current?.slot_start || !['booked', 'confirmed'].includes(current.status)) return;
  // The time is freed. The same update only succeeds if the booking has not changed since we read it.
  const { data } = await db()
    .from('bookings')
    .update({ previous_slot_start: current.slot_start, slot_start: null, status: 'move_requested', updated_at: new Date().toISOString() })
    .eq('lead_id', lead.id)
    .eq('slot_start', current.slot_start)
    .in('status', ['booked', 'confirmed'])
    .select('id');
  if (data?.length) {
    await send({ lead, text: `Hi! We need to move your call that was planned for ${fullLabel(current.slot_start)}. Please pick a new time that suits you here: ${bookingLink(lead)}`, reason: 'ask_to_move' });
  }
}

export default handle(async (req) => {
  if (!isSignedIn(req)) return redirect('/staff/sign-in');
  const path = new URL(req.url).pathname.replace(/\/$/, '') || '/';
  if (path === '/staff') return leadsList();
  const match = path.match(/^\/staff\/leads\/([^/]+)$/);
  if (match) return leadDetails(match[1]);
  const action = path.match(/^\/staff\/leads\/([^/]+)\/(confirm|move)$/);
  if (action) {
    const lead = req.method === 'POST' ? await getLead(action[1]) : null;
    if (lead) await (action[2] === 'confirm' ? confirm(lead) : askToMove(lead));
    return redirect(`/staff/leads/${action[1]}`);
  }
  return notFound();
});

export const config = { path: ['/staff', '/staff/leads/:id', '/staff/leads/:id/confirm', '/staff/leads/:id/move'] };
