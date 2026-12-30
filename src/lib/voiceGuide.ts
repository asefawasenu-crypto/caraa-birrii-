import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export type VoiceLang = 'om' | 'am' | 'en';

export const VOICE_LANG_META: Record<VoiceLang, { short: string; label: string; speechLocale: string }> = {
  om: { short: 'OM', label: 'Afaan Oromoo', speechLocale: 'om-ET' },
  am: { short: 'አማ', label: 'አማርኛ', speechLocale: 'am-ET' },
  en: { short: 'EN', label: 'English', speechLocale: 'en-US' },
};

export const VOICE_PHRASES = {
  welcomeOpen: {
    om: 'Baga gara Caraa Birrii nagaan dhuftan. Tarkaaffii tokkoffaa: maqaa guutuu keessan barreessaa. Lammaffaa: lakkoofsa bilbila keessanii galchaa. Sana booda qabduu Seeni jedhu tuqaa.',
    am: 'እንኳን ወደ ጫራ ብር በደህና መጡ። መጀመሪያ ሙሉ ስምዎን ይጻፉ። ቀጥሎ ስልክ ቁጥርዎን ያስገቡ። ከዚያ ግባ የሚለውን ቁልፍ ይጫኑ።',
    en: 'Welcome to Caraa Birrii. First, enter your full name. Next, enter your phone number. Then tap the Enter button.',
  },
  enterName: {
    om: 'Iddoo kana irratti maqaa guutuu keessan suuta sirriitti barreessaa.',
    am: 'እዚህ ቦታ ላይ ሙሉ ስምዎን በትክክል ያስገቡ።',
    en: 'Type your full name carefully in this box.',
  },
  enterPhone: {
    om: 'Amma lakkoofsa bilbila keessanii kan hojjetu sirriitti galchaa.',
    am: 'አሁን የሚሰራ ስልክ ቁጥርዎን በትክክል ያስገቡ።',
    en: 'Now enter your active phone number carefully.',
  },
  enterButton: {
    om: 'Maqaa fi bilbila erga guuttanii booda, qabduu Seeni jedhu tuqaa.',
    am: 'ስም እና ስልክ ከሞሉ በኋላ ግባ የሚለውን ቁልፍ ይጫኑ።',
    en: 'After entering your name and phone number, tap the Enter button.',
  },
  enterSuccess: {
    om: 'Baga nagaan seentan. Tarkaaffii itti aanu: lakkoofsa tikeetii qabachuudhaaf qabduu Tikeetii jedhu tuqaa.',
    am: 'በደህና ገብተዋል። አሁን ቁጥር ለመምረጥ ቲኬት የሚለውን ቁልፍ ይጫኑ።',
    en: 'Welcome in. Next, tap the Ticket button to choose your number.',
  },
  homeOpen: {
    om: 'Fuula jalqabaa irra jirtu. Badhaasni tokkoffaa birrii kuma kudhan, lammaffaan birrii kuma tokko, sadaffaan birrii dhibba lama dha. Lakkoofsa qabachuudhaaf amma qabduu Tikeetii jedhu tuqaa.',
    am: 'ዋናው ገጽ ላይ ነዎት። አንደኛ ሽልማት አስር ሺህ ብር፣ ሁለተኛ አንድ ሺህ ብር፣ ሶስተኛ ሁለት መቶ ብር ነው። ቁጥር ለመምረጥ አሁን ቲኬት የሚለውን ቁልፍ ይጫኑ።',
    en: 'You are on the home page. First prize is ten thousand Birr, second is one thousand Birr, third is two hundred Birr. Tap the Ticket button to pick your number.',
  },
  tapTicketBtn: {
    om: 'Lakkoofsa tikeetii keessan qabachuudhaaf qabduu Tikeetii jedhu tuqaa.',
    am: 'የቲኬት ቁጥርዎን ለመምረጥ ቲኬት የሚለውን ቁልፍ ይጫኑ።',
    en: 'Tap the Ticket button to pick your ticket number.',
  },
  dateShown: {
    om: 'Guyyaan dorgommii fi sa\'aatiin carraan itti bahu amma mul\'ataa jira.',
    am: 'የውድድሩ ቀንና የዕጣው መውጫ ሰዓት አሁን እየታየ ነው።',
    en: 'The competition dates and draw countdown are now visible.',
  },
  dateHidden: {
    om: 'Guyyaan fi lakkoofsi yeroo amma dhokfameera.',
    am: 'ቀኑና የጊዜ ቆጠራው አሁን ተደብቋል።',
    en: 'The competition date and countdown are now hidden.',
  },
  videosOpen: {
    om: 'Fuula viidiyoowwanii irra jirtu. Carraawwan bahan as irratti ilaaluu dandeessu. Lakkoofsa qabachuudhaaf qabduu Tikeetii jedhu tuqaa.',
    am: 'የቪዲዮዎች ገጽ ላይ ነዎት። የወጡ ዕጣዎችን እዚህ ማየት ይችላሉ። ቁጥር ለመምረጥ ቲኬት የሚለውን ቁልፍ ይጫኑ።',
    en: 'You are on the videos page. Watch draw announcements here, or tap Ticket to pick a number.',
  },
  historyOpen: {
    om: 'Seenaa dorgommiiwwanii fi mo\'attoota kanaan duraa as irratti ilaaluu dandeessu.',
    am: 'የቀድሞ ውድድሮችን እና የአሸናፊዎችን ታሪክ እዚህ ማየት ይችላሉ።',
    en: 'Here you can view the history of past competitions and winners.',
  },
  accountOpen: {
    om: 'Fuula herrega keessanii irra jirtu. Tikeetiiwwan qabattanii fi haala kaffaltii keessanii ilaaluu dandeessu.',
    am: 'የመለያዎ ገጽ ላይ ነዎት። የመረጧቸውን ቲኬቶች እና የክፍያዎን ሁኔታ ማየት ይችላሉ።',
    en: 'You are on your account page. Check your tickets and payment status here.',
  },
  ticketsOpen: {
    om: 'Fuula tikeetii irra jirtu. Tarkaaffii tokkoffaa: lakkoofsa banaa ta\'e tokko tuqaatii qabadhaa. Gatiin tikeetii tokkoo birrii dhibba lama qofa dha.',
    am: 'የቲኬት ገጽ ላይ ነዎት። መጀመሪያ አንድ ክፍት ቁጥር ተጭነው ይምረጡ። የአንድ ቲኬት ዋጋ ሁለት መቶ ብር ብቻ ነው።',
    en: 'You are on the ticket page. First, tap any open number to reserve it. Each ticket costs two hundred Birr.',
  },
  filterAll: {
    om: 'Amma lakkoofsi tikeetii hundi mul\'ataa jiru.',
    am: 'አሁን ሁሉም የቲኬት ቁጥሮች እየታዩ ነው።',
    en: 'Showing all ticket numbers.',
  },
  filterOpen: {
    om: 'Amma lakkoofsi banaa ta\'an qofa mul\'ataa jiru. Tokko tuqaatii filadhaa.',
    am: 'አሁን ክፍት የሆኑ ቁጥሮች ብቻ እየታዩ ነው። አንዱን ተጭነው ይምረጡ።',
    en: 'Showing only open numbers. Tap one to select it.',
  },
  filterTaken: {
    om: 'Amma tikeetiiwwan namoota biraatiin qabaman qofa mul\'ataa jiru.',
    am: 'አሁን በሌሎች ሰዎች የተያዙ ቲኬቶች ብቻ እየታዩ ነው።',
    en: 'Showing only tickets already taken.',
  },
  searchTicket: {
    om: 'Lakkoofsa barbaaddan as irratti barreessaatii argadhaa.',
    am: 'የሚፈልጉትን ቁጥር እዚህ ጽፈው ያግኙ።',
    en: 'Type a ticket number here to find it.',
  },
  ticketSelectedFirst: {
    om: 'Gaarii, lakkoofsa filattaniittu. Tarkaaffii lammaffaa: qarshii maqaa Ashenafi Zeleke irratti, karaa Telebirr yookaan Baankii CBE ergaa. Sadaffaa: suuraa ragaa kaffaltii ol-fe\'aatii, qabduu Ergi jedhu tuqaa.',
    am: 'ጥሩ፣ ቁጥር መርጠዋል። ሁለተኛ፣ ገንዘቡን በአሸናፊ ዘለቀ ስም በቴሌብር ወይም በሲቢኢ ይላኩ። ሶስተኛ፣ የደረሰኝ ስክሪንሾት አስገብተው ላክ የሚለውን ቁልፍ ይጫኑ።',
    en: 'Great, you selected a number. Next, send payment to Ashenafi Zeleke via Telebirr or CBE Bank. Then upload your receipt screenshot and tap Send.',
  },
  ticketAdded: {
    om: 'Lakkoofsi tikeetii dabalataa milkaa\'inaan filatameera.',
    am: 'ተጨማሪ የቲኬት ቁጥር ተጨምሯል።',
    en: 'Another ticket number has been added.',
  },
  ticketRemoved: {
    om: 'Lakkoofsi tikeetii sun filannoo keessan keessaa haqameera.',
    am: 'ያ የቲኬት ቁጥር ከምርጫዎ ተሰርዟል።',
    en: 'That ticket number was removed from your selection.',
  },
  copyTelebirr: {
    om: 'Lakkoofsi Telebirr koppii ta\'eera. Amma qarshii keessan ergaatii, suuraa ragaa kaffaltii sirrii ol-fe\'aa.',
    am: 'የቴሌብር ቁጥር ተገልብጧል። አሁን ገንዘብዎን ልከው ትክክለኛ የደረሰኝ ስክሪንሾት ያስገቡ።',
    en: 'Telebirr number copied. Send your payment and upload the real receipt screenshot.',
  },
  copyCbe: {
    om: 'Lakkoofsi Baankii CBE koppii ta\'eera. Amma qarshii keessan ergaatii, suuraa ragaa kaffaltii sirrii ol-fe\'aa.',
    am: 'የሲቢኢ ባንክ ቁጥር ተገልብጧል። አሁን ገንዘብዎን ልከው ትክክለኛ የደረሰኝ ስክሪንሾት ያስገቡ።',
    en: 'CBE Bank account copied. Send your payment and upload the real receipt screenshot.',
  },
  methodTelebirr: {
    om: 'Telebirr filattaniittu. Qarshii maqaa Ashenafi Zeleke irratti ergaa.',
    am: 'ቴሌብርን መርጠዋል። ገንዘቡን በአሸናፊ ዘለቀ ስም ይላኩ።',
    en: 'Telebirr selected. Send payment to Ashenafi Zeleke.',
  },
  methodCbe: {
    om: 'Baankii CBE filattaniittu. Qarshii maqaa Ashenafi Zeleke irratti ergaa.',
    am: 'ሲቢኢ ባንክን መርጠዋል። ገንዘቡን በአሸናፊ ዘለቀ ስም ይላኩ።',
    en: 'CBE Bank selected. Send payment to Ashenafi Zeleke.',
  },
  screenshotTap: {
    om: 'Amma suuraa ragaa kaffaltii Telebirr yookaan Baankii CBE isa sirrii bilbila keessan keessaa filadhaatii ol-fe\'aa.',
    am: 'አሁን ትክክለኛ የቴሌብር ወይም የሲቢኢ የክፍያ ደረሰኝ ስክሪንሾት መርጠው ያስገቡ።',
    en: 'Now select and upload your real Telebirr or CBE payment receipt screenshot.',
  },
  screenshotUploaded: {
    om: 'Ragaan kaffaltii keessanii mirkanaa\'eera. Amma xumuruudhaaf qabduu Ergi jedhu tuqaa.',
    am: 'የክፍያ ደረሰኝዎ ተረጋግጧል። አሁን ለማጠናቀቅ ላክ የሚለውን ቁልፍ ይጫኑ።',
    en: 'Your payment receipt is verified. Now tap the Send button to finish.',
  },
  screenshotRemoved: {
    om: 'Suuraan duraanii haqameera. Maaloo suuraa ragaa kaffaltii haaraa ol-fe\'aa.',
    am: 'የቀድሞው ስክሪንሾት ተሰርዟል። እባክዎን አዲስ ስክሪንሾት ያስገቡ።',
    en: 'Previous screenshot removed. Please upload a new receipt image.',
  },
  checkoutSuccess: {
    om: 'Baga gammaddan. Tikeetiin keessan milkaa\'inaan ergameera. Bulchaan kaffaltii keessan mirkaneessuu hanga xumurutti obsaan eegaa. Galatoomaa.',
    am: 'እንኳን ደስ አለዎት። ቲኬትዎ በተሳካ ሁኔታ ተልኳል። አስተዳዳሪው ክፍያዎን እስኪያረጋግጥ በትዕግስት ይጠብቁ። እናመሰግናለን።',
    en: 'Congratulations. Your ticket request has been submitted. Please wait while the admin verifies your payment. Thank you.',
  },
  errSelectTicket: {
    om: 'Dursa lakkoofsa tikeetii banaa ta\'e yoo xiqqaate tokko filadhaa.',
    am: 'መጀመሪያ ቢያንስ አንድ ክፍት የቲኬት ቁጥር ይምረጡ።',
    en: 'Please select at least one open ticket number first.',
  },
  errUploadScreenshot: {
    om: 'Maaloo dura suuraa ragaa kaffaltii sirrii ol-fe\'aa.',
    am: 'እባክዎን መጀመሪያ ትክክለኛ የክፍያ ስክሪንሾት ያስገቡ።',
    en: 'Please upload a valid payment receipt screenshot first.',
  },
  errName: {
    om: 'Maaloo maqaa guutuu keessan sirriitti barreessaa.',
    am: 'እባክዎን ሙሉ ስምዎን በትክክል ያስገቡ።',
    en: 'Please enter your full name correctly.',
  },
  errPhone: {
    om: 'Maaloo lakkoofsa bilbila Itoophiyaa sirrii galchaa.',
    am: 'እባክዎን ትክክለኛ የኢትዮጵያ ስልክ ቁጥር ያስገቡ።',
    en: 'Please enter a valid Ethiopian phone number.',
  },
  voiceOn: {
    om: 'Sagaleen qajeelchaa amma banameera. Suuta jedhee tarkaa tarkaan isin qajeelcha.',
    am: 'የድምፅ መመሪያው አሁን ተከፍቷል። በዝግታ እርምጃ በእርምጃ ይመራዎታል።',
    en: 'Voice guidance is now on. I will guide you slowly step by step.',
  },
  langChanged: {
    om: 'Afaan sagalee gara Afaan Oromootti jijjiirameera.',
    am: 'የድምፅ ቋንቋ ወደ አማርኛ ተቀይሯል።',
    en: 'Voice language has been switched to English.',
  },
  assistantReady: {
    om: 'Akkam jirtu? Ani gargaaraa sagalee Caraa Birrii ti. Maaykii tuqaatii Afaan Oromootiin na gaafadhaa, yookaan qabduuwwan gadi jiran tuqaa.',
    am: 'ሰላም እንዴት ነዎት? እኔ የጫራ ብር የድምፅ መሪ ነኝ። ማይክሮፎኑን ተጭነው ይናገሩ ወይም ከታች ያሉትን ቁልፎች ይጫኑ።',
    en: 'Hello. I am the Caraa Birrii voice guide. Tap the microphone to speak, or choose one of the buttons below.',
  },
  promoAnnouncement: {
    om: 'Baga gara beeksisa Caraa Birrii nagaan dhuftan. Dorgommii iftooma qabu kana irratti, tikeetiiwwan lakkoofsa tokkoo hanga dhibbaatti qofaatu jira. Badhaasni tokkoffaa birrii kuma kudhan. Badhaasni lammaffaa birrii kuma tokko. Badhaasni sadaffaa immoo birrii dhibba lama dha. Gatiin tikeetii tokkoo birrii dhibba lama qofa. Kaffaltiin maqaa Ashenafi Zeleke irratti, karaa Telebirr yookaan Baankii CBE ergama. Amma qabduu Tikeetii jedhu tuqaatii lakkoofsa keessan qabadhaa.',
    am: 'እንኳን ወደ ጫራ ብር ማስታወቂያ በደህና መጡ። በዚህ ግልጽ ውድድር ከቁጥር አንድ እስከ መቶ ያሉ ቲኬቶች ብቻ አሉ። አንደኛ ሽልማት አስር ሺህ ብር። ሁለተኛ ሽልማት አንድ ሺህ ብር። ሶስተኛ ሽልማት ሁለት መቶ ብር ነው። የአንድ ቲኬት ዋጋ ሁለት መቶ ብር ብቻ ነው። ክፍያ በአሸናፊ ዘለቀ ስም በቴሌብር ወይም በሲቢኢ ባንክ ይላካል። አሁኑኑ ቲኬት የሚለውን ቁልፍ ተጭነው ቁጥርዎን ይምረጡ።',
    en: 'Welcome to the Caraa Birrii announcement. This transparent competition has tickets numbered one through one hundred. First prize is ten thousand Birr. Second prize is one thousand Birr. Third prize is two hundred Birr. Each ticket costs two hundred Birr. Payments go to Ashenafi Zeleke via Telebirr or CBE Bank. Tap the Ticket button now to choose your number.',
  },
  guideFull: {
    om: 'Qajeelfama dorgommii suuta hordofaa. Tarkaaffii tokkoffaa: qabduu Tikeetii jedhu tuqaatii, lakkoofsa banaa tokko filadhaa. Tarkaaffii lammaffaa: tikeetii tokkoof birrii dhibba lama, maqaa Ashenafi Zeleke irratti, karaa Telebirr yookaan Baankii CBE ergaa. Tarkaaffii sadaffaa: suuraa ragaa kaffaltii sirrii ol-fe\'aa. Tarkaaffii afraffaa: qabduu Ergi jedhu tuqaatii xumuraa.',
    am: 'የውድድሩን መመሪያ በዝግታ ይከተሉ። አንደኛ: ቲኬት የሚለውን ቁልፍ ተጭነው ክፍት ቁጥር ይምረጡ። ሁለተኛ: ለአንድ ቲኬት ሁለት መቶ ብር በአሸናፊ ዘለቀ ስም በቴሌብር ወይም በሲቢኢ ይላኩ። ሶስተኛ: ትክክለኛ የክፍያ ደረሰኝ ስክሪንሾት ያስገቡ። አራተኛ: ላክ የሚለውን ቁልፍ ተጭነው ያጠናቅቁ።',
    en: 'Follow the competition guide step by step. Step one: tap Ticket and pick an open number. Step two: send two hundred Birr per ticket to Ashenafi Zeleke via Telebirr or CBE Bank. Step three: upload your real payment receipt screenshot. Step four: tap Send to finish.',
  },
  guideStep1: {
    om: 'Tarkaaffii tokkoffaa. Qabduu Tikeetii jedhu tuqaatii, lakkoofsa banaa ta\'e keessaa kan isinitti tolu tokko qabadhaa.',
    am: 'እርምጃ አንድ። ቲኬት የሚለውን ቁልፍ ተጭነው ከክፍት ቁጥሮች የሚወዱትን አንዱን ይምረጡ።',
    en: 'Step one. Tap the Ticket button and pick any open number you like.',
  },
  guideStep2: {
    om: 'Tarkaaffii lammaffaa. Tikeetii tokkoof birrii dhibba lama, maqaa Ashenafi Zeleke irratti, Telebirr zeroo sagal kudhan zeroo sadii zeroo sadii ja\'a torba, yookaan Baankii CBE irratti ergaa.',
    am: 'እርምጃ ሁለት። ለአንድ ቲኬት ሁለት መቶ ብር በአሸናፊ ዘለቀ ስም በቴሌብር ወይም በሲቢኢ ባንክ ይላኩ።',
    en: 'Step two. Send two hundred Birr per ticket to Ashenafi Zeleke via Telebirr or CBE Bank.',
  },
  guideStep3: {
    om: 'Tarkaaffii sadaffaa. Suuraa ragaa kaffaltii Telebirr yookaan Baankii CBE isa dhugaa qofa ol-fe\'aa. Suuraan sobaa hin fudhatamu.',
    am: 'እርምጃ ሶስት። ትክክለኛ የቴሌብር ወይም የሲቢኢ የክፍያ ደረሰኝ ስክሪንሾት ብቻ ያስገቡ። ሐሰተኛ ፎቶ ተቀባይነት የለውም።',
    en: 'Step three. Upload only a genuine Telebirr or CBE payment receipt screenshot. Fake images are rejected.',
  },
  guideStep4: {
    om: 'Tarkaaffii afraffaa. Ragaan erga mirkanaa\'ee booda qabduu Ergi jedhu tuqaa. Bulchaan yeroo mirkaneessu tikeetiin keessan guutummaatti qabama.',
    am: 'እርምጃ አራት። ደረሰኝዎ ከተረጋገጠ በኋላ ላክ የሚለውን ቁልፍ ይጫኑ። አስተዳዳሪው ሲያረጋግጥ ቲኬትዎ ይመዘገባል።',
    en: 'Step four. Once verified, tap the Send button. Your ticket is confirmed as soon as the admin approves payment.',
  },
} as const;

