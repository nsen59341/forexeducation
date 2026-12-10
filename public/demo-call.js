// The simulated call: the browser speaks for the agent, and staff tap what the caller asks.
const form = document.getElementById('call');
const log = document.getElementById('log');
const asked = [];
let offered = false;
let sent = false;

// Speech is queued, so the offer is heard after the answer.
function say(text, who) {
  const bubble = document.createElement('div');
  bubble.className = `bubble ${who === 'caller' ? 'me' : ''}`;
  bubble.textContent = text;
  log.append(bubble);
  if (who === 'agent' && 'speechSynthesis' in window) {
    const voice = new SpeechSynthesisUtterance(text);
    voice.lang = 'en-IN';
    speechSynthesis.speak(voice);
  }
}

function ask(question, answer) {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  asked.push(question);
  form.elements.asked.value = asked.join('\n');
  say(question, 'caller');
  say(answer, 'agent');
  if (!offered) {
    offered = true;
    say(form.dataset.offer, 'agent');
  }
  document.getElementById('offer').hidden = false;
}

document.getElementById('start').addEventListener('click', (e) => {
  if (!form.elements.phone.reportValidity()) return;
  form.elements.phone.readOnly = true;
  e.target.hidden = true;
  document.getElementById('live').hidden = false;
  say(form.dataset.greeting, 'agent');
});

document.querySelectorAll('[data-answer]').forEach((b) => b.addEventListener('click', () => ask(b.textContent, b.dataset.answer)));

document.getElementById('other-question').addEventListener('click', () => {
  form.elements.other.value = '1';
  ask('Something else', form.dataset.handoff);
});

// Pressing Enter in the number box must not end the call, and a double tap on Yes must not send the link twice.
form.addEventListener('submit', (e) => {
  if (sent || !e.submitter) return e.preventDefault();
  sent = true;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
});
