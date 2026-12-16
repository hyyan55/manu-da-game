'use strict';
// سياسة صارمة بأمر المستخدم (2026-12-16): لا معلومات مباشرة في الأسئلة.
// السؤال يجب أن يكون غير مباشر وعاماً يشترك فيه أكثر من شخص:
// المجال، نوع المحتوى/الأسلوب، العصر، الشهرة على المنصات، فئة الجمهور.
// ممنوع: اسم حساب/معرّف، لقب هو الاسم، عمل/برنامج/صحيفة بعينها،
// مدينة+إقامة، سنة محددة، «الأول/الوحيد»، أو حقيقة لا تنطبق إلا على واحد.

// صفات لا تُسأل أبداً: إما معلومة مباشرة (مدينة ميلاد، حساب/عمل وحيد)
// أو لا تنطبق إلا على شخصية واحدة في القائمة فتكشفها وحدها.
// تُعمَّم إلى صفة أوسع مشتركة حيث أمكن، وإلا تُحذف.
const TRAIT_GENERALIZE = {
  born_khartoum: null, born_omdurman: null, born_wad_madani: null,
  born_kassala: null, born_port_sudan: null, born_atbara: null,
  born_shendi: null, born_elobeid: null, born_nyala: null,
  born_dongola: null, born_abroad: null,
  tambour: 'heritage', african_title: 'continental_club',
  rsf: 'military', security_chief: 'minister',
  sports_media: 'journalist', correspondent: 'journalist',
  burhaniyya: 'sufi', high_jump: 'athletics', race400: 'athletics',
  organ_player: null, medical_student: null,
  software_developer: null, academy_founder: 'education',
  libya_pro: 'abroad', aghani_program: 'tv',
};
const BANNED_TRAITS = new Set(Object.keys(TRAIT_GENERALIZE));

// تنظيف صفات أي شخصية (بذرة/متعلمة): تعميم المباشر وحذف ما لا تعميم له
function sanitizeTraits(traits) {
  const out = [];
  for (const t of traits || []) {
    const mapped = t in TRAIT_GENERALIZE ? TRAIT_GENERALIZE[t] : t;
    if (mapped && !out.includes(mapped)) out.push(mapped);
  }
  return out;
}

const DIRECT_PATTERNS = [
  /@/,                                    // معرّف حساب
  /حساب(ها|ه|ي)?\s*(على|هو|في)?\s*[«"']?[A-Za-z]/, // حسابها «tijani454»
  /[A-Za-z][A-Za-z0-9_.-]*\d/,           // معرّف لاتيني بأرقام
  /[A-Za-z]+_[A-Za-z0-9_]+/,             // معرّف لاتيني بشرطة سفلية
  /«[^»]+»/,                              // اسم عمل/برنامج/لقب مقتبس بعينه
  /لقب(ها|ه)?\s/,                        // سؤال عن اللقب نفسه
  /\b(1[0-9]{3}|20[0-9]{2})\b/,          // سنة محددة
  /أول\s|الوحيد|الوحيدة|أولى\s/,        // الأول/الوحيد
  /وُلدت?\s+في|مولود|من\s+(نيالا|كسلا|الخرطوم|أم درمان|ود مدني|بورتسودان|عطبرة|شندي|الأبيض|دنقلا)\b.*(يقيم|تقيم|يعيش|تعيش|ساكن)/,
  /يقيم\s+في|تقيم\s+في|يعيش\s+في|تعيش\s+في/, // إقامة محددة
  /الأعمال المشهورة|من أعمالها|من أعماله/,     // عمل محدد وحيد
];

// هل نص السؤال فيه معلومة مباشرة تكشف الشخصية؟
function isDirectQuestion(text) {
  const t = String(text || '');
  return DIRECT_PATTERNS.some((re) => re.test(t));
}

// لا أسئلة مميزة خاصة بشخصية بعد الآن: التأكيد بأسئلة صفات عامة فقط.
// أي سؤال مميز قادم من التعلم/الإغناء يُحذف كله، لا يُعاد صياغته تخميناً.
function sanitizeSigs() { return []; }

module.exports = {
  TRAIT_GENERALIZE, BANNED_TRAITS, sanitizeTraits,
  isDirectQuestion, sanitizeSigs,
};
