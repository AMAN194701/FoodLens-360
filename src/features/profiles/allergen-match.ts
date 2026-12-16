import { normalized } from '../../../shared/label-text.ts';
import type { Reading } from '../../../shared/packaged-food.ts';
import type { Allergy } from './profiles.ts';

import { advisoryPrefix, declarationHeading, ingredientHeading, isPrecautionaryLabel, labelToken,
  negativePrefix, negativeSuffix, normalizeAllergenText } from '../../../shared/allergen-language.ts';
import { aliases, ambiguousGroups, regionalContext } from './allergen-vocabulary.ts';

const sourceChannels = {
  ingredients: 'ingredients',
  declared_allergens: 'declared',
  precautionary_allergens: 'precautionary',
} as const;

type SourceChannel = (typeof sourceChannels)[keyof typeof sourceChannels];
type Evidence = { photo?: number; evidence: string; terms: string[] };
type Match = { allergy: Allergy; sources: Evidence[] };
type MatchedTerm = { term: string; start: number; end: number; allergy: Allergy };

type EvidenceChannel = SourceChannel | 'absenceClaims' | 'uncertain';
const vocabulary = (Object.entries(aliases) as [Allergy, string][]).map(([allergy, words]) => ({ allergy, pattern: labelToken(`(?:${words})(?:નું|નો|ની|ના|માંથી|યુક્ત)?`) }));
export function allergenReferences(text: string) {
  const input=normalizeAllergenText(text);
  return vocabulary.filter(({pattern})=>input.search(pattern)>=0).map(({allergy})=>allergy);
}

const groups = ambiguousGroups.map(({ words, allergies }) => ({ pattern: labelToken(words), allergies }));
const englishContext = 'and|or|with|of|in|a|the|on|that|also|contains?|allergens?|allergy|declaration|statement|information|advice|manufactured|processed|made|packed|produced|shared|equipment|same|line|facility|may|possibly|possible|traces?|cross|contact|contamination|free|from|does|do|handle|process|not|no|without|products?|derivatives?|proteins?|powder|solids?|flour|oil|seeds?|extract|sodium|potassium|calcium|lecithin|flavour(?:ing)?|flavor(?:ing)?|starch|concentrate|isolate|skimmed|dried|whole|natural|tree|nuts?|soy|oat|rice|corn|maize|coconut|hemp|pea|plant';
const understood = labelToken([`(?:${Object.values(aliases).join('|')})(?:નું|નો|ની|ના|માંથી|યુક્ત)?`, ambiguousGroups.map(({words}) => words).join('|'), englishContext, `(?:${regionalContext})(?:નું|નો|ની|ના|માંથી|યુક્ત)?`].join('|'));
const missingText = /^(?:\[?(?:unknown|unreadable|illegible|not visible|not available|not assessed|missing|अज्ञात|अपठनीय|अस्पष्ट|અજ્ઞાત|અસ્પષ્ટ|વાંચી શકાય તેમ નથી)\]?|n\/a|-)\.?$/iu;
const partialText = /\[(?:unreadable|illegible|unclear|cropped|अस्पष्ट|અસ્પષ્ટ)\]|\.{3}|…|\ufffd/iu;
const plantMilk = /(?:\b(?:oat|soy|soya|almond|coconut|rice|cashew|hemp|pea|hazelnut|plant)[\s-]+|(?:बादाम|नारियल|सोया|चावल|ओट्स|काजू)(?: का)?\s+|(?:બદામ|નાળિયેર|સોયા|ચોખા|ઓટ્સ|કાજુ)(?:નું|નો|ની)?\s+)$/iu;
const nonDairyButter = /\b(?:cocoa|cacao|shea|peanut|almond|cashew|hazelnut|pistachio|walnut|nut|seed|kokum|mango|apple|pumpkin|sunflower|soy|soya)[\s-]+$/iu;
const nonDairyCream = /\b(?:coconut|soy|soya|oat|almond|cashew|ice\s*cream\s*(?:flavour|flavor)|cookie)\s+$/iu;
const nonWheatSemolina = /(?:\b(?:rice|corn|maize|idli)[\s-]+)$/iu;
const contextualPrefix = /^open food facts(?: english ingredients| allergens| possible traces of)?:\s*/iu;
const stopHeading = /^(?:nutrition(?:al)?\b|storage\b|पोषण|भंडारण|પોષણ|સંગ્રહ)/iu;
const scopedHeading = /^(?:contains?\b(?!\s+permitted)|allergens?(?: information| advice| declaration)?\s*:|एलर्ज[ेन]+\s*:|एलर्जी(?:कारक| की जानकारी)\s*:|એલર્જન(?:્સ)?\s*:|એલર્જી(?:કારક|ની માહિતી)\s*:)/iu;
const splitClauses = /[;।\n]+|\.(?!\d)|(?<=(?:है|हैं|છે)),\s*|,\s*(?=(?:but\s+)?(?:contains?|does not contain|do not contain|not|no|without|free from)\b)|,?\s*\bbut\s+(?=(?:contains?|does not contain|do not contain)\b)|[,\s]+(?:परंतु|लेकिन|પરંતુ|પણ)\s+/iu;
const unsupportedIngredient = /(?:(?!\p{Script=Latin})\p{L})/u;

