import test from 'node:test';
import assert from 'node:assert/strict';
import { html } from '../netlify/lib/html.js';
import { handle, page, UserError } from '../netlify/lib/http.js';

test('html escapes interpolated values', () => {
  const evil = '<script>alert("x")</script>';
  assert.equal(String(html`<p>${evil}</p>`), '<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</p>');
});

test('html escapes inside attributes and lists, and keeps nested html', () => {
  const v = '"><img src=x onerror=1>';
  assert.ok(!String(html`<a title="${v}">x</a>`).includes('<img'));
  assert.equal(String(html`<ul>${['<b>', html`<i>ok</i>`].map((x) => html`<li>${x}</li>`)}</ul>`), '<ul><li>&lt;b&gt;</li><li><i>ok</i></li></ul>');
});

test('every response carries the security headers', () => {
  const res = page(html`<p>hi</p>`);
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('an unexpected error gives a friendly page and no stack trace', async () => {
  const res = await handle(async () => { throw new Error('secret detail at /home/x/file.js:12'); })(new Request('http://x/'));
  const text = await res.text();
  assert.equal(res.status, 500);
  assert.ok(!text.includes('secret detail') && !text.includes('.js') && !text.includes('Error'));
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('a user error shows its own friendly message', async () => {
  const res = await handle(async () => { throw new UserError('Please type your name.'); })(new Request('http://x/'));
  assert.ok((await res.text()).includes('Please type your name.'));
});

test('a missing environment variable gives the friendly page and never shows a value', async () => {
  const saved = process.env.STAFF_PASSCODE;
  delete process.env.STAFF_PASSCODE;
  const res = await handle(async () => page(html`ok`))(new Request('http://x/'));
  process.env.STAFF_PASSCODE = saved;
  const text = await res.text();
  assert.equal(res.status, 503);
  assert.ok(!text.includes('STAFF_PASSCODE') && !text.includes(saved));
});

test('CHANNEL has no default', async () => {
  const saved = process.env.CHANNEL;
  delete process.env.CHANNEL;
  const res = await handle(async () => page(html`ok`))(new Request('http://x/'));
  process.env.CHANNEL = saved;
  assert.equal(res.status, 503);
});
