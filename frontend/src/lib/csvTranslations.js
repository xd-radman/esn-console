/**
 * csvTranslations.js — Bidirectional EN ↔ TR CSV Header & Cell Translation Engine
 * Provides zero-latency, case-insensitive trimmed lookups so the interactive CSV
 * table (`FeedbackTable.jsx`) can switch column headers, category choices, and
 * open-text responses live between English (`en`) and Turkish (`tr`) without
 * mutating stored `responses.extra_data` in Supabase.
 *
 * Extensibility:
 *   Exposes `setFallbackCsvTranslator(fn)` so an async/cached API translator can
 *   be plugged in later for unseen user-uploaded strings without touching any
 *   React component code.
 */

// Optional external/API fallback translator `(text, targetLang, kind) => string | null`
let fallbackTranslator = null;

/**
 * Registers an optional fallback translator invoked when a string is not present
 * in the static bidirectional dictionary.
 */
export function setFallbackCsvTranslator(translatorFn) {
  fallbackTranslator = typeof translatorFn === 'function' ? translatorFn : null;
}

/**
 * Produces normalized lookup keys (both standard Unicode lowercase and Turkish
 * locale lowercase) so case-insensitive lookups handle `I/i` and `İ/ı` cleanly.
 */
function getNormalizedKeys(raw) {
  const clean = String(raw ?? '').trim().normalize('NFC');
  if (!clean) {
    return [];
  }
  const stdLower = clean.toLowerCase();
  const trLower = clean.toLocaleLowerCase('tr');
  return stdLower === trLower ? [stdLower] : [stdLower, trLower];
}

/**
 * Compiles an array of `[enText, trText]` pairs into fast O(1) lookup maps
 * resolving any known EN or TR variant to `{ en, tr }`.
 */
function buildBidirectionalMap(pairs) {
  const map = new Map();

  for (const [enText, trText] of pairs) {
    const entry = { en: enText, tr: trText };
    for (const key of getNormalizedKeys(enText)) {
      if (!map.has(key)) {
        map.set(key, entry);
      }
    }
    for (const key of getNormalizedKeys(trText)) {
      if (!map.has(key)) {
        map.set(key, entry);
      }
    }
  }

  return map;
}

// ============================================================================
// 1. Column Header Pairs (`[English Label, Turkish Label]`)
// ============================================================================
const COLUMN_LABEL_PAIRS = [
  // Common metadata headers
  ['Submission ID', 'Gönderim No'],
  ['Respondent ID', 'Katılımcı No'],
  ['Submitted at', 'Gönderim Zamanı'],
  ['Timestamp', 'Zaman Damgası'],
  ['Email Address', 'E-posta Adresi'],

  // Speaking Club (Tally survey)
  ['What did you like more today?', 'Bugün en çok neyi beğendin?'],
  ['How is your social battery feeling right now?', 'Sosyal enerjin şu an nasıl?'],
  ['Was it easy to speak English today?', 'Bugün İngilizce konuşmak kolay mıydı?'],
  ['Who did you talk to the most today?', 'Bugün en çok kiminle konuştun?'],
  ['New Word / Phrase Learned', 'Öğrendiğin Yeni Kelime / İfade'],
  ['Your amazing idea', 'Harika fikrin'],
  ['Planning to join us again next week? 👀', 'Haftaya tekrar katılmayı düşünüyor musun? 👀'],
  ['Planning to join us again next week?', 'Haftaya tekrar katılmayı düşünüyor musun?'],

  // Social Coordinator — Social Impact & Causes
  ['ESN Cause', 'ESN Teması'],
  ['Participant Type', 'Katılımcı Türü'],
  ['Impact Rating', 'Etki Puanı'],
  ['Accessibility Score', 'Erişilebilirlik Puanı'],
  ['Would Join Again', 'Tekrar Katılır Mısın'],
  ['Memorable Moment', 'Unutulmaz An'],
  ['Next Cause Idea', 'Sonraki Etkinlik Fikri'],

  // Event Manager — Trips & Events Tracker
  ['Event Type', 'Etkinlik Türü'],
  ['Organization Rating', 'Organizasyon Puanı'],
  ['Venue / Bus Rating', 'Mekan / Otobüs Puanı'],
  ['Price Fairness', 'Fiyat Dengesi'],
  ['Would Recommend', 'Tavsiye Eder Misin'],
  ['Logistics Feedback', 'Lojistik Geri Bildirimi'],
  ['Next Event Request', 'Sonraki Etkinlik İsteği'],

  // President — Semester Section Pulse
  ['Student Origin', 'Öğrenci Grubu'],
  ['Overall ESN Rating', 'Genel ESN Puanı'],
  ['Feels Welcomed', 'Aidiyet Hissi'],
  ['Top Priority Next Month', 'Gelecek Ay Önceliği'],
  ['Would Join ESN Board / Volunteer', 'ESN Gönüllüsü Olmak İster Misin'],
  ['Message to the Board', 'Yönetime Mesaj'],
  ['One Thing to Improve', 'Geliştirilmesi Gereken Tek Şey'],

  // Vice President — Volunteer & HR Check-In
  ['Committee', 'Komite'],
  ['Workload Balance', 'İş Yükü Dengesi'],
  ['Team Morale', 'Ekip Motivasyonu'],
  ['Needs Support', 'Destek İhtiyacı'],
  ['Weekly Hours', 'Haftalık Süre'],
  ['Training Request', 'Eğitim Talebi'],
  ['Anonymous Note', 'Anonim Not'],

  // WPA — Digital & Form Feedback
  ['Platform', 'Platform'],
  ['Ease of Use', 'Kullanım Kolaylığı'],
  ['Load Speed Rating', 'Yüklenme Hızı Puanı'],
  ['Hit a Bug?', 'Hata Yaşadın Mı?'],
  ['Device', 'Cihaz'],
  ['Bug Report', 'Hata Bildirimi'],
  ['Feature Request', 'Özellik Talebi'],

  // Buddy Meet Up & Legacy Starter Columns
  ['Participant Group', 'Katılımcı Grubu'],
  ['Activity Focus', 'Etkinlik Odağı'],
  ['Comfort Level', 'Konfor Düzeyi'],
  ['Satisfaction Score', 'Memnuniyet Puanı'],
  ['Positive Outcome', 'Olumlu Sonuç'],
  ['Highlight', 'Öne Çıkan'],
  ['Suggestion', 'Öneri'],
  ['Buddy Match Satisfaction', 'Buddy Eşleşme Memnuniyeti'],
  ['Meeting Frequency', 'Buluşma Sıklığı'],
];

