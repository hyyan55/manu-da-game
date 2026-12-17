'use strict';
// بنك الأسئلة: حقائق ملموسة فقط، بصياغة عن «الشخصية» حتى لا تتسرب معلومة الجنس من الصياغة.
const FIELDS = {
  singer: 'الغناء', football: 'كرة القدم', writer: 'الأدب والشعر',
  politics: 'السياسة والحكم', acting: 'التمثيل والكوميديا', media: 'الإعلام والصحافة',
  religion: 'الدين والتصوف', society: 'المجتمع والعلم والأعمال', sport: 'رياضات أخرى غير كرة القدم',
};

// trait -> [نص السؤال, المجالات التي يصلح السؤال عنها]
const TRAITS = {
  oud: ['هل تغنّي الشخصية بمصاحبة العود؟', ['singer']],
  national: ['هل للشخصية أعمال وطنية مشهورة؟', ['singer', 'writer']],
  heritage: ['هل تغنّي الشخصية أغاني تراثية؟', ['singer']],
  hakiba: ['هل تنتمي الشخصية لجيل أغاني الحقيبة؟', ['singer']],
  modern: ['هل أسلوب الشخصية الغنائي حديث/شبابي؟', ['singer']],
  daluka: ['هل يرتبط غناء الشخصية بالدلوكة؟', ['singer']],
  composer: ['هل تلحّن الشخصية أعمالها بنفسها؟', ['singer']],
  pioneer: ['هل تُعدّ الشخصية من الروّاد الأوائل في مجالها؟', null],
  nickname: ['هل للشخصية لقب مشهور يعرفها به الجمهور؟', null],
  diaspora: ['هل عاشت الشخصية فترة طويلة خارج السودان؟', null],
  social: ['هل شهرة الشخصية مرتبطة بالسوشيال ميديا؟', null],
  hilal: ['هل يرتبط اسم الشخصية بنادي الهلال؟', ['football', 'society', 'media']],
  merrikh: ['هل يرتبط اسم الشخصية بنادي المريخ؟', ['football', 'society', 'media']],
  national_team: ['هل لعبت الشخصية للمنتخب الوطني؟', ['football']],
  striker: ['هل الشخصية مهاجم؟', ['football']],
  midfielder: ['هل الشخصية لاعب وسط؟', ['football']],
  defender: ['هل الشخصية مدافع؟', ['football']],
  goalkeeper: ['هل الشخصية حارس مرمى؟', ['football']],
  captain: ['هل حملت الشخصية شارة الكابتن؟', ['football']],
  abroad: ['هل احترفت الشخصية خارج السودان؟', ['football']],
  poet: ['هل الشخصية شاعر/شاعرة؟', ['writer', 'singer', 'media', 'politics']],
  novelist: ['هل كتبت الشخصية روايات مشهورة؟', ['writer']],
  dialect: ['هل تكتب الشخصية بالعامية السودانية؟', ['writer']],
  professor: ['هل الشخصية أستاذ جامعي؟', ['writer', 'politics', 'religion', 'society', 'singer', 'acting']],
  english: ['هل تكتب الشخصية بالإنجليزية؟', ['writer']],
  playwright: ['هل كتبت الشخصية للمسرح؟', ['writer', 'acting']],
  journalist: ['هل تعمل الشخصية في الصحافة؟', ['writer', 'media', 'society']],
  president: ['هل تولّت الشخصية رئاسة الدولة؟', ['politics', 'religion']],
  pm: ['هل تولّت الشخصية رئاسة الحكومة؟', ['politics']],
  minister: ['هل تولّت الشخصية منصباً وزارياً؟', ['politics', 'media', 'religion', 'society', 'writer']],
  military: ['هل للشخصية خلفية عسكرية؟', ['politics']],
  army_chief: ['هل الشخصية قائد للجيش؟', ['politics']],
  army: ['هل الشخصية من قيادات الجيش؟', ['politics']],
  coup: ['هل وصلت الشخصية للحكم بانقلاب عسكري؟', ['politics']],
  party: ['هل ترتبط الشخصية بحزب سياسي؟', ['politics', 'society', 'religion']],
  islamist: ['هل تنتمي الشخصية للتيار الإسلامي؟', ['politics', 'religion']],
  leftist: ['هل تنتمي الشخصية لليسار؟', ['politics', 'society', 'writer', 'singer']],
  ansar: ['هل ترتبط الشخصية بطائفة الأنصار؟', ['politics', 'religion']],
  rebel: ['هل قادت الشخصية حركة مسلحة؟', ['politics']],
  governor: ['هل تولّت الشخصية منصب والي؟', ['politics']],
  vice_president: ['هل تولّت الشخصية منصب نائب رئيس؟', ['politics']],
  diplomat: ['هل عملت الشخصية في السلك الدبلوماسي؟', ['politics', 'society']],
  economist: ['هل الشخصية خبير اقتصادي؟', ['politics']],
  parliament: ['هل دخلت الشخصية البرلمان؟', ['politics']],
  women: ['هل عُرفت الشخصية بالدفاع عن قضايا المرأة؟', ['politics', 'society', 'media', 'writer']],
  comedian: ['هل الشخصية كوميدية؟', ['acting']],
  theatre: ['هل تعمل الشخصية في المسرح؟', ['acting']],
  tv: ['هل تظهر الشخصية في التلفزيون؟', ['acting', 'media', 'singer', 'politics', 'religion', 'society', 'sport']],
  actor: ['هل الشخصية ممثل/ممثلة؟', ['acting', 'singer']],
  actress: ['هل الشخصية ممثلة؟', ['acting']],
  director: ['هل تعمل الشخصية في الإخراج؟', ['acting']],
  columnist: ['هل تكتب الشخصية عموداً صحفياً؟', ['media', 'writer']],
  radio: ['هل تعمل الشخصية في الإذاعة؟', ['media', 'writer']],
  presenter: ['هل تقدّم الشخصية برامج؟', ['media']],
  sufi: ['هل الشخصية صوفية؟', ['religion', 'singer']],
  sheikh: ['هل تُلقّب الشخصية بالشيخ؟', ['religion']],
  madah: ['هل عُرفت الشخصية بالمدائح النبوية؟', ['religion', 'singer']],
  qadiriyya: ['هل تنتمي الشخصية للطريقة القادرية؟', ['religion']],
  khatmiyya: ['هل تنتمي الشخصية للطريقة الختمية؟', ['religion']],
  scholar: ['هل الشخصية عالم دين؟', ['religion', 'society', 'writer']],
  imam: ['هل الشخصية إمام مسجد؟', ['religion']],
  preacher: ['هل الشخصية داعية؟', ['religion']],
  salafi: ['هل تنتمي الشخصية للتيار السلفي؟', ['religion']],
  education: ['هل عُرفت الشخصية بخدمة التعليم؟', ['society', 'writer', 'politics']],
  doctor: ['هل الشخصية طبيب/طبيبة؟', ['society', 'writer', 'politics']],
  union: ['هل قادت الشخصية عملاً نقابياً؟', ['society', 'singer']],
  activist: ['هل عُرفت الشخصية بالنشاط العام/الثوري؟', ['society', 'politics', 'writer', 'media']],
  businessman: ['هل الشخصية رجل/سيدة أعمال؟', ['society']],
  football_admin: ['هل أدارت الشخصية نادي كرة قدم؟', ['society']],
  historian: ['هل الشخصية مؤرخ؟', ['society', 'writer']],
  writer: ['هل للشخصية مؤلفات منشورة؟', ['society', 'politics', 'writer', 'media', 'religion', 'singer']],
  athletics: ['هل الشخصية من ألعاب القوى؟', ['sport']],
  olympic: ['هل شاركت الشخصية في الأولمبياد؟', ['sport']],
  medal: ['هل نالت الشخصية ميدالية أولمبية؟', ['sport']],
  world_champion: ['هل نالت الشخصية بطولة عالم؟', ['sport']],
  retired: ['هل اعتزلت الشخصية أو توقفت عن نشاطها الأساسي؟', ['football', 'sport', 'acting', 'media']],
  current: ['هل تشغل الشخصية منصباً رسمياً حالياً؟', ['politics']],
  orchestra: ['هل تغنّي الشخصية مع فرقة موسيقية؟', ['singer']],
  radio_songs: ['هل بُثّت أغاني الشخصية عبر إذاعة أم درمان في عصرها الذهبي؟', ['singer']],
  album: ['هل أصدرت الشخصية ألبومات غنائية مسجلة؟', ['singer']],
  wedding_singer: ['هل اشتهرت الشخصية بالغناء في حفلات الأعراس والمناسبات؟', ['singer']],
  love_songs: ['هل اشتهرت الشخصية بأغاني عاطفية؟', ['singer']],
  fusha_songs: ['هل غنّت الشخصية قصائد بالفصحى؟', ['singer']],
  lyricist: ['هل تكتب الشخصية كلمات أغانيها؟', ['singer', 'media']],
  madih_singer: ['هل تغنّي الشخصية المديح النبوي أيضاً؟', ['singer']],
  folk_region: ['هل ترتبط أغاني الشخصية بتراث منطقة سودانية محددة؟', ['singer']],
  revolutionary: ['هل للشخصية أعمال حماسية/ثورية مشهورة؟', ['singer', 'writer']],
  winger: ['هل الشخصية جناح هجومي؟', ['football']],
  fullback: ['هل الشخصية ظهير؟', ['football']],
  centre_back: ['هل الشخصية قلب دفاع؟', ['football']],
  defensive_mid: ['هل الشخصية لاعب ارتكاز دفاعي؟', ['football']],
  playmaker: ['هل الشخصية صانع ألعاب؟', ['football']],
  centre_forward: ['هل الشخصية رأس حربة صريح؟', ['football']],
  continental_club: ['هل لعبت الشخصية مع ناديها في بطولات أفريقيا للأندية؟', ['football']],
  league_title: ['هل فازت الشخصية بالدوري السوداني الممتاز؟', ['football']],
  both_clubs: ['هل لعبت الشخصية للهلال والمريخ معاً؟', ['football']],
  afcon: ['هل شاركت الشخصية في كأس أمم أفريقيا؟', ['football']],
  national_captain: ['هل حملت الشخصية شارة كابتن المنتخب الوطني؟', ['football']],
  current_player: ['هل ما زالت الشخصية تلعب حالياً؟', ['football']],
  diwan: ['هل صدر للشخصية ديوان شعر؟', ['writer']],
  short_stories: ['هل كتبت الشخصية قصصاً قصيرة؟', ['writer']],
  literary_prize: ['هل نالت الشخصية جائزة أدبية عربية أو عالمية؟', ['writer']],
  translated: ['هل تُرجمت أعمال الشخصية إلى لغات أخرى؟', ['writer']],
  political_poetry: ['هل عُرف شعر الشخصية بالطابع السياسي/الوطني؟', ['writer']],
  sufi_poetry: ['هل في شعر الشخصية نَفَس صوفي واضح؟', ['writer']],
  fusha_poetry: ['هل تكتب الشخصية الشعر بالفصحى؟', ['writer']],
  arab_publishing: ['هل نُشرت أعمال الشخصية خارج السودان؟', ['writer']],
  foreign_minister: ['هل تولّت الشخصية وزارة الخارجية؟', ['politics', 'society']],
  defence_minister: ['هل تولّت الشخصية وزارة الدفاع؟', ['politics']],
  party_leader: ['هل قادت الشخصية حزباً سياسياً؟', ['politics', 'society']],
  umma_party: ['هل ترتبط الشخصية بحزب الأمة؟', ['politics']],
  ncp: ['هل ارتبطت الشخصية بالمؤتمر الوطني؟', ['politics']],
  transitional_gov: ['هل شاركت الشخصية في حكومة انتقالية بعد ثورة؟', ['politics', 'media']],
  war2023: ['هل الشخصية طرف قيادي في حرب 2023؟', ['politics']],
  elected_office: ['هل وصلت الشخصية إلى منصبها بانتخابات ديمقراطية؟', ['politics']],
  overthrown: ['هل أُطيح بالشخصية بانقلاب أو ثورة؟', ['politics']],
  sovereign_council: ['هل كانت الشخصية عضواً في مجلس السيادة؟', ['politics']],
  darfur_link: ['هل ترتبط الشخصية بدارفور ارتباطاً مباشراً؟', ['politics']],
  radio_drama: ['هل عملت الشخصية في الدراما الإذاعية؟', ['acting']],
  tv_series: ['هل شاركت الشخصية في مسلسلات تلفزيونية؟', ['acting']],
  youtube_comedy: ['هل تقدّم الشخصية محتوى كوميدياً على يوتيوب/السوشيال؟', ['acting']],
  serious_drama: ['هل عُرفت الشخصية بأدوار درامية جادة؟', ['acting']],
  fixed_character: ['هل اشتهرت الشخصية بشخصية كوميدية ثابتة؟', ['acting']],
  editor_in_chief: ['هل ترأست الشخصية تحرير صحيفة؟', ['media']],
  talk_show: ['هل قدّمت الشخصية برنامجاً حوارياً تلفزيونياً؟', ['media']],
  media_founder: ['هل أسست الشخصية صحيفة أو قناة؟', ['media']],
  tariqa_founder: ['هل أسست الشخصية طريقة صوفية؟', ['religion']],
  tomb_shrine: ['هل للشخصية قبة/ضريح مشهور يُزار؟', ['religion']],
  friday_preacher: ['هل عُرفت الشخصية بخطب الجمعة؟', ['religion']],
  online_lectures: ['هل تنتشر محاضرات الشخصية على السوشيال ميديا؟', ['religion']],
  ansar_sunna: ['هل ترتبط الشخصية بجماعة أنصار السنة؟', ['religion']],
  khalifa: ['هل الشخصية خليفة/مرشد طريقة صوفية؟', ['religion']],
  company_founder: ['هل أسست الشخصية شركة أو مجموعة أعمال؟', ['society']],
  club_president: ['هل ترأست الشخصية نادي كرة قدم؟', ['society']],
  executed: ['هل أُعدمت الشخصية؟', ['society', 'politics']],
  communist_leader: ['هل كانت الشخصية من قيادات الحزب الشيوعي؟', ['society', 'politics']],
  protest2019: ['هل برزت الشخصية في ثورة ديسمبر 2018؟', ['society', 'politics', 'media']],
  human_rights: ['هل عُرفت الشخصية بالدفاع عن حقوق الإنسان؟', ['society', 'politics', 'writer']],
  un_role: ['هل شغلت الشخصية منصباً في الأمم المتحدة أو منظماتها؟', ['society', 'politics']],
  industry: ['هل ارتبطت أعمال الشخصية بالصناعة؟', ['society']],
  middle_distance: ['هل تخصصت الشخصية في سباقات 400/800 متر؟', ['sport']],
  african_games_gold: ['هل نالت الشخصية ذهبية الألعاب الأفريقية؟', ['sport']],
  world_championship: ['هل شاركت الشخصية في بطولة العالم لألعاب القوى؟', ['sport']],
  national_record: ['هل تحمل الشخصية رقماً قياسياً سودانياً في تخصصها؟', ['sport']],
  prison: ['هل سُجنت الشخصية بسبب مواقفها أو نشاطها؟', null],
  race800: ['هل تخصصت الشخصية في سباق 800 متر؟', ['sport']],
  abroad_now: ['هل تقيم الشخصية حالياً خارج السودان؟', null],
  // صفات غنية مضافة من حقائق موثقة (ويكيبيديا/ويكيداتا) أو اشتقاق موثق منها
  award_winner: ['هل نالت الشخصية جائزة أو وساماً معروفاً؟', null],
  university_graduate: ['هل درست الشخصية في الجامعة؟', null],
  former_teacher: ['هل عملت الشخصية مدرساً/مدرسة في فترة من حياتها؟', null],
  lived_exile: ['هل عاشت الشخصية فترة في المنفى؟', null],
  sibling_famous: ['هل للشخصية أخ أو أخت مشهورة أيضاً؟', null],
  died_young: ['هل توفيت الشخصية قبل بلوغ الخمسين؟', null],
  long_lived: ['هل عاشت الشخصية عمراً طويلاً تجاوز 85 عاماً؟', null],
  born_before_1930: ['هل وُلدت الشخصية قبل سنة 1930؟', null],
  // صفات مركبة مشتقة منطقياً من صفات مؤكدة، تميّز المتشابهين بسؤال واحد
  modern_wedding: ['هل الشخصية مغنٍ/مغنية أعراس بأسلوب حديث؟', ['singer']],
  heritage_wedding: ['هل الشخصية مغنٍ/مغنية تراثية في الأعراس والمناسبات؟', ['singer']],
  radio_golden: ['هل الشخصية من جيل إذاعة أم درمان الذهبي؟', ['singer', 'media', 'acting']],
  oud_composer: ['هل الشخصية مغنٍ/مغنية تعزف العود وتلحّن؟', ['singer']],
  club_captain_title: ['هل قادت الشخصية ناديها كابتناً إلى لقب الدوري؟', ['football']],
  afcon_national: ['هل مثّلت الشخصية المنتخب في أمم أفريقيا؟', ['football']],
  both_rivals_star: ['هل لعبت الشخصية للهلال والمريخ ومثّلت المنتخب؟', ['football']],
  diaspora_writer: ['هل الشخصية كاتب/كاتبة سودانية في المهجر؟', ['writer']],
  prison_poet: ['هل سُجنت الشخصية بسبب شعرها أو مواقفها؟', ['writer', 'singer']],
  islamist_minister: ['هل الشخصية وزير من التيار الإسلامي؟', ['politics']],
  military_ruler: ['هل حكمت الشخصية السودان من موقع عسكري؟', ['politics']],
  sufi_tomb: ['هل الشخصية شيخ صوفي له قبة أو ضريح يُزار؟', ['religion']],
  media_founder_editor: ['هل أسست الشخصية وسيلة إعلامية وترأست تحريرها؟', ['media']],
  comedy_social: ['هل الشخصية كوميدية اشتهرت عبر السوشيال ميديا؟', ['acting']],
  olympic_athlete: ['هل الشخصية عدّاء/عدّاءة أولمبية في ألعاب القوى؟', ['sport']],
  women_pioneer: ['هل الشخصية رائدة سودانية في مجالها ودافعت عن قضايا المرأة؟', null],
  tiktok_creator: ['هل اشتهرت الشخصية بصناعة المحتوى على تيك توك؟', ['acting', 'media', 'society']],
  million_followers: ['هل للشخصية أكثر من مليون متابع؟', null],
  brother_duo: ['هل اشتهرت الشخصية مع أخيها كثنائي؟', ['acting']],
  followers_over_500k: ['هل للشخصية أكثر من نصف مليون متابع؟', null],
  followers_over_1500k: ['هل للشخصية أكثر من مليون ونصف المليون متابع؟', null],
  group_content: ['هل تظهر الشخصية غالباً مع مجموعة أو شركاء في محتواها؟', ['acting', 'media']],
  musical_content: ['هل يمزج محتوى الشخصية الكوميديا بالموسيقى أو العزف؟', ['acting', 'media', 'singer']],
  // صفات غير مباشرة مشتركة لصناع المحتوى: نوع المحتوى والأسلوب والجمهور
  // وفئات المتابعين، حتى تتمايز الشخصيات المتشابهة بلا معلومة مباشرة واحدة
  short_video: ['هل اشتهرت الشخصية بمقاطع فيديو قصيرة؟', ['acting', 'media', 'society', 'singer']],
  sketch_comedy: ['هل تقدّم الشخصية اسكتشات كوميدية قصيرة؟', ['acting']],
  solo_content: ['هل تظهر الشخصية غالباً وحدها في محتواها؟', ['acting', 'media']],
  multiple_roles: ['هل تؤدي الشخصية أدواراً أو شخصيات متعددة في العمل الواحد؟', ['acting']],
  spontaneous_style: ['هل أسلوب الشخصية عفوي وارتجالي أكثر من كونه مكتوباً؟', ['acting', 'media']],
  catchphrase: ['هل للشخصية عبارة مشهورة يرددها جمهورها؟', null],
  youth_audience: ['هل جمهور الشخصية غالباً من الشباب؟', null],
  recent_fame: ['هل اشتهرت الشخصية في السنوات الأخيرة؟', null],
  family_content: ['هل يظهر أهل الشخصية أو إخوتها معها في محتواها؟', ['acting', 'media']],
  facebook_creator: ['هل للشخصية شهرة كبيرة على فيسبوك أيضاً؟', ['acting', 'media', 'society']],
  followers_over_100k: ['هل للشخصية أكثر من مئة ألف متابع؟', null],
  followers_over_250k: ['هل للشخصية أكثر من ربع مليون متابع؟', null],
  followers_over_750k: ['هل للشخصية أكثر من ثلاثة أرباع المليون متابع؟', null],
  followers_over_2m: ['هل للشخصية أكثر من مليوني متابع؟', null],
  outdoor_content: ['هل تصوّر الشخصية محتواها غالباً في أماكن مفتوحة؟', ['acting', 'media']],
  costume_content: ['هل تتنكر الشخصية أو تلبس أزياء شخصيات في محتواها؟', ['acting']],
  tiktok_comedian: ['هل الشخصية كوميدية اشتهرت على تيك توك؟', ['acting']],
  million_creator: ['هل الشخصية صانعة محتوى بملايين المتابعين؟', ['acting', 'media', 'society']],
};

