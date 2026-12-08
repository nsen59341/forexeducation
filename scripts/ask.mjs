import { answerQuestion } from '../netlify/lib/faq.js';

const question = process.argv.slice(2).join(' ');
console.log(answerQuestion(question).text);
