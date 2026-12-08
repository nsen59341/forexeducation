// Tests never touch the real project. They use the local Supabase started with `npx supabase start`.
import { execFileSync } from 'node:child_process';

const out = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8', shell: true });
const vars = Object.fromEntries(
  out.split(/\r?\n/).map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]),
);

process.env.SUPABASE_URL = vars.API_URL;
process.env.SUPABASE_SECRET_KEY = vars.SERVICE_ROLE_KEY ?? vars.SECRET_KEY;
process.env.SUPABASE_ANON_KEY = vars.ANON_KEY ?? vars.PUBLISHABLE_KEY;
process.env.PUBLIC_BASE_URL = 'http://localhost:8888';
process.env.STAFF_PASSCODE = 'test-passcode-1234567890';
process.env.SESSION_SECRET = 'test-session-secret';
process.env.CHANNEL = 'sim';