const QUESTIONS = [
  { id: 'alive', text: 'هل الشخصية عايشة؟', stage: 'general' },
  { id: 'male', text: 'هل الشخصية رجل؟', stage: 'general' },
  ...Object.entries(FIELDS).map(([k, label]) => ({
    id: 'field_' + k, text: `هل الشخصية من مجال ${label}؟`, stage: 'field',
  })),
  { id: 'era_old', text: 'هل كانت ذروة شهرة الشخصية قبل سنة 1970؟', stage: 'detail' },
  { id: 'era_mid', text: 'هل كانت ذروة شهرة الشخصية بين 1970 و1999؟', stage: 'detail' },
  { id: 'era_new', text: 'هل اشتهرت الشخصية بعد سنة 2000؟', stage: 'detail' },
  { id: 'region_north', text: 'هل الشخصية من شمال السودان؟', stage: 'detail' },
  { id: 'region_central', text: 'هل الشخصية من العاصمة أو وسط السودان؟', stage: 'detail' },
  { id: 'region_east', text: 'هل الشخصية من شرق السودان؟', stage: 'detail' },
  { id: 'region_west', text: 'هل الشخصية من غرب السودان (دارفور/كردفان)؟', stage: 'detail' },
  { id: 'region_south', text: 'هل الشخصية من جنوب السودان أو النيل الأزرق؟', stage: 'detail' },
  ...Object.entries(TRAITS).map(([k, [text]]) => ({ id: 'trait_' + k, text, stage: 'detail' })),
];
const QUESTION_BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));

