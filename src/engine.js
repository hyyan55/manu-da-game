'use strict';
// محرك هجين: ترشيح احتمالي حتمي من الصفات. الذكاء الاصطناعي (في طبقة التطبيق)
// يختار/يصيغ فقط من بين أسئلة مرشحة يولّدها هذا المحرك، ولا يخترع مرشحاً.
const { QUESTIONS, QUESTION_BY_ID, valueOf } = require('./questions');
const { BANNED_TRAITS } = require('./question-policy');
const { genderizeText } = require('./gender');

const CONFIG = {
  maxQuestions: 40, minQuestions: 10, announceProbability: 0.72,
  announceMargin: 0.35,
  confirmationTrigger: 0.45, confirmationsRequired: 2,
  maxConfirmationAttempts: 4, confirmationCooldown: 3,
  strengthYes: 0.93, strengthProbably: 0.80,
  // المواصلة بعد إعلان خاطئ: +10 أسئلة لكل إعلان مرفوض، بحد أقصى إجمالي 60
  extraQuestionsPerReject: 10, absoluteMaxQuestions: 60, minQuestionsAfterReject: 2,
};

// حد الأسئلة الفعلي للجولة: يمتد مع كل إعلان خاطئ يرفضه اللاعب
function effectiveMaxQuestions(state) {
  const rejects = (state.excludedSlugs || []).length;
  return Math.min(CONFIG.absoluteMaxQuestions,
    CONFIG.maxQuestions + rejects * CONFIG.extraQuestionsPerReject);
}

// قابلية معرفة اللاعب العادي بالسؤال: نفضّل ما يستطيع الإجابة عنه بثقة
function knowability(qid) {
  if (qid.startsWith('region_')) return 0.6;
  if (qid.startsWith('era_')) return 0.8;
  return 1;
}

// صفة لا تنطبق إلا على شخصية واحدة في القائمة سؤالها معلومة مباشرة
// تكشف صاحبها، فلا تُسأل أبداً ولو بقيت في قاعدة البيانات
const traitFreqCache = new WeakMap();
function isAskable(characters, qid) {
  if (!qid.startsWith('trait_')) return true;
  const trait = qid.slice(6);
  if (BANNED_TRAITS.has(trait)) return false;
  let freq = traitFreqCache.get(characters);
  if (!freq) {
    freq = new Map();
    for (const c of characters) for (const t of c.traits || [])
      freq.set(t, (freq.get(t) || 0) + 1);
    traitFreqCache.set(characters, freq);
  }
  return (freq.get(trait) || 0) >= 2;
}

const ANSWER_VALUE = { yes: 1, probably_yes: 0.75, dont_know: 0.5, probably_no: 0.25, no: 0 };

// مصفوفة قيم الصفات لكل قائمة شخصيات: حساب valueOf مرة واحدة،
// وتسريع التسجيل ومكسب المعلومات (نفس الحساب تماماً، بلا تغيير في النتائج)
const matrixCache = new WeakMap();
function matrixFor(characters) {
  let m = matrixCache.get(characters);
  if (m) return m;
  const qids = QUESTIONS.map((q) => q.id);
  const qIndex = new Map(qids.map((q, i) => [q, i]));
  const cols = qids.length;
  const values = new Int8Array(characters.length * cols); // -1 مجهول، 0 لا، 1 نعم
  characters.forEach((c, ci) => {
    qids.forEach((qid, qi) => {
      const v = valueOf(c, qid);
      values[ci * cols + qi] = v === null ? -1 : v ? 1 : 0;
    });
  });
  m = { qIndex, cols, values };
  matrixCache.set(characters, m);
  return m;
}
function cachedValue(character, qid) { return valueOf(character, qid); }

const LOG_P = {}; // av -> [log P(إجابة|القيمة لا), log P(إجابة|القيمة نعم)]
for (const av of [1, 0.75, 0.25, 0]) {
  const strength = { 1: CONFIG.strengthYes, 0.75: CONFIG.strengthProbably, 0.25: 1 - CONFIG.strengthProbably, 0: 1 - CONFIG.strengthYes }[av];
  LOG_P[av] = [Math.log(1 - strength), Math.log(strength)];
}

