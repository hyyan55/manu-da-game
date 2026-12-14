// تكميل الصور من ويكيبيديا الإنجليزية بعناوين معروفة محددة يدوياً (لا بحث تخميني).
import { readFileSync, writeFileSync } from 'node:fs';
const photosPath = new URL('../src/photos.json', import.meta.url);
const photos = JSON.parse(readFileSync(photosPath, 'utf8'));
const MAP = {
  'هيثم مصطفى': 'Haitham Mustafa', 'فيصل العجب': 'Faisal Al-Agab',
  'مدثر كاريكا': 'Mudather Karika', 'رمضان عجب': 'Ramadan Agab',
  'محمد عبد الرحمن الغربال': 'Mohamed Abdelrahman (footballer)',
  'أطهر الطاهر': 'Athar El Tahir', 'صلاح نمر': 'Salah Nemer',
  'بكري المدينة': 'Bakri Al-Madina', 'سيف تيري': 'Seif Terry',
  'ياسر مزمل': 'Yaser Muzmel', 'أبو عاقلة عبد الله': 'Abuaagla Abdalla',
  'منجد النيل': 'Monged El Neel', 'أمير كمال': 'Amir Kamal (footballer)',
  'عمر بخيت': 'Omar Bakhit', 'مهند الطاهر': 'Muhannad El Tahir',
  'نزار حامد': 'Nazar Hamid', 'أحمد حامد التش': 'Ahmed Hamed Al-Tash',
  'السماني الصاوي': 'Al-Samani Al-Sawi', 'محمد الرشيد': 'Mohamed Al-Rasheed',
  'صلاح عادل': 'Salah Adel',
  'طه سليمان': 'Taha Suleiman', 'ندى القلعة': 'Nada Al-Qalaa',
  'أبو عركي البخيت': 'Abu Araki al-Bakheit', 'عبد القادر سالم': 'Abdel Gadir Salim',
  'عمر إحساس': 'Omar Ihsas',
  'أمير تاج السر': 'Amir Tag Elsir', 'حمور زيادة': 'Hammour Ziada',
  'رانيا مأمون': 'Rania Mamoun',
  'محمد حمدان دقلو حميدتي': 'Mohamed Hamdan Dagalo',
  'نافع علي نافع': 'Nafie Ali Nafie', 'أحمد هارون': 'Ahmed Haroun',
  'بكري حسن صالح': 'Bakri Hassan Saleh', 'عبد الواحد محمد نور': 'Abdul Wahid al Nur',
  'خالد عمر يوسف': 'Khalid Omar Yousif', 'إبراهيم البدوي': 'Ibrahim Elbadawi',
  'أسماء محمد عبد الله': 'Asma Mohamed Abdalla',
  'مريم الصادق المهدي': 'Mariam al-Sadiq al-Mahdi',
  'فاطمة أحمد إبراهيم': 'Fatima Ahmed Ibrahim',
  'آلاء صلاح': "Alaa Salah", 'أسامة داود عبد اللطيف': 'Osama Daoud Abdellatif',
  'إسماعيل أحمد إسماعيل': 'Ismail Ahmed Ismail',
  'محمد يونس إدريس': 'Mohammed Younis Idris', 'نوال الجاك': 'Nawal El Jack',
  'أمينة بخيت': 'Amina Bakhit', 'أبو بكر كاكي': 'Abubaker Kaki',
  'إدريس جماع': 'Idris Mohamed Jamaa',
};
const todo = Object.entries(MAP).filter(([name]) => !photos[name]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let added = 0;
for (let i = 0; i < todo.length; i += 40) {
  const batch = todo.slice(i, i + 40);
  const url = 'https://en.wikipedia.org/w/api.php?' + new URLSearchParams({
    format: 'json', action: 'query', titles: batch.map(([, t]) => t).join('|'),
    prop: 'pageimages', pithumbsize: '500', redirects: '1',
  });
  const res = await fetch(url, { headers: { 'user-agent': 'ManuDaGame/1.0 (seed photo fetch)' } });
  if (!res.ok) { console.log('en wiki', res.status); break; }
  const data = await res.json();
  const pages = Object.values(data.query?.pages || {});
  const byTitle = new Map(pages.map((p) => [p.title, p]));
  const redirectTo = new Map((data.query?.redirects || []).map((r) => [r.from, r.to]));
  const normalizedTo = new Map((data.query?.normalized || []).map((r) => [r.from, r.to]));
  for (const [name, title] of batch) {
    let t = normalizedTo.get(title) || title;
    t = redirectTo.get(t) || t;
    const thumb = byTitle.get(t)?.thumbnail?.source;
    if (thumb) { photos[name] = thumb; added++; console.log('OK |', name, '|', t); }
  }
  await sleep(600);
}
writeFileSync(photosPath, JSON.stringify(photos, null, 1));
console.log(`added=${added} totalPhotos=${Object.keys(photos).length}`);
