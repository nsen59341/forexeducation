// Returns the number as +<digits> (E.164), or null if it cannot be one.
export function normalisePhone(input) {
  const cleaned = String(input ?? '').replace(/^whatsapp:/i, '').replace(/[\s-]/g, '');
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^\+\d{8,15}$/.test(cleaned)) return cleaned;
  return null;
}
