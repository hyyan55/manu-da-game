'use strict';
/* تمييز انقطاع الإنترنت/تعذر الوصول للسيرفر عن أخطاء التطبيق الأخرى،
   حتى يرى المستخدم تنبيهاً واضحاً للشبكة بدل رسالة مشكلة عامة. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ManuNetwork = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const OFFLINE_MESSAGE = 'لا يوجد اتصال بالإنترنت، شغّل الشبكة وجرّب تاني';

  function browserOnline() {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  }

  function isConnectionError(err, online) {
    if (online === false) return true;
    if (!err) return false;
    if (err.network === true || err.connection === true) return true;
    if (err.name === 'AbortError' || err.name === 'TypeError') return true;
    // بوابات Render/الوكيل عند تعذر الوصول للخدمة، لا أخطاء منطق التطبيق.
    // 503 وحدها لا تكفي لأن الأدمن يستخدمها لمعنى معروف (غير مفعّل).
    return [0, 502, 504].includes(err.status) ||
      (err.status === 503 && !err.code && !err.serverMessage);
  }

  function messageForError(err, fallback, online) {
    return isConnectionError(err, online == null ? browserOnline() : online)
      ? OFFLINE_MESSAGE
      : (fallback || 'حصلت مشكلة، جرّب تاني');
  }

  function tagFetchError(err) {
    const tagged = err instanceof Error ? err : new Error('network');
    tagged.network = true;
    tagged.connection = true;
    return tagged;
  }

  /* يراقب عودة/انقطاع الشبكة في المتصفح وWebView التطبيق.
     يستدعي onOffline فوراً إن بدأت الصفحة دون شبكة. */
  function watch({ target, navigatorObj, onOffline, onOnline } = {}) {
    const win = target || (typeof window !== 'undefined' ? window : null);
    const nav = navigatorObj || (typeof navigator !== 'undefined' ? navigator : null);
    if (!win || !win.addEventListener) return function () {};
    const offline = () => { if (onOffline) onOffline(); };
    const online = () => { if (onOnline) onOnline(); };
    win.addEventListener('offline', offline);
    win.addEventListener('online', online);
    if (nav && nav.onLine === false) offline();
    return function unwatch() {
      win.removeEventListener('offline', offline);
      win.removeEventListener('online', online);
    };
  }

  return { OFFLINE_MESSAGE, isConnectionError, messageForError, tagFetchError, watch };
});
