'use strict';
// اختيار صورة واحد فقط دائماً: الصورة الافتراضية ليست مرشحة ولا تُعلَّم
// «مختارة» إن وُجدت صورة حقيقية، وبيانات قديمة فيها ازدواج (افتراضية بين
// المرشحات أو تكرار) تُنظَّف لتبقى المحفوظة فعلياً في photoUrl هي الوحيدة.

function isDefaultPhoto(url) {
  if (!url || typeof url !== 'string') return false;
  const clean = url.trim().split(/[?#]/)[0].toLowerCase();
  return clean === 'default-avatar.svg' || clean.endsWith('/default-avatar.svg');
}

function normalizePhotoChoice(input = {}) {
  const rawCandidates = Array.isArray(input.photoCandidates) ? input.photoCandidates : [];
  const realCandidates = [...new Set(
    rawCandidates.filter((u) => typeof u === 'string' && u.trim() && !isDefaultPhoto(u))
      .map((u) => u.trim()))];
  const saved = typeof input.photoUrl === 'string' && input.photoUrl.trim() &&
    !isDefaultPhoto(input.photoUrl) ? input.photoUrl.trim() : null;
  // المحفوظة فعلياً هي photoUrl الحقيقية؛ وإن كانت افتراضية/فارغة مع وجود
  // مرشحات حقيقية فأول مرشحة هي المقصودة (الافتراضية لا تُختار صراحة أبداً)
  const photoUrl = saved || realCandidates[0] || null;
  const photoCandidates = photoUrl
    ? (realCandidates.includes(photoUrl) ? realCandidates : [photoUrl, ...realCandidates])
    : [];
  return { photoUrl, photoCandidates };
}

module.exports = { isDefaultPhoto, normalizePhotoChoice };
