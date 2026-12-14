// محاكاة لاعب واقعي: يعرف الحقائق المشهورة، يقول «ما عارف» عن الدقيق، ويخطئ أحياناً.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { characters } = require('../src/seed-data.js');
const engine = require('../src/engine.js');
const { valueOf } = require('../src/questions.js');

// بذرة عشوائية ثابتة لقابلية التكرار
let seed = 42;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

function playerAnswer(target, qid) {
  const v = valueOf(target, qid);
  if (v === null) return 'dont_know';
  const knowP = qid.startsWith('sig:') ? 0.7 : qid === 'alive' || qid === 'male' || qid.startsWith('field_') ? 0.97
    : qid.startsWith('era_') ? 0.75 : qid.startsWith('region_') ? 0.55 : 0.8;
  if (rand() > knowP) return 'dont_know';
  const errP = qid.startsWith('region_') || qid.startsWith('era_') ? 0.1 : 0.04;
  const truth = rand() < errP ? !v : v;
  if (rand() < 0.15) return truth ? 'probably_yes' : 'probably_no';
  return truth ? 'yes' : 'no';
}

export function simulate(roundsPerChar = 20, verbose = false) {
  let announced = 0, correct = 0, giveUp = 0, totalQ = 0, repeats = 0;
  const traces = {};
  for (const target of characters) {
    for (let r = 0; r < roundsPerChar; r++) {
      let state = { answers: [], confirmationFor: null, confirmationMatches: 0, pendingConfirmationFor: null };
      const seen = new Set();
      while (true) {
        const step = engine.nextStep(characters, state);
        if (step.type === 'announce') {
          announced++; totalQ += state.answers.length;
          if (step.character.slug === target.slug) correct++;
          if (verbose && r === 0 && ['عبد الفتاح البرهان', 'محمد وردي', 'هيثم مصطفى'].includes(target.name)) {
            traces[target.name] = state.answers.map((a) => a.questionId + '=' + a.answer).join(' -> ') + ' => ' + step.character.name;
          }
          break;
        }
        if (step.type === 'give_up') { giveUp++; totalQ += state.answers.length; break; }
        if (seen.has(step.question.id)) repeats++;
        seen.add(step.question.id);
        state.pendingConfirmationFor = step.confirmation ? step.confirmationFor : null;
        state = engine.applyAnswer(characters, state, step.question.id, playerAnswer(target, step.question.id));
      }
    }
  }
  const rounds = characters.length * roundsPerChar;
  return {
    characters: characters.length, rounds, announced, correct, giveUp, repeats,
    announceRate: +(announced / rounds * 100).toFixed(1),
    announceAccuracy: announced ? +(correct / announced * 100).toFixed(2) : 0,
    avgQuestions: +(totalQ / rounds).toFixed(1), traces,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const res = simulate(20, true);
  console.log(JSON.stringify(res, null, 1));
}