// ============================================================================
// 2. Predetermined Category & Open-Text Cell Pairs (`[English, Turkish]`)
// ============================================================================
const CELL_VALUE_PAIRS = [
  // --------------------------------------------------------------------------
  // Speaking Club Tally Predetermined Options & Presentation Seeder Pools
  // --------------------------------------------------------------------------
  ['Playing the game 🎲', 'Oyun oynamak 🎲'],
  ['Just talking 🗣️', 'Sadece sohbet etmek 🗣️'],
  ['Both were good! 👍', 'İkisi de güzeldi! 👍'],
  ['Yes, very easy!', 'Evet, çok kolaydı!'],
  ['Sometimes it was hard to find words.', 'Bazen kelimeleri bulmak zordu.'],
  ['No, I stayed quiet mostly.', 'Hayır, çoğunlukla sessiz kaldım.'],
  ['Mostly Erasmus students 🌍', 'Çoğunlukla Erasmus öğrencileri 🌍'],
  ['Mostly local students 📍', 'Çoğunlukla yerel öğrenciler 📍'],
  ['A good mix of both! 🤝', 'Her ikisinden de güzel bir karışım! 🤝'],
  ['Absolutely! 💯', 'Kesinlikle! 💯'],
  ['Maybe, depends on my schedule. 🥸', 'Belki, programıma bağlı. 🥸'],
  ['Probably not next week. 😔', 'Haftaya muhtemelen gelemem. 😔'],

  // Generic Seeder & Toolbar Demo Categories
  ['Very satisfied', 'Çok memnunum'],
  ['Mostly positive', 'Çoğunlukla olumlu'],
  ['Neutral / depends', 'Kararsız / duruma bağlı'],
  ['Needs improvement', 'Geliştirilmeli'],
  ['Option A', 'Seçenek A'],
  ['Option B', 'Seçenek B'],
  ['Option C', 'Seçenek C'],
  ['Yes', 'Evet'],
  ['Maybe', 'Belki'],
  ['No', 'Hayır'],
  ['Definitely', 'Kesinlikle'],
  ['Probably Not', 'Muhtemelen Hayır'],
  ['Sometimes', 'Bazen'],
  ['High', 'Yüksek'],
  ['Medium', 'Orta'],
  ['Low', 'Düşük'],

  // Speaking Club Vocabulary / Phrases (`seed_presentation_demo.sql`)
  ['Break the ice', 'Buzları eritmek (Break the ice)'],
  ['Serendipity', 'Güzel tesadüf (Serendipity)'],
  ['On the same page', 'Aynı fikirde olmak (On the same page)'],
  ['Hit it off', 'Hemen kaynaşmak (Hit it off)'],
  ['Step out of my comfort zone', 'Konfor alanımdan çıkmak (Step out of my comfort zone)'],
  ['Get the hang of it', 'El alışkanlığı kazanmak (Get the hang of it)'],
  ['Lost in translation', 'Çeviride kaybolmak (Lost in translation)'],
  ['A piece of cake', 'Çocuk oyuncağı (A piece of cake)'],
  ['Small talk', 'Kısa ayaküstü sohbet (Small talk)'],
  ['Go with the flow', 'Akışına bırakmak (Go with the flow)'],
  ['In the same boat', 'Aynı gemide olmak (In the same boat)'],
  ['A breath of fresh air', 'Taze bir soluk (A breath of fresh air)'],

  // Speaking Club Topic / Game Ideas & Highlights (`seed_presentation_demo.sql` & `ProjectDashboard.jsx`)
  ['Taboo or charades tournament', 'Tabu veya sessiz sinema turnuvası'],
  ['Two truths and a lie', 'İki doğru bir yanlış oyunu'],
  ['Travel stories & culture swap', 'Seyahat hikayeleri ve kültür paylaşımı'],
  ['Movie & music trivia night', 'Film ve müzik bilgi yarışması gecesi'],
  ['5-minute speed-friending rounds', '5 dakikalık hızlı tanışma turları'],
  ['Board games & Turkish tea', 'Kutu oyunları ve Türk çayı'],
  ['Mafia / Werewolf night', 'Vampir Köylü oyun gecesi'],
  ['Would you rather debate', 'Hangisini seçerdin münazarası'],
  ['Word guessing game', 'Kelime tahmin oyunu'],
  ['Culture & food chat', 'Kültür ve yemek sohbeti'],
  ['Smaller intro tables for first-timers', 'İlk kez katılanlar için daha küçük başlangıç masaları'],
  ['Share the topic list earlier on WhatsApp', 'Konu listesini WhatsApp üzerinden daha erken paylaşın'],
  ['Guided pair warm-up at the start', 'Başlangıçta yönlendirmeli ikili ısınma turu'],
  ['Best atmosphere of the semester — everyone was super welcoming!', 'Dönemin en güzel atmosferiydi — herkes çok sıcakkanlıydı!'],
  ['Loved the balance between Erasmus newcomers and local volunteers.', 'Yeni gelen Erasmus öğrencileri ile yerel gönüllüler arasındaki dengeyi çok sevdim.'],
  ['Most enjoyable event of the term — the vibe was super warm!', 'Dönemin en keyifli etkinliğiydi — ortam çok sıcaktı!'],
  ['Met three new friends I am grabbing coffee with this weekend.', 'Bu hafta sonu kahve içeceğim üç yeni arkadaş edindim.'],
  ['Amazing energy throughout — definitely coming back next week!', 'Harika bir enerji vardı — haftaya kesin tekrar geliyorum!'],
  ['First time joining and felt comfortable within five minutes!', 'İlk kez katıldım ve beş dakika içinde kendimi çok rahat hissettim!'],
  ['Joined for the first time and blended in right away.', 'İlk kez katıldım ama çok hızlı kaynaştım.'],
  ['Icebreaker prompts made it really easy to start talking.', 'Tanışma soruları sohbete başlamayı gerçekten çok kolaylaştırdı.'],
  ['Very relaxed setting for meeting new people.', 'Yeni insanlarla tanışmak için çok rahat bir ortamdı.'],
  ['Great way to practice speaking in a relaxed setting.', 'Rahat bir ortamda konuşma pratiği yapmak için harika bir yol.'],
  ['Fun session overall, will try to join again if my classes line up.', 'Genel olarak eğlenceli bir oturumdu, derslerim uyarsa tekrar katılmaya çalışacağım.'],
  ['Nice event — I will join next week too if my class schedule allows.', 'Güzel etkinlikti — ders programım uyarsa haftaya da gelirim.'],
  ['Good mix of people — a short break in the middle would be nice.', 'Güzel bir katılımcı dengesi vardı — ortada kısa bir mola iyi olurdu.'],
  ['Solid organization overall; a short tea break would be great.', 'Organizasyon gayet iyiydi; kısa bir çay molası güzel olur.'],
  ['A bit loud near the entrance — smaller tables would help shy attendees.', 'Giriş kısmı biraz gürültülüydü — daha küçük masalar çekingen katılımcılara yardımcı olur.'],
  ['Felt a bit shy at first; a quick pair warm-up would help a lot.', 'Başta biraz çekindim; kısa bir ikili ısınma oyunu çok yardımcı olur.'],
  ['Nice people, just wished there were clearer prompts to kick off conversations.', 'İnsanlar çok iyiydi, sadece sohbeti başlatmak için daha net yönlendirmeler olmasını isterdim.'],
  ['Venue was slightly crowded, though the team was very attentive.', 'Mekan biraz kalabalıktı ama ekip çok ilgiliydi.'],
  ['Great pacing — keep the icebreaker prompt cards on each table', 'Harika tempo — her masadaki tanışma kartlarını koruyun'],
  ['Share the meetup reminder earlier on the ESN WhatsApp group', 'Buluşma hatırlatmasını ESN WhatsApp grubunda daha erken paylaşın'],
  ['Add 15 extra minutes for open mingling at the end', 'Sonda serbest sohbet için 15 dakika ek süre verin'],
  ['Loved the balance between Erasmus newcomers and local volunteers', 'Yeni gelen Erasmus öğrencileri ile yerel gönüllüler arasındaki dengeyi çok sevdim'],
  ['Include a quick group photo before wrapping up', 'Bitirmeden önce hızlı bir grup fotoğrafı ekleyin'],

  // --------------------------------------------------------------------------
  // Social Coordinator (`social_impact_session1_en/tr.csv`)
  // --------------------------------------------------------------------------
  ['Environmental Sustainability', 'Çevresel Sürdürülebilirlik'],
  ['Social Inclusion', 'Sosyal Kapsayıcılık'],
  ['Health & Well-being', 'Sağlık ve İyi Oluş'],
  ['Culture & Heritage', 'Kültür ve Miras'],
  ['Education & Youth', 'Eğitim ve Gençlik'],
  ['Erasmus Student', 'Erasmus Öğrencisi'],
  ['Local Student', 'Yerel Öğrenci'],
  ['ESN Volunteer', 'ESN Gönüllüsü'],
  ['Planting saplings together by the south gate felt genuinely meaningful.', 'Güney kapısı yanında birlikte fidan dikmek gerçekten çok anlamlıydı.'],
  ['Zero-waste campus swap market', 'Sıfır atık kampüs takas pazarı'],
  ['Working side by side with Erasmus students during the campus cleanup was wonderful.', 'Kampüs temizliğinde Erasmus öğrencileriyle omuz omuza çalışmak harikaydı.'],
  ['Coastal cleanup and recycling workshop', 'Sahil temizliği ve geri dönüşüm atölyesi'],
  ['Seeing first-time attendees team up with volunteers within minutes.', 'İlk kez katılanların dakikalar içinde gönüllülerle ekip olduğunu görmek.'],
  ['Sign language basics workshop', 'Temel işaret dili atölyesi'],
  ['The reusable gloves and sorting stations were super well organized.', 'Yeniden kullanılabilir eldivenler ve ayrıştırma istasyonları çok iyi organize edilmişti.'],
  ['Community garden afternoon', 'Topluluk bahçesi buluşması'],
  ['Everyone was so inclusive that we chatted without feeling like strangers at all.', 'Herkes çok kapsayıcıydı, hiç yabancı hissetmeden sohbet ettik.'],
  ['Animal shelter visit and food drive', 'Barınak ziyareti ve mama bağışı'],
  ['Great fresh air break from exam stress and lovely tea afterwards.', 'Sınav stresinden uzaklaşmak için harika bir açık hava molası ve sonrasında güzel çay keyfi.'],
  ['Morning campus charity run', 'Sabah kampüs yardım koşusu'],
  ['We filled eighteen recycling bags in under two hours!', 'İki saatten kısa sürede on sekiz geri dönüşüm poşeti doldurduk!'],
  ['Intercultural cooking night for charity', 'Yardım amaçlı kültürlerarası yemek gecesi'],
  ['Listening to the story of the campus trees over tea at the end was lovely.', 'Etkinlik sonunda çay eşliğinde ağaçların hikayesini dinlemek çok güzeldi.'],
  ['Accessible heritage walk in the historic peninsula', 'Tarihi yarımada erişilebilir kültür yürüyüşü'],
  ['Loved writing our names on biodegradable tree tags.', 'Doğada çözünebilen ağaç etiketlerine isimlerimizi yazmayı çok sevdim.'],
  ['Upcycling tote bags workshop', 'Bez çanta ileri dönüşüm atölyesi'],
  ['Sharing sustainability tips with local high school visitors was inspiring.', 'Yerel lise öğrencileriyle sürdürülebilirlik ipuçları paylaşmak ilham vericiydi.'],
  ['Peer tutoring & language mentoring', 'Akran ders desteği ve dil mentorluğu'],
  ['Nice people overall, though the briefing was a bit fast to follow.', 'Genel olarak insanlar çok iyiydi ama başlangıç bilgilendirmesi biraz hızlıydı.'],
  ['Board games with local youth center', 'Yerel gençlik merkezinde kutu oyunları'],
  ['Clothing swap festival', 'Kıyafet takas şenliği'],
  ['Good energy, I just had to leave early for a lab class.', 'Enerji güzeldi, sadece laboratuvar dersim için erken ayrılmam gerekti.'],
  ['Outdoor yoga & mental health talk', 'Açık hava yogası ve ruh sağlığı söyleşisi'],
  ['Best ESN event of the month — felt proud looking back at the clean park.', 'Ayın en iyi ESN etkinliğiydi — tertemiz parka dönüp bakmak gurur vericiydi.'],
  ['There was an amazing team spirit and participants were super motivated.', 'Harika bir ekip ruhu vardı, katılımcılar çok istekliydi.'],
  ['Local crafts & heritage fair', 'Yerel el sanatları ve kültür panayırı'],
  ['Nice atmosphere, though the meeting point could be marked more clearly on the map.', 'Ortam güzeldi ama buluşma noktası haritada biraz daha net işaretlenebilirdi.'],
  ['The hillside path was steep and muddy; a flatter route would be more accessible.', 'Yamaç patikası dik ve çamurluydu; daha düz bir rota daha erişilebilir olurdu.'],
  ['Accessible park picnic & seed bombs', 'Erişilebilir park pikniği ve tohum topları atölyesi'],
  ['English game day with primary school students', 'İlkokul öğrencileriyle İngilizce oyun günü'],
  ['Everyone stayed hydrated and looked out for each other the whole afternoon.', 'Öğleden sonra boyunca herkes su molalarına dikkat etti ve birbirine destek oldu.'],
  ['Blood donation awareness campaign', 'Kan bağışı farkındalık kampanyası'],
  ['Meeting point lacked clear step-free signs and shade seating was limited.', 'Buluşma noktasında engelsiz yönlendirme tabelaları eksikti ve gölgelik oturma alanı sınırlıydı.'],
  ['Step-free indoor volunteering workshop', 'Engelsiz kapalı alan gönüllülük atölyesi'],
  ['Access was difficult due to the steep slope, and the water station could have been closer.', 'Yokuşlu alan nedeniyle erişim zordu, su istasyonu daha yakın olabilirdi.'],
  ['Flat and accessible campus recycling booth', 'Düz ve erişilebilir kampüs geri dönüşüm standı'],

  // --------------------------------------------------------------------------
  // Event Manager (`trips_events_session1_en/tr.csv`)
  // --------------------------------------------------------------------------
  ['Weekend Trip', 'Hafta Sonu Gezisi'],
  ['Welcome Party', 'Hoş Geldin Partisi'],
  ['City Tour', 'Şehir Turu'],
  ['Game Night', 'Oyun Gecesi'],
  ['Great Value', 'Çok Uygun'],
  ['Fair', 'Makul'],
  ['Slightly Expensive', 'Biraz Pahalı'],
  ['Sunrise balloon valley stop and hotel check-in ran right on schedule.', 'Gün doğumu balon vadisi durağı ve otel girişi tam zamanında gerçekleşti.'],
  ['Pamukkale & Ephesus weekend trip', 'Pamukkale ve Efes hafta sonu gezisi'],
  ['The bus was very comfortable, and both the guide and ESN crew were attentive at every moment.', 'Otobüs çok rahattı, rehber ve ESN ekibi her an çok ilgiliydi.'],
  ['Izmir & Ephesus weekend trip', 'İzmir ve Efes hafta sonu gezisi'],
  ['Clear WhatsApp meeting pins made regrouping effortless all weekend.', 'Net WhatsApp konum paylaşımları hafta sonu boyunca tekrar buluşmayı çok kolaylaştırdı.'],
  ['Bosphorus sunset boat party', 'Boğazda gün batımı tekne turu'],
  ['Clean hotel rooms and super friendly bus captains.', 'Temiz otel odaları ve çok güler yüzlü otobüs sorumluları.'],
  ['Uludag winter ski trip', 'Uludağ kış kayak gezisi'],
  ['Best Erasmus trip of my life — the organization was flawless.', 'Hayatımın en güzel Erasmus gezisiydi, organizasyon kusursuzdu.'],
  ['Antalya spring trip', 'Antalya bahar gezisi'],
  ['Loved the Goreme viewpoint sunset stop — great pacing overall.', 'Göreme seyir tepesi gün batımı durağını çok sevdim — tempo genel olarak harikaydı.'],
  ['Black Sea & Ayder highlands trip', 'Karadeniz ve Ayder yaylası gezisi'],
  ['Good music and smooth wristband check-in at the venue.', 'İyi müzik ve mekanda hızlı bileklik kontrolü.'],
  ['Costume or neon theme party', 'Kostüm veya neon temalı parti'],
  ['Breakfast and dinner venues were wonderfully chosen.', 'Sabah kahvaltısı ve akşam yemeği mekanları harika seçilmişti.'],
  ['Eskisehir day trip', 'Eskişehir günübirlik gezi'],
  ['Audio guide headsets worked great in the underground city.', 'Sesli rehber kulaklıkları yeraltı şehrinde harika çalıştı.'],
  ['Balat & Karakoy photo walk', 'Balat ve Karaköy fotoğraf yürüyüşü'],
  ['Fun trivia warm-up on the bus broke the ice right away.', 'Otobüste yapılan eğlenceli bilgi yarışması havayı hemen ısıttı.'],
  ['International board game marathon', 'Uluslararası kutu oyunu maratonu'],
  ['Kas & Fethiye coastal trip', 'Kaş ve Fethiye sahil gezisi'],
  ['Enjoyed the sights, though 30 more minutes of free time in Avanos would help.', "Gezilen yerler çok güzeldi ama Avanos'ta 30 dakika daha serbest zaman iyi olurdu."],
  ["Princes' Islands bike tour", 'Adalar bisiklet turu'],
  ['The itinerary was packed yet fun; highway rest stops could be slightly longer.', 'Program çok doluydu ama keyifliydi, otobüs molaları biraz daha uzun olabilir.'],
  ['Safranbolu heritage trip', 'Safranbolu kültür gezisi'],
  ['Rooftop sunset music night', 'Teras gün batımı müzik gecesi'],
  ['Good atmosphere overall; sharing the exact room list a day earlier would be nice.', 'Genel atmosfer güzeldi; kesin oda listesini bir gün önce paylaşmak iyi olurdu.'],
  ['The game night atmosphere was super warm and the venue choice was spot on.', 'Oyun gecesi atmosferi çok sıcaktı, mekan seçimi yerindeydi.'],
  ['Trivia & karaoke night', 'Bilgi yarışması ve karaoke gecesi'],
  ['Best value trip of the semester — already signing up for the next one!', 'Dönemin en iyi fiyat-performans gezisiydi — şimdiden bir sonrakine yazılıyorum!'],
  ['The museum entry queue was a bit long; departing earlier could help.', 'Müze giriş sırası biraz uzundu, erken çıkış iyi olabilirdi.'],
  ['Bursa cable car day trip', 'Bursa günübirlik teleferik turu'],
  ['The overnight bus legroom was tight and the AC felt too cold at night.', 'Gece otobüsünde diz mesafesi dardı ve klima gece çok soğuktu.'],
  ['Day trip to Sapanca Lake', 'Sapanca Gölü günübirlik gezi'],
  ['Venue got overcrowded after midnight and coat check queue took 25 minutes.', 'Gece yarısından sonra mekan çok kalabalıklaştı ve vestiyer sırası 25 dakika sürdü.'],
  ['Smaller acoustic live music night', 'Daha butik akustik canlı müzik gecesi'],
  ['Retro arcade & bowling night', 'Retro atari ve bovling gecesi'],
  ['We waited a long time at hotel check-in and the return bus was delayed by 45 minutes.', 'Otel girişinde çok bekledik ve dönüş otobüsü 45 dakika gecikti.'],
  ['Shorter-distance weekend camp', 'Daha kısa mesafeli hafta sonu kampı'],

  // --------------------------------------------------------------------------
  // President (`semester_pulse_session1_en/tr.csv`)
  // --------------------------------------------------------------------------
  ['Erasmus (EU)', 'Erasmus (AB)'],
  ['Exchange (Non-EU)', 'Değişim (AB Dışı)'],
  ['Full-Degree International', 'Tam Zamanlı Uluslararası'],
  ['Very Welcomed', 'Çok Hoş Karşılandım'],
  ['Mostly Welcomed', 'Çoğunlukla Hoş Karşılandım'],
  ['Somewhat Isolated', 'Biraz Yalnız Hissettim'],
  ['Weekend Trips', 'Hafta Sonu Gezileri'],
  ['Cultural & City Events', 'Kültür ve Şehir Etkinlikleri'],
  ['Housing & Paperwork Help', 'Konaklama ve Evrak Desteği'],
  ['Weekly Clubs', 'Haftalık Kulüpler'],
  ['Yes, interested', 'Evet, ilgileniyorum'],
  ['Maybe later', 'Belki ileride'],
  ['Thank you for making my first semester in Istanbul feel like home!', "İstanbul'daki ilk dönemimi evimde gibi hissettirdiğiniz için teşekkürler!"],
  ['Publish the monthly event calendar a week earlier.', 'Aylık etkinlik takvimini bir hafta daha erken yayınlayın.'],
  ["The board team's energy and quick communication are genuinely impressive.", 'Yönetim ekibinin enerjisi ve iletişim hızı gerçekten çok etkileyici.'],
  ['We could make more active use of campus notice boards.', 'Kampüs içi duyuru panolarını daha aktif kullanabiliriz.'],
  ['The Speaking Club and Buddy system helped me make lifelong friends.', 'Konuşma Kulübü ve Buddy sistemi ömür boyu sürecek dostluklar kurmamı sağladı.'],
  ['Add one more weekday club slot for engineering students.', 'Mühendislik öğrencileri için hafta içi bir kulüp saati daha ekleyin.'],
  ['Super responsive team on WhatsApp whenever I had questions.', 'Ne zaman sorum olsa ekip WhatsApp üzerinden çok hızlı dönüş yaptı.'],
  ['Offer a few more low-budget day trips.', 'Birkaç tane daha düşük bütçeli günübirlik gezi düzenleyin.'],
  ['Sharing cultural perspectives with international students taught me so much.', 'Uluslararası öğrencilerle kültür alışverişi yapmak bana çok şey kattı.'],
  ['Event registration capacities could be slightly higher.', 'Etkinlik kayıt kontenjanları biraz daha yüksek olabilir.'],
  ['Best student organization on campus — keep up the amazing work!', 'Kampüsteki en iyi öğrenci topluluğu — harika işler çıkarmaya devam edin!'],
  ['Include full-degree students in welcome orientation emails.', 'Tam zamanlı uluslararası öğrencileri de oryantasyon e-postalarına dahil edin.'],
  ['Loved the Historic Peninsula tour and welcome dinner!', 'Tarihi Yarımada turunu ve hoş geldin yemeğini çok sevdim!'],
  ['Share transit directions in both English and Turkish.', 'Ulaşım tariflerini hem İngilizce hem Türkçe paylaşın.'],
  ['We had a wonderful semester, and I cannot wait to join the volunteer crew.', 'Harika bir dönem geçirdik, gönüllü ekibe katılmak için sabırsızlanıyorum.'],
  ['More bus pick-up points could be added for weekend trips.', 'Gezi otobüslerinde daha fazla kalkış noktası eklenebilir.'],
  ['Every event felt safe, inclusive, and thoughtfully organized.', 'Her etkinlik güvenli, kapsayıcı ve özenle planlanmış hissettirdi.'],
  ['Great events so far, especially the intercultural nights.', 'Şu ana kadar etkinlikler harikaydı, özellikle kültürlerarası geceler.'],
  ['Pair non-EU exchange students with buddies earlier before arrival.', 'AB dışı değişim öğrencilerini varıştan önce daha erken buddy ile eşleştirin.'],
  ['Keep an updated FAQ page for ESNcard discounts.', 'ESNcard indirimleri için güncel bir sıkça sorulan sorular sayfası tutun.'],
  ['Events are super enjoyable, especially the weekly clubs.', 'Etkinlikler çok keyifli, özellikle haftalık kulüpler harika gidiyor.'],
  ['Shorter coffee meetups right before exam weeks would be great.', 'Sınav haftaları öncesinde daha kısa kahve buluşmaları yapılabilir.'],
  ['Thanks to the board for coordinating with the International Office for us.', 'Uluslararası İlişkiler Ofisi ile bizim adımıza koordinasyon sağladığınız için yönetime teşekkürler.'],
  ['Friendly people, though I only heard about ESN halfway through October.', "İnsanlar çok sıcakkanlıydı ancak ESN'i ekim ortasında duydum."],
  ['Run a short residence permit & bank account Q&A in week one.', 'İlk hafta ikamet izni ve banka hesabı için kısa bir soru-cevap oturumu yapın.'],
  ['Really enjoyed the Bosphorus boat trip and museum walks.', 'Boğaz tekne turunu ve müze gezilerini gerçekten çok beğendim.'],
  ['Avoid scheduling major events on Friday mornings.', 'Büyük etkinlikleri cuma sabahlarına koymaktan kaçının.'],
  ['Section leadership is very transparent and approachable — thank you for your effort.', 'Şube yönetimi çok şeffaf ve ulaşılabilir, emeğinize sağlık.'],
  ['Give 48 hours notice before opening trip ticket sales.', 'Gezi bilet satışlarını açmadan 48 saat önce haber verin.'],
  ["Nice atmosphere, just wish event sign-up links didn't fill up in 5 minutes.", 'Ortam çok güzel ama etkinlik kayıt bağlantılarının 5 dakikada dolmaması harika olurdu.'],
  ['Add a transparent waitlist for sold-out trips.', 'Kontenjanı dolan geziler için şeffaf bir yedek liste ekleyin.'],
  ['Unforgettable semester thanks to the whole ESN team!', 'Tüm ESN ekibi sayesinde unutulmaz bir dönem geçirdim!'],
  ['Great community overall, though announcements are sometimes shared a bit late.', 'Güzel bir topluluk, sadece duyurular bazen çok geç paylaşılıyor.'],
  ['Post Instagram and WhatsApp announcements at the same time.', 'Instagram ve WhatsApp duyurularını aynı anda paylaşalım.'],
  ['Arriving late made it hard to break into existing friend groups.', 'Geç gelmek mevcut arkadaş gruplarına dahil olmayı zorlaştırdı.'],
  ['Host a second mini-orientation for late arrivals and full-degree students.', 'Geç gelenler ve tam zamanlı uluslararası öğrenciler için ikinci bir mini oryantasyon düzenleyin.'],
  ['Provide a step-by-step dorm & transit card PDF guide.', 'Adım adım yurt ve ulaşım kartı PDF rehberi hazırlayın.'],
  ['Needed more practical support with residence permit paperwork in September.', 'Eylül ayında ikamet izni evrakları konusunda daha pratik desteğe ihtiyacım vardı.'],
  ['Create a dedicated paperwork help desk during the first two weeks.', 'İlk iki hafta boyunca özel bir evrak destek masası kurun.'],
  ['Some events lacked structured icebreakers to help newcomers mingle.', 'Bazı etkinliklerde yeni gelenlerin kaynaşması için yönlendirme eksikti.'],
  ['Run a 10-minute intro round for first-timers at the start of each event.', 'İlk kez katılanlar için etkinlik başında 10 dakikalık tanışma turu yapılabilir.'],

  // --------------------------------------------------------------------------
  // Vice President (`volunteer_hr_session1_en/tr.csv`)
  // --------------------------------------------------------------------------
  ['Event Committee', 'Etkinlik Komitesi'],
  ['PR & Comms', 'Tanıtım ve İletişim'],
  ['Buddy & Integration', 'Buddy ve Uyum'],
  ['Social Impact', 'Sosyal Etki'],
  ['Speaking Club', 'Konuşma Kulübü'],
  ['No, all good', 'Hayır, her şey yolunda'],
  ['Yes, need help', 'Evet, desteğe ihtiyacım var'],
  ['1–3 hours', '1–3 saat'],
  ['4–6 hours', '4–6 saat'],
  ['7+ hours', '7+ saat'],
  ['Public speaking & facilitation tips', 'Topluluk önünde konuşma ve moderasyon ipuçları'],
  ['Super supportive committee lead — weekly check-ins keep everything stress-free.', 'Komite liderimiz çok destekleyici — haftalık kısa toplantılar süreci stressiz tutuyor.'],
  ['Sponsorship & NGO partnership pitching', 'Sponsorluk ve STK iş birliği sunumları'],
  ['Everyone in the committee supports each other so well; the atmosphere is wonderful.', 'Komitede herkes birbirine çok destek oluyor, ortam harika.'],
  ['Icebreaker design & moderation', 'Tanışma oyunları tasarımı ve moderasyon'],
  ['Loving the team energy this semester — hosting feels fun rather than heavy.', 'Bu dönem ekip enerjisini çok seviyorum — moderatörlük yorucu değil çok eğlenceli.'],
  ['Event budgeting & vendor negotiation', 'Etkinlik bütçeleme ve tedarikçi görüşmeleri'],
  ['Big trip weeks are busy, but the crew always pulls together smoothly.', 'Büyük gezi haftaları yoğun geçiyor ama ekip her zaman uyumla kenetleniyor.'],
  ['Canva brand templates & Reels pacing', 'Canva kurumsal şablonları ve kısa video kurgusu'],
  ['Seeing new volunteers adapt so quickly boosted my motivation a lot.', 'Yeni gönüllülerin hızlı adapte olması motivasyonumu çok artırdı.'],
  ['Accessible event planning workshop', 'Erişilebilir etkinlik planlama atölyesi'],
  ['Clear task division on Notion makes it easy to balance ESN with classes.', 'Notion üzerindeki net görev dağılımı ESN ile dersleri dengelemeyi kolaylaştırıyor.'],
  ['Thanks to the weekly rotation system, nobody gets burned out.', 'Haftalık rotasyon sistemi sayesinde kimse yorulmuyor.'],
  ['Crisis management during trips', 'Gezilerde kriz yönetimi'],
  ['Great team spirit, though sharing venue checklists 3 days earlier would help.', 'Ekip ruhu harika, ancak mekan kontrol listelerini 3 gün önceden paylaşmak çok işe yarar.'],
  ['Canva & social media content calendar planning', 'Canva ve sosyal medya içerik takvimi planlaması'],
  ['Last-minute poster requests sometimes clash with exam weeks.', 'Son dakika afiş talepleri bazen sınav haftalarıyla çakışıyor.'],
  ['Intercultural conflict resolution', 'Kültürlerarası iletişim ve çatışma çözümü'],
  ['Having one extra volunteer for event-day photography would be really helpful.', 'Etkinlik günü fotoğraf çekimi için ekstra bir gönüllü çok iyi olur.'],
  ['Public speaking & group energy tips', 'Topluluk önünde konuşma ve grup enerjisi yönetimi'],
  ['Fun committee, just need one more co-host on busy weeks.', 'Çok eğlenceli bir komite, sadece yoğun haftalarda bir yardımcı moderatöre daha ihtiyacımız var.'],
  ['Event budgeting & delegation skills', 'Etkinlik bütçeleme ve görev devretme becerileri'],
  ['Two back-to-back weekend events left me pretty drained before midterms.', 'Üst üste iki hafta sonu etkinliği vizeler öncesinde beni epey yordu.'],
  ['Fast poster & story workflow in Canva', "Canva'da hızlı afiş ve hikaye iş akışı"],
  ["Could really use one extra designer so urgent story posts don't fall on one person.", 'Acil hikaye paylaşımlarının tek kişiye kalmaması için bir tasarımcıya daha ihtiyacımız var.'],
  ['Onboarding & WhatsApp group management', 'Oryantasyon ve WhatsApp grup yönetimi'],
  ['Crisis management & bus logistics', 'Kriz yönetimi ve otobüs lojistiği'],
  ['Finalizing task assignments earlier during major trip weeks would lighten our load a lot.', 'Büyük gezi haftalarında görev dağılımı daha erken netleşirse yükümüz çok hafifler.'],
  ['Volunteer coordination & time management', 'Gönüllü koordinasyonu ve zaman yönetimi'],
  ['Love the causes, just juggling too many forms and partner emails alone right now.', 'Projeleri çok seviyorum ama şu an çok fazla formu ve paydaş e-postasını tek başıma yürütüyorum.'],
  ['Time management & task sharing', 'Zaman yönetimi ve görev paylaşımı'],
  ['Exceeding 7 hours a week right now — we need to split design and copywriting between two people.', 'Haftada 7 saati aşıyor, tasarım ve metin işlerini iki kişi arasında bölmemiz gerekiyor.'],
  ['Burnout prevention & team delegation', 'Tükenmişliği önleme ve ekip içi görev dağılımı'],
  ['Feeling overwhelmed during exam period — need a backup coordinator for December.', 'Sınav döneminde çok bunaldım — aralık ayı için yedek bir koordinatöre ihtiyacım var.'],

  // --------------------------------------------------------------------------
  // WPA (`digital_feedback_session1_en/tr.csv`)
  // --------------------------------------------------------------------------
  ['ESN Website', 'ESN Web Sitesi'],
  ['Tally Registration Form', 'Tally Kayıt Formu'],
  ['ESNcard Portal', 'ESNcard Portalı'],
  ['WhatsApp Community', 'WhatsApp Topluluğu'],
  ['No issues', 'Sorun yok'],
  ['Minor glitch', 'Küçük aksaklık'],
  ['Blocking bug', 'Engelleyici hata'],
  ['Mobile (iOS / Android)', 'Mobil (iOS / Android)'],
  ['Desktop / Laptop', 'Masaüstü / Dizüstü'],
  ['Add an Apple/Google Calendar invite button after submitting.', 'Formu gönderdikten sonra Apple/Google Takvim daveti ekleme butonu koyun.'],
  ['Make the English and Turkish language toggle more prominent on the homepage.', 'Türkçe ve İngilizce dil geçişi ana sayfada daha belirgin olabilir.'],
  ['Smooth sign-up — finished in less than a minute.', 'Kayıt çok akıcıydı — bir dakikadan kısa sürede tamamladım.'],
  ['Auto-fill student email for returning attendees.', 'Tekrar katılan öğrenciler için e-posta adresini otomatik doldurun.'],
  ['Pin a single weekly event summary every Monday morning.', 'Her pazartesi sabahı tek bir haftalık etkinlik özeti sabitleyin.'],
  ['Add a map view showing nearby ESNcard partner cafes.', 'Yakındaki ESNcard anlaşmalı kafeleri gösteren bir harita görünümü ekleyin.'],
  ['Navigating the site is very easy and the event calendar opens quickly.', 'Sitede gezinmek çok kolay, etkinlik takvimi hızlı açılıyor.'],
  ['Show remaining ticket spots live on the registration page.', 'Kayıt sayfasında kalan bilet kontenjanını canlı gösterin.'],
  ['Create separate announcement channels for trips vs weekly clubs.', 'Geziler ve haftalık kulüpler için ayrı duyuru kanalları oluşturun.'],
  ['Dark mode support for late-night reading.', 'Gece okumaları için koyu tema desteği ekleyin.'],
  ['The discount directory is very clear and worked without any issues.', 'İndirim listesi gayet net, sorunsuz kullandım.'],
  ['Send an instant confirmation email with the QR ticket.', 'Karekodlu bilet içeren anlık onay e-postası gönderin.'],
  ['Collect all active event registration links into a single pinned message.', 'Etkinlik kayıt linklerini tek bir sabit mesajda toplayabiliriz.'],
  ['Date picker scrolled past the button on small iPhone screens.', 'Tarih seçici küçük telefon ekranlarında gönder butonunun altına kaydı.'],
  ['Keep mobile form questions to one screen per step.', 'Mobil form sorularını her adımda tek ekrana sığacak şekilde tutun.'],
  ['The page shifts slightly on mobile while event posters are loading.', 'Mobilde etkinlik afişleri yüklenirken sayfa hafif kayıyor.'],
  ['Compress poster images so they load faster on mobile data.', 'Görselleri mobil veride daha hızlı yüklenmesi için sıkıştırabiliriz.'],
  ['Filter resets to All Cities whenever you click back from a partner page.', 'Bir anlaşmalı mekan sayfasından geri dönünce filtre Tüm Şehirler olarak sıfırlanıyor.'],
  ['Save last selected city filter in browser storage.', 'Son seçilen şehir filtresini tarayıcı hafızasında saklayın.'],
  ['Confirmation screen text appeared slightly cramped on smaller phone displays.', 'Onay ekranı metni küçük telefon ekranlarında biraz sıkışık göründü.'],
  ['Gallery page took around 8 seconds to load on campus Wi-Fi.', 'Galeri sayfasının kampüs kablosuz ağında açılması yaklaşık 8 saniye sürdü.'],
  ['Lazy-load past semester photo albums.', 'Geçmiş dönem fotoğraf albümlerini kaydırdıkça yükleyin.'],
  ["Discount code copy button didn't show a copied toast on Safari.", "İndirim kodu kopyalama butonu Safari'de kopyalandı bildirimi göstermedi."],
  ['Add a clear Copied badge when tapping discount codes.', 'İndirim koduna dokunulduğunda net bir Kopyalandı etiketi gösterin.'],
  ['Dropdown closed unexpectedly when typing accented characters.', 'Özel karakterler yazarken açılır menü beklenmedik şekilde kapandı.'],
  ['Submit button froze on iOS Safari after attaching the student ID photo.', "Öğrenci kimlik fotoğrafını ekledikten sonra iOS Safari'de gönder butonu dondu."],
  ['Add a visible upload progress bar and smaller file limit warning.', 'Görünür bir yükleme çubuğu ve dosya boyutu sınırı uyarısı ekleyin.'],
  ['Login looped back to the home page twice before accepting my card number.', 'Giriş ekranı kart numaramı kabul etmeden önce iki kez ana sayfaya yönlendirdi.'],
  ['Add Google Sign-In or one-tap magic link login.', 'Google ile Giriş veya tek tıkla giriş bağlantısı ekleyin.'],
  ['The registration page stayed on a blank white screen on mobile, so I had to switch to desktop.', 'Kayıt sayfası mobilde açılırken beyaz ekranda kaldı, masaüstünden girmek zorunda kaldım.'],
  ['Build a lighter registration page for mobile browsers.', 'Mobil tarayıcılarda daha hafif bir kayıt sayfası yapılabilir.'],

  // --------------------------------------------------------------------------
  // Buddy System & Legacy `dummy_data.csv` Values
  // --------------------------------------------------------------------------
  ['erasmus', 'Erasmus'],
  ['local', 'Yerel'],
  ['both', 'Her İkisi'],
  ['social', 'Sosyal'],
  ['language', 'Dil Pratiği'],
  ['culture', 'Kültür'],
  ['mix', 'Karışık'],
  ['logistics', 'Lojistik'],
  ['support', 'Destek'],
  ['mentoring', 'Mentorluk'],
  ['More bilingual prompt cards on each table', 'Her masada daha fazla iki dilli sohbet kartı olsun'],
  ['Slightly quieter background music would help', 'Arka plan müziğinin biraz daha kısık olması iyi olur'],
  ['Rotate table partners every 20 minutes', 'Her 20 dakikada bir masa eşleşmelerini değiştirin'],
  ['Add a beginner Turkish corner next week', 'Haftaya başlangıç seviyesi Türkçe masası ekleyin'],
  ['Loved the photo storytelling round', 'Fotoğraflarla hikaye anlatma turunu çok sevdim'],
  ['Keep the 15-minute tea break in the middle', 'Ortadaki 15 dakikalık çay molasını koruyun'],
  ['Share the topic list on Instagram earlier', "Konu listesini Instagram'da daha erken paylaşın"],
  ['Venue felt a bit crowded near the entrance', 'Giriş kısmında mekan biraz kalabalık hissettirdi'],
  ['More speed-friending rounds before trivia', 'Bilgi yarışmasından önce daha fazla hızlı tanışma turu olsun'],
  ['Best atmosphere of the semester so far', 'Şu ana kadar dönemin en güzel atmosferiydi'],
  ['Include a short closing group photo', 'Kapanışta kısa bir grup fotoğrafı ekleyin'],
  ['Buddy helped set up transit card on day one', 'Buddy ilk günden ulaşım kartımı çıkarmama yardımcı oldu'],
  ['Share a checklist for residence permit steps', 'İkamet izni adımları için bir kontrol listesi paylaşın'],
  ['Faster matching before flight arrival would help', 'Uçuş öncesi daha hızlı eşleştirme yapılması çok iyi olur'],
  ['Needed clearer guidance on dorm registration', 'Yurt kaydı konusunda daha net yönlendirmeye ihtiyacım vardı'],
  ['Great chance to meet other buddy pairs', 'Diğer buddy eşleşmeleriyle tanışmak için harika bir fırsattı'],
  ['Host another casual meetup before finals', 'Finallerden önce samimi bir buluşma daha düzenleyin'],
  ['Campus library tour was surprisingly useful', 'Kampüs kütüphanesi turu şaşırtıcı derecede faydalıydı'],
  ['Still staying in touch with my buddy next term', 'Gelecek dönem de buddy ile iletişimde kalmaya devam edeceğiz'],
  ['Would recommend the buddy program to newcomers', 'Yeni gelenlere buddy programını kesinlikle tavsiye ederim'],
  ['Offer a short volunteer orientation at the start', 'Başlangıçta gönüllüler için kısa bir oryantasyon sunun'],
];

