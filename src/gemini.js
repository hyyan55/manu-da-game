const { isDirectQuestion } = require('./question-policy');
'use strict';
// عميل Gemini: مفاتيح من البيئة فقط (GEMINI_API_KEY أو GEMINI_API_KEY_1..N) مع تدوير عند الحصة.
// كل دالة تعيد null عند غياب المفتاح أو أي فشل، فيعمل البديل الحتمي.
function collectKeys(env = process.env) {
  const keys = [];
  if (env.GEMINI_API_KEY) keys.push(env.GEMINI_API_KEY);
  for (let i = 1; i <= 20; i++) if (env['GEMINI_API_KEY_' + i]) keys.push(env['GEMINI_API_KEY_' + i]);
  return keys;
}

class Gemini {
  constructor(env = process.env, fetchFn = fetch) {
    this.keys = collectKeys(env);
    this.model = env.GEMINI_MODEL || 'gemini-2.5-flash';
    this.base = env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';
    this.fetch = fetchFn;
    this.cursor = 0;
  }
  get available() { return this.keys.length > 0; }

  async generateJson(prompt, { timeoutMs = 10000, maxAttempts = this.keys.length, deadlineMs = null } = {}) {
    if (!this.available) return null;
    const deadline = deadlineMs ? Date.now() + deadlineMs : null;
    for (let attempt = 0; attempt < Math.min(maxAttempts, this.keys.length); attempt++) {
      const remaining = deadline ? deadline - Date.now() : timeoutMs;
      if (remaining <= 50) return null;
      const key = this.keys[(this.cursor + attempt) % this.keys.length];
      try {
        const res = await this.fetch(
          `${this.base}/v1beta/models/${this.model}:generateContent`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
            }),
            signal: AbortSignal.timeout(Math.min(timeoutMs, remaining)),
          });
        if (res.status === 429 || res.status === 503) continue; // جرّب المفتاح التالي
        if (!res.ok) return null;
        const data = await res.json();
        const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('');
        if (!text) return null;
        this.cursor = (this.cursor + attempt + 1) % this.keys.length;
        return JSON.parse(text);
      } catch { /* شبكة/مهلة: جرّب التالي أو عد للبديل */ }
    }
    return null;
  }

  // اختيار السؤال التالي من مرشحين يولّدهم المحرك الحتمي + صياغة طبيعية.
  // لا يستطيع الذكاء اختراع سؤال أو مرشح خارج القائمة: يُتحقق من المعرف برمجياً.
  async chooseQuestion(candidates, answersSummary) {
    if (!this.available || candidates.length < 2) return null;
    const list = candidates.map((q, i) => `${i}: ${q.text}`).join('\n');
    // مسار حرج أثناء اللعب: مهلة صارمة ومحاولة واحدة، وإلا الصياغة الحتمية فوراً
    const out = await this.generateJson(
      `أنت محقق في لعبة تخمين شخصيات سودانية. إجابات اللاعب حتى الآن: ${answersSummary || 'لا شيء بعد'}.\n` +
      `اختر السؤال الأنسب تالياً من القائمة فقط، وأعد صياغته بلهجة سودانية طبيعية قصيرة لا تتجاوز 70 حرفاً دون تغيير معناه ودون تلميح لاسم أي شخصية ودون أي معلومة مباشرة (لا حسابات ولا ألقاب ولا أعمال بعينها ولا مدن إقامة ولا سنوات محددة)، وحافظ على صيغة الجنس كما هي في السؤال المختار (مذكر للرجل ومؤنث للمرأة).\n` +
      `الأسئلة:\n${list}\nأعد JSON فقط: {"index": رقم, "text": "الصياغة"}`,
      { timeoutMs: 800, deadlineMs: 800 });
    if (!out || !Number.isInteger(out.index) || !candidates[out.index]) return null;
    // صياغة الذكاء لا تضيف معلومة مباشرة أبداً، وإلا الصياغة الحتمية
    const text = typeof out.text === 'string' && out.text.length >= 5 && out.text.length <= 80
      && !isDirectQuestion(out.text)
      ? out.text : candidates[out.index].text;
    return { question: candidates[out.index], text };
  }

  // استخراج صفات شخصية جديدة من نص ويكيبيديا بصيغة صارمة تُتحقق لاحقاً في learn.js
  async extractCharacter(name, wikiText, fields, traitKeys) {
    if (!this.available) return null;
    return this.generateJson(
      `استخرج أكبر قدر من المعلومات المنظمة عن الشخصية السودانية «${name}» من النص التالي فقط، دون اختراع أي معلومة غير موجودة فيه.\n` +
      `النص: ${String(wikiText).slice(0, 6000)}\n` +
      `المجال واحد من: ${fields.join(', ')}\nالصفات المسموحة فقط (اختر كل ما ينطبق فعلاً، حتى 28 صفة): ${traitKeys.join(', ')}\n` +
      `أعد JSON فقط بالصيغة: {"field":"...","male":true,"alive":true,"era":"old|mid|new","region":"north|central|east|west|south|unknown","traits":["..."],` +
      `"facts":{"nickname":"اللقب أو null","birthPlace":"مدينة الميلاد أو null","city":"المدينة المرتبطة بها أو null","famousWorks":["أعمال مشهورة مذكورة"],"affiliation":"فرقة/نادٍ/حزب/طريقة أو null","role":"آلة/مركز لعب/منصب أو null","awards":["جوائز مذكورة"],"distinctive":["سمات مميزة قصيرة"]},` +
      `"sigs":[],"sig":null,"isSudaneseFamous":true}. ممنوع توليد أي سؤال فيه معلومة مباشرة: لا اسم حساب أو معرّف، لا لقب، لا عمل أو برنامج بعينه، لا مدينة وإقامة، لا سنة محددة. الأسئلة من الصفات العامة المشتركة فقط.`);
  }
}

module.exports = { Gemini, collectKeys };
