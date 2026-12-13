// The simulated call. The caller speaks (or types), the agent answers out loud, and the flow follows the Bolna agent's prompt.
const form = document.getElementById('call');
const log = document.getElementById('log');
const listeningEl = document.getElementById('listening');
const typedInput = document.getElementById('typed-input');
const questions = JSON.parse(form.dataset.faq);
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
const asked = [];
let recognition = null;
let finishListening = null;
let sent = false;

const WORDS = { zero: '0', oh: '0', o: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' };
const BOOK = /\b(book|booking|appointment|call me|talk to someone|speak to someone)\b/i;
const DONE = /\b(no|nope|nothing|that'?s all|that is all|that'?s it|all good|thanks|thank you|okay|ok|bye|i'?m good)\b/i;
const YES = /\b(yes|yeah|yep|yup|sure|correct|right|please)\b/i;
const NO = /\b(no|nope|not|wrong|incorrect)\b/i;

// Words as the matcher sees them: lower case, a plural 's' removed, as in netlify/lib/faq.js.
const stem = (w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const tokens = (text) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(stem);
const entries = questions.map((q) => ({ ...q, keys: new Set(q.keywords.map(stem)) }));

// The FAQ entry the caller's words are about, or null. It needs one clear winner, as on WhatsApp.
function matchQuestion(text) {
  const words = new Set(tokens(text));
  const scored = entries.map((e) => ({ e, hits: [...words].filter((w) => e.keys.has(w)).length })).sort((a, b) => b.hits - a.hits);
  const [best, second] = scored;
  return best && best.hits > 0 && best.hits > (second?.hits ?? 0) ? best.e : null;
}

// Spoken or typed digits to a number string, so "nine eight seven six" and "9876" both work.
function digitsFrom(text) {
  return tokens(text).map((w) => (/^\d+$/.test(w) ? w : (WORDS[w] ?? ''))).join('');
}

function show(text, who) {
  const bubble = document.createElement('div');
  bubble.className = `bubble ${who === 'caller' ? 'me' : ''}`;
  bubble.textContent = text;
  log.append(bubble);
  bubble.scrollIntoView({ block: 'end' });
}

// The agent speaks one line and waits until it has finished, so the microphone does not hear the agent.
function say(text) {
  show(text, 'agent');
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();
    const line = new SpeechSynthesisUtterance(text);
    line.lang = 'en-IN';
    line.rate = 0.95;
    const timer = setTimeout(resolve, text.length * 80 + 2000);
    line.onend = line.onerror = () => {
      clearTimeout(timer);
      resolve();
    };
    speechSynthesis.speak(line);
  });
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The microphone must not open while the agent's voice is still playing, or the browser hears the agent instead.
async function agentQuiet() {
  while ('speechSynthesis' in window && speechSynthesis.speaking) await pause(100);
  await pause(400);
}

// Waits for the caller: spoken words if the browser can listen, otherwise (or also) typed words. Resolves with '' on silence.
function listen() {
  listeningEl.textContent = 'Listening…';
  return new Promise((resolve) => {
    let done = false;
    const finish = (text, problem = '') => {
      if (done) return;
      done = true;
      finishListening = null;
      if (recognition) recognition.abort();
      listeningEl.textContent = problem;
      resolve((text ?? '').trim());
    };
    finishListening = finish;
    if (!SpeechRec) return;
    recognition = new SpeechRec();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (e) => finish(e.results[0][0].transcript);
    recognition.onerror = (e) => {
      if (e.error === 'not-allowed') finish('', 'Microphone blocked. Allow it in Chrome, or type below.');
      else finish('', 'Nothing heard.');
    };
    recognition.onend = () => finish('', 'Nothing heard.');
    agentQuiet().then(() => {
      if (!done) recognition.start();
    });
  });
}

// Ends the call. Only the link answer decides whether anything is sent.
function submit(number) {
  if (sent) return;
  sent = true;
  form.elements.asked.value = asked.join('\n');
  form.elements.link.value = number ? 'yes' : 'no';
  form.elements.whatsapp.value = number ?? '';
  form.submit();
}

async function goodbye(number) {
  await say('Thank you for calling Forex Educator. Goodbye.');
  submit(number);
}

// The Yes/No booking-link question. Returns the number to send to, or null.
async function offerLink() {
  await say(form.dataset.offer);
  for (let tries = 0; tries < 2; tries++) {
    const heard = await listen();
    if (!heard) continue;
    show(heard, 'caller');
    if (NO.test(heard)) {
      await say('No problem.');
      return null;
    }
    if (YES.test(heard)) return askNumber();
    await say('Sorry, should I send you the link? Please say yes or no.');
  }
  return null;
}

// Asks for the WhatsApp number, reads it back, and returns it once the caller confirms.
async function askNumber() {
  await say(form.dataset.askNumber);
  for (let tries = 0; tries < 3; tries++) {
    const digits = digitsFrom(await listen());
    if (digits.length < 10) {
      await say('Sorry, I did not get the full number. Could you say it again?');
      continue;
    }
    show(digits, 'caller');
    await say(`${digits.split('').join(' ')}. Is that right?`);
    // Silence is not an answer: ask the same question again, and only "no" or a wrong answer asks for the number again.
    let answer = '';
    for (let tries = 0; tries < 3 && !answer; tries++) {
      answer = await listen();
      if (!answer) await say('Sorry, I did not hear you. Is that right? Please say yes or no.');
    }
    if (!answer) continue;
    show(answer, 'caller');
    if (YES.test(answer) && !NO.test(answer)) {
      await askName();
      return digits.length === 12 && digits.startsWith('91') ? `+${digits}` : digits;
    }
    await say('Okay, let us try the number again.');
  }
  return null;
}

// Asks for the caller's name. If nothing is heard after two tries the lead is saved without a name.
async function askName() {
  await say(form.dataset.askName);
  for (let tries = 0; tries < 2; tries++) {
    const heard = await listen();
    if (!heard) continue;
    show(heard, 'caller');
    form.elements.name.value = heard;
    return;
  }
}

// The main conversation: the caller asks, the agent answers, and it asks "anything else?" after each answer.
async function conversation() {
  await say(form.dataset.greeting);
  let silences = 0;
  let afterAnswer = false;
  while (silences < 3) {
    const heard = await listen();
    if (!heard) {
      silences++;
      if (silences < 3) await say('Sorry, I did not catch that. Could you say it again?');
      continue;
    }
    silences = 0;
    show(heard, 'caller');
    const match = matchQuestion(heard);

    if (BOOK.test(heard) || (!match && DONE.test(heard))) {
      const number = await offerLink();
      return goodbye(number);
    }
    if (match) {
      asked.push(match.question);
      await say(match.answer);
      await say(form.dataset.anythingElse);
      afterAnswer = true;
      continue;
    }
    if (afterAnswer && YES.test(heard) && !NO.test(heard)) {
      await say('Sure. What would you like to know?');
      continue;
    }
    // A question the FAQ cannot answer: the agent says so, and staff see the lead as needing help.
    asked.push(heard);
    form.elements.other.value = '1';
    await say(form.dataset.handoff);
    await say(form.dataset.anythingElse);
    afterAnswer = true;
  }
  return goodbye(null);
}

document.getElementById('start').addEventListener('click', (e) => {
  if (!form.elements.phone.reportValidity()) return;
  form.elements.phone.readOnly = true;
  e.target.hidden = true;
  document.getElementById('live').hidden = false;
  conversation();
});

// Typed words go to the same place as spoken ones.
function sendTyped() {
  const text = typedInput.value.trim();
  if (!text) return;
  typedInput.value = '';
  if (finishListening) finishListening(text);
}
document.getElementById('typed-send').addEventListener('click', sendTyped);
typedInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    sendTyped();
  }
});

// Enter in the phone box must not submit the call before it starts.
form.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target !== typedInput) e.preventDefault();
});