// Precompiled O(1) bidirectional lookup tables
const LABEL_MAP = buildBidirectionalMap(COLUMN_LABEL_PAIRS);
const VALUE_MAP = buildBidirectionalMap(CELL_VALUE_PAIRS);

/**
 * Translates a column definition's display label into `targetLang` (`'en' | 'tr'`).
 * Checks `col.labels?.[targetLang]` first, then the bidirectional header map
 * (with cell-value map & optional pluggable translator fallbacks), returning
 * the original `col.label` untouched when unknown.
 */
export function translateColumnLabel(col, targetLang = 'en') {
  const langKey = targetLang === 'tr' ? 'tr' : 'en';

  if (col && typeof col === 'object') {
    const explicit = col.labels?.[langKey];
    if (typeof explicit === 'string' && explicit.trim()) {
      return explicit.trim();
    }
  }

  const rawLabel =
    typeof col === 'string' ? col : String(col?.label ?? '').trim();
  if (!rawLabel) {
    return '';
  }

  for (const normKey of getNormalizedKeys(rawLabel)) {
    const match = LABEL_MAP.get(normKey) ?? VALUE_MAP.get(normKey);
    if (match) {
      return match[langKey];
    }
  }

  if (fallbackTranslator) {
    const custom = fallbackTranslator(rawLabel, langKey, 'label');
    if (typeof custom === 'string' && custom.trim()) {
      return custom.trim();
    }
  }

  return rawLabel;
}

/**
 * Translates a raw CSV `extra_data` cell value into `targetLang` (`'en' | 'tr'`).
 * Preserves `null`, `undefined`, empty strings, booleans, and numbers untouched,
 * and falls back gracefully to the original string if no mapping exists.
 */
export function translateCellValue(value, targetLang = 'en') {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }

  const strValue = String(value);
  const trimmed = strValue.trim();
  if (!trimmed) {
    return strValue;
  }

  // Leave pure numeric strings untouched
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return strValue;
  }

  const langKey = targetLang === 'tr' ? 'tr' : 'en';

  for (const normKey of getNormalizedKeys(trimmed)) {
    const match = VALUE_MAP.get(normKey);
    if (match) {
      return match[langKey];
    }
  }

  if (fallbackTranslator) {
    const custom = fallbackTranslator(trimmed, langKey, 'cell');
    if (typeof custom === 'string' && custom.trim()) {
      return custom.trim();
    }
  }

  return trimmed;
}
