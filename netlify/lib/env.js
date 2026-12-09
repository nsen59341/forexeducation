const REQUIRED = ['PUBLIC_BASE_URL', 'STAFF_PASSCODE', 'SESSION_SECRET', 'CHANNEL', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY'];
const TWILIO = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_WHATSAPP_FROM'];
const CHANNELS = ['sim', 'twilio'];

// Returns the names of missing or invalid variables. Never returns values.
export function envProblems() {
  const bad = REQUIRED.filter((k) => !process.env[k]);
  if (process.env.CHANNEL && !CHANNELS.includes(process.env.CHANNEL)) bad.push('CHANNEL');
  if (process.env.CHANNEL === 'twilio') bad.push(...TWILIO.filter((k) => !process.env[k]));
  return bad;
}