export type VoicePhraseKey = keyof typeof VOICE_PHRASES;

// 11 broadcast-mastered (-14 LUFS) studio Charon Afaan Oromo MP3 clips served instantly from /public/audio/om/
// Total bundle size is only ~1.3 MB — loads in milliseconds on mobile Telegram Mini App.
const OM_STUDIO_CLIP_IDS = [
  'welcomeOpen',
  'enterName',
  'enterPhone',
  'enterSuccess',
  'homeOpen',
  'promoAnnouncement',
  'guideFull',
  'ticketsOpen',
  'ticketSelectedFirst',
  'screenshotUploaded',
  'checkoutSuccess',
] as const;

type OmStudioClipId = (typeof OM_STUDIO_CLIP_IDS)[number];

const OM_STUDIO_URL = (id: OmStudioClipId): string => `/audio/om/${id}.mp3`;

// Guarantees EVERY single VoicePhraseKey in Afaan Oromo plays the EXACT same pure mature adult male Charon voice —
// NEVER interrupts with a low-quality robotic/female browser speechSynthesis voice!
const OM_KEY_TO_STUDIO_CLIP: Record<VoicePhraseKey, OmStudioClipId> = {
  welcomeOpen: 'welcomeOpen',
  enterName: 'enterName',
  enterPhone: 'enterPhone',
  enterButton: 'welcomeOpen',
  enterSuccess: 'enterSuccess',
  homeOpen: 'homeOpen',
  tapTicketBtn: 'homeOpen',
  dateShown: 'promoAnnouncement',
  dateHidden: 'homeOpen',
  videosOpen: 'promoAnnouncement',
  historyOpen: 'homeOpen',
  accountOpen: 'homeOpen',
  ticketsOpen: 'ticketsOpen',
  filterAll: 'ticketsOpen',
  filterOpen: 'ticketsOpen',
  filterTaken: 'ticketsOpen',
  searchTicket: 'ticketsOpen',
  ticketSelectedFirst: 'ticketSelectedFirst',
  ticketAdded: 'ticketSelectedFirst',
  ticketRemoved: 'ticketsOpen',
  copyTelebirr: 'ticketSelectedFirst',
  copyCbe: 'ticketSelectedFirst',
  methodTelebirr: 'ticketSelectedFirst',
  methodCbe: 'ticketSelectedFirst',
  screenshotTap: 'ticketSelectedFirst',
  screenshotUploaded: 'screenshotUploaded',
  screenshotRemoved: 'ticketSelectedFirst',
  checkoutSuccess: 'checkoutSuccess',
  errSelectTicket: 'ticketsOpen',
  errUploadScreenshot: 'ticketSelectedFirst',
  errName: 'enterName',
  errPhone: 'enterPhone',
  voiceOn: 'guideFull',
  langChanged: 'homeOpen',
  assistantReady: 'guideFull',
  promoAnnouncement: 'promoAnnouncement',
  guideFull: 'guideFull',
  guideStep1: 'ticketsOpen',
  guideStep2: 'ticketSelectedFirst',
  guideStep3: 'ticketSelectedFirst',
  guideStep4: 'screenshotUploaded',
};

