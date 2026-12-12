import faq from '../../content/faq.json' with { type: 'json' };

export const HANDOFF = 'A staff member will help you soon.';

// An answer needs a clear winner: the question's words must mostly be keywords of one entry.
const MIN_SHARE = 0.5;

const STOPWORDS = new Set(
  'a an the is are was were am be do does did i you your my me we our us to of in on for and or it its this that can could will would should how what when where who which why there have has had need get with about at by from as if so please course courses tell'.split(' '),
);

function words(text) {
  return String(text)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}

const entries = faq.map((e) => ({ ...e, keys: new Set(words(e.keywords.join(' '))) }));

export function hasSampleAnswers() {
  return faq.some((e) => e.sample);
}

// Returns { answer } or { handoff: true }. Never guesses.
export function answerQuestion(question) {
  const tokens = [...new Set(words(question).filter((w) => !STOPWORDS.has(w)))];
  if (!tokens.length) return { handoff: true, text: HANDOFF };

  const scored = entries
    .map((e) => ({ e, hits: tokens.filter((t) => e.keys.has(t)).length }))
    .sort((a, b) => b.hits - a.hits);
  const [best, second] = scored;

  const clearWinner = best.hits > 0 && best.hits > (second?.hits ?? 0);
  if (clearWinner && best.hits / tokens.length >= MIN_SHARE) return { answer: best.e.answer, text: best.e.answer };
  return { handoff: true, text: HANDOFF };
}

const GREETINGS = new Set('hi hello hey hii helo namaste namaskar hola yo good morning afternoon evening there sir madam team'.split(' '));
const THANKS = new Set('thanks thank you thx ok okay great cool fine bye goodbye got it perfect nice'.split(' '));
const BOOKING = new Set('book booking appointment schedule call talk speak meet meeting slot callback'.split(' '));

export const suggestions = faq.slice(0, 3).map((e) => e.question);
export const questions = faq.map((e) => ({ question: e.question, answer: e.answer, keywords: e.keywords }));

// Works out what the lead wants, the way a simple chatbot would. Returns { kind, text? }.
// kinds: greeting | thanks | answer | booking | unknown
export function classify(message) {
  const all = words(message);
  if (all.length && all.every((w) => GREETINGS.has(w))) return { kind: 'greeting' };
  if (all.length && all.every((w) => THANKS.has(w) || GREETINGS.has(w))) return { kind: 'thanks' };

  const found = answerQuestion(message);
  if (!found.handoff) return { kind: 'answer', text: found.answer };
  if (all.some((w) => BOOKING.has(w))) return { kind: 'booking' };
  return { kind: 'unknown' };
}
