// Patterns identify printed context. Canonical allergen matches are computed locally.
export const labelWord = '\\p{L}\\p{M}\\p{N}';
export const labelToken = (pattern: string) => new RegExp(`(?<![${labelWord}])(?:${pattern})(?![${labelWord}])`, 'giu');

export const ingredientHeading = /^(?:ingredients?(?:\s*[:–-]\s*|\s+)|(?:सामग्री(?: की सूची)?|सामग्रियाँ|अवयव|घटक|સામગ્રી|ઘટકો|ઘટક|સંયોજનો)\s*[:：–-]\s*)/iu;
export const declarationHeading = /\b(?:contains?|allergens?(?: information| advice| declaration)?|allergy advice)\b|(?:एल[र्]*र्ज[े]?न|एलर्जी(?:कारक| की जानकारी)|इसमें\s+[^।;]+?(?:है|हैं|शामिल)|एलर्जी संबंधी सूचना|એલર્જન(?:્સ)?|એલર્જી(?:કારક|ની માહિતી)|સમાવિષ્ટ|સમાવે છે|ધરાવે છે|સમાવેશ થાય છે|આમાં\s+[^.;]+?છે)/iu;
const declarationStart = /^(?:contains?(?=\s|[:：])|(?:allergens?(?: information| advice| declaration)?|allergy advice)\s*[:：]|(?:एल[र्]*र्ज[े]?न|एलर्जी(?:कारक| की जानकारी)|एलर्जी संबंधी सूचना|એલર્જન(?:્સ)?|એલર્જી(?:કારક|ની માહિતી))\s*[:：]|इसमें\s+|આમાં\s+)/iu;
const declarationEnd = /(?:સમાવે છે|ધરાવે છે|સમાવેશ થાય છે)\s*[।.]?$/u;
export const advisoryPrefix = /\b(?:may (?:also )?contain|possible traces? of|traces? of|cross[- ](?:contact|contamination)|(?:made|packed|produced|manufactured|processed) (?:in (?:a |the )?(?:shared )?facility|on (?:the )?(?:shared |same )?(?:equipment|line))|(?:shared|same) (?:equipment|facility|line))\b/iu;
const regionalAdvisory = /(?:हो सकत[ाेी] (?:है|हैं)|होने की संभावना|के अंश|के निशान|साझा (?:उपकरण|सुविधा)|उसी (?:मशीन|उपकरण)|હોઈ શકે(?: છે)?|હોય શકે(?: છે)?|હોવાની શક્યતા|ના અંશ|ના નિશાન|સમાન સાધનો|વહેંચાયેલ(?:ા|ી)? (?:સાધનો|સુવિધા)|એ જ (?:મશીન|સાધનો))/u;
export const negativePrefix = /^(?:but\s+)?(?:no\b|not\b|without\b|free from\b|does not contain\b|contains?(?:\s*[:：]\s*|\s+)no\b)/iu;
export const negativeSuffix = /(?:मुक्त|रहित|नहीं(?: है| हैं)?|नही(?:ं)?|મુક્ત|રહિત|નથી|ન હોય)\s*$/u;

export function isPrecautionaryLabel(text: string) {
  return advisoryPrefix.test(text) || regionalAdvisory.test(text);
}

export function normalizeAllergenText(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[\u200b-\u200d\u2060\ufeff]/gu, '')
    .replace(/[–—]/g, '-').replace(/[^\S\n]+/g, ' ').trim();
}

export function isScopedAllergenDeclaration(text: string) {
  const label = normalizeAllergenText(text);
  return declarationStart.test(label) || declarationEnd.test(label);
}