function parts(reading: Reading, original: SourceChannel) {
  const value = normalizeAllergenText(reading.value);
  const quote = normalizeAllergenText(reading.evidence).replace(contextualPrefix, '');
  // The quote carries qualifiers and compound ingredient names that an extracted value can omit.
  const text = quote.replace(/\s+/g, ' ').includes(value.replace(/\s+/g, ' ')) ? quote : value;
  const segments: { text: string; channel: Exclude<EvidenceChannel, 'uncertain'> }[] = [];
  for (const fragment of text.split(splitClauses)) {
    const clause = fragment.trim();
    if (stopHeading.test(clause)) break;
    const startsIngredients = ingredientHeading.test(clause);
    const body = clause.replace(ingredientHeading, '').replace(/^allergens?(?: information| advice| declaration)?\s*:\s*/iu, '');
    if (!body || missingText.test(body)) continue;
    // A facility that expressly does not handle an allergen supplies neither a direct match nor a precaution.
    const disclaimer = /\b(?:does|do) not (?:contain|handle|process)\b/i;
    if (advisoryPrefix.test(body) && disclaimer.test(body)) continue;
    if (negativePrefix.test(body) || (negativeSuffix.test(body) && !isPrecautionaryLabel(body))) {
      segments.push({text:body, channel:'absenceClaims'});
      continue;
    }
    const channel = startsIngredients ? 'ingredients' : original !== 'ingredients' && scopedHeading.test(body) ? 'declared' : original;
    const warning = advisoryPrefix.exec(body);
    if (warning && warning.index > 0) {
      const prefix = body.slice(0, warning.index).replace(/\bnon[\s-]*dairy\b/gi, '').trim();
      if (prefix) segments.push({text:prefix, channel});
      segments.push({text:body.slice(warning.index), channel:'precautionary'});
      continue;
    }
    const cleaned = body.replace(/\bnon[\s-]*dairy\b/gi, '')
      .replace(/\b[a-z]+(?:-[a-z]+)*(?:\s*-\s*|\s+)free\b/giu, '').trim();
    if (cleaned) segments.push({text:cleaned, channel:isPrecautionaryLabel(body) ? 'precautionary' : channel});
  }
  return segments;
}

function words(text: string, pattern: RegExp, allergy: Allergy): MatchedTerm[] {
  return [...text.matchAll(pattern)].flatMap(({ 0: term, index }) => {
    const prefix = text.slice(0, index);
    if (allergy === 'milk' && /^(?:milk(?: |$)|दूध|દૂધ)/iu.test(term) && plantMilk.test(prefix)) return [];
    if (allergy === 'milk' && /^butter$/iu.test(term) && nonDairyButter.test(prefix)) return [];
    if (allergy === 'milk' && /^cream$/iu.test(term) && nonDairyCream.test(prefix)) return [];
    if (allergy === 'wheat' && /^(?:semolina|suji|sooji|rava)$/iu.test(term) && nonWheatSemolina.test(prefix)) return [];
    return [{ term, start: index, end: index + term.length, allergy }];
  });
}

