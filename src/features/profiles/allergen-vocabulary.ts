import type { Allergy } from './profiles.ts';

// Only specific sources are direct aliases. Broader source names are kept separately.
export const allergenRulesVersion = '2';
export const aliases: Record<Allergy, string> = {
  milk: 'milk solids?|milk proteins?|milk powder|skimmed milk|skim milk|milk fat|milk|buttermilk|butterfat|butter oil|butter|cream|curd|malai|dairy|whey|casein|caseinates?|ghee|paneer|khoa|khoya|yogh?urt|दूध|दुग्ध|दही|मट्ठा|छाछ|घी|मक्खन|माखन|क्रीम|मलाई|पनीर|खोया|मावा|व्हे|केसीन|કેસીન|દૂધ|દુગ્ધ|દહીં|છાશ|ઘી|માખણ|મલાઈ|ક્રીમ|પનીર|માવો|ખોયો|વ્હે|મઠ્ઠો',
  egg: 'eggs?|albumen|ovalbumin|egg whites?|egg yolks?|अंड[ाे]|अंडों|अण्ड[ाे]|अंडा पाउडर|एलब्यूमेन|[ઈઇ]ંડ(?:ા|ાં|ું|ુ|ી)|એલ્બ્યુમેન',
  wheat: 'wheat|maida|semolina|suji|sooji|rava|durum|spelt|daliya|गेहू[ँं]|गेहूँ का आटा|मैदा|सूजी|रवा|दलिया|दुरुम|ઘઉં(?:નો|નું|ની)?|ઘઉ|મેંદો|મૈદા|સોજી|રવો|ડ્યુરમ',
  soy: 'soy|soya|soya?[ -]?beans?|tofu|सोया(?:बीन)?|सोयाबीन|टोफू|સોયા(?:બીન)?|સોયાબીન|ટોફુ',
  peanuts: 'peanuts?|ground[ -]?nuts?|मू[ँं]गफली|मूंगफ़ली|સિંગદાણા|શિંગદાણા|મગફળી',
  tree_nuts: 'tree[ -]+nuts?|(?:almonds?|cashews?|walnuts?|pecans?|pistachios?|hazelnuts?|macadamias?)(?:[ -]+nuts?)?|brazil[ -]+nuts?|ट्री नट्स|बादाम|काजू|अखरोट|पिस्ता|हे[ज़ज]लनट|पीकान|मैकाडामिया|ट्री नट|ટ્રી નટ્સ|બદામ|કાજુ|અખરોટ|પિસ્તા|હેઝલનટ|પીકાન|મેકાડેમિયા',
  fish: 'fish|cod|salmon|tuna|anchov(?:y|ies)|sardines?|मछली|मछलियाँ|मत्स्य|सैल्मन|टूना|માછલી|મત્સ્ય|સૅલ્મન|ટુના',
  crustaceans: 'crustacean(?:s| shellfish)?|shrimp|prawns?|crabs?|lobsters?|crayfish|क्रस्टेशिय(?:न|ंस)|झीं?गा|केकड़ा|लॉब्स्टर|ક્રસ્ટેશિયન|ઝીંગા|ઝીંગો|કરચલો|લૉબ્સ્ટર',
  molluscs: 'mollus[ck](?:s|an shellfish)?|clams?|mussels?|oysters?|scallops?|squid|octopus|मोलस्क|मॉलस्क|स्क्विड|ऑक्टोपस|सीप|મોલસ્ક|મૉલસ્ક|સ્ક્વિડ|ઑક્ટોપસ|ઓક્ટોપસ',
  sesame: 'sesame|tahini|तिल|ताहिनी|તલ|તાહિની',
  mustard: 'mustard|सरसों|राई|સરસવ|રાઈ',
  celery: 'celery|celeriac|सेलेरी|सेलरी|अजमोद|સેલરી|સેલેરી',
  lupin: 'lupin(?:e)?|ल्यूपिन|लूपिन|લ્યુપિન|લૂપિન|લ્યૂપિન',
  sulfites: '(?:(?:meta)?bi)?sul(?:f|ph)ites?|sul(?:f|ph)ur dioxide|सल्फ़?ाइट(?:्स)?|सल्फर डाइऑक्साइड|सल्फ़र डाइऑक्साइड|સલ્ફાઇટ(?:્સ)?|સલ્ફર ડાયોક્સાઇડ|સલ્ફર ડાયૉક્સાઇડ',
};

export const ambiguousGroups: { words: string; allergies: Allergy[] }[] = [
  { words: 'nuts?|नट्स|मेवे|सूखे मेवे|નટ્સ|સૂકો મેવો|સૂકા મેવા', allergies: ['peanuts', 'tree_nuts'] },
  { words: 'shellfish|शेलफिश|शेलफ़िश|શેલફિશ', allergies: ['crustaceans', 'molluscs'] },
  { words: 'gluten|ग्लूटेन|ગ્લુટેન|ગ્લૂટેન', allergies: ['wheat'] },
  { words: 'lactose|लैक्टोज|લૅક્ટોઝ|લેક્ટોઝ', allergies: ['milk'] },
];

// Known context and common regional ingredient words can be screened locally.
// Unrecognized regional terms remain visible as unresolved evidence.
export const regionalContext = 'और|या|एवं|तथा|इसमें|है|हैं|हो|सकत[ाेी]|के|की|का|में|नो|नहीं|नही|न|मुक्त|रहित|अंश|निशान|होने|संभावना|साझा|उपकरण|सुविधा|उसी|मशीन|शामिल|सामग्री|सूची|घटक|अवयव|पाउडर|ठोस|आटा|प्रोटीन|तेल|खाद्य|वनस्पति|रिफाइंड|चीनी|शक्कर|नमक|चावल|मक्का|जौ|माल्ट|पानी|ओट्स|जई|नारियल|कोको|बेकिंग|इमल्सीफायर|मसाले|एलर्जी|एलर्जीकारक|जानकारी|सूचना|एलर्जेन|एलर्जन|અને|અથવા|કે|આમાં|માં|નથી|ન|હોય|હોઈ|શકે|છે|ના|નો|ની|નું|અંશ|નિશાન|હોવાની|શક્યતા|સમાન|સાધનો|વહેંચાયેલાં|સુવિધા|એ|જ|મશીન|સમાવે|સમાવિષ્ટ|ધરાવે|સામગ્રી|ઘટકો|ઘટક|સંયોજનો|પાવડર|પાઉડર|ઘન|લોટ|પ્રોટીન|તેલ|ખાદ્ય|વનસ્પતિ|રિફાઇન્ડ|ખાંડ|મીઠું|ચોખા|મકાઈ|જવ|મલ્ટ|પાણી|ઓટ્સ|નાળિયેર|કોકો|બૅકિંગ|ઈમલ્સીફાયર|મસાલા|એલર્જી|એલર્જન|એલર્જન્સ|એલર્જીકારક|માહિતી';
