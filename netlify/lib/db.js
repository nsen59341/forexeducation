import { createClient } from '@supabase/supabase-js';

let client;

// One client for the whole function instance. It uses the secret key, so it must never reach a browser.
export function db() {
  client ??= createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

const TABLES = ['leads', 'messages', 'bookings', 'calls', 'login_attempts'];

export async function databaseStatus() {
  try {
    // A real read, not a HEAD request: supabase-js reports no error for a failed HEAD, so a missing table would look fine.
    const results = await Promise.all(TABLES.map((t) => db().from(t).select('id').limit(1)));
    return results.every((r) => !r.error && r.status < 400);
  } catch {
    return false;
  }
}
