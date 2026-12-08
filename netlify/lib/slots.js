import config from '../../content/config.json' with { type: 'json' };
import { db } from './db.js';

const OFFSET_MS = 330 * 60000; // IST = UTC+5:30

// All bookable start times from the configured hours, as Dates. Shifting by the offset lets UTC fields read as IST clock time.
export function generateSlots(now = new Date()) {
  const ist = new Date(now.getTime() + OFFSET_MS);
  const [sh, sm] = config.start.split(':').map(Number);
  const [eh, em] = config.end.split(':').map(Number);
  const first = sh * 60 + sm;
  const last = eh * 60 + em;
  const earliest = now.getTime() + config.min_notice_minutes * 60000;
  const slots = [];

  for (let d = 0; d <= config.days_ahead; d++) {
    const day = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + d));
    if (!config.days.includes(day.getUTCDay())) continue;
    for (let m = first; m + config.slot_minutes <= last; m += config.slot_minutes) {
      const start = day.getTime() + m * 60000 - OFFSET_MS;
      if (start >= earliest) slots.push(new Date(start));
    }
  }
  return slots;
}

export async function takenSlots(now = new Date()) {
  const { data, error } = await db().from('bookings').select('slot_start').not('slot_start', 'is', null).gte('slot_start', now.toISOString());
  if (error) throw error;
  return new Set(data.map((b) => new Date(b.slot_start).getTime()));
}

export async function freeSlots(now = new Date()) {
  const taken = await takenSlots(now);
  return generateSlots(now).filter((s) => !taken.has(s.getTime()));
}
