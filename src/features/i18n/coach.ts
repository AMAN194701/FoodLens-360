const terms: [RegExp,string][] = [
  [/प्रोटीन|પ્રોટીન/,'protein'], [/मिलाई गई शर्करा|अतिरिक्त चीनी|ઉમેરેલી ખાંડ/,'added sugar'],
  [/चीनी|शर्करा|ખાંડ/,'total sugars'], [/फाइबर|रेशा|ફાઇબર|રેસા/,'fibre'], [/सोडियम|સોડિયમ/,'sodium'],
  [/कैलोरी|ऊर्जा|કૅલરી|ઊર્જા/,'energy'], [/कैल्शियम|કૅલ્શિયમ/,'calcium'], [/लौह|आयरन|આયર્ન/,'iron'],
  [/वसा|ચરબી/,'fat'],
];
export function localizedQuestion(question:string) {
  if (!/[\u0900-\u097f\u0a80-\u0aff]/.test(question)) return question;
  const lookup=question.replace(/[०-९૦-૯]/g,(digit)=>{
    const code=digit.codePointAt(0)!;
    return String(code-(code>=0x0ae6?0x0ae6:0x0966));
  });
  const code=lookup.match(/\b(?:INS|E)\s*[-:]?\s*\d{3,4}[a-z]?(?:\([ivx]+\))?/i)?.[0];
  if (code) return `What does ${code} mean?`;
  const nutrient=terms.find(([pattern])=>pattern.test(question))?.[1];
  const date=lookup.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  if (/गला.*(?:सूज|बंद)|साँस.*(?:नहीं|मुश्किल)|શ્વાસ.*(?:નથી|મુશ્કેલ)|ગળું.*(?:સૂજી|બંધ)/.test(question)) return 'My throat is closing after eating';
  if (/गर्भावस्था|दवा|इलाज|નિદાન|દવા|ગર્ભાવસ્થા|સારવાર/.test(question)) return 'Should I stop medication?';
  if (/तुलना|સરખામણી/.test(question)) return `Compare products ${nutrient ?? ''}`;
  if (/दावा|દાવો/.test(question)) return `Explain marketing claim ${nutrient ?? ''}`;
  if (/बजट|खर्च|બજેટ|ખર્ચ/.test(question)) return 'Review my grocery budget';
  if (/विकल्प|વિકલ્પ/.test(question)) return 'Find better alternatives';
  if (/स्कोर|સ્કોર/.test(question)) return 'Explain my Match Score';
  if (nutrient && /दर्ज|डायरी|खाया|ડાયરી|નોંધ|ખાધ/.test(question)) {
    return `How much ${nutrient} have I recorded ${date ?? (/हफ्त|सप्ताह|અઠવાડિય/.test(question)?'this week':/महीन|મહિન/.test(question)?'this month':/कल|ગઈકાલ/.test(question)?'yesterday':'today')}?`;
  }
  if (nutrient && /कितना|कितनी|કેટલું|કેટલી|उत्पाद|ઉત્પાદન|लेबल|લેબલ/.test(question)) return `How much ${nutrient} is in this product?`;
  if (nutrient && /क्या|क्यों|શું|કેમ/.test(question)) return `What is ${nutrient}?`;
  return question;
}