function scoreCharacters(characters, answers) {
  const { qIndex, cols, values } = matrixFor(characters);
  const terms = [];
  for (const a of answers) {
    const av = ANSWER_VALUE[a.answer];
    if (av === undefined || av === 0.5) continue;
    const qi = qIndex.get(a.questionId);
    if (qi === undefined) continue;
    terms.push([qi, LOG_P[av]]);
  }
  const scored = characters.map((c, ci) => {
    let log = 0;
    const base = ci * cols;
    for (const [qi, lp] of terms) {
      const v = values[base + qi];
      if (v >= 0) log += lp[v];
    }
    return { character: c, index: ci, log };
  });
  const max = Math.max(...scored.map((s) => s.log));
  let sum = 0;
  for (const s of scored) { s.weight = Math.exp(s.log - max); sum += s.weight; }
  for (const s of scored) s.probability = s.weight / sum;
  scored.sort((a, b) => b.probability - a.probability);
  return scored;
}

// مكسب معلومات تقريبي: قرب توزيع الإجابة المتوقع من النصفين مرجحاً باحتمالات المرشحين
function infoGain(scored, qid, characters) {
  let pYes = 0, pKnown = 0;
  if (characters) {
    const { qIndex, cols, values } = matrixFor(characters);
    const qi = qIndex.get(qid);
    if (qi === undefined) return -1;
    for (const s of scored) {
      const v = values[s.index * cols + qi];
      if (v < 0) continue;
      pKnown += s.probability;
      if (v) pYes += s.probability;
    }
  } else {
    for (const s of scored) {
      const v = cachedValue(s.character, qid);
      if (v === null) continue;
      pKnown += s.probability;
      if (v) pYes += s.probability;
    }
  }
  if (pKnown < 0.05) return -1;
  const ratio = pYes / pKnown;
  if (ratio > 0.97 || ratio < 0.03) return -1; // سؤال محسوم عملياً
  return pKnown * (1 - Math.abs(ratio - 0.5) * 2);
}

function fieldConfidence(scored) {
  const byField = {};
  for (const s of scored) byField[s.character.field] = (byField[s.character.field] || 0) + s.probability;
  return Math.max(...Object.values(byField));
}

/**
 * حالة الجولة: { answers: [{questionId, answer}], confirmationFor, confirmationMatches }
 * يعيد: { type:'question', question, candidates:[أسئلة بديلة للذكاء], confirmation:boolean }
 *     أو { type:'announce', character } أو { type:'give_up' }
 */
// صياغة أسئلة الصفات بحسب جنس أجابه اللاعب: مذكر للرجل ومؤنث للمرأة،
// وقبل معرفته تبقى صيغة «الشخصية» حتى لا تتسرب معلومة من الصياغة
function genderizeStep(step, answers) {
  if (step.type !== 'question') return step;
  const maleAnswer = answers.find((a) => a.questionId === 'male');
  const knownMale = !maleAnswer ? null
    : ['yes', 'probably_yes'].includes(maleAnswer.answer) ? true
    : ['no', 'probably_no'].includes(maleAnswer.answer) ? false : null;
  if (knownMale === null) return step;
  const fix = (q) => (q.id.startsWith('trait_') || q.id.startsWith('era_'))
    ? { ...q, text: genderizeText(q.text, knownMale) } : q;
  return { ...step, question: fix(step.question),
    candidates: (step.candidates || []).map(fix) };
}

