import { html, layout } from './html.js';
import { envProblems } from './env.js';

const HEADERS = {
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
};

export class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function page(body, { status = 200, title = 'Welcome', headers = {}, ...look } = {}) {
  return new Response(String(layout(title, body, look)), {
    status,
    headers: { ...HEADERS, 'Content-Type': 'text/html; charset=utf-8', ...headers },
  });
}

export function redirect(location, headers = {}) {
  return new Response(null, { status: 303, headers: { ...HEADERS, Location: location, ...headers } });
}

export function friendly(message, status = 200, title = 'Sorry') {
  return page(html`<div class="panel narrow"><h1>${title}</h1><p>${message}</p><p><a class="btn" href="/">Go to the home page</a></p></div>`, { status, title });
}

export function notFound() {
  return friendly('We could not find that page. If you were sent a link on WhatsApp, please use that link again.', 404, 'Page not found');
}

// Wraps every function: checks the environment, and turns any failure into a short friendly page.
export function handle(fn) {
  return async (req, context = {}) => {
    try {
      const bad = envProblems();
      if (bad.length) {
        console.error('Missing or invalid environment variables:', bad.join(', '));
        return friendly('Something is not set up yet. Please try again in a little while.', 503);
      }
      return await fn(req, context);
    } catch (e) {
      if (e instanceof UserError) return friendly(e.message, e.status);
      console.error('Unexpected error:', e?.name, e?.code);
      return friendly('Something went wrong on our side. Please try again in a moment.', 500);
    }
  };
}

export async function formData(req) {
  const fd = await req.formData();
  return Object.fromEntries([...fd.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : '']));
}
