'use strict';
// إشعارات تيليجرام للمشرف: عند دخول شخصية متعلمة جديدة قائمة الانتظار.
// التوكن ومعرّف المحادثة من متغيرات البيئة فقط — لا أسرار في الكود،
// وفشل الإشعار لا يكسر التعلم أبداً (يُبتلع ويُسجل سبباً فقط).
const { FIELDS } = require('./questions');

function pendingMessage(character, adminUrl) {
  const lines = [
    '🆕 شخصية جديدة بانتظار المراجعة في «منو ده؟»',
    `الاسم: ${character.name}`,
    `المجال: ${FIELDS[character.field] || character.field || 'غير معروف'}`,
  ];
  if (adminUrl) lines.push(`راجعها واعتمدها من هنا: ${adminUrl}`);
  return lines.join('\n');
}

async function notifyPendingCharacter({
  character, adminUrl,
  env = process.env, fetchFn = fetch, timeoutMs = 5000,
} = {}) {
  const token = env.TELEGRAM_BOT_TOKEN;
  const chatId = env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return { sent: false, reason: 'not_configured' };
  if (!character || !character.name) return { sent: false, reason: 'no_character' };
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await fetchFn(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: pendingMessage(character, adminUrl),
          disable_web_page_preview: true,
        }),
        signal: ctrl.signal,
      });
    } finally { clearTimeout(timer); }
    if (!res || !res.ok) return { sent: false, reason: 'http_' + (res ? res.status : 'none') };
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: e && e.name === 'AbortError' ? 'timeout' : 'network' };
  }
}

// البوت خاص بالمشرف وحده: أي تحديث/رسالة من معرّف غير TELEGRAM_CHAT_ID
// تُتجاهل تماماً — لا رد ولا إشعار ولا تنفيذ لأي أمر
function isOwnerUpdate(update, env = process.env) {
  const owner = String(env.TELEGRAM_CHAT_ID || '');
  if (!owner) return false;
  const chatId = update?.message?.chat?.id ?? update?.callback_query?.message?.chat?.id ??
    update?.edited_message?.chat?.id;
  return chatId != null && String(chatId) === owner;
}
async function handleTelegramUpdate(update, { env = process.env, fetchFn = fetch } = {}) {
  if (!isOwnerUpdate(update, env)) return { handled: false, reason: 'ignored_not_owner' };
  const text = String(update?.message?.text || '').trim();
  if (text === '/start' || text === '/id') {
    const token = env.TELEGRAM_BOT_TOKEN;
    if (token) {
      await fetchFn(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID,
          text: 'بوت «منو ده؟» جاهز، والإشعارات تصلك أنت فقط ✓' }),
      }).catch(() => {});
    }
    return { handled: true, action: 'start' };
  }
  return { handled: true, action: 'none' };
}

module.exports = { notifyPendingCharacter, pendingMessage, isOwnerUpdate, handleTelegramUpdate };
