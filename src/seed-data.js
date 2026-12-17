'use strict';
// بذرة الشخصيات: [الاسم, المجال, رجل؟1:0, حي؟1:0, العصر, المنطقة, الصفات]
// العصر: old=ذروة الشهرة قبل 1970, mid=1970-1999, new=2000 فأحدث
// الصفات حقائق ملموسة فقط من مفردات src/questions.js. المنطقة unknown عند عدم اليقين.
const R = [
  // ===== غناء =====
  ['محمد وردي','singer',1,0,'mid','north','oud national nickname composer diaspora orchestra radio_songs album love_songs fusha_songs revolutionary prison tv heritage'],
  ['إبراهيم الكاشف','singer',1,0,'old','central','oud national pioneer composer orchestra radio_songs love_songs'],
  ['عثمان حسين','singer',1,0,'old','north','oud nickname composer orchestra radio_songs album love_songs fusha_songs'],
  ['عبد الكريم الكابلي','singer',1,0,'mid','east','oud composer poet diaspora orchestra radio_songs album love_songs fusha_songs lyricist folk_region tv'],
  ['مصطفى سيد أحمد','singer',1,0,'mid','central','oud national nickname composer orchestra radio_songs album love_songs revolutionary leftist diaspora'],
  ['محمود عبد العزيز','singer',1,0,'mid','central','nickname modern orchestra album wedding_singer love_songs tv'],
  ['طه سليمان','singer',1,1,'new','central','nickname modern orchestra album wedding_singer love_songs tv social'],
  ['ندى القلعة','singer',0,1,'new','west','heritage nickname folk_region national wedding_singer love_songs album tv daluka'],
  ['إنصاف مدني','singer',0,1,'mid','central','heritage daluka wedding_singer love_songs album tv nickname'],
  ['حنان النيل','singer',0,1,'mid','central','heritage oud radio_songs love_songs album tv aghani_program'],
  ['عائشة الفلاتية','singer',0,0,'old','central','hakiba heritage pioneer radio_songs daluka wedding_singer love_songs'],
  ['منى الخير','singer',0,0,'old','central','hakiba pioneer radio_songs daluka wedding_singer love_songs'],
  ['خضر بشير','singer',1,0,'old','central','oud hakiba madih_singer composer radio_songs love_songs sufi'],
  ['حسن عطية','singer',1,0,'old','central','oud hakiba composer radio_songs national love_songs nickname pioneer union'],
  ['أحمد المصطفى','singer',1,0,'old','north','oud nickname composer radio_songs love_songs fusha_songs pioneer union national orchestra'],
  ['محمد الأمين','singer',1,0,'mid','central','oud composer nickname orchestra radio_songs album love_songs tv diaspora'],
  ['أبو عركي البخيت','singer',1,1,'mid','central','oud national composer orchestra radio_songs album love_songs revolutionary prison tv'],
  ['صلاح بن البادية','singer',1,0,'mid','central','oud composer orchestra radio_songs album love_songs fusha_songs madih_singer tv actor'],
  ['زيدان إبراهيم','singer',1,0,'mid','central','oud modern orchestra radio_songs album love_songs tv'],
  ['عبد القادر سالم','singer',1,0,'mid','west','heritage folk_region radio_songs album love_songs professor tv'],
  ['عمر إحساس','singer',1,1,'mid','west','heritage folk_region album love_songs wedding_singer tv'],
  ['حسين شندي','singer',1,1,'new','north','heritage tambour folk_region album wedding_singer love_songs tv'],
  ['جمال فرفور','singer',1,1,'new','central','modern nickname orchestra album wedding_singer love_songs tv aghani_program'],
  ['شريف الفحيل','singer',1,1,'new','central','modern social madih_singer album love_songs tv wedding_singer musical_content'],
  ['سميرة دنيا','singer',0,1,'mid','central','modern orchestra album wedding_singer love_songs tv aghani_program'],
  ['أفراح عصام','singer',0,1,'new','central','modern orchestra album wedding_singer love_songs tv aghani_program'],
  ['مكارم بشير','singer',0,1,'new','central','modern orchestra album wedding_singer love_songs tv aghani_program social'],
  ['إيمان الشريف','singer',0,1,'new','central','modern orchestra album wedding_singer love_songs tv social'],
  ['هدى عربي','singer',0,1,'new','central','modern orchestra album wedding_singer love_songs tv aghani_program nickname'],
  ['أحمد الصادق','singer',1,1,'new','central','modern orchestra album wedding_singer love_songs tv'],
  ['حسين الصادق','singer',1,1,'new','central','modern orchestra album wedding_singer love_songs tv social'],
  ['محمد بشير الدولي','singer',1,1,'new','central','modern nickname orchestra album wedding_singer love_songs tv'],
  ['منى مجدي','singer',0,1,'new','central','modern social orchestra album wedding_singer love_songs tv'],
  ['عصام محمد نور','singer',1,1,'new','central','modern oud orchestra album love_songs tv aghani_program'],
  // ===== كورة =====
  ['هيثم مصطفى','football',1,1,'mid','unknown','hilal midfielder captain nickname national_team retired playmaker continental_club league_title both_clubs afcon national_captain merrikh'],
  ['فيصل العجب','football',1,1,'mid','unknown','merrikh striker captain nickname national_team retired centre_forward continental_club league_title afcon'],
  ['مدثر كاريكا','football',1,1,'new','unknown','hilal striker nickname national_team retired centre_forward continental_club league_title afcon'],
  ['علاء الدين يوسف','football',1,1,'new','unknown','hilal midfielder nickname national_team retired defensive_mid continental_club league_title both_clubs afcon captain merrikh'],
  ['رمضان عجب','football',1,1,'new','unknown','merrikh striker captain national_team winger continental_club league_title afcon national_captain current_player'],
  ['محمد عبد الرحمن الغربال','football',1,1,'new','unknown','hilal merrikh striker nickname national_team centre_forward continental_club league_title afcon national_captain current_player abroad abroad_now libya_pro'],
  ['أطهر الطاهر','football',1,1,'new','unknown','hilal defender national_team abroad abroad_now fullback continental_club league_title afcon current_player libya_pro'],
  ['صلاح نمر','football',1,1,'new','unknown','merrikh defender captain national_team centre_back continental_club league_title current_player'],
  ['بكري المدينة','football',1,1,'new','unknown','hilal merrikh striker nickname national_team retired centre_forward continental_club league_title afcon'],
  ['سيف تيري','football',1,1,'new','unknown','merrikh striker national_team abroad abroad_now centre_forward continental_club current_player libya_pro'],
  ['ياسر مزمل','football',1,1,'new','unknown','hilal striker national_team winger continental_club league_title afcon current_player'],
  ['وليد الشعلة','football',1,1,'new','unknown','hilal striker national_team centre_forward continental_club league_title current_player'],
  ['أبو عاقلة عبد الله','football',1,1,'new','unknown','hilal midfielder national_team defensive_mid continental_club league_title afcon current_player'],
  ['محمد المصطفى','football',1,1,'new','unknown','merrikh goalkeeper national_team continental_club afcon current_player'],
  ['منجد النيل','football',1,1,'new','unknown','hilal goalkeeper national_team continental_club league_title current_player'],
  ['علي أبو عشرين','football',1,1,'new','unknown','hilal merrikh goalkeeper national_team continental_club league_title both_clubs afcon current_player nickname'],
  ['أمير كمال','football',1,1,'new','unknown','merrikh defender national_team retired centre_back continental_club league_title captain'],
  ['ضياء الدين محجوب','football',1,1,'new','unknown','merrikh defender national_team fullback continental_club current_player'],
  ['معتصم سالم','football',1,1,'new','unknown','hilal defender national_team retired centre_back continental_club league_title afcon'],
  ['عمر بخيت','football',1,1,'new','unknown','hilal midfielder national_team retired defensive_mid continental_club league_title afcon'],
  ['مهند الطاهر','football',1,1,'new','unknown','hilal midfielder nickname national_team retired playmaker continental_club league_title afcon'],
  ['نزار حامد','football',1,1,'new','unknown','hilal midfielder national_team retired playmaker continental_club league_title afcon'],
  ['أحمد حامد التش','football',1,1,'new','unknown','merrikh midfielder nickname national_team playmaker winger continental_club current_player'],
  ['السماني الصاوي','football',1,1,'new','unknown','merrikh striker national_team winger continental_club league_title current_player'],
  ['محمد الرشيد','football',1,1,'new','unknown','merrikh midfielder national_team defensive_mid continental_club current_player'],
  ['عبد الرؤوف يعقوب','football',1,1,'new','unknown','hilal midfielder national_team playmaker continental_club league_title current_player'],
  ['صلاح عادل','football',1,1,'new','unknown','hilal midfielder national_team defensive_mid continental_club league_title current_player'],
  ['نصر الدين عباس جكسا','football',1,0,'old','unknown','hilal striker nickname national_team retired centre_forward'],
  ['حيدر حسن حاج الصديق قاقارين','football',1,0,'mid','unknown','hilal striker nickname national_team retired centre_forward'],
  ['سامي عز الدين','football',1,1,'mid','unknown','merrikh defender captain national_team retired centre_back continental_club african_title'],
  // ===== أدب وشعر =====
  ['الطيب صالح','writer',1,0,'mid','north','novelist diaspora nickname writer short_stories literary_prize translated arab_publishing'],
  ['محمد الفيتوري','writer',1,0,'mid','west','poet diaspora nickname diwan writer political_poetry sufi_poetry fusha_poetry translated arab_publishing'],
  ['إدريس جماع','writer',1,0,'old','east','poet nickname diwan writer fusha_poetry love_songs'],
  ['التجاني يوسف بشير','writer',1,0,'old','central','poet diwan writer fusha_poetry pioneer'],
  ['محمد الحسن سالم حميد','writer',1,0,'mid','north','poet dialect nickname diwan writer political_poetry prison leftist revolutionary'],
  ['ليلى أبو العلا','writer',0,1,'new','central','novelist diaspora english abroad_now writer short_stories literary_prize translated arab_publishing'],
  ['عبد الله الطيب','writer',1,0,'mid','north','professor poet diwan writer fusha_poetry education radio historian'],
  ['عالم عباس','writer',1,1,'mid','east','poet diwan writer fusha_poetry journalist arab_publishing'],
  ['محمد المهدي المجذوب','writer',1,0,'mid','north','poet diwan writer sufi_poetry fusha_poetry'],
  ['صلاح أحمد إبراهيم','writer',1,0,'mid','central','poet diaspora diwan writer political_poetry fusha_poetry minister journalist'],
  ['جيلي عبد الرحمن','writer',1,0,'mid','north','poet diaspora diwan writer political_poetry fusha_poetry leftist'],
  ['محجوب شريف','writer',1,0,'mid','central','poet dialect national diwan writer political_poetry prison leftist revolutionary'],
  ['هاشم صديق','writer',1,0,'mid','central','poet dialect playwright diwan writer political_poetry tv revolutionary prison'],
  ['أمير تاج السر','writer',1,1,'new','north','novelist doctor diaspora abroad_now writer short_stories literary_prize translated arab_publishing columnist'],
  ['حمور زيادة','writer',1,1,'new','central','novelist journalist writer short_stories literary_prize translated arab_publishing columnist prison'],
  ['بثينة خضر مكي','writer',0,1,'mid','central','novelist writer short_stories arab_publishing women'],
  ['رانيا مأمون','writer',0,1,'new','east','novelist journalist writer short_stories columnist prison activist arab_publishing'],
  ['محمد عبد الحي','writer',1,0,'mid','central','poet professor diwan writer fusha_poetry sufi_poetry'],
  ['النور عثمان أبكر','writer',1,0,'mid','west','poet professor diwan writer fusha_poetry political_poetry diaspora'],
  // ===== تاريخ وسياسة =====
  ['إسماعيل الأزهري','politics',1,0,'old','central','pm president party pioneer party_leader elected_office parliament sovereign_council khatmiyya'],
  ['عبد الله خليل','politics',1,0,'old','central','pm party military party_leader umma_party ansar elected_office'],
  ['جعفر نميري','politics',1,0,'mid','north','president military coup overthrown army party_leader prison'],
  ['الصادق المهدي','politics',1,0,'mid','central','pm party ansar party_leader umma_party elected_office overthrown parliament writer prison'],
  ['حسن الترابي','politics',1,0,'mid','west','islamist party professor party_leader parliament prison writer overthrown'],
  ['عمر البشير','politics',1,1,'mid','north','president military coup islamist ncp overthrown army party_leader prison'],
  ['عبد الله حمدوك','politics',1,1,'new','central','pm economist diaspora abroad_now transitional_gov un_role overthrown'],
  ['فاطمة أحمد إبراهيم','politics',0,0,'mid','central','leftist women parliament communist_leader human_rights pioneer prison elected_office activist'],
  ['عبد الفتاح البرهان','politics',1,1,'new','north','president military army_chief current sovereign_council war2023 coup army'],
  ['محمد حمدان دقلو حميدتي','politics',1,1,'new','west','military rsf nickname current sovereign_council vice_president war2023 coup darfur_link'],
  ['ياسر العطا','politics',1,1,'new','unknown','military army current war2023 army_chief'],
  ['شمس الدين كباشي','politics',1,1,'new','west','military army current war2023'],
  ['كامل إدريس','politics',1,1,'new','north','pm professor diaspora current un_role writer diplomat'],
  ['عبد الرحمن المهدي','politics',1,0,'old','central','ansar party party_leader umma_party'],
  ['إبراهيم عبود','politics',1,0,'old','central','president military coup overthrown army'],
  ['سر الختم الخليفة','politics',1,0,'mid','north','pm professor transitional_gov education'],
  ['محمد أحمد المحجوب','politics',1,0,'mid','central','pm poet party party_leader umma_party ansar foreign_minister elected_office parliament'],
  ['علي عثمان محمد طه','politics',1,1,'mid','north','islamist minister ncp vice_president party_leader prison'],
  ['نافع علي نافع','politics',1,1,'mid','north','islamist minister ncp security_chief prison'],
  ['غازي صلاح الدين','politics',1,1,'mid','central','islamist minister professor ncp party_leader doctor writer'],
  ['مصطفى عثمان إسماعيل','politics',1,1,'mid','north','islamist minister diplomat ncp foreign_minister'],
  ['أحمد هارون','politics',1,1,'mid','west','islamist minister governor ncp darfur_link prison'],
  ['عبد الرحيم محمد حسين','politics',1,1,'mid','north','military minister governor ncp defence_minister prison'],
  ['بكري حسن صالح','politics',1,1,'mid','north','military pm minister ncp vice_president defence_minister army'],
  ['مني أركو مناوي','politics',1,1,'new','west','rebel governor current party_leader darfur_link war2023 transitional_gov'],
  ['عبد الواحد محمد نور','politics',1,1,'new','west','rebel abroad_now party_leader darfur_link diaspora'],
  ['مالك عقار','politics',1,1,'new','south','rebel vice_president current party_leader sovereign_council war2023 transitional_gov military'],
  ['ياسر عرمان','politics',1,1,'new','central','leftist rebel abroad_now party_leader prison diaspora'],
  ['خالد عمر يوسف','politics',1,1,'new','central','minister transitional_gov party_leader protest2019 prison'],
  ['إبراهيم البدوي','politics',1,1,'new','central','minister economist transitional_gov un_role professor'],
  ['أسماء محمد عبد الله','politics',0,1,'new','central','minister diplomat women transitional_gov foreign_minister pioneer'],
  ['مريم الصادق المهدي','politics',0,1,'new','central','minister party ansar women transitional_gov foreign_minister umma_party doctor party_leader'],
  // ===== تمثيل وكوميديا =====
  ['الفاضل سعيد','acting',1,0,'mid','central','comedian theatre pioneer actor radio_drama fixed_character tv_series sketch_comedy multiple_roles catchphrase costume_content'],
  ['مكي سنادة','acting',1,1,'mid','central','comedian tv theatre actor radio_drama tv_series'],
  ['عبد الله عبد السلام فضيل','acting',1,1,'new','central','comedian theatre social nickname actor youtube_comedy fixed_character tv_series short_video sketch_comedy multiple_roles catchphrase youth_audience recent_fame costume_content'],
  ['محمد موسى','acting',1,1,'new','central','comedian social theatre actor youtube_comedy tv_series short_video sketch_comedy solo_content youth_audience recent_fame'],
  ['جمال حسن سعيد','acting',1,1,'mid','central','actor tv comedian radio_drama tv_series serious_drama theatre'],
  ['محمد نعيم سعد','acting',1,1,'mid','central','actor director theatre tv_series playwright'],
  ['تحية زروق','acting',0,0,'mid','central','actress tv theatre pioneer radio_drama tv_series serious_drama'],
  ['بلقيس عوض','acting',0,1,'mid','central','actress tv theatre radio_drama tv_series serious_drama'],
  ['هالة أغا','acting',0,1,'new','central','actress tv theatre tv_series serious_drama social'],
  ['إخلاص نور الدين','acting',0,1,'new','central','actress comedian theatre tv_series youtube_comedy short_video sketch_comedy youth_audience recent_fame'],
  ['عوض شكسبير','acting',1,1,'new','central','comedian social actor youtube_comedy theatre tv_series nickname short_video sketch_comedy solo_content spontaneous_style catchphrase youth_audience recent_fame'],
  ['أحمد الجقر','acting',1,1,'new','central','comedian social actor youtube_comedy theatre fixed_character nickname short_video sketch_comedy multiple_roles catchphrase youth_audience recent_fame costume_content'],
  ['حاتم محمد علي','acting',1,1,'mid','central','director tv actor tv_series theatre'],
  ['قاسم أبو زيد','acting',1,1,'mid','central','actor director theatre tv_series serious_drama playwright professor'],
  // ===== إعلام وصحافة =====
  ['حسين خوجلي','media',1,1,'mid','central','tv journalist columnist editor_in_chief talk_show media_founder writer prison'],
  ['سعد الدين إبراهيم','media',1,0,'mid','central','journalist columnist writer lyricist radio'],
  ['نادية عثمان مختار','media',0,0,'mid','central','journalist columnist women pioneer'],
  ['ربيع طه','media',1,1,'mid','central','radio presenter tv talk_show'],
  ['عمر الجزلي','media',1,1,'mid','central','tv presenter radio talk_show writer'],
  ['السر قدور','media',1,0,'mid','central','tv presenter poet radio writer aghani_program'],
  ['فيصل محمد صالح','media',1,1,'mid','central','journalist minister editor_in_chief transitional_gov prison protest2019 columnist'],
  ['عثمان ميرغني','media',1,1,'mid','central','journalist columnist editor_in_chief media_founder prison talk_show'],
  ['الطاهر ساتي','media',1,1,'mid','central','journalist columnist editor_in_chief prison social'],
  ['ضياء الدين بلال','media',1,1,'mid','central','journalist tv editor_in_chief talk_show media_founder'],
  ['مزمل أبو القاسم','media',1,1,'new','central','journalist columnist editor_in_chief media_founder sports_media merrikh'],
  ['رشان أوشي','media',0,1,'new','central','journalist social columnist protest2019 prison'],
  ['لينا يعقوب','media',0,1,'new','central','journalist tv correspondent presenter protest2019'],
  ['نسرين النمر','media',0,1,'new','central','tv presenter talk_show social'],
  // ===== دين وتصوف =====
  ['عبد الرحيم البرعي','religion',1,0,'mid','central','sufi sheikh madah qadiriyya khalifa tomb_shrine writer poet'],
  ['الشيخ حمد النيل','religion',1,0,'old','central','sufi sheikh qadiriyya khalifa tomb_shrine madah'],
  ['عبد الباقي المكاشفي','religion',1,0,'mid','central','sufi sheikh qadiriyya khalifa tomb_shrine madah'],
  ['إسماعيل الولي','religion',1,0,'old','west','sufi sheikh tariqa_founder tomb_shrine khalifa pioneer'],
  ['الشيخ قريب الله','religion',1,0,'mid','central','sufi sheikh qadiriyya khalifa tomb_shrine madah writer'],
  ['محمد عثمان عبده البرهاني','religion',1,0,'mid','central','sufi sheikh burhaniyya tariqa_founder tomb_shrine khalifa'],
  ['جعفر الصادق الميرغني','religion',1,1,'mid','east','khatmiyya sheikh sufi khalifa party'],
  ['أحمد الميرغني','religion',1,0,'mid','east','khatmiyya president sufi sheikh khalifa party sovereign_council'],
  ['عصام أحمد البشير','religion',1,1,'mid','central','scholar minister professor writer friday_preacher islamist'],
  ['عبد الحي يوسف','religion',1,1,'new','central','scholar imam friday_preacher online_lectures writer professor'],
  ['محمد سيد حاج','religion',1,0,'new','central','preacher salafi friday_preacher online_lectures ansar_sunna'],
  ['مزمل فقيري','religion',1,1,'new','central','preacher salafi friday_preacher online_lectures ansar_sunna'],
  ['الأمين عمر الأمين','religion',1,1,'new','central','sufi sheikh social khalifa online_lectures madah'],
  ['محمد عثمان الميرغني','religion',1,0,'old','east','khatmiyya sheikh pioneer tariqa_founder tomb_shrine khalifa writer'],
  // ===== مجتمع وعلم وأعمال =====
  ['بابكر بدري','society',1,0,'old','north','education women pioneer writer company_founder human_rights'],
  ['خالدة زاهر','society',0,0,'mid','central','doctor women leftist communist_leader pioneer prison human_rights activist'],
  ['زروي سركيسيان','society',0,0,'mid','central','doctor women pioneer human_rights'],
  ['منصور خالد','society',1,0,'mid','central','diplomat minister writer foreign_minister historian party'],
  ['فرانسيس دينق','society',1,1,'mid','south','diplomat scholar diaspora abroad_now professor writer human_rights un_role english'],
  ['محمد إبراهيم نقد','society',1,0,'mid','central','leftist party party_leader communist_leader prison writer'],
  ['عبد الخالق محجوب','society',1,0,'mid','central','leftist party party_leader communist_leader executed writer prison'],
  ['الشفيع أحمد الشيخ','society',1,0,'mid','central','union leftist communist_leader executed prison party'],
  ['آلاء صلاح','society',0,1,'new','central','activist women protest2019 human_rights social'],
  ['محمد ناجي الأصم','society',1,1,'new','central','doctor activist protest2019 union prison'],
  ['أسامة داود عبد اللطيف','society',1,1,'mid','central','businessman company_founder industry tv'],
  ['معاوية البرير','society',1,0,'mid','central','businessman company_founder industry'],
  ['جمال الوالي','society',1,1,'mid','central','businessman football_admin merrikh company_founder club_president'],
  ['أشرف الكاردينال','society',1,1,'new','central','businessman football_admin hilal nickname company_founder club_president'],
  ['هشام السوباط','society',1,1,'new','central','businessman football_admin hilal company_founder club_president'],
  ['يوسف فضل حسن','society',1,0,'mid','north','professor historian writer education'],
  // ===== رياضات أخرى =====
  ['إسماعيل أحمد إسماعيل','sport',1,1,'new','central','athletics olympic medal middle_distance world_championship retired national_record tv race800'],
  ['أبو بكر كاكي','sport',1,1,'new','west','athletics world_champion middle_distance world_championship african_games_gold retired national_record tv race800'],
  ['محمد يونس إدريس','sport',1,1,'new','west','athletics high_jump world_championship african_games_gold national_record retired tv'],
  ['نوال الجاك','sport',0,1,'new','central','athletics olympic middle_distance world_championship retired tv race400'],
  ['أمينة بخيت','sport',0,1,'new','central','athletics olympic middle_distance world_championship retired tv race800'],
  // ===== صناع محتوى تيك توك =====
  ['افولي','acting',1,1,'new','unknown','comedian social youtube_comedy actor nickname fixed_character tiktok_creator followers_over_500k short_video sketch_comedy solo_content multiple_roles youth_audience recent_fame followers_over_100k followers_over_250k'],
  ['التش الكوميدي','acting',1,1,'new','unknown','comedian social youtube_comedy actor nickname tiktok_creator million_followers followers_over_500k followers_over_1500k group_content short_video sketch_comedy family_content youth_audience recent_fame followers_over_100k followers_over_250k followers_over_750k'],
  ['أحمد حيدر','acting',1,1,'new','unknown','comedian social youtube_comedy actor sibling_famous brother_duo tiktok_creator million_followers followers_over_500k followers_over_1500k group_content short_video sketch_comedy family_content youth_audience recent_fame followers_over_100k followers_over_250k followers_over_750k followers_over_2m'],
  ['مهند حيدر','acting',1,1,'new','unknown','comedian social youtube_comedy actor nickname sibling_famous brother_duo tiktok_creator group_content short_video sketch_comedy family_content youth_audience recent_fame'],
  ['حامد الجامد','acting',1,1,'new','unknown','comedian social youtube_comedy actor nickname fixed_character tiktok_creator short_video sketch_comedy solo_content multiple_roles youth_audience recent_fame followers_over_100k catchphrase outdoor_content costume_content'],
  ['مطر','acting',1,1,'new','unknown','comedian social youtube_comedy actor nickname tiktok_creator short_video solo_content spontaneous_style catchphrase youth_audience recent_fame followers_over_100k followers_over_250k'],
  ['اسامه محمد','acting',1,1,'new','unknown','comedian social youtube_comedy actor nickname tiktok_creator million_followers followers_over_500k followers_over_1500k short_video solo_content youth_audience recent_fame followers_over_100k followers_over_250k followers_over_750k'],
  ['العوام','acting',1,1,'new','unknown','comedian social youtube_comedy actor nickname tiktok_creator million_followers followers_over_500k short_video sketch_comedy solo_content youth_audience recent_fame followers_over_100k followers_over_250k followers_over_750k'],
  ['كارتا','acting',1,1,'new','west','comedian social youtube_comedy actor nickname tiktok_creator million_followers followers_over_500k followers_over_1500k diaspora abroad_now short_video solo_content spontaneous_style catchphrase youth_audience recent_fame followers_over_100k followers_over_250k followers_over_750k followers_over_2m outdoor_content'],
  ['علي بطة','acting',1,1,'new','unknown','comedian social youtube_comedy actor nickname tiktok_creator followers_over_500k short_video solo_content catchphrase youth_audience recent_fame followers_over_100k followers_over_250k followers_over_750k outdoor_content'],
  ['كبريتيد','acting',1,1,'new','unknown','comedian social youtube_comedy actor nickname tiktok_creator musical_content short_video sketch_comedy solo_content youth_audience recent_fame followers_over_100k followers_over_250k'],
  // ===== مشاهير: مؤسس اللعبة =====
  ['حيان محمد','society',1,1,'new','east','social tiktok_creator education company_founder medical_student software_developer academy_founder short_video youth_audience recent_fame'],
];