// قيمة السؤال عند شخصية: true / false / null (لا ينطبق أو غير معروف)
function valueOf(character, qid) {
  if (qid.startsWith('sig:')) return null; // أسئلة مميزة مباشرة محذوفة نهائياً
  if (qid === 'alive') return !!character.alive;
  if (qid === 'male') return !!character.male;
  if (qid.startsWith('field_')) return character.field === qid.slice(6);
  if (qid.startsWith('era_')) return character.era === qid.slice(4);
  if (qid.startsWith('region_')) {
    if (!character.region || character.region === 'unknown') return null;
    return character.region === qid.slice(7);
  }
  if (qid.startsWith('trait_')) {
    const trait = qid.slice(6);
    const def = TRAITS[trait];
    if (!def) return null;
    // عالم مغلق: صفة غير مذكورة عند الشخصية = لا تنطبق عليها (المغني لم يلعب للهلال).
    // قائمة المجالات في التعريف لاختيار الأسئلة واستخراج التعلم، لا لإلغاء القيمة.
    return (character.traits || []).includes(trait);
  }
  return null;
}

// لا أسئلة مميزة خاصة بشخصية: معلومة مباشرة ممنوعة بأمر المستخدم.
// التأكيد بأسئلة الصفات العامة المشتركة في بنك الأسئلة فقط.
function characterSigs() { return []; }
function sigQuestionId(slug, index) { return index === 0 ? 'sig:' + slug : `sig:${slug}#${index}`; }