function nextStepInner(allCharacters, state) {
  const answers = state.answers || [];
  const asked = new Set(answers.map((a) => a.questionId));
  // الشخصيات المعلنة خطأً مستبعدة نهائياً من بقية الجولة
  const excluded = new Set(state.excludedSlugs || []);
  const characters = excluded.size
    ? allCharacters.filter((c) => !excluded.has(c.slug)) : allCharacters;
  if (!characters.length) return { type: 'give_up', scored: [] };
  const maxQuestions = effectiveMaxQuestions(state);
  const scored = scoreCharacters(characters, answers);
  const top = scored[0];
  const second = scored[1] || { probability: 0 };

  // لا أسئلة مميزة خاصة (معلومات مباشرة ممنوعة): التأكيد بصفات عامة
  // مشتركة فقط، والإعلان بعد تأكيدين واحتمال واضح، أو يقين ساحق،
  // أو متصدر واضح متأخراً بعد تأكيد واحد على الأقل
  const confirmed = state.confirmationFor === top.character.slug &&
    (state.confirmationMatches || 0) >= CONFIG.confirmationsRequired;
  const margin = top.probability - second.probability;
  const minQuestions = Math.max(CONFIG.minQuestions,
    (state.lastRejectAt || 0) + (excluded.size ? CONFIG.minQuestionsAfterReject : 0));
  const canAnnounce = answers.length >= minQuestions && (
    (confirmed && top.probability >= CONFIG.announceProbability && margin >= CONFIG.announceMargin) ||
    (state.confirmationFor === top.character.slug &&
      (state.confirmationMatches || 0) >= 1 && answers.length >= 20 &&
      top.probability >= 0.62 && margin >= 0.30) ||
    // متصدر واضح بعد أسئلة كثيرة وتأكيد واحد: أعلن بدل الاستسلام
    (state.confirmationFor === top.character.slug &&
      (state.confirmationMatches || 0) >= 1 && answers.length >= 28 &&
      top.probability >= 0.50 && margin >= 0.22) ||
    (top.probability >= 0.995 && margin >= 0.98)
  );
  if (canAnnounce) return { type: 'announce', character: top.character, scored };
  if (answers.length >= maxQuestions) {
    // عند الحد: متصدر واضح يُعلن، ولا استسلام وشخصية مطابقة موجودة
    if (top.probability >= 0.40 && margin >= 0.18)
      return { type: 'announce', character: top.character, scored };
    return { type: 'give_up', scored };
  }

  // مرحلة التأكيد الصامت: أسئلة تفرّق المتصدر عن أقرب منافسيه
  const inConfirmation =
    answers.length >= 6 &&
    (top.probability >= CONFIG.confirmationTrigger ||
      // تعادل متصدرين متشابهين (افولي/حامد): أسئلة فاصلة بدل الاستسلام
      (answers.length >= 10 && top.probability >= 0.28) ||
      (answers.length >= maxQuestions - 4 && top.probability >= 0.35)) &&
    answers.length >= (state.cooldownUntil || 0) &&
    !(state.confirmationFor === top.character.slug && (state.confirmationMatches || 0) >= CONFIG.confirmationsRequired);
  if (inConfirmation) {
    const rivals = scored.slice(1, 6);
    // تأكيد بأسئلة صفات عامة مشتركة فقط تفصل المتصدر عن منافسيه
    const options = QUESTIONS
      .filter((q) => !asked.has(q.id) && q.stage !== 'general' && isAskable(characters, q.id))
      .map((q) => {
        const topVal = cachedValue(top.character, q.id);
        if (topVal === null) return null;
        let separates = 0;
        for (const r of rivals) {
          const rv = cachedValue(r.character, q.id);
          if (rv !== null && rv !== topVal) separates += r.probability;
        }
        return { q, score: (separates + (topVal ? 0.05 : 0)) * knowability(q.id) };
      })
      .filter((x) => x && x.score > 0.0005)
      .sort((a, b) => b.score - a.score);
    if (options.length) {
      return {
        type: 'question', confirmation: true, confirmationFor: top.character.slug,
        question: options[0].q, candidates: options.slice(0, 5).map((o) => o.q), scored,
      };
    }
    // لا أسئلة تأكيد متبقية: إن كان اليقين كافياً أعلن، وإلا أكمل عادياً
    if (answers.length >= minQuestions && top.probability >= CONFIG.announceProbability) {
      return { type: 'announce', character: top.character, scored };
    }
  }

  // ترتيب محقق متماسك: عام -> مجال -> تفاصيل داخل المجال
  let pool;
  if (!asked.has('alive')) pool = [QUESTION_BY_ID.get('alive')];
  else if (!asked.has('male')) pool = [QUESTION_BY_ID.get('male')];
  else if (answers.length < 9 && fieldConfidence(scored) < 0.85 && !answers.some((a) => a.questionId.startsWith('field_') && (a.answer === 'yes' || a.answer === 'probably_yes'))) {
    pool = QUESTIONS.filter((q) => q.stage === 'field' && !asked.has(q.id));
    if (!pool.length) pool = QUESTIONS.filter((q) => q.stage === 'detail' && !asked.has(q.id) && isAskable(characters, q.id));
  } else {
    pool = QUESTIONS.filter((q) => q.stage === 'detail' && !asked.has(q.id) && isAskable(characters, q.id));
  }
  let ranked = pool
    .map((q) => ({ q, gain: infoGain(scored, q.id, characters) * knowability(q.id) * (q.id.startsWith('trait_') ? 1.2 : 1) }))
    .filter((x) => x.gain >= 0)
    .sort((a, b) => b.gain - a.gain);
  if (!ranked.length) {
    ranked = QUESTIONS.filter((q) => q.stage === 'detail' && !asked.has(q.id) && isAskable(characters, q.id))
      .map((q) => ({ q, gain: infoGain(scored, q.id, characters) * knowability(q.id) }))
      .filter((x) => x.gain >= 0)
      .sort((a, b) => b.gain - a.gain);
  }
  if (!ranked.length) {
    // لا استسلام سريع: أي سؤال متبقٍ يفصل المتصدر عن أقرب منافسيه
    // يُسأل مهما كان مكسبه صغيراً، قبل التفكير في «غلبتني»
    const rivals = scored.slice(1, 10);
    const separating = QUESTIONS
      .filter((q) => !asked.has(q.id) && isAskable(characters, q.id))
      .map((q) => {
        const topVal = cachedValue(top.character, q.id);
        if (topVal === null) return null;
        let separates = 0;
        for (const r of rivals) {
          const rv = cachedValue(r.character, q.id);
          if (rv !== null && rv !== topVal) separates += r.probability;
        }
        return { q, score: separates * knowability(q.id) };
      })
      .filter((x) => x && x.score > 0)
      .sort((a, b) => b.score - a.score);
    if (separating.length) {
      return {
        type: 'question', confirmation: true, confirmationFor: top.character.slug,
        question: separating[0].q, candidates: separating.slice(0, 5).map((o) => o.q), scored,
      };
    }
    const confirmedNow = state.confirmationFor === top.character.slug &&
      (state.confirmationMatches || 0) >= CONFIG.confirmationsRequired;
    if (top.probability >= CONFIG.announceProbability &&
        (answers.length >= minQuestions || confirmedNow)) {
      return { type: 'announce', character: top.character, scored };
    }
    // متصدر واضح ونفدت الأسئلة الفاصلة: أعلنه بدل الاستسلام وهو موجود
    if (answers.length >= 20 && top.probability >= 0.45 && margin >= 0.20) {
      return { type: 'announce', character: top.character, scored };
    }
    return { type: 'give_up', scored };
  }
  return {
    type: 'question', confirmation: false,
    question: ranked[0].q, candidates: ranked.slice(0, 5).map((r) => r.q), scored,
  };
}