function add(group: Map<Allergy, Evidence[]>, reading: Reading, term: MatchedTerm) {
  const sources = group.get(term.allergy) ?? [];
  const source = sources.find(({ photo, evidence }) => photo === reading.photo && evidence === reading.evidence);
  if (source) {
    if (!source.terms.some((word) => normalized(word) === normalized(term.term))) source.terms.push(term.term);
  } else {
    sources.push({ photo: reading.photo, evidence: reading.evidence, terms: [term.term] });
    group.set(term.allergy, sources);
  }
}

export const allAllergies = Object.keys(aliases) as Allergy[];

export function matchAllLabelAllergens(readings: Reading[]) {
  return matchProfileAllergens(allAllergies, readings);
}

export function matchProfileAllergens(allergies: Allergy[], readings: Reading[]) {
  const byChannel: Record<EvidenceChannel, Map<Allergy, Evidence[]>> = {
    ingredients: new Map(), declared: new Map(), precautionary: new Map(), uncertain: new Map(), absenceClaims: new Map(),
  };
  const seen = new Set<SourceChannel>();
  const unresolved: Evidence[] = [];
  for (const reading of readings) {
    if (!Object.hasOwn(sourceChannels, reading.field)) continue;
    const source = sourceChannels[reading.field as keyof typeof sourceChannels];
    const unassessed = reading.allergenContext==='unassessed' || (source==='declared'
      && !declarationHeading.test(reading.evidence) && !isPrecautionaryLabel(reading.evidence));
    const value = normalizeAllergenText(reading.value);
    if (missingText.test(value) || partialText.test(value) || partialText.test(reading.evidence)) {
      unresolved.push({photo:reading.photo,evidence:reading.evidence,terms:[]});
      if (missingText.test(value)) continue;
    }
    for (const { text, channel } of parts(reading, source)) {
      const explicit = vocabulary.flatMap(({allergy, pattern}) => words(text, pattern, allergy));
      for (const match of explicit) {
        if (allergies.includes(match.allergy)) add(byChannel[unassessed && channel !== 'absenceClaims' ? 'uncertain' : channel], reading, match);
      }
      if (unassessed && channel !== 'absenceClaims') {
        unresolved.push({photo:reading.photo,evidence:reading.evidence,terms:[]});
        continue;
      }
      if (channel === 'absenceClaims') {
        if (explicit.some(({allergy})=>allergies.includes(allergy))) {
          unresolved.push({photo:reading.photo,evidence:reading.evidence,terms:[]});
        }
        continue;
      }
      const hasGroup=groups.some(({pattern})=>text.search(pattern)>=0);
      seen.add(channel);
      for (const group of groups) {
        for (const allergy of group.allergies.filter((item) => allergies.includes(item))) {
          for (const term of words(text, group.pattern, allergy)) {
            if (!explicit.some((match) => match.start < term.end && term.start < match.end)) {
              add(byChannel.uncertain, reading, term);
            }
          }
        }
      }
      const remaining = text.replace(understood, ' ');
      if (channel === 'ingredients' ? unsupportedIngredient.test(remaining)
        : /\p{L}/u.test(remaining) || (!explicit.length && !hasGroup)) {
        unresolved.push({photo:reading.photo,evidence:reading.evidence,terms:[]});
      }
    }
  }

  const matches = (channel: EvidenceChannel): Match[] => [...new Set(allergies)].flatMap((allergy) => {
    const sources = byChannel[channel].get(allergy);
    return sources?.length ? [{ allergy, sources }] : [];
  });
  return {
    ingredients: matches('ingredients'),
    declared: matches('declared'),
    precautionary: matches('precautionary'),
    uncertain: matches('uncertain'),
    absenceClaims: matches('absenceClaims'),
    unresolved: [...new Map(unresolved.map((item) => [`${item.photo}:${item.evidence}`,item])).values()],
    incomplete: unresolved.length > 0,
    missing: (['ingredients', 'declared', 'precautionary'] as const).filter((channel) => !seen.has(channel)),
  };
}
