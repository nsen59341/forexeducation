import { html } from '../lib/html.js';
import { db } from '../lib/db.js';
import { formData, friendly, handle, notFound, page, redirect, UserError } from '../lib/http.js';
import { dayLabel, clockLabel, fullLabel } from '../lib/time.js';
import { freeSlots } from '../lib/slots.js';
import { sendWhatsApp } from '../lib/twilio.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOTIFY_PHONE = process.env.BOOKING_NOTIFY_PHONE ?? '9874541382';
const TAKEN ='Sorry, that time was just taken. Please pick another time.';

async function getLead(token) {
  if (!UUID.test(token ?? '')) return null;
  const { data } = await db().from('leads').select('id, name, phone, token').eq('token', token).maybeSingle();
  return data;
}

async function getBooking(leadId) {
  const { data } = await db().from('bookings').select('slot_start, previous_slot_start, status').eq('lead_id', leadId).maybeSingle();
  return data;
}

function showBooking(booking) {
  const confirmed = booking.status === 'confirmed';
  return page(html`
    <div class="panel">
      <div class="done-mark">✓</div>
      <h1>${confirmed ? 'Your call is confirmed' : 'Your call is booked'}</h1>
      <p class="ok">${fullLabel(booking.slot_start)}</p>
      <p>${confirmed ? 'A member of our team will speak with you at this time.' : 'A member of our team will confirm this time soon. We will message you.'}</p>
    </div>`, { title: 'Your call' });
}

async function pickerPage(lead, booking, { error, status = 200 } = {}) {
  const slots = await freeSlots();
  const days = [];
  for (const s of slots) {
    const label = dayLabel(s);
    if (days.at(-1)?.label !== label) days.push({ label, slots: [] });
    days.at(-1).slots.push(s);
  }
  const moving = booking?.status === 'move_requested';
  return page(html`
    <div class="panel">
    <h1>${moving ? 'Pick a new time' : 'Book a call'}</h1>
    ${moving ? html`<p>We could not keep your earlier time (${fullLabel(booking.previous_slot_start)}). Please pick another time.</p>` : html`<p>Choose a time that suits you. All times are in India time (IST).</p>`}
    ${error ? html`<p class="error">${error}</p>` : ''}
    <form method="post" action="/b/${lead.token}">
      <label for="name">Your name</label>
      <input id="name" name="name" type="text" autocomplete="name" value="${lead.name ?? ''}" required maxlength="100">
      ${days.length
        ? days.map((d) => html`
            <div class="day">${d.label}</div>
            <div class="tiles">
              ${d.slots.map((s) => html`<label class="tile"><input type="radio" name="slot" value="${s.toISOString()}" required><span>${clockLabel(s)}</span></label>`)}
            </div>`)
        : html`<p>There are no free times right now. A staff member will help you soon.</p>`}
      <button class="btn block" type="submit">${moving ? 'Choose this time' : 'Book my call'}</button>
    </form>
    </div>`, { title: 'Book a call', status });
}

export default handle(async (req, context) => {
  const url = new URL(req.url);
  const lead = await getLead(context.params?.token);
  if (!lead) return friendly('This link does not work. Please use the link we sent you on WhatsApp.', 404, 'Link not found');
  const booking = await getBooking(lead.id);

  if (url.pathname.endsWith('/done')) {
    return booking?.slot_start ? showBooking(booking) : redirect(`/b/${lead.token}`);
  }

  const canPick = !booking || booking.status === 'move_requested';

  if (req.method === 'POST') {
    if (!canPick) return showBooking(booking);
    const f = await formData(req);
    const name = f.name.trim();
    if (!name || name.length > 100) return pickerPage(lead, booking, { error: 'Please type your name.', status: 400 });

    const chosen = (await freeSlots()).find((s) => s.toISOString() === f.slot);
    if (!chosen) return pickerPage(lead, booking, { error: TAKEN, status: 409 });

    const now = new Date().toISOString();
    const query = booking
      ? db().from('bookings').update({ slot_start: chosen.toISOString(), status: 'booked', updated_at: now }).eq('lead_id', lead.id).eq('status', 'move_requested').select('id')
      : db().from('bookings').insert({ lead_id: lead.id, slot_start: chosen.toISOString(), status: 'booked' }).select('id');
    const { data, error } = await query;

    if (error?.code === '23505') {
      // Either the time went to someone else, or this same lead double-tapped and already holds it.
      const now2 = await getBooking(lead.id);
      if (now2?.slot_start && new Date(now2.slot_start).getTime() === chosen.getTime()) return redirect(`/b/${lead.token}/done`);
      return pickerPage(lead, booking, { error: TAKEN, status: 409 });
    }
    if (error) throw error;
    if (!data.length) return showBooking((await getBooking(lead.id)) ?? booking);

    await db().from('leads').update({ name }).eq('id', lead.id);
    if (process.env.CHANNEL === 'twilio') {
      try {
        await sendWhatsApp(NOTIFY_PHONE, `New call booked: ${name} (${lead.phone}) on ${fullLabel(chosen)}.`);
      } catch (e) {
        console.error('Booking notification failed for lead', lead.id, e?.message);
      }
    }
    return redirect(`/b/${lead.token}/done`);
  }

  return canPick ? pickerPage(lead, booking) : showBooking(booking);
});

export const config = { path: ['/b/:token', '/b/:token/done'] };
