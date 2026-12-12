import { chatDay, clockLabel } from './time.js';

// Every page is built with this helper. Interpolated values are escaped unless they came from html`` or raw().
class Safe {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ESC[c]);

function render(v) {
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  if (v === null || v === undefined || v === false) return '';
  return esc(v);
}

export function html(strings, ...values) {
  let out = '';
  strings.forEach((s, i) => {
    out += s;
    if (i < values.length) out += render(values[i]);
  });
  return new Safe(out);
}

export const raw = (s) => new Safe(String(s));

// The bubbles of a conversation: a day label whenever the day changes, and the time under each message.
// Messages from the lead are on the right. `bodyOf` lets a page turn its own messages' links into links.
export function chatLog(messages, bodyOf = (m) => m.body, now = new Date()) {
  let day = null;
  return messages.map((m) => {
    const label = chatDay(m.created_at, now);
    const chip = label === day ? '' : html`<div class="day-chip">${label}</div>`;
    day = label;
    return html`${chip}<div class="bubble ${m.direction === 'in' ? 'me' : ''}">${bodyOf(m)}<span class="stamp">${clockLabel(m.created_at)}</span></div>`;
  });
}

const SITE = 'XYZ Forex Education';

function header(area) {
  const nav =
    area === 'site'
      ? html`<nav class="nav" aria-label="Main"><a class="hide-sm" href="/#how">How it works</a><a class="nav-button" href="/staff/sign-in">Staff sign in</a></nav>`
      : area === 'staff'
        ? html`<nav class="nav" aria-label="Staff"><a href="/staff" aria-current="page">Leads</a><a href="/staff/demo-call">Demo call</a></nav>`
        : '';
  return html`<header class="site-header"><div class="bar"><a class="brand" href="/"><span class="mark" aria-hidden="true"></span>${SITE}</a>${nav}</div></header>`;
}

function footer(area) {
  return html`<footer class="site-footer"><div class="bar"><span>&copy; ${new Date().getFullYear()} ${SITE}. All times are in India time (IST).</span>${area === 'staff' ? '' : html`<a href="/staff/sign-in">Staff sign in</a>`}</div></footer>`;
}

// area: "site" (landing page), "plain" (lead pages and sign-in), "staff" (signed-in screens)
export function layout(title, body, { area = 'plain', wide = false, bare = false } = {}) {
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${title} · ${SITE}</title>
<link rel="stylesheet" href="/app.css">
</head>
<body>
${header(area)}
${bare ? html`<main>${body}</main>` : html`<main class="wrap ${wide ? 'wide' : ''}">${body}</main>`}
${footer(area)}
</body>
</html>`;
}
