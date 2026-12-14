'use strict';
/* عميل جلسة اللعبة مع استرجاع تلقائي شفاف:
   يحفظ سجل أحداث الجولة (إجابات ورفض إعلانات) في العميل، فإذا ضاعت
   الجلسة من السيرفر (إعادة نشر/تشغيل) يعيد إنشاء جلسة ويعيد تشغيل
   الأحداث بنفس الترتيب ثم يكمل من حيث توقف اللاعب، دون رسالة خطأ.
   وفشل الشبكة العابر يُعاد مرة واحدة صامتة قبل أي خطأ. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ManuSession = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const LOST_CODES = ['session_not_found', 'session_not_playing', 'no_announcement', 'nothing_to_undo'];

  function isLost(err) {
    return !!err && LOST_CODES.includes(err.code);
  }
  function isTransient(err) {
    return !!err && (err.network === true || [502, 503, 504].includes(err.status));
  }

  /* request(path, body) -> data، ويرمي خطأ فيه code/status عند رد السيرفر
     أو network=true عند فشل الاتصال نفسه. */
  function createGameClient({ request, retryDelayMs = 700, sleep } = {}) {
    const wait = sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
    let sessionId = null;
    let events = []; // {type:'answer', answer} | {type:'reject'}

    async function req(path, body) {
      try {
        return await request(path, body);
      } catch (err) {
        if (!isTransient(err)) throw err;
        await wait(retryDelayMs); // إعادة محاولة واحدة صامتة
        return request(path, body);
      }
    }

    async function newSession() {
      const step = await req('/api/sessions');
      sessionId = step.sessionId;
      return step;
    }

    /* إعادة تشغيل الأحداث على جلسة جديدة. ترجع الخطوة الحالية وعدد
       الأحداث المطبقة فعلاً؛ عند تباعد نادر (إعلان/استسلام أبكر من
       المتوقع) نتوقف عند تلك الخطوة ونعرضها للاعب بدل إظهار خطأ. */
    async function replay(history) {
      let step = await newSession();
      let applied = 0;
      for (const ev of history) {
        if (step.type === 'announce' && ev.type === 'reject') {
          step = await req(`/api/sessions/${sessionId}/reject-announce`);
          applied++;
        } else if (step.type === 'question' && ev.type === 'answer') {
          step = await req(`/api/sessions/${sessionId}/answer`, { answer: ev.answer });
          applied++;
        } else if (step.type === 'question' && ev.type === 'reject') {
          applied++; // تباعد: لا إعلان لرفضه، نتجاوز الحدث ونكمل بالإجابات
        } else {
          break; // إعلان/استسلام قبل استنفاد الأحداث: نعرضه للاعب
        }
      }
      return { step, applied, truncated: applied < history.length };
    }

    async function start() {
      events = [];
      return newSession();
    }

    async function answer(value) {
      try {
        const step = await req(`/api/sessions/${sessionId}/answer`, { answer: value });
        events.push({ type: 'answer', answer: value });
        return step;
      } catch (err) {
        if (!isLost(err)) throw err;
        const { step, applied, truncated } = await replay(events);
        events = events.slice(0, applied);
        if (truncated || step.type !== 'question') return step;
        const next = await req(`/api/sessions/${sessionId}/answer`, { answer: value });
        events.push({ type: 'answer', answer: value });
        return next;
      }
    }

    async function undo() {
      try {
        const step = await req(`/api/sessions/${sessionId}/undo`);
        popLastAnswer();
        return step;
      } catch (err) {
        if (!isLost(err)) throw err;
        const history = withoutLastAnswer(events);
        const { step, applied } = await replay(history);
        events = history.slice(0, applied);
        return step;
      }
    }

    async function reject() {
      try {
        const step = await req(`/api/sessions/${sessionId}/reject-announce`);
        events.push({ type: 'reject' });
        return step;
      } catch (err) {
        if (!isLost(err)) throw err;
        const { step, applied, truncated } = await replay(events);
        events = events.slice(0, applied);
        if (truncated || step.type !== 'announce') return step;
        const next = await req(`/api/sessions/${sessionId}/reject-announce`);
        events.push({ type: 'reject' });
        return next;
      }
    }

    async function confirm() {
      try {
        return await req(`/api/sessions/${sessionId}/confirm-announce`);
      } catch (err) {
        if (!isLost(err)) throw err;
        return { ok: true, type: 'confirmed', recovered: true }; // الجولة انتهت أصلاً
      }
    }

    function popLastAnswer() {
      for (let i = events.length - 1; i >= 0; i--) {
        if (events[i].type === 'answer') { events.splice(i, 1); return; }
      }
    }
    function withoutLastAnswer(history) {
      const copy = history.slice();
      for (let i = copy.length - 1; i >= 0; i--) {
        if (copy[i].type === 'answer') { copy.splice(i, 1); break; }
      }
      return copy;
    }

    return {
      start, answer, undo, reject, confirm,
      get sessionId() { return sessionId; },
      get events() { return events.slice(); },
    };
  }

  return { createGameClient, isLost, isTransient };
});