// اشتقاق الصفات المركبة من صفات مؤكدة فقط (اقتران منطقي موثق)
const COMBO_RULES = {
  modern_wedding: ['modern', 'wedding_singer'],
  heritage_wedding: ['heritage', 'wedding_singer'],
  radio_golden: ['radio_songs'],
  oud_composer: ['oud', 'composer'],
  club_captain_title: ['captain', 'league_title'],
  afcon_national: ['national_team', 'afcon'],
  both_rivals_star: ['both_clubs', 'national_team'],
  diaspora_writer: ['diaspora'],
  prison_poet: ['prison'],
  islamist_minister: ['islamist', 'minister'],
  military_ruler: ['military'],
  sufi_tomb: ['sufi', 'tomb_shrine'],
  media_founder_editor: ['media_founder', 'editor_in_chief'],
  comedy_social: ['comedian', 'social'],
  olympic_athlete: ['athletics', 'olympic'],
  women_pioneer: ['pioneer', 'women'],
  tiktok_comedian: ['comedian', 'tiktok_creator'],
  million_creator: ['tiktok_creator', 'million_followers'],
};
function deriveComboTraits(character) {
  const traits = new Set(character.traits || []);
  const out = [];
  for (const [combo, needs] of Object.entries(COMBO_RULES)) {
    const def = TRAITS[combo];
    if (def[1] && !def[1].includes(character.field)) continue;
    // قواعد خاصة بمجال واحد تحتاج صفة المجال نفسها مؤكدة بالحقل
    if (combo === 'radio_golden' && character.field !== 'singer' && !traits.has('radio')) continue;
    if (combo === 'diaspora_writer' && character.field !== 'writer') continue;
    if (combo === 'prison_poet' && !['writer', 'singer'].includes(character.field)) continue;
    if (combo === 'military_ruler' && !(traits.has('president') || traits.has('pm'))) continue;
    if (needs.every((t) => traits.has(t))) out.push(combo);
  }
  return out;
}

module.exports = { FIELDS, TRAITS, QUESTIONS, QUESTION_BY_ID, valueOf, characterSigs, sigQuestionId, deriveComboTraits };