// لا أسئلة مميزة خاصة بشخصية (أمر المستخدم 2026-12-16: لا معلومات
// مباشرة): التأكيد الصامت بأسئلة صفات عامة مشتركة فقط، انظر question-policy.

// حقائق ومصادر رسمية للمشاهير الجدد: حساباتهم الرسمية، وبلا أرقام هواتف
const CELEBRITY_FACTS = {
  'افولي': { account: '@_afoly_7', platform: 'تيك توك', followers: 'نحو 698 ألفاً',
    occupation: 'صانع محتوى كوميدي', distinctive: 'اسكتش الأستاذ وضحكة الأغنياء' },
  'التش الكوميدي': { account: '@tsh_731', platform: 'تيك توك', followers: '1.6 مليون',
    occupation: 'صانع محتوى كوميدي', distinctive: 'مقاطع ترفيهية مع اولاد حيدر' },
  'أحمد حيدر': { account: '@haidrov188', platform: 'تيك توك', followers: '2.2 مليون',
    occupation: 'صانع محتوى كوميدي', affiliation: 'اولاد حيدر' },
  'مهند حيدر': { nickname: 'هنو', account: '@muhannadhaider12', platform: 'تيك توك',
    followers: 'نحو 87 ألفاً', occupation: 'صانع محتوى كوميدي', affiliation: 'اولاد حيدر' },
  'حامد الجامد': { nickname: 'الجامد', account: '@darealsmeth2', platform: 'تيك توك',
    followers: 'نحو 173 ألفاً', occupation: 'ممثل كوميدي اسكتشات' },
  'مطر': { account: '@matar999999', platform: 'تيك توك', followers: 'نحو 459 ألفاً',
    occupation: 'صانع محتوى كوميدي', distinctive: 'اضحك سااي ان شاءالله مضره' },
  'اسامه محمد': { nickname: 'سماسم', account: '@osama_mohamed17', platform: 'تيك توك',
    followers: '1.9 مليون', occupation: 'صانع محتوى سوداني' },
  'العوام': { nickname: 'ملك الضحك', account: '@awam_salah', platform: 'تيك توك',
    followers: '1.2 مليون', occupation: 'صانع محتوى كوميدي' },
  'كارتا': { account: '@tijani454', platform: 'تيك توك وفيسبوك', followers: '2.7 مليون',
    city: 'نيالا، دارفور', residence: 'بريطانيا', occupation: 'صانع محتوى كوميدي عفوي' },
  'علي بطة': { account: '@aloosh_bath', platform: 'تيك توك', followers: 'نحو 869 ألفاً',
    occupation: 'صانع محتوى سوداني', distinctive: 'الفيديو طلع من كسلا وصل وين؟' },
  'كبريتيد': { account: '@kbrited_23', platform: 'تيك توك', followers: 'نحو 434 ألفاً',
    occupation: 'صانع محتوى كوميدي وعازف أورغن',
    distinctive: 'ثالث أفضل خمسة كوميديين سودانيين بعد الحرب' },
  'حيان محمد': { city: 'كسلا', residence: 'كسلا، السودان',
    occupation: 'طالب طب ومطور برمجيات',
    educatedAt: 'جامعة الشرق للعلوم والتكنولوجيا، كسلا',
    affiliation: 'مؤسس أكاديمية بوصلة للذكاء الاصطناعي BOSLA AI Academy',
    fieldOfWork: 'React وTypeScript والذكاء الاصطناعي',
    famousWorks: ['أكاديمية بوصلة (دورات وحسابات طلاب وشهادات بتحقق QR)',
      'لعبة منو ده؟', 'بوصلة التطبيقات', 'مشروع BBAN السودان'],
    account: 'GitHub: hyyan55 — TikTok: @hyyan404' },
};
const CELEBRITY_SOURCES = {
  'افولي': ['https://www.tiktok.com/@_afoly_7'],
  'التش الكوميدي': ['https://www.tiktok.com/@tsh_731'],
  'أحمد حيدر': ['https://www.tiktok.com/@haidrov188'],
  'مهند حيدر': ['https://www.tiktok.com/@muhannadhaider12'],
  'حامد الجامد': ['https://www.tiktok.com/@darealsmeth2'],
  'مطر': ['https://www.tiktok.com/@matar999999'],
  'اسامه محمد': ['https://www.tiktok.com/@osama_mohamed17'],
  'العوام': ['https://www.tiktok.com/@awam_salah'],
  'كارتا': ['https://www.tiktok.com/@tijani454'],
  'علي بطة': ['https://www.tiktok.com/@aloosh_bath'],
  'كبريتيد': ['https://www.tiktok.com/@kbrited_23'],
  'حيان محمد': ['https://hayyanmohammed.onrender.com', 'https://boslaacademy.com',
    'https://github.com/hyyan55', 'https://www.tiktok.com/@hyyan404'],
};
const CELEBRITY_NAMES = Object.keys(CELEBRITY_FACTS);

