const REQUIRED = ['PUBLIC_BASE_URL', 'STAFF_PASSCODE', 'SESSION_SECRET', 'CHANNEL', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY'];
const CHANNELS = ['sim'];

// Returns the names of missing or invalid variables. Never returns values.
export function envProblems() {
  const bad = REQUIRED.filter((k) => !process.env[k]);
  if (process.env.CHANNEL && !CHANNELS.includes(process.env.CHANNEL)) bad.push('CHANNEL');
  return bad;
}
