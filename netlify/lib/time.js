// All times are shown in India Standard Time (UTC+5:30, no clock changes), whatever the viewer's device says.
const ZONE = 'Asia/Kolkata';
const dayFmt = new Intl.DateTimeFormat('en-IN', { timeZone: ZONE, weekday: 'long', day: 'numeric', month: 'long' });
const clockFmt = new Intl.DateTimeFormat('en-IN', { timeZone: ZONE, hour: 'numeric', minute: '2-digit', hour12: true });

export const dayLabel = (d) => dayFmt.format(new Date(d));
export const clockLabel = (d) => `${clockFmt.format(new Date(d))}`.toUpperCase();
export const fullLabel = (d) => `${dayLabel(d)}, ${clockLabel(d)} IST`;