let photos = {};
try { photos = require('./photos.json'); } catch { photos = {}; }

// إغناء موثق من ويكيبيديا/ويكيداتا (scripts/enrich-seed.mjs): حقائق منظمة،
// صفات معدّنة من نص الصفحة الموثقة، وأسئلة مميزة إضافية من حقائقها
let enrichment = {};
try { enrichment = require('./enrichment.json'); } catch { enrichment = {}; }
const { TRAITS, deriveComboTraits } = require('./questions');
const { sanitizeTraits } = require('./question-policy');

function slugify(name) {
  return name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
}

// حقائق مشتقة موثقة من بيانات البذرة الحالية وسؤالها المميز (لمن لا صفحة موثقة له):
// لقب/عمل مقتبس في السؤال المميز، انتماء ودور من صفاته المؤكدة
function derivedFacts(name, field, traitsList) {
  const facts = {};
  // لقب كحقيقة إدارية/اسم بديل لمنع التكرار فقط، لا يُسأل عنه أبداً
  if (name === 'محمد حمدان دقلو حميدتي') facts.nickname = 'حميدتي';
  const AFF = { hilal: 'نادي الهلال', merrikh: 'نادي المريخ', umma_party: 'حزب الأمة',
    ncp: 'المؤتمر الوطني', qadiriyya: 'الطريقة القادرية', khatmiyya: 'الطريقة الختمية',
    burhaniyya: 'الطريقة البرهانية', ansar: 'طائفة الأنصار', rsf: 'قوات الدعم السريع',
    army: 'الجيش السوداني', communist_leader: 'الحزب الشيوعي السوداني' };
  const aff = traitsList.filter((t) => AFF[t]).map((t) => AFF[t]);
  if (aff.length) facts.affiliation = [...new Set(aff)].join('، ');
  const ROLE = { striker: 'مهاجم', midfielder: 'لاعب وسط', defender: 'مدافع',
    goalkeeper: 'حارس مرمى', winger: 'جناح هجومي', fullback: 'ظهير',
    centre_back: 'قلب دفاع', defensive_mid: 'لاعب ارتكاز', playmaker: 'صانع ألعاب',
    centre_forward: 'رأس حربة', pm: 'رئيس حكومة', president: 'رئيس دولة',
    minister: 'وزير', governor: 'والي', imam: 'إمام مسجد', preacher: 'داعية',
    editor_in_chief: 'رئيس تحرير', club_president: 'رئيس نادي',
    army_chief: 'قائد الجيش', foreign_minister: 'وزير خارجية',
    defence_minister: 'وزير دفاع', novelist: 'روائي', poet: 'شاعر',
    comedian: 'كوميدي', director: 'مخرج', historian: 'مؤرخ',
    businessman: 'رجل/سيدة أعمال', doctor: 'طبيب', professor: 'أستاذ جامعي' };
  const roles = traitsList.filter((t) => ROLE[t]).map((t) => ROLE[t]);
  if (roles.length) facts.role = [...new Set(roles)].slice(0, 3).join('، ');
  return facts;
}

