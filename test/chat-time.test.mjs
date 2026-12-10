import test from 'node:test';
import assert from 'node:assert/strict';
import { chatLog } from '../netlify/lib/html.js';
import { chatDay } from '../netlify/lib/time.js';

// 10 December 2026, 11:00 in India (05:30 UTC).
const NOW = new Date('2026-12-10T05:30:00Z');

test('a day is labelled Today, Yesterday, or its date, in India time', () => {
  assert.equal(chatDay('2026-12-10T04:15:00Z', NOW), 'Today');
  assert.equal(chatDay('2026-12-09T09:00:00Z', NOW), 'Yesterday');
  assert.equal(chatDay('2026-12-04T09:00:00Z', NOW), '4 December 2026');
  // 20:30 UTC on the 9th is already 02:00 on the 10th in India.
  assert.equal(chatDay('2026-12-09T20:30:00Z', NOW), 'Today');
});

test('each message shows its time in IST, and a label appears only when the day changes', () => {
  const messages = [
    { direction: 'in', body: 'Hi', created_at: '2026-12-09T04:15:00Z' },
    { direction: 'out', body: 'Hello!', created_at: '2026-12-09T04:15:30Z' },
    { direction: 'in', body: 'Price?', created_at: '2026-12-10T04:15:00Z' },
  ];
  const out = String(chatLog(messages, undefined, NOW));
  assert.equal(out.match(/day-chip/g).length, 2);
  assert.ok(out.indexOf('Yesterday') < out.indexOf('Hi') && out.indexOf('Today') > out.indexOf('Hello!'));
  assert.equal(out.match(/9:45 AM/g).length, 3);
  assert.equal(out.match(/class="bubble me"/g).length, 2);
});

test('message text is escaped, and an empty chat is empty', () => {
  const out = String(chatLog([{ direction: 'in', body: '<script>x</script>', created_at: '2026-12-10T04:15:00Z' }], undefined, NOW));
  assert.ok(out.includes('&lt;script&gt;') && !out.includes('<script>'));
  assert.equal(String(chatLog([], undefined, NOW)), '');
});
