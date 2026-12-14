// بحث عميق منهجي عن صور حقيقية موثقة من ويكيميديا فقط (ويكيبيديا ع/إ + ويكيداتا P18 + كومنز).
// لا يقبل صورة إلا إذا طابق عنوان الصفحة/الملف الشخصية وتأكد من الوصف (سوداني/المجال) ضد تشابه الأسماء.
// الاستخدام: node scripts/fetch-photos-deep.mjs
// يكتب: src/photos.json (يحتفظ بالصور الموجودة) + scripts/photos-report.md
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { createRequire } from 'node:module';
import Module from 'node:module';
const require = createRequire(import.meta.url);
const orig = Module._load;
Module._load = function (req, ...a) { if (req.endsWith('photos.json')) return {}; return orig.call(this, req, ...a); };
const { characters } = require('../src/seed-data.js');
Module._load = orig;

const UA = { 'user-agent': 'ManuDaGame-PhotosDeep/1.0 (educational Sudanese guessing game; Wikimedia APIs only)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastReq = 0;
async function api(host, params, tries = 0) {
  const wait = Math.max(0, 140 - (Date.now() - lastReq));
  if (wait) await sleep(wait);
  lastReq = Date.now();
  const url = `https://${host}/w/api.php?` + new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  let res;
  try { res = await fetch(url, { headers: UA }); }
  catch (e) { if (tries < 4) { await sleep(2000 * (tries + 1)); return api(host, params, tries + 1); } throw e; }
  if ((res.status === 429 || res.status === 503) && tries < 6) {
    const ra = Number(res.headers.get('retry-after')) || 0;
    await sleep(Math.max(ra * 1000, 4000 * (tries + 1)));
    return api(host, params, tries + 1);
  }
  if (!res.ok) throw new Error(host + ' HTTP ' + res.status);
  return res.json();
}

// ---------- تطبيع ومطابقة أسماء ----------
const normAr = (s) => (s || '')
  .replace(/[ً-ٰٟ]/g, '').replace(/[إأآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ـ/g, '')
  .replace(/[^\u0600-\u06FFa-zA-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
const stripAl = (t) => t.replace(/^ال/, '');
const arTokens = (s) => normAr(s).split(' ').filter(Boolean).map(stripAl)
  .filter((t) => !['الشيخ', 'شيخ', 'دكتور', 'الاستاذ', 'استاذ'].includes(t));
const normEn = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/['’`]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const enTokens = (s) => normEn(s).split(' ').filter((t) => t && !['al', 'el', 'the', 'bin', 'ibn'].includes(t));
// نسبة رموز الاسم الموجودة في النص
function coverage(nameTokens, textTokens) {
  if (!nameTokens.length) return 0;
  const set = new Set(textTokens);
  return nameTokens.filter((t) => set.has(t)).length / nameTokens.length;
}

// صيغ إنجليزية معروفة للشخصيات (ترجمات/تهجئات شائعة في ويكيبيديا وكومنز)
const EN = {
  'إبراهيم الكاشف': ['Ibrahim al-Kashif', 'Ibrahim El Kashif'],
  'عثمان حسين': ['Osman Hussein', 'Othman Hussein'],
  'طه سليمان': ['Taha Suleiman', 'Taha Suliman'],
  'ندى القلعة': ['Nada Al-Qalaa', 'Nada al-Galaa', 'Nada Alqalaa'],
  'إنصاف مدني': ['Insaf Madani'],
  'خضر بشير': ['Khidir Bashir', 'Khader Bashir'],
  'حسن عطية': ['Hassan Attia', 'Hassan Atiya'],
  'أحمد المصطفى': ['Ahmed El Mustafa', 'Ahmad al-Mustafa', 'Ahmed Almustafa'],
  'أبو عركي البخيت': ['Abu Araki al-Bakheit', 'Abuaraki Albakheit'],
  'زيدان إبراهيم': ['Zidan Ibrahim', 'Zeidan Ibrahim'],
  'عبد القادر سالم': ['Abdel Gadir Salim', 'Abdul Qadir Salim'],
  'حسين شندي': ['Hussein Shendi', 'Hussain Shandi'],
  'جمال فرفور': ['Jamal Farfour', 'Gamal Farfour'],
  'شريف الفحيل': ['Sharif al-Fahil', 'Sharif Alfahil'],
  'سميرة دنيا': ['Samira Donia', 'Samira Dunya'],
  'أفراح عصام': ['Afrah Essam', 'Afrah Isam'],
  'مكارم بشير': ['Makarim Bashir', 'Makarem Bashir'],
  'هدى عربي': ['Huda Arabi', 'Houda Arabi'],
  'أحمد الصادق': ['Ahmed Al-Sadiq', 'Ahmed Alsadig', 'Ahmad al-Sadiq'],
  'حسين الصادق': ['Hussein Al-Sadiq', 'Hussain Alsadig'],
  'محمد بشير الدولي': ['Mohamed Bashir Aldawli', 'Mohammed Bashir Al Dawli'],
  'منى مجدي': ['Mona Magdy', 'Mona Majdi'],
  'عصام محمد نور': ['Issam Mohamed Nour', 'Essam Mohamed Noor'],
  'مدثر كاريكا': ['Mudather Karika', 'Modather Karika'],
  'علاء الدين يوسف': ['Alaa Eldin Yousif', 'Alaa El Din Youssef', 'Alaaeldin Yousif'],
  'محمد عبد الرحمن الغربال': ['Mohamed Abdelrahman', 'Mohamed Abdulrahman Al Ghorbal'],
  'أطهر الطاهر': ['Athar El Tahir', 'Athar Al Tahir'],
  'صلاح نمر': ['Salah Nemer', 'Salah Nimer'],
  'بكري المدينة': ['Bakri Al-Madina', 'Bakri Almadina'],
  'سيف تيري': ['Seif Terry', 'Saif Terry'],
  'ياسر مزمل': ['Yaser Muzmel', 'Yasir Muzammil'],
  'وليد الشعلة': ['Walid Al-Shoala', 'Waleed Al Shaala', 'Walid Alshula'],
  'أبو عاقلة عبد الله': ['Abuaagla Abdalla', 'Abu Aagla Abdallah'],
  'محمد المصطفى': ['Mohamed Mustafa', 'Mohamed El Mustafa', 'Mohamed Almustafa'],
  'منجد النيل': ['Monged El Neel', 'Mongid Alneel'],
  'علي أبو عشرين': ['Ali Abu Eshrein', 'Ali Abueishreen', 'Ali Abu Ashrin'],
  'أمير كمال': ['Amir Kamal', 'Ameer Kamal'],
  'ضياء الدين محجوب': ['Dia Eldin Mahjoub', 'Diaa El Din Mahgoub'],
  'معتصم سالم': ['Moatasem Salem', 'Mutasim Salim'],
  'عمر بخيت': ['Omar Bakhit', 'Omer Bakheit'],
  'مهند الطاهر': ['Muhannad El Tahir', 'Mohannad Al Tahir'],
  'نزار حامد': ['Nazar Hamid', 'Nizar Hamed'],
  'أحمد حامد التش': ['Ahmed Hamed Al-Tash', 'Ahmed Hamid Altash'],
  'السماني الصاوي': ['Al-Samani Al-Sawi', 'Alsmani Alsawi'],
  'محمد الرشيد': ['Mohamed Al-Rasheed', 'Mohamed Alrashid'],
  'صلاح عادل': ['Salah Adel', 'Salah Adil'],
  'نصر الدين عباس جكسا': ['Nasr El Din Abbas', 'Nasreldin Abbas Jaksa'],
  'حيدر حسن حاج الصديق قاقارين': ['Haidar Hassan Haj Al-Siddiq', 'Gagarin Sudanese footballer'],
  'سامي عز الدين': ['Sami Ezz El Din', 'Sami Izzeldin'],
  'إدريس جماع': ['Idris Mohamed Jamaa', 'Idris Jamaa'],
  'عالم عباس': ['Alim Abbas', 'Alem Abbas'],
  'صلاح أحمد إبراهيم': ['Salah Ahmed Ibrahim', 'Salah Ahmad Ibrahim'],
  'جيلي عبد الرحمن': ['Gili Abdel Rahman', 'Jayli Abd al-Rahman', 'Jili Abdelrahman'],
  'أمير تاج السر': ['Amir Tag Elsir', 'Amir Taj al-Sir'],
  'حمور زيادة': ['Hammour Ziada', 'Hammor Ziada'],
  'بثينة خضر مكي': ['Buthaina Khidir Mekki', 'Bothaina Khedr Makki'],
  'رانيا مأمون': ['Rania Mamoun', 'Rania Mahmoud Mamoun'],
  'محمد عبد الحي': ['Mohamed Abdel Hay', 'Muhammad Abd al-Hayy'],
  'النور عثمان أبكر': ['Al-Nur Osman Abkar', 'El Nur Osman Abaker'],
  'فاطمة أحمد إبراهيم': ['Fatima Ahmed Ibrahim'],
  'نافع علي نافع': ['Nafie Ali Nafie', 'Nafi Ali Nafi'],
  'أحمد هارون': ['Ahmed Haroun', 'Ahmad Harun'],
  'بكري حسن صالح': ['Bakri Hassan Saleh'],
  'عبد الواحد محمد نور': ['Abdul Wahid al Nur', 'Abdel Wahid Mohamed Nour'],
  'خالد عمر يوسف': ['Khalid Omar Yousif', 'Khaled Omar Youssef'],
  'إبراهيم البدوي': ['Ibrahim Elbadawi', 'Ibrahim Al-Badawi'],
  'مكي سنادة': ['Makki Sanada', 'Maki Sanada'],
  'عبد الله عبد السلام فضيل': ['Abdullah Abdel Salam Fadil', 'Abdalla Fudail'],
  'جمال حسن سعيد': ['Jamal Hassan Saeed'],
  'محمد نعيم سعد': ['Mohamed Naeem Saad'],
  'تحية زروق': ['Tahiya Zarroug', 'Tahia Zarouk'],
  'بلقيس عوض': ['Balqis Awad', 'Belqis Awad'],
  'هالة أغا': ['Hala Agha'],
  'إخلاص نور الدين': ['Ikhlas Nour El Din', 'Ekhlas Nureldin'],
  'عوض شكسبير': ['Awad Shakespeare'],
  'أحمد الجقر': ['Ahmed Al-Jagar', 'Ahmed Aljagar'],
  'حاتم محمد علي': ['Hatim Mohamed Ali', 'Hatem Mohamed Ali'],
  'قاسم أبو زيد': ['Qasim Abu Zaid', 'Gasim Abu Zeid'],
  'حسين خوجلي': ['Hussein Khojali', 'Hussain Khojali'],
  'نادية عثمان مختار': ['Nadia Osman Mukhtar'],
  'ربيع طه': ['Rabie Taha', 'Rabi Taha'],
  'عمر الجزلي': ['Omar Al-Jazli', 'Omer Elgazly'],
  'السر قدور': ['Al-Sir Qaddour', 'Elsir Gadour', 'Al Sir Gaddour'],
  'فيصل محمد صالح': ['Faisal Mohamed Salih', 'Faisal Muhammad Salih'],
  'عثمان ميرغني': ['Osman Mirghani', 'Othman Mirghani'],
  'الطاهر ساتي': ['Al-Tahir Sati', 'Eltahir Sati'],
  'ضياء الدين بلال': ['Dia El Din Bilal', 'Diaa Eldin Bilal'],
  'مزمل أبو القاسم': ['Muzammil Abu Al-Qasim', 'Muzamil Abualgasim'],
  'رشان أوشي': ['Rashan Oshi', 'Rashan Awshi'],
  'لينا يعقوب': ['Lina Yagoub', 'Lina Yacoub'],
  'نسرين النمر': ['Nisreen Al-Nimr', 'Nisrin Alnimr'],
  'الشيخ حمد النيل': ['Hamad al-Nil', 'Muhammad Hamad al-Nil'],
  'الشيخ قريب الله': ['Qarib Allah', 'Muhammad Qarib Allah'],
  'محمد عثمان عبده البرهاني': ['Mohamed Osman Abdu al-Burhani', 'Muhammad Uthman al-Burhani'],
  'جعفر الصادق الميرغني': ['Jaafar al-Sadiq al-Mirghani', 'Gaafar Elsadig Elmirghani'],
  'عصام أحمد البشير': ['Issam Ahmed al-Bashir', 'Essam Ahmed Elbashir'],
  'عبد الحي يوسف': ['Abdel Hay Youssef', 'Abd al-Hayy Yusuf'],
  'محمد سيد حاج': ['Mohamed Sayed Haj', 'Mohammed Sid Haj'],
  'مزمل فقيري': ['Muzammil Faqiri', 'Muzamil Faqiri'],
  'الأمين عمر الأمين': ['Al-Amin Omar Al-Amin', 'Elamin Omar Elamin'],
  'محمد عثمان الميرغني': ['Mohamed Osman al-Mirghani', 'Muhammad Uthman al-Mirghani'],
  'زروي سركيسيان': ['Zaroui Sarkissian', 'Zarouhi Sarkissian', 'Zaroui Sarkisyan'],
  'آلاء صلاح': ['Alaa Salah'],
  'محمد ناجي الأصم': ['Mohamed Naji al-Asam', 'Mohamed Nagi Alasam'],
  'معاوية البرير': ['Muawiya al-Barir', 'Moawia El Berier', 'Muawiya Elberier'],
  'جمال الوالي': ['Jamal al-Wali', 'Gamal Elwali'],
  'أشرف الكاردينال': ['Ashraf al-Kardinal', 'Ashraf El Cardinal'],
  'هشام السوباط': ['Hisham al-Sobat', 'Hisham Alsobat'],
  'يوسف فضل حسن': ['Yusuf Fadl Hasan', 'Yousif Fadl Hassan'],
  'إسماعيل أحمد إسماعيل': ['Ismail Ahmed Ismail'],
  'محمد يونس إدريس': ['Mohammed Younis Idris', 'Mohamed Younis Idris'],
  'نوال الجاك': ['Nawal El Jack', 'Nawal Aljak'],
  'أمينة بخيت': ['Amina Bakhit', 'Amina Bakheit'],
  'غازي صلاح الدين': ['Ghazi Salahuddin', 'Ghazi Salah al-Din'],
  'محمد موسى': ['Mohamed Musa', 'Mohammed Musa'],
  'سعد الدين إبراهيم': ['Saad Eddin Ibrahim', 'Saad El Din Ibrahim'],
  'إيمان الشريف': ['Iman Al-Sharif', 'Eman Alsharif'],
  'إسماعيل الولي': ['Ismail Al-Wali', 'Ismail al-Wali'],
  'محمد إبراهيم نقد': ['Mohamed Ibrahim Nugud', 'Mohammed Ibrahim Nugud'],
  'التجاني يوسف بشير': ['Al-Tijani Yousif Bashir', 'Tijani Yusuf Bashir'],
};

// توليد تهجئات إنجليزية بديلة شائعة من الصيغ المعروفة
{
  const SUBS = [
    [/\bMohamed\b/g, 'Mohammed'], [/\bMohammed\b/g, 'Muhammad'], [/\bMohamed\b/g, 'Muhammad'],
    [/\bAhmed\b/g, 'Ahmad'], [/\bOsman\b/g, 'Othman'], [/\bHussein\b/g, 'Hussain'],
    [/\bIbrahim\b/g, 'Ebrahim'], [/\bKhalid\b/g, 'Khaled'], [/\bJamal\b/g, 'Gamal'],
    [/\bYoussef\b/g, 'Yousif'], [/\bYousif\b/g, 'Yusuf'], [/\bAbdel\b/g, 'Abdul'],
    [/\bAl-/g, 'El-'], [/\bEl-/g, 'Al-'], [/\bAl /g, 'El '], [/\bEl /g, 'Al '],
    [/\bIssam\b/g, 'Essam'], [/\bFatima\b/g, 'Fatimah'], [/\bSalah\b/g, 'Saleh'],
  ];
  for (const name of Object.keys(EN)) {
    const out = new Set(EN[name]);
    for (const v of [...out]) for (const [re, rep] of SUBS) { const w = v.replace(re, rep); if (w !== v) out.add(w); }
    EN[name] = [...out];
  }
}

// كلمات المجال للتحقق من الوصف/المقدمة
const FIELD_WORDS = {
  singer: ['مغني', 'مطرب', 'فنان', 'غناء', 'singer', 'musician', 'vocalist'],
  football: ['لاعب كرة', 'كرة القدم', 'footballer', 'football player', 'goalkeeper', 'حارس مرمى'],
  writer: ['كاتب', 'شاعر', 'روائي', 'أديب', 'poet', 'writer', 'novelist', 'author'],
  politics: ['سياسي', 'وزير', 'رئيس', 'politician', 'minister', 'president', 'governor', 'والي'],
  acting: ['ممثل', 'ممثلة', 'كوميدي', 'actor', 'actress', 'comedian', 'مخرج', 'director'],
  media: ['صحفي', 'إعلامي', 'مذيع', 'journalist', 'presenter', 'broadcaster', 'كاتب صحفي'],
  religion: ['شيخ', 'صوفي', 'داعية', 'عالم', 'sufi', 'sheikh', 'cleric', 'imam', 'إمام', 'طريقة'],
  society: ['ناشط', 'ناشطة', 'رجل أعمال', 'طبيب', 'activist', 'businessman', 'doctor', 'professor', 'أستاذ', 'مؤرخ', 'historian'],
  sport: ['عداء', 'عداءة', 'رياضي', 'athlete', 'runner', 'sprinter', 'أولمبي', 'olympic'],
};
const SUDAN_WORDS = ['سودان', 'سوداني', 'سودانية', 'الخرطوم', 'الهلال', 'المريخ', 'sudan', 'sudanese', 'khartoum', 'omdurman', 'أم درمان', 'كردفان', 'دارفور', 'النيل الأزرق'];
const hasAny = (text, words) => { const t = (text || '').toLowerCase(); return words.some((w) => t.includes(w)); };
const isSudan = (text) => hasAny(text, SUDAN_WORDS);
const isField = (text, field) => hasAny(text, FIELD_WORDS[field] || []);

// صيغ عربية بديلة للعنوان/البحث
function arVariants(name) {
  const out = new Set([name]);
  const bare = name.replace(/^الشيخ\s+/, '').replace(/^شيخ\s+/, '');
  out.add(bare);
  out.add(name.replace(/عبد\s+/g, 'عبد'));            // عبد القادر -> عبدالقادر
  out.add(name.replace(/عبدال/g, 'عبد ال'));
  out.add(name.replace(/أبو/g, 'ابو').replace(/إ/g, 'ا'));
  const toks = name.split(' ');
  if (toks.length >= 3) { out.add(toks.slice(0, 2).join(' ')); out.add([toks[0], toks[toks.length - 1]].join(' ')); }
  if (toks.length >= 4) out.add(toks.slice(0, 3).join(' '));
  return [...out].filter((v) => v.split(' ').length >= 2);
}

const BAD_FILE = /(قبة|ضريح|مقام|احتفال|مولد|مسجد|قبر|جنازة|تشييع|مظاهرة|احتجاج|مخطوط|ديوان|غلاف|مجلة|flag|map|logo|icon|symbol|coat|emblem|stadium|trophy|signature|autograph|grave|tomb|mosque|building|street|poster|album|cover|qr|barcode|wikidata|commons|oojs|twemoji|breezeicons|info|edit|globe|question|beijing|opera|mask|venus|mars|placeholder|no[_ ]?image|anonymous|default|avatar|silhouette)/i;
const IMG_EXT = /\.(jpe?g|png|gif|webp|tiff?)$/i;

async function resolveFile(host, fileTitle) {
  const d = await api(host, { action: 'query', titles: fileTitle, prop: 'imageinfo', iiprop: 'url|mime', iiurlwidth: '500' });
  const p = (d.query?.pages || [])[0];
  const ii = p?.imageinfo?.[0];
  if (!ii || p.missing) return null;
  if (!/^image\//.test(ii.mime || '')) return null;
  return ii.thumburl || ii.url;
}

// فحص صفحة ويكيبيديا مرشحة: عنوان مطابق + مقدمة سودانية/مجالية -> صورة (pageimage أو ملف داخل المقال باسمه أو صورة الإنفوبوكس)
async function checkWikiPage(host, title, c, lang) {
  const d = await api(host, {
    action: 'query', titles: title, redirects: '1',
    prop: 'pageimages|extracts|images|revisions|pageprops', ppprop: 'wikibase_item',
    pithumbsize: '500', exintro: '1', explaintext: '1', exsentences: '4',
    imlimit: '60', rvprop: 'content', rvslots: 'main',
  });
  const p = (d.query?.pages || [])[0];
  if (!p || p.missing) return { status: 'nopage' };
  const finalTitle = p.title;
  if (/\(توضيح\)|disambiguation/i.test(finalTitle)) return { status: 'disambiguation', title: finalTitle };
  // مطابقة العنوان مع الاسم (عربي أو إنجليزي معروف)
  let titleOk = false, exactTitle = false;
  if (lang === 'ar') {
    const nt = arTokens(c.name), tt = arTokens(finalTitle.replace(/\s*\(.*\)\s*$/, ''));
    exactTitle = coverage(nt, tt) >= 0.99;
    titleOk = exactTitle || (tt.length >= 2 && coverage(tt, nt) >= 0.99);
  } else {
    const tt = enTokens(finalTitle.replace(/\s*\(.*\)\s*$/, ''));
    exactTitle = (EN[c.name] || []).some((v) => coverage(enTokens(v), tt) >= 0.99);
    titleOk = exactTitle || (EN[c.name] || []).some((v) => tt.length >= 2 && coverage(tt, enTokens(v)) >= 0.99);
  }
  const extract = p.extract || '';
  const sudan = isSudan(extract) || isSudan(finalTitle);
  const field = isField(extract, c.field);
  if (!titleOk) return { status: 'title-mismatch', title: finalTitle };
  // عنوان جزئي (جعفر الصادق بدل جعفر الصادق الميرغني) لا يكفي فيه المجال: يلزم ذكر السودان صراحة
  if (!exactTitle && !sudan) return { status: 'unverified', title: finalTitle, extract: extract.slice(0, 140) };
  if (!sudan && !field) return { status: 'unverified', title: finalTitle, extract: extract.slice(0, 140) };
  if (extract && !sudan && field) {
    // مجال مطابق لكن بلا ذكر للسودان: قد يكون شخصاً آخر بنفس الاسم والمجال في بلد آخر
    if (/(مصري|مصرية|سعودي|عراقي|سوري|لبناني|أردني|فلسطيني|مغربي|جزائري|تونسي|ليبي|يمني|كويتي|قطري|إماراتي|egyptian|saudi|iraqi|syrian|lebanese|jordanian|palestinian|moroccan|algerian|tunisian|libyan|yemeni|kuwaiti|qatari|emirati|nigerian|ethiopian|إثيوبي|نيجيري)/i.test(extract))
      return { status: 'other-country', title: finalTitle, extract: extract.slice(0, 140) };
  }
  // 1) pageimage
  if (p.thumbnail?.source) return { status: 'ok', url: p.thumbnail.source, title: finalTitle, via: 'pageimage' };
  // 2) صورة الإنفوبوكس من نص القسم الأول
  const txt = p.revisions?.[0]?.slots?.main?.content || '';
  const m = txt.match(/\|\s*(?:image|صورة|الصورة|photo)\s*=\s*([^\n|]+)/i);
  if (m) {
    let f = m[1].trim().replace(/\[\[|\]\]/g, '').replace(/^(File|ملف|Image|صورة):/i, '').trim();
    if (f && IMG_EXT.test(f) && !BAD_FILE.test(f)) {
      const url = await resolveFile(host, 'File:' + f);
      if (url) return { status: 'ok', url, title: finalTitle, via: 'infobox:' + f };
    }
  }
  // 3) ملفات داخل المقال عنوانها يحتوي اسم الشخصية بوضوح
  const nameToksAr = arTokens(c.name);
  const nameToksEn = (EN[c.name] || []).map(enTokens);
  for (const im of p.images || []) {
    const ft = im.title.replace(/^(File|ملف):/i, '');
    if (!IMG_EXT.test(ft) || BAD_FILE.test(ft)) continue;
    const base = ft.replace(/\.[^.]+$/, '');
    const arHit = coverage(nameToksAr, arTokens(base)) >= 0.99 && nameToksAr.length >= 2;
    const enHit = nameToksEn.some((vt) => vt.length >= 2 && coverage(vt, enTokens(base)) >= 0.99);
    // اسم من كلمتين في ملف: يكفي تطابق الكلمتين؛ ثلاث فأكثر: تطابق كامل أو كلمتان مميزتان + سودان في العنوان
    const partial = nameToksEn.some((vt) => vt.length >= 3 && coverage(vt, enTokens(base)) >= 0.66 && /sudan/i.test(base));
    if (arHit || enHit || partial) {
      const url = await resolveFile(host, im.title);
      if (url) return { status: 'ok', url, title: finalTitle, via: 'article-file:' + ft };
    }
  }
  // 4) ملف داخل المقال تعليقه (caption) يحتوي اسم الشخصية صراحة
  const fileRe = /\[\[\s*(?:File|ملف|Image|صورة)\s*:\s*([^\]|]+)((?:\|[^\]]*)?)\]\]/gi;
  let fm;
  while ((fm = fileRe.exec(txt)) !== null) {
    const ft = fm[1].trim();
    const caption = (fm[2] || '').replace(/\[\[|\]\]/g, ' ');
    if (!IMG_EXT.test(ft) || BAD_FILE.test(ft)) continue;
    const capAr = coverage(nameToksAr, arTokens(caption)) >= 0.99 && nameToksAr.length >= 2;
    const capEn = nameToksEn.some((vt) => vt.length >= 2 && coverage(vt, enTokens(caption)) >= 0.99);
    if (capAr || capEn) {
      const url = await resolveFile(host, 'File:' + ft);
      if (url) return { status: 'ok', url, title: finalTitle, via: 'caption-file:' + ft };
    }
  }
  return { status: 'page-noimage', title: finalTitle, qid: p.pageprops?.wikibase_item || null };
}

// فحص وجود مجموعة عناوين بطلب واحد حتى لا نطلب كل صيغة على حدة
async function existingTitles(host, titles) {
  const uniq = [...new Set(titles)].slice(0, 40);
  if (!uniq.length) return [];
  const d = await api(host, { action: 'query', titles: uniq.join('|'), redirects: '1', prop: 'info' });
  const norm = new Map((d.query?.normalized || []).map((r) => [r.from, r.to]));
  const redir = new Map((d.query?.redirects || []).map((r) => [r.from, r.to]));
  const pages = new Map((d.query?.pages || []).map((pg) => [pg.title, pg]));
  const out = [];
  for (const t of uniq) {
    let title = norm.get(t) || t; title = redir.get(title) || title;
    const pg = pages.get(title);
    if (pg && !pg.missing && !out.includes(pg.title)) out.push(pg.title);
  }
  return out;
}

async function wikiSearch(host, query, limit = 6) {
  const d = await api(host, { action: 'query', list: 'search', srsearch: query, srlimit: String(limit), srnamespace: '0' });
  return (d.query?.search || []).map((s) => s.title);
}

async function tryWikipedia(c, state) {
  // عربية: عناوين مباشرة بصيغ بديلة ثم بحث
  const tried = new Set();
  for (const v of await existingTitles('ar.wikipedia.org', arVariants(c.name))) {
    if (tried.has('ar:' + v)) continue; tried.add('ar:' + v);
    const r = await checkWikiPage('ar.wikipedia.org', v, c, 'ar');
    if (r.status === 'ok') return { ...r, source: 'ويكيبيديا العربية: ' + r.title };
    if (r.status === 'page-noimage') { state.pageNoImage = 'ويكيبيديا العربية: ' + r.title; if (r.qid) state.qids.add(r.qid); }
    if (r.status === 'other-country' || r.status === 'unverified') state.rejected.push(`ar «${r.title}» (${r.status})`);
  }
  for (const q of [`"${c.name}" سوداني`, `"${c.name.replace(/^الشيخ\s+/, '')}"`]) {
    for (const t of await wikiSearch('ar.wikipedia.org', q)) {
      if (tried.has('ar:' + t)) continue; tried.add('ar:' + t);
      // ترشيح سريع بمطابقة العنوان قبل جلب الصفحة
      const nt = arTokens(c.name), tt = arTokens(t.replace(/\s*\(.*\)\s*$/, ''));
      if (!(coverage(nt, tt) >= 0.66 || (tt.length >= 2 && coverage(tt, nt) >= 0.99))) continue;
      const r = await checkWikiPage('ar.wikipedia.org', t, c, 'ar');
      if (r.status === 'ok') return { ...r, source: 'ويكيبيديا العربية (بحث): ' + r.title };
      if (r.status === 'page-noimage') { state.pageNoImage = 'ويكيبيديا العربية: ' + r.title; if (r.qid) state.qids.add(r.qid); }
      if (r.status === 'other-country' || r.status === 'unverified') state.rejected.push(`ar «${r.title}» (${r.status})`);
    }
  }
  // إنجليزية: عناوين معروفة ثم بحث
  for (const v of await existingTitles('en.wikipedia.org', (EN[c.name] || []).slice(0, 16))) {
    if (tried.has('en:' + v)) continue; tried.add('en:' + v);
    const r = await checkWikiPage('en.wikipedia.org', v, c, 'en');
    if (r.status === 'ok') return { ...r, source: 'ويكيبيديا الإنجليزية: ' + r.title };
    if (r.status === 'page-noimage') { state.pageNoImage = (state.pageNoImage ? state.pageNoImage + ' + ' : '') + 'EN: ' + r.title; if (r.qid) state.qids.add(r.qid); }
    if (r.status === 'other-country' || r.status === 'unverified') state.rejected.push(`en «${r.title}» (${r.status})`);
  }
  for (const v of (EN[c.name] || []).slice(0, 2)) {
    for (const t of await wikiSearch('en.wikipedia.org', `"${v}" Sudanese`)) {
      if (tried.has('en:' + t)) continue; tried.add('en:' + t);
      const tt = enTokens(t.replace(/\s*\(.*\)\s*$/, ''));
      if (!(EN[c.name] || []).some((x) => coverage(enTokens(x), tt) >= 0.66)) continue;
      const r = await checkWikiPage('en.wikipedia.org', t, c, 'en');
      if (r.status === 'ok') return { ...r, source: 'ويكيبيديا الإنجليزية (بحث): ' + r.title };
      if (r.status === 'page-noimage') { state.pageNoImage = (state.pageNoImage ? state.pageNoImage + ' + ' : '') + 'EN: ' + r.title; if (r.qid) state.qids.add(r.qid); }
      if (r.status === 'other-country' || r.status === 'unverified') state.rejected.push(`en «${r.title}» (${r.status})`);
    }
  }
  return null;
}

async function tryWikidata(c, state) {
  for (const qid of state.qids || []) {
    const e = await api('www.wikidata.org', { action: 'wbgetentities', ids: qid, props: 'claims|descriptions|labels', languages: 'ar|en' });
    const ent = e.entities?.[qid];
    const file = ent?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (file && !BAD_FILE.test(file)) {
      const url = await resolveFile('commons.wikimedia.org', 'File:' + file);
      if (url) return { url, source: `ويكيداتا ${qid} (من صفحة ويكيبيديا الموثقة) P18: ${file}` };
    }
    if (ent) state.entity = state.entity || `${qid} (من صفحة ويكيبيديا) بلا P18`;
  }
  const queries = [
    ...arVariants(c.name).slice(0, 2).map((q) => [q, 'ar']),
    ...(EN[c.name] || []).slice(0, 2).map((q) => [q, 'en']),
  ];
  const seen = new Set();
  for (const [q, lang] of queries) {
    const d = await api('www.wikidata.org', { action: 'wbsearchentities', search: q, language: lang, uselang: lang, limit: '7', type: 'item' });
    for (const hit of d.search || []) {
      if (seen.has(hit.id)) continue; seen.add(hit.id);
      const label = hit.label || '';
      // مطابقة التسمية مع الاسم
      const arOk = coverage(arTokens(c.name), arTokens(label)) >= 0.99;
      const enOk = (EN[c.name] || []).some((v) => coverage(enTokens(v), enTokens(label)) >= 0.99);
      if (!arOk && !enOk) continue;
      const desc = hit.description || '';
      // جلب الكيان: P18 + الجنسية P27 + الوصف
      const e = await api('www.wikidata.org', { action: 'wbgetentities', ids: hit.id, props: 'claims|descriptions|labels', languages: 'ar|en' });
      const ent = e.entities?.[hit.id];
      if (!ent) continue;
      const descs = Object.values(ent.descriptions || {}).map((x) => x.value).join(' | ') + ' | ' + desc;
      const citizenship = (ent.claims?.P27 || []).map((x) => x.mainsnak?.datavalue?.value?.id);
      const sudanCitizen = citizenship.includes('Q1049'); // السودان
      const sudanDesc = isSudan(descs);
      const fieldDesc = isField(descs, c.field);
      if (!sudanCitizen && !sudanDesc && !fieldDesc) { state.rejected.push(`wikidata ${hit.id} «${label}» وصف غير مؤكد: ${descs.slice(0, 80)}`); continue; }
      if (!sudanCitizen && !sudanDesc && citizenship.length && !citizenship.includes('Q1049')) {
        state.rejected.push(`wikidata ${hit.id} «${label}» جنسية غير سودانية`); continue;
      }
      state.entity = `${hit.id} «${label}» (${descs.slice(0, 70)})`; state.qids.add(hit.id);
      const file = ent.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
      if (!file) continue;
      if (BAD_FILE.test(file)) { state.rejected.push(`wikidata ${hit.id} P18 ملف غير شخصي: ${file}`); continue; }
      const url = await resolveFile('commons.wikimedia.org', 'File:' + file);
      if (url) return { url, source: `ويكيداتا ${hit.id} P18: ${file}` };
    }
  }
  return null;
}

async function tryCommons(c, state) {
  const queries = [
    ...arVariants(c.name).slice(0, 1).map((v) => `filetype:bitmap intitle:"${v}"`),
    ...(EN[c.name] || []).slice(0, 3).map((v) => `filetype:bitmap intitle:"${v}"`),
    ...(EN[c.name] || []).slice(0, 1).map((v) => `filetype:bitmap "${v}" sudan`),
  ];
  const nameToksAr = arTokens(c.name);
  const nameToksEn = (EN[c.name] || []).map(enTokens);
  const seenFiles = new Set();
  for (const q of queries) {
    const d = await api('commons.wikimedia.org', {
      action: 'query', generator: 'search', gsrsearch: q, gsrnamespace: '6', gsrlimit: '10',
      prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: '500',
    });
    for (const p of d.query?.pages || []) {
      const ft = p.title.replace(/^File:/i, '');
      if (seenFiles.has(ft)) continue; seenFiles.add(ft);
      if (!IMG_EXT.test(ft) || BAD_FILE.test(ft)) continue;
      const base = ft.replace(/\.[^.]+$/, '');
      const arHit = nameToksAr.length >= 2 && coverage(nameToksAr, arTokens(base)) >= 0.99;
      const enHit = nameToksEn.some((vt) => vt.length >= 2 && coverage(vt, enTokens(base)) >= 0.99);
      if (!arHit && !enHit) { state.commonsRejected++; continue; }
      const ii = p.imageinfo?.[0];
      if (!ii || !/^image\//.test(ii.mime || '')) continue;
      // عنوان الملف وحده لا يكفي للأسماء الشائعة (وجدنا ناقداً مسرحياً ومصوّراً بنفس أسماء مغنّين).
      // يلزم تأكيد من وصف الملف/تصنيفاته: سودان + مجال، أو اسم مميز طويل + سودان،
      // أو واصف مجال في العنوان نفسه (singer/footballer/poet...).
      const desc = ((ii.extmetadata?.ImageDescription?.value || '') + ' ' + (ii.extmetadata?.Categories?.value || ''))
        .replace(/<[^>]+>/g, ' ');
      const sudanDesc = isSudan(desc);
      const fieldDesc = isField(desc, c.field);
      const titleField = isField(base, c.field) || /(singer|footballer|poet|writer|actor|actress|politician|journalist|مغني|مطرب|لاعب|شاعر|ممثل|صحفي)/i.test(base);
      const longName = Math.max(nameToksAr.length, ...nameToksEn.map((t) => t.length)) >= 3;
      const COMMON_FIRST = ['محمد', 'احمد', 'علي', 'حسن', 'حسين', 'ابراهيم', 'خالد', 'عمر', 'يوسف', 'عبد', 'الفاتح', 'mohamed', 'mohammed', 'muhammad', 'ahmed', 'ahmad', 'ali', 'hassan', 'hussein', 'ibrahim', 'khalid', 'omar', 'yusuf', 'youssef'];
      const fileToks = [...arTokens(base), ...enTokens(base)];
      const nameToksAll = new Set([...nameToksAr, ...nameToksEn.flat()]);
      const extraName = COMMON_FIRST.filter((t) => fileToks.includes(t) && !nameToksAll.has(t));
      if (extraName.length) { state.rejected.push(`commons «${ft}» فيه اسم شخص آخر (${extraName.join('،')})`); continue; }
      const conflictProfession = /(photographer|مصور|ناقد|critic|theatre|مسرحي)/i.test(desc) && !fieldDesc;
      if (conflictProfession) { state.rejected.push(`commons «${ft}» وصف مهنة أخرى: ${desc.slice(0, 70)}`); continue; }
      const exactBase = (nameToksAr.length >= 3 && arTokens(base).length === nameToksAr.length && coverage(nameToksAr, arTokens(base)) >= 0.99)
        || nameToksEn.some((vt) => vt.length >= 3 && enTokens(base).length === vt.length && coverage(vt, enTokens(base)) >= 0.99);
      const otherCountryDesc = /(egyptian|saudi|iraqi|syrian|lebanese|moroccan|algerian|tunisian|مصري|سعودي|عراقي|سوري|لبناني|مغربي|جزائري|تونسي)/i.test(desc) && !sudanDesc;
      if (otherCountryDesc) { state.rejected.push(`commons «${ft}» وصف بلد آخر`); continue; }
      if (!((sudanDesc && fieldDesc) || (longName && sudanDesc) || (titleField && sudanDesc) || (titleField && fieldDesc) || exactBase)) {
        state.rejected.push(`commons «${ft}» عنوان مطابق لكن الوصف لا يؤكد السودان/المجال: ${desc.slice(0, 70) || '(بلا وصف)'}`);
        continue;
      }
      return { url: ii.thumburl || ii.url, source: 'كومنز: ' + ft };
    }
  }
  return null;
}

// ---------- مصادر موسعة ----------
// ويكيبيديا بلغات أخرى عبر sitelinks كيان ويكيداتا المؤكد (الهوية مضمونة بالكيان)
const SUDAN_MULTI = ['sudan', 'soudan', 'sudán', 'судан', 'sudanese', 'soudanais', 'sudanés', 'sudanes', 'sudão', 'südsudan', 'khartoum', 'jartum', 'cartum', 'хартум', 'sudanlı'];
async function tryOtherLangWiki(c, state) {
  const langs = ['fr','de','es','ru','it','pt','nl','pl','tr','fa','ur','sv','no','da','fi','cs','uk','ja','zh','ko','id','ms','sw','ha','yo','am','ti','el','hy','ka','az','bg','sr','hr','sk','sl','lt','lv','et','ca','eu','gl','af','sq','mk','bs','he','hi','bn','ps','ku','ckb','so','eo','cy','ga','is','lb','ast','oc','scn','nap'];
  for (const qid of state.qids || []) {
    let ent;
    try {
      const e = await api('www.wikidata.org', { action: 'wbgetentities', ids: qid, props: 'sitelinks|claims' });
      ent = e.entities?.[qid];
    } catch { continue; }
    if (!ent) continue;
    // تصنيف كومنز P373 لاحقاً في tryCommonsDepicts
    const cat = ent.claims?.P373?.[0]?.mainsnak?.datavalue?.value;
    if (cat) state.commonsCategory = cat;
    const links = ent.sitelinks || {};
    for (const lang of langs) {
      const sl = links[lang + 'wiki'];
      if (!sl) continue;
      try {
        const d = await api(lang + '.wikipedia.org', {
          action: 'query', titles: sl.title, redirects: '1',
          prop: 'pageimages|extracts', pithumbsize: '500', exintro: '1', explaintext: '1', exsentences: '3',
        });
        const p = (d.query?.pages || [])[0];
        if (!p?.thumbnail?.source) continue;
        const file = decodeURIComponent(p.thumbnail.source.split('/').pop() || '');
        if (BAD_FILE.test(file)) { state.rejected.push(`${lang}wiki صورة غير شخصية: ${file}`); continue; }
        const extract = (p.extract || '').toLowerCase();
        // الهوية من الكيان المؤكد؛ نطلب مع ذلك إشارة سودان/مجال في المقدمة إن وُجدت مقدمة
        if (extract && !SUDAN_MULTI.some((w) => extract.includes(w)) && !isField(extract, c.field)) {
          state.rejected.push(`${lang}wiki «${p.title}» مقدمة لا تؤكد السودان/المجال`); continue;
        }
        return { url: p.thumbnail.source, source: `ويكيبيديا (${lang}) عبر ويكيداتا ${qid}: ${p.title}` };
      } catch (e) { state.rejected.push(`${lang}wiki خطأ: ${e.message}`); }
    }
  }
  return null;
}

// كومنز: ملفات تصف الشخصية بنيوياً (P180 depicts) أو داخل تصنيفها P373
async function tryCommonsDepicts(c, state) {
  const nameToksAr = arTokens(c.name);
  const nameToksEn = (EN[c.name] || []).map(enTokens);
  const nameInTitle = (base) => (nameToksAr.length >= 2 && coverage(nameToksAr, arTokens(base)) >= 0.66)
    || nameToksEn.some((vt) => vt.length >= 2 && coverage(vt, enTokens(base)) >= 0.66);
  for (const qid of state.qids || []) {
    try {
      const d = await api('commons.wikimedia.org', {
        action: 'query', generator: 'search', gsrsearch: `haswbstatement:P180=${qid} filetype:bitmap`,
        gsrnamespace: '6', gsrlimit: '20', prop: 'imageinfo', iiprop: 'url|mime', iiurlwidth: '500',
      });
      const pages = (d.query?.pages || []).filter((p) => {
        const ft = p.title.replace(/^File:/i, '');
        return IMG_EXT.test(ft) && !BAD_FILE.test(ft) && /^image\//.test(p.imageinfo?.[0]?.mime || '');
      });
      const named = pages.find((p) => nameInTitle(p.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '')));
      const pick = named || (pages.length === 1 ? pages[0] : null);
      if (pick) return { url: pick.imageinfo[0].thumburl || pick.imageinfo[0].url, source: `كومنز (depicts ${qid}): ${pick.title.replace(/^File:/i, '')}` };
      if (pages.length > 1) state.rejected.push(`كومنز depicts ${qid}: ${pages.length} ملفات بلا اسم واضح في العنوان`);
    } catch (e) { state.rejected.push('كومنز depicts خطأ: ' + e.message); }
  }
  if (state.commonsCategory) {
    try {
      const d = await api('commons.wikimedia.org', {
        action: 'query', generator: 'categorymembers', gcmtitle: 'Category:' + state.commonsCategory,
        gcmtype: 'file', gcmlimit: '30', prop: 'imageinfo', iiprop: 'url|mime', iiurlwidth: '500',
      });
      const pages = (d.query?.pages || []).filter((p) => {
        const ft = p.title.replace(/^File:/i, '');
        return IMG_EXT.test(ft) && !BAD_FILE.test(ft) && /^image\//.test(p.imageinfo?.[0]?.mime || '');
      });
      const named = pages.find((p) => nameInTitle(p.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '')));
      if (named) return { url: named.imageinfo[0].thumburl || named.imageinfo[0].url, source: `كومنز (تصنيف ${state.commonsCategory}): ${named.title.replace(/^File:/i, '')}` };
    } catch (e) { state.rejected.push('كومنز تصنيف خطأ: ' + e.message); }
  }
  return null;
}

// Deezer: صورة الفنان الرسمية في كتالوج المنصة — للمغنّين فقط، مطابقة اسم دقيقة + ألبومات عربية
let deezerChain = Promise.resolve();
function deezerGet(path) {
  const run = async () => {
    await sleep(350);
    const res = await fetch('https://api.deezer.com' + path, { headers: UA });
    if (res.status === 429) { await sleep(15000); return deezerGet(path); }
    if (!res.ok) throw new Error('deezer HTTP ' + res.status);
    return res.json();
  };
  deezerChain = deezerChain.then(run, run);
  return deezerChain;
}
async function tryDeezer(c, state) {
  if (c.field !== 'singer') return null;
  const queries = [c.name, ...(EN[c.name] || []).slice(0, 2)];
  const seen = new Set();
  for (const q of queries) {
    let d;
    try { d = await deezerGet('/search/artist?limit=5&q=' + encodeURIComponent(q)); } catch (e) { state.rejected.push('deezer خطأ: ' + e.message); continue; }
    for (const a of d.data || []) {
      if (seen.has(a.id)) continue; seen.add(a.id);
      const arExact = normAr(a.name) === normAr(c.name);
      const enExact = (EN[c.name] || []).some((v) => {
        const vt = enTokens(v), at = enTokens(a.name);
        return vt.length >= 2 && at.length === vt.length && coverage(vt, at) >= 0.99;
      });
      if (!arExact && !enExact) continue;
      const pic = a.picture_xl || a.picture_big || '';
      if (!pic || pic.includes('d41d8cd98f00b204e9800998ecf8427e') || /\/images\/artist\/\/ /.test(pic)) {
        state.rejected.push(`deezer «${a.name}» بلا صورة فنان (placeholder)`); continue;
      }
      // تحقق هوية: ألبومات بعناوين عربية (المغنّون السودانيون) أو اسم عربي دقيق مميز
      let arabicAlbums = 0, albumTitles = [];
      try {
        const al = await deezerGet(`/artist/${a.id}/albums?limit=10`);
        albumTitles = (al.data || []).map((x) => x.title || '');
        arabicAlbums = albumTitles.filter((t) => /[\u0600-\u06FF]/.test(t)).length;
      } catch { /* ignore */ }
      if (!arExact && arabicAlbums === 0) { state.rejected.push(`deezer «${a.name}» اسم إنجليزي مطابق لكن لا ألبومات عربية تؤكد`); continue; }
      return { url: pic, source: `Deezer (صورة فنان، id=${a.id} «${a.name}»${albumTitles.length ? '، ألبومات: ' + albumTitles.slice(0, 3).join('، ') : ''})` };
    }
  }
  return null;
}

// Openverse: صور CC بعنوان يسمي الشخصية بوضوح (+سودان/مجال عند الاسم القصير)
let ovChain = Promise.resolve();
function openverseGet(q) {
  const run = async () => {
    await sleep(1600);
    const res = await fetch('https://api.openverse.org/v1/images/?page_size=12&q=' + encodeURIComponent(q), { headers: UA });
    if (res.status === 429) { await sleep(20000); return openverseGet(q); }
    if (!res.ok) throw new Error('openverse HTTP ' + res.status);
    return res.json();
  };
  ovChain = ovChain.then(run, run);
  return ovChain;
}
async function tryOpenverse(c, state) {
  const nameToksAr = arTokens(c.name);
  const nameToksEn = (EN[c.name] || []).map(enTokens);
  const queries = (EN[c.name] || []).length ? [(EN[c.name][0]) + ' Sudan'] : [c.name];
  for (const q of queries) {
    let d;
    try { d = await openverseGet(q); } catch (e) { state.rejected.push('openverse خطأ: ' + e.message); continue; }
    for (const r of d.results || []) {
      const title = r.title || '';
      if (!r.url || BAD_FILE.test(title)) continue;
      if (/social|facebook|instagram|twitter|x\.com/i.test(r.foreign_landing_url || '')) continue;
      const arHit = nameToksAr.length >= 2 && coverage(nameToksAr, arTokens(title)) >= 0.99;
      const enHit = nameToksEn.some((vt) => vt.length >= 2 && coverage(vt, enTokens(title)) >= 0.99);
      const enPartial = nameToksEn.some((vt) => vt.length >= 3 && coverage(vt, enTokens(title)) >= 0.66) && /sudan/i.test(title + ' ' + (r.tags || []).map((t) => t.name).join(' '));
      if (!arHit && !enHit && !enPartial) continue;
      // اسم من كلمتين شائعتين: يلزم ذكر السودان/المجال في العنوان أو الوسوم
      const ctx = title + ' ' + (r.tags || []).map((t) => t.name).join(' ');
      const longName = Math.max(nameToksAr.length, ...nameToksEn.map((t) => t.length), 0) >= 3;
      if (!longName && !isSudan(ctx) && !isField(ctx, c.field)) continue;
      return { url: r.url, source: `Openverse (${r.source || 'CC'}): «${title}» ${r.foreign_landing_url || ''}`.trim() };
    }
  }
  return null;
}

async function verifyUrl(url) {
  try {
    let res = await fetch(url, { method: 'HEAD', headers: UA, redirect: 'follow' });
    if (res.status === 405 || res.status === 403) res = await fetch(url, { method: 'GET', headers: { ...UA, range: 'bytes=0-1023' }, redirect: 'follow' });
    const ct = res.headers.get('content-type') || '';
    return { ok: res.status >= 200 && res.status < 300 && /^image\//.test(ct), status: res.status, ct };
  } catch (e) { return { ok: false, status: String(e.message || e), ct: '' }; }
}

// ---------- التشغيل ----------
const photosPath = new URL('../src/photos.json', import.meta.url);
function savePhotos() { // حفظ ذري: ملف مؤقت ثم rename حتى لا يضيع التقدم عند القتل
  const tmp = new URL('../src/photos.json.tmp', import.meta.url);
  writeFileSync(tmp, JSON.stringify(photos, null, 1));
  renameSync(tmp, photosPath);
}
const photos = JSON.parse(readFileSync(photosPath, 'utf8'));
const before = Object.keys(photos).length;
// صور موجودة ثبت بالفحص أنها ليست للشخصية (شخص آخر/رمز/ضريح/مخطوط) — تُحذف ويُعاد البحث عن بديل
const WRONG_EXISTING = {
  'غازي صلاح الدين': 'الصورة كانت لـ Kazi Salahuddin من بنغلاديش',
  'محمد موسى': 'الصورة كانت للاعب Mohammed Musa في قطر، والشخصية ممثل',
  'سعد الدين إبراهيم': 'الصورة كانت لعالم الاجتماع المصري سعد الدين إبراهيم',
  'إيمان الشريف': 'الصورة كانت غلاف مجلة تونسية',
  'إسماعيل الولي': 'الصورة كانت ضريحاً لا الشخصية',
  'محمد إبراهيم نقد': 'الصورة كانت نجمة حمراء (رمز) لا الشخصية',
  'التجاني يوسف بشير': 'الصورة كانت مخطوط ديوان لا الشخصية',
  'الشيخ حمد النيل': 'الصورة كانت قبة/احتفال مولد لا الشخص',
  'الشيخ قريب الله': 'الصورة كانت لابنه محمد الفاتح قريب الله لا له',
  'جعفر الصادق الميرغني': 'صفحة «جعفر الصادق» هي الإمام جعفر الصادق لا الميرغني',
};
const removedWrong = [];
for (const [name, why] of Object.entries(WRONG_EXISTING)) {
  if (photos[name]) { delete photos[name]; removedWrong.push(`${name}: ${why}`); }
}
const missingChars = characters.filter((c) => !photos[c.name]);
console.log(`total=${characters.length} before=${before} missing=${missingChars.length}`);

const added = [];
const stillMissing = [];
async function processChar(c) {
  const state = { rejected: [], commonsRejected: 0, pageNoImage: null, entity: null, qids: new Set() };
  let found = null;
  try {
    found = await tryWikipedia(c, state);
    if (!found) found = await tryWikidata(c, state);
    if (!found) found = await tryOtherLangWiki(c, state);
    if (!found) found = await tryCommons(c, state);
    if (!found) found = await tryCommonsDepicts(c, state);
    if (!found) found = await tryDeezer(c, state);
    if (!found) found = await tryOpenverse(c, state);
  } catch (e) {
    console.log('ERROR', c.name, e.message);
    state.rejected.push('خطأ شبكة: ' + e.message);
  }
  if (found) {
    const v = await verifyUrl(found.url);
    if (v.ok) {
      photos[c.name] = found.url;
      added.push({ name: c.name, field: c.field, source: found.source, url: found.url });
      console.log(`OK | ${c.name} | ${found.source}`);
    } else {
      console.log(`BADURL | ${c.name} | ${found.url} | ${v.status} ${v.ct}`);
      state.rejected.push(`رابط لم يتحقق (${v.status}): ${found.source}`);
      stillMissing.push({ c, state });
    }
  } else {
    stillMissing.push({ c, state });
    console.log(`MISS | ${c.name} | page=${state.pageNoImage || '-'} entity=${state.entity || '-'} rejected=${state.rejected.length}`);
  }
  savePhotos(); // حفظ تقدمي ذري
}
let cursor = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (cursor < missingChars.length) { const c = missingChars[cursor++]; await processChar(c); }
}));
// ترتيب التقرير بترتيب الشخصيات الأصلي
const order = new Map(characters.map((c, i) => [c.name, i]));
added.sort((a, b) => order.get(a.name) - order.get(b.name));
stillMissing.sort((a, b) => order.get(a.c.name) - order.get(b.c.name));

// ---------- تحقق نهائي: كل الروابط + لا تكرار ----------
const normUrl = (u) => u.split('?')[0].toLowerCase();
const byUrl = new Map();
for (const [name, url] of Object.entries(photos)) {
  const k = normUrl(url);
  if (!byUrl.has(k)) byUrl.set(k, []);
  byUrl.get(k).push(name);
}
const dupes = [...byUrl.entries()].filter(([, n]) => n.length > 1);
const broken = [];
for (const [name, url] of Object.entries(photos)) {
  const v = await verifyUrl(url);
  if (!v.ok) broken.push({ name, url, status: v.status, ct: v.ct });
  await sleep(60);
}
const after = Object.keys(photos).length;
console.log(`\nbefore=${before} added=${added.length} after=${after}/${characters.length} missing=${characters.length - after} dupes=${dupes.length} broken=${broken.length}`);
for (const d of dupes) console.log('DUPE', d[1].join(' + '), d[0]);
for (const b of broken) console.log('BROKEN', b.name, b.status, b.url);

// ---------- التقرير ----------
function reasonFor({ c, state }) {
  const parts = [];
  if (state.pageNoImage) parts.push(`صفحة موجودة بلا صورة حرة (${state.pageNoImage})`);
  if (state.entity) parts.push(`كيان ويكيداتا موجود بلا P18 (${state.entity})`);
  if (!state.pageNoImage && !state.entity) parts.push('لا صفحة مطابقة في ويكيبيديا العربية/الإنجليزية ولا كيان ويكيداتا مؤكد');
  if (state.rejected.length) parts.push('نتائج متشابهة رُفضت لعدم التأكد من الهوية: ' + state.rejected.slice(0, 3).join('؛ '));
  if (state.commonsRejected) parts.push(`ملفات كومنز قريبة (${state.commonsRejected}) عنوانها لا يحتوي الاسم بوضوح فرُفضت`);
  if (!state.pageNoImage && !state.entity && !state.rejected.length && !state.commonsRejected)
    parts.push('لا ملف كومنز بعنوان يحتوي الاسم');
  return parts.join(' — ');
}
const lines = [];
lines.push('# تقرير صور «منو ده؟» — بحث عميق في ويكيميديا');
lines.push('');
lines.push(`- الشخصيات: ${characters.length}`);
lines.push(`- الصور قبل: الأصل قبل التشغيل السابق المضطرب 65 (وصل تقريره إلى 83 لكن قُتل أثناء حفظ غير ذري فبقي 64، وحُذفت إضافاته الثلاث المشكوك فيها: قبة حمد النيل، محمد الفاتح قريب الله، جعفر الصادق الإمام) — وبداية هذا التشغيل: ${before}؛ الحفظ الآن ذري tmp+rename`);
lines.push(`- حُذفت صور قديمة خاطئة ثبت أنها ليست للشخصية: ${removedWrong.length}${removedWrong.length ? ' — ' + removedWrong.join('؛ ') : ''}`);
lines.push(`- أُضيفت في هذا التشغيل: ${added.length}`);
lines.push(`- الصور بعد: ${after} / ${characters.length}`);
lines.push(`- بلا صورة (صورة افتراضية): ${characters.length - after}`);
lines.push(`- روابط مكررة لشخصيتين: ${dupes.length}${dupes.length ? ' — ' + dupes.map((d) => d[1].join(' + ')).join('؛ ') : ''}`);
lines.push(`- روابط لا تعمل عند التحقق النهائي: ${broken.length}${broken.length ? ' — ' + broken.map((b) => `${b.name} (${b.status})`).join('؛ ') : ''}`);
lines.push('');
lines.push('المصادر: ويكيبيديا العربية/الإنجليزية (عنوان مطابق + مقدمة تؤكد السودان/المجال)، ويكيداتا P18، ويكيبيديا بلغات أخرى عبر sitelinks الكيان المؤكد، كومنز (عنوان ملف يحتوي الاسم/وصف يؤكد، أو depicts P180، أو تصنيف P373)، Deezer للمغنّين (مطابقة اسم دقيقة + ألبومات عربية)، Openverse CC (عنوان يسمي الشخصية). لا صور مولدة ولا سوشيال ولا روابط موقعة.');
lines.push('');
lines.push('## أُضيفت في هذا التشغيل');
lines.push('');
if (!added.length) lines.push('(لا شيء)');
for (const a of added) lines.push(`- ${a.name} (${a.field}) — ${a.source}`);
lines.push('');
lines.push('## من بقي بلا صورة ولماذا');
lines.push('');
for (const m of stillMissing) lines.push(`- ${m.c.name} (${m.c.field}): ${reasonFor(m)}`);
lines.push('');
{ const tmp=new URL('./photos-report.md.tmp', import.meta.url); writeFileSync(tmp, lines.join('\n')); renameSync(tmp, new URL('./photos-report.md', import.meta.url)); }
console.log('report written: scripts/photos-report.md');