const characters = R.map(([name, field, male, alive, era, region, traits]) => {
  const rich = enrichment[name] || {};
  // صفات معدّنة من نص الصفحة: الآمنة فقط حيث الذكر يعني الصفة فعلاً.
  // صفات المناصب والأندية والأحزاب لا تُعدّن (ذكرها في المقال لا يعني تولّيها:
  // البرهان ذُكر مع الدعم السريع فلا يصير منها) — تلك من البذرة المنقحة أصلاً.
  const SAFE_MINED = new Set(['award_winner', 'university_graduate', 'former_teacher',
    'lived_exile', 'sibling_famous', 'born_khartoum', 'born_omdurman', 'born_wad_madani',
    'born_kassala', 'born_port_sudan', 'born_atbara', 'born_shendi', 'born_elobeid',
    'born_nyala', 'born_dongola', 'born_abroad', 'died_young', 'long_lived',
    'born_before_1930', 'nickname', 'social', 'heritage', 'hakiba', 'daluka', 'tambour',
    'oud', 'orchestra', 'album', 'love_songs', 'aghani_program', 'wedding_singer',
    'madih_singer', 'diwan', 'short_stories', 'literary_prize', 'translated', 'dialect',
    'theatre', 'radio_drama', 'tv_series', 'comedian', 'director', 'presenter',
    'editor_in_chief', 'columnist', 'correspondent', 'sufi', 'qadiriyya', 'khatmiyya',
    'burhaniyya', 'tomb_shrine', 'friday_preacher', 'ansar_sunna', 'olympic', 'medal',
    'world_champion', 'world_championship', 'african_games_gold', 'national_record',
    'race800', 'race400', 'high_jump', 'athletics', 'company_founder', 'industry',
    'human_rights', 'women', 'education', 'historian', 'professor', 'doctor',
    'journalist', 'poet', 'novelist', 'composer', 'lyricist', 'english', 'pioneer',
    'activist', 'union', 'diaspora', 'radio', 'tv', 'writer', 'scholar', 'preacher',
    'salafi', 'imam', 'sheikh', 'madah', 'playwright', 'media_founder', 'sports_media',
    'youtube_comedy', 'serious_drama', 'fixed_character', 'folk_region', 'fusha_songs',
    'fusha_poetry', 'political_poetry', 'sufi_poetry', 'arab_publishing', 'modern',
    'national', 'revolutionary', 'businessman', 'economist', 'diplomat']);
  const mined = (rich.minedTraits || []).filter((t) => SAFE_MINED.has(t) && TRAITS[t] &&
    (!TRAITS[t][1] || TRAITS[t][1].includes(field)));
  const baseTraits = sanitizeTraits([...new Set([...traits.split(' ').filter(Boolean), ...mined])]);
  const allTraits = [...new Set([...baseTraits,
    ...deriveComboTraits({ field, traits: baseTraits })])];
  const facts = { ...derivedFacts(name, field, allTraits), ...(rich.facts || {}), ...(CELEBRITY_FACTS[name] || {}) };
  if (name === 'محمد حمدان دقلو حميدتي') facts.nickname = 'حميدتي';
  return {
    slug: slugify(name),
    name,
    field,
    male: !!male,
    alive: !!alive,
    era,
    region,
    traits: allTraits,
    photoUrl: photos[name] || null,
    sig: null,
    sigs: [],
    facts,
    status: 'approved',
    source: 'seed',
    sources: CELEBRITY_SOURCES[name] || [],
    celebrity: CELEBRITY_NAMES.includes(name),
  };
});

module.exports = { characters, slugify, CELEBRITY_NAMES };
