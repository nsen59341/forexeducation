import { execFileSync } from 'node:child_process';
import { db } from '../netlify/lib/db.js';

const NONE = '00000000-0000-0000-0000-000000000000';

export async function resetDb() {
  for (const t of ['calls', 'messages', 'bookings', 'login_attempts', 'leads']) {
    const { error } = await db().from(t).delete().neq('id', NONE);
    if (error) throw error;
  }
}

// Runs SQL inside the local database container (for checks the web API cannot make).
export function psql(sql) {
  return execFileSync('docker', ['exec', 'supabase_db_forexeducation', 'psql', '-U', 'postgres', '-t', '-A', '-c', sql], { encoding: 'utf8' }).trim();
}

// Calls a function handler directly, the way Netlify would.
export async function call(handler, path, { method = 'GET', form, cookie, ip = '1.2.3.4', params = {} } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  let body;
  if (form) {
    body = new URLSearchParams(form).toString();
    headers['content-type'] = 'application/x-www-form-urlencoded';
  }
  const res = await handler(new Request(`http://localhost:8888${path}`, { method, headers, body, redirect: 'manual' }), { ip, params });
  return { res, status: res.status, text: await res.text(), location: res.headers.get('location'), setCookie: res.headers.get('set-cookie') };
}

export async function makeLead(phone = '+919800000001') {
  const { data, error } = await db().from('leads').insert({ phone }).select('*').single();
  if (error) throw error;
  return data;
}