// تحديث حالة التأكيد بعد إجابة على سؤال تأكيدي
function applyAnswer(characters, state, questionId, answer) {
  const answers = [...(state.answers || []), { questionId, answer }];
  let { confirmationFor, confirmationMatches, confirmationAttempts, cooldownUntil } = state;
  if (state.pendingConfirmationFor) {
    const target = characters.find((c) => c.slug === state.pendingConfirmationFor);
    const v = target ? valueOf(target, questionId) : null;
    const av = ANSWER_VALUE[answer];
    const matches = v !== null && av !== 0.5 && ((v && av > 0.5) || (!v && av < 0.5));
    if (confirmationFor !== state.pendingConfirmationFor) {
      confirmationFor = state.pendingConfirmationFor;
      confirmationMatches = 0;
    }
    if (matches) confirmationMatches = (confirmationMatches || 0) + 1;
    else if (av !== 0.5) { confirmationFor = null; confirmationMatches = 0; }
    // لا تخنق مرحلة التأكيد جمع المعلومات: بعد محاولات بلا حسم عد للأسئلة العامة فترة
    confirmationAttempts = (confirmationAttempts || 0) + 1;
    if (confirmationAttempts >= CONFIG.maxConfirmationAttempts &&
        (confirmationMatches || 0) < CONFIG.confirmationsRequired) {
      cooldownUntil = answers.length + CONFIG.confirmationCooldown;
      confirmationAttempts = 0;
    }
    if ((confirmationMatches || 0) >= CONFIG.confirmationsRequired) confirmationAttempts = 0;
  }
  return { ...state, answers, confirmationFor, confirmationMatches, confirmationAttempts, cooldownUntil, pendingConfirmationFor: null, pendingQuestionId: null };
}

// اللاعب رفض الإعلان («غلط، كمّل»): استبعد المعلنة نهائياً، أعد ضبط التأكيد،
// وامدد حد الأسئلة، وواصل من نفس الإجابات دون تكرار أي سؤال
function rejectAnnouncement(state, slug) {
  const excludedSlugs = [...new Set([...(state.excludedSlugs || []), slug])];
  return {
    ...state,
    excludedSlugs,
    lastRejectAt: (state.answers || []).length,
    confirmationFor: null, confirmationMatches: 0, confirmationAttempts: 0,
    cooldownUntil: 0, pendingConfirmationFor: null, pendingQuestionId: null,
  };
}

module.exports = { nextStep, applyAnswer, rejectAnnouncement, effectiveMaxQuestions, scoreCharacters, infoGain, isAskable, CONFIG, ANSWER_VALUE };

function nextStep(allCharacters, state) {
  return genderizeStep(nextStepInner(allCharacters, state), state.answers || []);
}
