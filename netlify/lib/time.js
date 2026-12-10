// All times are shown in India Standard Time (UTC+5:30, no clock changes), whatever the viewer's device says.
const ZONE = 'Asia/Kolkata';
const dayFmt = new Intl.DateTimeFormat('en-IN', { timeZone: ZONE, weekday: 'long', day: 'numeric', month: 'long' });
const clockFmt = new Intl.DateTimeFormat('en-IN', { timeZone: ZONE, hour: 'numeric', minute: '2-digit', hour12: true });

export const dayLabel = (d) => dayFmt.format(new Date(d));
export const clockLabel = (d) => `${clockFmt.format(new Date(d))}`.toUpperCase();
export const fullLabel = (d) => `${dayLabel(d)}, ${clockLabel(d)} IST`;

// The label above a day's messages in a chat, as WhatsApp shows it: Today, Yesterday, or the date.
const keyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE });
const dateFmt = new Intl.DateTimeFormat('en-IN', { timeZone: ZONE, day: 'numeric', month: 'long', year: 'numeric' });
export function chatDay(d, now = new Date()) {
  const key = keyFmt.format(new Date(d));
  if (key === keyFmt.format(now)) return 'Today';
  if (key === keyFmt.format(new Date(now.getTime() - 24 * 60 * 60 * 1000))) return 'Yesterday';
  return dateFmt.format(new Date(d));
}