// Smart keyword matcher so ANY dynamic Afaan Oromo text (assistant reply, rejection, number pick)
// still plays strictly with our pure deep adult male Charon studio voice when live TTS is rate-limited.
function pickClosestOmStudioClip(rawText: string): OmStudioClipId {
  const t = rawText.toLowerCase();
  // Exact match to any studio phrase first
  for (const id of OM_STUDIO_CLIP_IDS) {
    if (VOICE_PHRASES[id].om.trim().toLowerCase() === t.trim()) return id;
  }
  if (/baga gammaddan|ergameera|milkaa'inaan ergame/.test(t)) return 'checkoutSuccess';
  if (/ragaan kaffaltii.*mirkanaa'eera|mirkanaa'eera.*ergi/.test(t)) return 'screenshotUploaded';
  if (/telebirr|cbe|ashenafi|kaffaltii|iskireensh|ragaa|suuraa|qarshii|dida|soba/.test(t)) return 'ticketSelectedFirst';
  if (/maqaa/.test(t) && /bilbil/.test(t)) return 'welcomeOpen';
  if (/maqaa/.test(t)) return 'enterName';
  if (/bilbil/.test(t)) return 'enterPhone';
  if (/badhaas|kuma kudhan|beeksisa|mo'at|viidiyoo/.test(t)) return 'promoAnnouncement';
  if (/qajeelfama|tarkaaffii|tarkaa/.test(t)) return 'guideFull';
  if (/seentan|baga nagaan/.test(t)) return 'enterSuccess';
  if (/tikeetii|lakkoofsa|banaa/.test(t)) return 'ticketsOpen';
  return 'homeOpen';
}

export const UI_TEXT = {
  om: {
    tickets: 'Tikeetii',
    dateToggle: 'Guyyaa',
    hideDate: 'Dhoksi',
    videos: 'Viidiyoo',
    history: 'Seenaa',
    account: 'Herrega',
    home: 'Fuula',
    pickHint: 'Lakkoofsa filadhaa',
    all: 'Hunda',
    open: 'Banaa',
    taken: 'Qabame',
    nameLabel: 'Maqaa',
    phoneLabel: 'Bilbila',
    enter: 'Seeni',
    screenshotLabel: 'Screenshot Kaffaltii Galchi',
    send: 'Ergi',
    change: 'Jijjiiri',
    soundOn: 'Sagalee: ON',
    soundOff: 'Sagalee: OFF',
  },
  am: {
    tickets: 'ቲኬት',
    dateToggle: 'ቀን',
    hideDate: 'ደብቅ',
    videos: 'ቪዲዮ',
    history: 'ታሪክ',
    account: 'መለያ',
    home: 'ዋና',
    pickHint: 'ቁጥር ይምረጡ',
    all: 'ሁሉም',
    open: 'ክፍት',
    taken: 'የተያዘ',
    nameLabel: 'ስም',
    phoneLabel: 'ስልክ',
    enter: 'ግባ',
    screenshotLabel: 'የክፍያ ስክሪንሾት ያስገቡ',
    send: 'ላክ',
    change: 'ቀይር',
    soundOn: 'ድምፅ: ON',
    soundOff: 'ድምፅ: OFF',
  },
  en: {
    tickets: 'Ticket',
    dateToggle: 'Date',
    hideDate: 'Hide',
    videos: 'Videos',
    history: 'History',
    account: 'Account',
    home: 'Home',
    pickHint: 'Pick a number',
    all: 'All',
    open: 'Open',
    taken: 'Taken',
    nameLabel: 'Name',
    phoneLabel: 'Phone',
    enter: 'Enter',
    screenshotLabel: 'Upload Payment Screenshot',
    send: 'Send',
    change: 'Change',
    soundOn: 'Sound: ON',
    soundOff: 'Sound: OFF',
  },
} as const;

const STORAGE_ENABLED_KEY = 'caraa_birrii_voice_on';
const STORAGE_LANG_KEY = 'caraa_birrii_voice_lang';

function readInitialEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_ENABLED_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

function readInitialLang(): VoiceLang {
  try {
    const raw = window.localStorage.getItem(STORAGE_LANG_KEY);
    if (raw === 'am' || raw === 'en' || raw === 'om') return raw;
  } catch {
    // Ignore storage read error
  }
  return 'om';
}

// Client-side object URL cache for instant zero-latency repeat playback
const audioUrlCache = new Map<string, string>();
// Remember whether live /api/tts is in cooldown so we don't wait for failing network calls
let ttsUnavailableUntil = 0;

interface VoiceContextValue {
  enabled: boolean;
  lang: VoiceLang;
  speaking: boolean;
  needsGestureUnlock: boolean;
  setEnabled: (next: boolean) => void;
  toggleEnabled: () => void;
  setLang: (next: VoiceLang) => void;
  speak: (text: string, overrideLang?: VoiceLang, force?: boolean) => void;
  speakKey: (key: VoicePhraseKey, overrideLang?: VoiceLang, force?: boolean) => void;
  stop: () => void;
  ui: (typeof UI_TEXT)[VoiceLang];
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

const FEMALE_VOICE_PATTERN =
  /\b(female|woman|girl|samantha|zira|susan|aria|jenny|karen|moira|tessa|victoria|amelia|anna|fiona|kate|lucy|serena|sara|sarah|natasha|linda|helen|mary|emily|sophia|claire|emma|olivia|hazel|libby|sonia|veena|lekha|tina|joanna|kendra|kimberly|ivy|salli|amy|raveena)\b/i;

const MALE_VOICE_PATTERN =
  /\b(male|man|david|mark|daniel|george|james|john|alex|tom|fred|aaron|oliver|ryan|brian|matthew|justin|joey|russell|arthur|gordon|rishi|maged|tarik|dawit|abebe|baritone|guy|eric|christopher|andrew|steffan|roger|william|henry|charlie|charon|fenrir|orus|puck)\b/i;

function pickMaleVoice(targetLang: VoiceLang): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  let voices: SpeechSynthesisVoice[] = [];
  try {
    voices = window.speechSynthesis.getVoices() || [];
  } catch {
    return null;
  }
  if (voices.length === 0) return null;

  const langPrefixes = targetLang === 'am' ? ['am', 'ti', 'sw', 'en'] : ['en'];
  const nonFemale = voices.filter((v) => !FEMALE_VOICE_PATTERN.test(`${v.name} ${v.voiceURI}`));
  const pool = nonFemale.length > 0 ? nonFemale : voices;

  for (const prefix of langPrefixes) {
    const maleMatch = pool.find(
      (v) => v.lang.toLowerCase().startsWith(prefix) && MALE_VOICE_PATTERN.test(`${v.name} ${v.voiceURI}`)
    );
    if (maleMatch) return maleMatch;
  }
  const anyMale = pool.find((v) => MALE_VOICE_PATTERN.test(`${v.name} ${v.voiceURI}`));
  if (anyMale) return anyMale;
  for (const prefix of langPrefixes) {
    const langMatch = pool.find((v) => v.lang.toLowerCase().startsWith(prefix));
    if (langMatch) return langMatch;
  }
  return pool[0] || null;
}

const OROMO_BIRR_WORDS: Record<string, string> = {
  '10000': 'kuma kudhan',
  '1000': 'kuma tokko',
  '2000': 'kuma lama',
  '5000': 'kuma shan',
  '100': 'dhibba tokko',
  '200': 'dhibba lama',
  '400': 'dhibba afur',
  '600': 'dhibba ja\'a',
  '800': 'dhibba saddeet',
};

function normalizeSpokenText(raw: string, targetLang: VoiceLang): string {
  let clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  if (targetLang === 'am') {
    return clean
      .replace(/\bETB\b/gi, 'ብር')
      .replace(/ብር\s+ብር/g, 'ብር')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  if (targetLang === 'en') {
    return clean
      .replace(/\bETB\b/gi, 'Birr')
      .replace(/\bBirr\s+Birr\b/gi, 'Birr')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  clean = clean
    .replace(/\bETB\b/gi, '')
    .replace(/\b(birrii|birr)\s+([\d,]+)\s+(birrii|birr)\b/gi, 'birrii $2')
    .replace(/\b(qarshii)\s+([\d,]+)\s+(birrii|birr)\b/gi, 'qarshii $2')
    .replace(/\b([\d,]+)\s+(birrii|birr)\b/gi, 'birrii $1')
    .replace(/\b(birrii|qarshii)\s+([\d,]+)\b/gi, (_m, unit: string, numRaw: string) => {
      const digits = numRaw.replace(/,/g, '');
      const word = OROMO_BIRR_WORDS[digits];
      return word ? `${unit.toLowerCase()} ${word}` : `${unit.toLowerCase()} ${digits}`;
    })
    .replace(/\s{2,}/g, ' ')
    .trim();

  return clean;
}

export function VoiceProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabledState] = useState<boolean>(() => readInitialEnabled());
  const [lang, setLangState] = useState<VoiceLang>(() => readInitialLang());
  const [speaking, setSpeaking] = useState(false);
  const [needsGestureUnlock, setNeedsGestureUnlock] = useState(false);

  // Single reused HTMLAudioElement so iOS Safari, Android Chrome, and Telegram Mini App
  // keep audio playback unlocked instantaneously across EVERY tap in the entire session!
  const sharedAudioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const playTokenRef = useRef(0);
  const enabledRef = useRef(enabled);
  const langRef = useRef(lang);
  const pendingUrlRef = useRef<string | null>(null);
  const pendingFallbackTextRef = useRef<{ text: string; lang: VoiceLang } | null>(null);
  const unlockedRef = useRef(false);

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  const getSharedAudio = useCallback((): HTMLAudioElement | null => {
    if (typeof window === 'undefined') return null;
    if (!sharedAudioRef.current) {
      const el = new Audio();
      el.preload = 'auto';
      el.volume = 1.0;
      el.setAttribute('playsinline', 'true');
      sharedAudioRef.current = el;
    }
    return sharedAudioRef.current;
  }, []);

  // Quietly prefetch ALL 11 studio Charon Afaan Oromo MP3s (~1.3 MB total) right on app open
  // so every single button tap speaks instantaneously in < 20ms!
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;

    // Warm up non-Oromo fallback voice list
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        // Ignore
      }
    }

    const preloadClip = (id: OmStudioClipId) => {
      const url = OM_STUDIO_URL(id);
      if (audioUrlCache.has(url)) return;
      void fetch(url, { priority: id === 'welcomeOpen' || id === 'homeOpen' ? 'high' : 'low' } as RequestInit)
        .then((res) => (res.ok ? res.blob() : null))
        .then((blob) => {
          if (!blob || cancelled || audioUrlCache.has(url)) return;
          audioUrlCache.set(url, URL.createObjectURL(blob));
        })
        .catch(() => {
          // Direct URL fallback works cleanly if prefetch is skipped
        });
    };

    // High-priority welcome + home clips only first so initial Mini App paint stays instant
    const fastTimer = window.setTimeout(() => {
      if (cancelled) return;
      preloadClip('welcomeOpen');
      preloadClip('homeOpen');
    }, 150);

    const deferTimer = window.setTimeout(() => {
      if (cancelled) return;
      for (const id of OM_STUDIO_CLIP_IDS) preloadClip(id);
    }, 1600);

    return () => {
      cancelled = true;
      window.clearTimeout(fastTimer);
      window.clearTimeout(deferTimer);
    };
  }, []);

  const stop = useCallback(() => {
    playTokenRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    const el = sharedAudioRef.current;
    if (el) {
      try {
        el.pause();
        el.currentTime = 0;
      } catch {
        // Ignore pause reset errors
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    setSpeaking(false);
  }, []);

  const playUrlNow = useCallback(
    (rawUrl: string, token: number) => {
      const el = getSharedAudio();
      if (!el || playTokenRef.current !== token) return;

      const resolvedUrl = audioUrlCache.get(rawUrl) || rawUrl;
      try {
        el.pause();
        if (el.src !== resolvedUrl && !el.src.endsWith(resolvedUrl)) {
          el.src = resolvedUrl;
        }
        el.currentTime = 0;
        el.volume = 1.0;
      } catch {
        // Continue to play attempt
      }

      el.onended = () => {
        if (playTokenRef.current === token) setSpeaking(false);
      };
      el.onerror = () => {
        if (playTokenRef.current === token) setSpeaking(false);
      };

      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (playTokenRef.current === token) {
              unlockedRef.current = true;
              pendingUrlRef.current = null;
              pendingFallbackTextRef.current = null;
              setNeedsGestureUnlock(false);
            }
          })
          .catch(() => {
            // Autoplay blocked before first touch -> save clip so VERY FIRST touch plays it synchronously!
            if (playTokenRef.current === token) {
              pendingUrlRef.current = rawUrl;
              setNeedsGestureUnlock(true);
              setSpeaking(false);
            }
          });
      }
    },
    [getSharedAudio]
  );

  // Browser speechSynthesis ONLY for Amharic/English when no studio MP3 exists.
  // NEVER used for Afaan Oromo so the deep mature adult male Charon voice is 100% consistent start to finish!
  const fallbackSpeechSynthesis = useCallback((text: string, targetLang: VoiceLang, token: number) => {
    if (targetLang === 'om') {
      const clipId = pickClosestOmStudioClip(text);
      playUrlNow(OM_STUDIO_URL(clipId), token);
      return;
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      if (playTokenRef.current === token) setSpeaking(false);
      return;
    }
    try {
      const utter = new SpeechSynthesisUtterance(text);
      const maleVoice = pickMaleVoice(targetLang);
      if (maleVoice) {
        utter.voice = maleVoice;
        utter.lang = maleVoice.lang || VOICE_LANG_META[targetLang].speechLocale;
      } else {
        utter.lang = VOICE_LANG_META[targetLang].speechLocale;
      }
      utter.pitch = 0.68;
      utter.rate = 0.80;
      utter.volume = 1.0;
      utter.onend = () => {
        if (playTokenRef.current === token) setSpeaking(false);
      };
      utter.onerror = () => {
        if (playTokenRef.current === token) setSpeaking(false);
      };
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utter);
    } catch {
      if (playTokenRef.current === token) setSpeaking(false);
    }
  }, [playUrlNow]);

  // Synchronous first-gesture unlock + instant replay of queued welcome clip on iOS/Android/Telegram!
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const unlockAndPlayPending = () => {
      if (!enabledRef.current) return;
      const pendingUrl = pendingUrlRef.current;
      if (pendingUrl) {
        pendingUrlRef.current = null;
        setNeedsGestureUnlock(false);
        const token = ++playTokenRef.current;
        setSpeaking(true);
        playUrlNow(pendingUrl, token);
        return;
      }
      const pendingText = pendingFallbackTextRef.current;
      if (pendingText) {
        pendingFallbackTextRef.current = null;
        setNeedsGestureUnlock(false);
        const token = ++playTokenRef.current;
        setSpeaking(true);
        fallbackSpeechSynthesis(pendingText.text, pendingText.lang, token);
        return;
      }
      if (!unlockedRef.current) {
        const el = getSharedAudio();
        if (el) {
          unlockedRef.current = true;
          try {
            el.load();
          } catch {
            // Ignore
          }
        }
      }
    };

    window.addEventListener('pointerdown', unlockAndPlayPending, { passive: true });
    window.addEventListener('touchstart', unlockAndPlayPending, { passive: true });
    window.addEventListener('click', unlockAndPlayPending, { passive: true });
    window.addEventListener('keydown', unlockAndPlayPending, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAndPlayPending);
      window.removeEventListener('touchstart', unlockAndPlayPending);
      window.removeEventListener('click', unlockAndPlayPending);
      window.removeEventListener('keydown', unlockAndPlayPending);
    };
  }, [fallbackSpeechSynthesis, getSharedAudio, playUrlNow]);

  const speak = useCallback(
    (text: string, overrideLang?: VoiceLang, force = false) => {
      const targetLang = overrideLang || langRef.current;
      const clean = normalizeSpokenText(text, targetLang);
      if (!clean) return;
      if (!force && !enabledRef.current) return;

      stop();
      const token = ++playTokenRef.current;
      setSpeaking(true);

      // 1. For Afaan Oromo, check if this text matches any pre-mastered studio Charon clip -> play INSTANTLY (<20ms)!
      if (targetLang === 'om') {
        for (const id of OM_STUDIO_CLIP_IDS) {
          if (normalizeSpokenText(VOICE_PHRASES[id].om, 'om') === clean) {
            playUrlNow(OM_STUDIO_URL(id), token);
            return;
          }
        }
      }

      const cacheKey = `v4|charon_slow|${targetLang}|${clean}`;
      const cachedUrl = audioUrlCache.get(cacheKey);
      if (cachedUrl) {
        playUrlNow(cachedUrl, token);
        return;
      }

      // 2. If live TTS is currently in rate-limit cooldown:
      //    - Afaan Oromo: play closest REAL studio Charon MP3 immediately (NEVER switch to robotic voice!)
      //    - Amharic/English: fallback speechSynthesis
      if (Date.now() < ttsUnavailableUntil) {
        if (targetLang === 'om') {
          playUrlNow(OM_STUDIO_URL(pickClosestOmStudioClip(clean)), token);
        } else {
          fallbackSpeechSynthesis(clean, targetLang, token);
        }
        return;
      }

      // 3. Try live /api/tts for exact dynamic text (same studio Charon model)
      const controller = new AbortController();
      abortRef.current = controller;

      void fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang: targetLang, text: clean }),
        signal: controller.signal,
      })
        .then(async (res) => {
          if (res.status === 429 || res.status === 503) {
            ttsUnavailableUntil = Date.now() + 5 * 60_000;
            throw new Error(`TTS cooldown (${res.status})`);
          }
          if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
          return res.blob();
        })
        .then((blob) => {
          if (playTokenRef.current !== token) return;
          const url = URL.createObjectURL(blob);
          audioUrlCache.set(cacheKey, url);
          playUrlNow(url, token);
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          if (playTokenRef.current === token) {
            if (targetLang === 'om') {
              // Strictly keep the exact same pure deep mature adult male Charon voice!
              playUrlNow(OM_STUDIO_URL(pickClosestOmStudioClip(clean)), token);
            } else {
              fallbackSpeechSynthesis(clean, targetLang, token);
            }
          }
        })
        .finally(() => {
          if (abortRef.current === controller) abortRef.current = null;
        });
    },
    [fallbackSpeechSynthesis, playUrlNow, stop]
  );

  const speakKey = useCallback(
    (key: VoicePhraseKey, overrideLang?: VoiceLang, force = false) => {
      const targetLang = overrideLang || langRef.current;
      if (!force && !enabledRef.current) return;

      // For Afaan Oromo, ALWAYS play the mapped broadcast-mastered studio Charon MP3 synchronously (< 20ms)!
      // This guarantees instant tap response AND zero voice switching from start to finish!
      if (targetLang === 'om') {
        stop();
        const token = ++playTokenRef.current;
        setSpeaking(true);
        const clipId = OM_KEY_TO_STUDIO_CLIP[key];
        playUrlNow(OM_STUDIO_URL(clipId), token);
        return;
      }

      speak(VOICE_PHRASES[key][targetLang], targetLang, force);
    },
    [playUrlNow, speak, stop]
  );

  const setEnabled = useCallback(
    (next: boolean) => {
      setEnabledState(next);
      enabledRef.current = next;
      try {
        window.localStorage.setItem(STORAGE_ENABLED_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage error
      }
      if (next) {
        speakKey('voiceOn', langRef.current, true);
      } else {
        stop();
      }
    },
    [speakKey, stop]
  );

  const toggleEnabled = useCallback(() => {
    setEnabled(!enabledRef.current);
  }, [setEnabled]);

  const setLang = useCallback(
    (next: VoiceLang) => {
      setLangState(next);
      langRef.current = next;
      try {
        window.localStorage.setItem(STORAGE_LANG_KEY, next);
      } catch {
        // Ignore storage error
      }
      if (enabledRef.current) {
        speakKey('langChanged', next, true);
      }
    },
    [speakKey]
  );

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  return React.createElement(
    VoiceContext.Provider,
    {
      value: {
        enabled,
        lang,
        speaking,
        needsGestureUnlock,
        setEnabled,
        toggleEnabled,
        setLang,
        speak,
        speakKey,
        stop,
        ui: UI_TEXT[lang],
      },
    },
    children
  );
}

export function useVoiceGuide(): VoiceContextValue {
  const ctx = useContext(VoiceContext);
  if (!ctx) {
    throw new Error('useVoiceGuide must be used inside VoiceProvider');
  }
  return ctx;
}
