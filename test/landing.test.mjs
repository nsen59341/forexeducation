import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The landing page is a static file (public/index.html) built with the design skill, so it is read from disk.
const page = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('the landing page has navigation, a way to start, a staff link and the steps', () => {
  assert.ok(page.includes('<header class="nav') && page.includes('<footer class="footer closing'));
  assert.ok(page.includes('href="/sim/whatsapp"') && page.includes('href="/staff/sign-in"') && page.includes('id="how"'));
  assert.ok(page.includes('How it works'));
});

test('the landing page shows no technical status and no placeholder text', () => {
  assert.ok(!page.includes('database:'));
  assert.ok(!/\[[A-Za-z][^\]]*\]/.test(page.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '')), 'a [bracketed placeholder] is left in the page');
});

test('the landing page keeps staff pages out of search engines', () => {
  assert.ok(page.includes('name="robots" content="noindex, nofollow"'));
});
