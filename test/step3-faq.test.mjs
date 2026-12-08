import test from 'node:test';
import assert from 'node:assert/strict';
import faq from '../content/faq.json' with { type: 'json' };
import { answerQuestion, classify, HANDOFF } from '../netlify/lib/faq.js';

const cases = [
  ['How much is the course?', 0],
  ['Do I need experience?', 1],
  ['How long is the course?', 2],
  ['Are the classes online?', 3],
  ['Will I get a certificate?', 4],
];

for (const [question, index] of cases) {
  test(`answers: ${question}`, () => {
    assert.equal(answerQuestion(question).answer, faq[index].answer);
  });
}

for (const question of ['Is the price of bitcoin rising?', "What's the weather like today", 'asdf qwer', '', 'hello']) {
  test(`hands off: ${JSON.stringify(question)}`, () => {
    const r = answerQuestion(question);
    assert.equal(r.handoff, true);
    assert.equal(r.text, HANDOFF);
  });
}

test('capitalisation and punctuation do not matter', () => {
  const a = answerQuestion('HOW MUCH is the course???').answer;
  assert.equal(a, answerQuestion('how much is the course').answer);
  assert.ok(a);
});

test('the chatbot tells apart greetings, thanks, answers, booking and unknown', () => {
  const kind = (m) => classify(m).kind;
  for (const m of ['hi', 'Hello!', 'hey there', 'Good morning', 'Namaste']) assert.equal(kind(m), 'greeting', m);
  for (const m of ['thanks', 'Thank you', 'ok', 'okay thanks', 'bye']) assert.equal(kind(m), 'thanks', m);
  for (const m of ['How much is the course?', 'hi, do I need experience?', 'Will I get a certificate']) assert.equal(kind(m), 'answer', m);
  for (const m of ['I want to book a call', 'Can I schedule a meeting?', 'appointment']) assert.equal(kind(m), 'booking', m);
  for (const m of ['Is the price of bitcoin rising?', 'asdf qwer', 'Do you offer crypto signals?']) assert.equal(kind(m), 'unknown', m);
});
