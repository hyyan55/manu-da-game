'use strict';
// صورة من معرض هاتف المشرف: تُضغط في المتصفح أولاً، وهنا التحقق الخادمي
// من النوع والبايتات فعلياً قبل حفظها في قاعدة البيانات نفسها (Neon).
const { imageDimensions } = require('./sources');

const MAX_UPLOAD_BYTES = 900 * 1024; // بعد ضغط المتصفح؛ سقف أمان لا هدف
const MIME_BY_MAGIC = [
  { mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { mime: 'image/webp', test: (b) => b.toString('ascii', 0, 4) === 'RIFF' &&
      b.toString('ascii', 8, 12) === 'WEBP' },
];

function parseUploadedImage(imageData) {
  const fail = (message) => ({ ok: false, message });
  if (typeof imageData !== 'string' || !imageData)
    return fail('لم تصل صورة، اختر صورة من المعرض وحاول مجدداً');
  const m = imageData.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!m) return fail('الملف ليس صورة مدعومة (JPG أو PNG أو WebP فقط)');
  const base64 = m[2].replace(/\s/g, '');
  if (base64.length % 4 === 1) return fail('بيانات الصورة تالفة، اخترها مجدداً');
  const buffer = Buffer.from(base64, 'base64');
  if (!buffer.length) return fail('الصورة فارغة، اختر صورة أخرى');
  if (buffer.length > MAX_UPLOAD_BYTES)
    return fail('الصورة كبيرة جداً حتى بعد الضغط، اختر صورة أصغر');
  // النوع المعلن لا يكفي: البايتات نفسها يجب أن تطابقه
  const magic = MIME_BY_MAGIC.find((x) => buffer.length >= 12 && x.test(buffer));
  if (!magic || magic.mime !== m[1])
    return fail('الملف ليس صورة حقيقية، اختر صورة من المعرض');
  const dims = imageDimensions(buffer);
  if (!dims || !dims.width || !dims.height)
    return fail('تعذّرت قراءة الصورة، اختر صورة أخرى');
  if (Math.min(dims.width, dims.height) < 120)
    return fail('الصورة صغيرة جداً، اختر صورة أوضح');
  const aspect = dims.width / dims.height;
  if (aspect > 4 || aspect < 0.25)
    return fail('أبعاد الصورة غير مناسبة لصورة شخصية');
  if (buffer.length < 3000) return fail('الصورة شبه فارغة، اختر صورة أخرى');
  return { ok: true, mime: magic.mime, buffer, width: dims.width, height: dims.height };
}

module.exports = { parseUploadedImage, MAX_UPLOAD_BYTES };
