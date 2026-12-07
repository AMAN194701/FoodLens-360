import { normalized } from '../../../shared/label-text.ts';
import type { Reading } from '../../../shared/packaged-food.ts';
import type { Allergy } from './profiles.ts';

// Keep this vocabulary and docs/ALLERGEN_MATCHING.md in sync.
const aliases: Record<Allergy, string> = {
  milk: 'milk|buttermilk|dairy|whey|casein|caseinates?',
  egg: 'eggs?|albumen|egg whites?|egg yolks?',
  wheat: 'wheat|maida|semolina|durum|spelt',
  soy: 'soy|soya|soy[ -]?beans?',
  peanuts: 'peanuts?|ground[ -]?nuts?',
  tree_nuts: 'tree[ -]+nuts?|(?:almonds?|cashews?|walnuts?|pecans?|pistachios?|hazelnuts?|macadamias?)(?:[ -]+nuts?)?|brazil[ -]+nuts?',
  fish: 'fish|cod|salmon|tuna|anchov(?:y|ies)|sardines?',
  crustaceans: 'crustacean(?:s| shellfish)?|shrimp|prawns?|crabs?|lobsters?|crayfish',
  molluscs: 'mollus[ck](?:s|an shellfish)?|clams?|mussels?|oysters?|scallops?|squid|octopus',
  sesame: 'sesame|tahini',
  mustard: 'mustard',
  celery: 'celery|celeriac',
  lupin: 'lupin(?:e)?',
  sulfites: 'sul(?:f|ph)ites?|sul(?:f|ph)ur dioxide',
};

const groups: { words: string; allergies: Allergy[] }[] = [
  { words: 'nuts?', allergies: ['peanuts', 'tree_nuts'] },
  { words: 'shellfish', allergies: ['crustaceans', 'molluscs'] },
  { words: 'gluten', allergies: ['wheat'] },
];

const sourceChannels = {
  ingredients: 'ingredients',
  declared_allergens: 'declared',
  precautionary_allergens: 'precautionary',
} as const;

type SourceChannel = (typeof sourceChannels)[keyof typeof sourceChannels];
type Channel = SourceChannel | 'uncertain';
type Evidence = { photo: number; evidence: string; terms: string[] };
type Match = { allergy: Allergy; sources: Evidence[] };
type MatchedTerm = { term: string; start: number; end: number; allergy: Allergy };

const advisory = /\b(?:may (?:also )?contain|possible traces? of|traces? of|cross[- ](?:contact|contamination)|(?:made|packed|produced|manufactured|processed) (?:in (?:a |the )?(?:shared )?facility|on (?:the )?(?:shared |same )?(?:equipment|line))|shared (?:equipment|facility|line)|same (?:equipment|facility|line))\b/i;
const negative = /^(?:but\s+)?(?:(?:ingredients?|allergens?|contains?)\s*:\s*)?(?:no\b|not\b|without\b|free from\b|does not contain\b|contains? no\b)/i;
const channelHeading = /^(ingredients?|contains?|allergens?)\s*:/i;
const plantMilk = /\b(?:oat|soy|soya|almond|coconut|rice|cashew|hemp|pea|hazelnut|plant)[\s-]+$/i;
const nonWheatSemolina = /\b(?:rice|corn|maize)[\s-]+$/i;

function clean(text: string) {
  return text.normalize('NFKC').replace(/[–—]/g, '-').replace(/\bnon[\s-]*dairy\b/gi, '')
    .replace(/\b[\p{L}]+(?:-[\p{L}]+)*(?:\s*-\s*|\s+)free\b/giu, '').trim();
}

function parts(reading: Reading, original: SourceChannel) {
  const value = reading.value.normalize('NFKC');
  const evidence = reading.evidence.normalize('NFKC');
  const offset = normalized(evidence).indexOf(normalized(value));
  const previous = offset < 0 ? '' : normalized(evidence).slice(0, offset).split(/[.;]/).at(-1) ?? '';
  // A short extracted value can omit the qualifier that precedes it in the quote.
  let channel = advisory.test(previous) ? 'precautionary' as const : original;
  if ((negative.test(previous.trim()) || /\bdoes not contain\s*$/i.test(previous)) && !channelHeading.test(value)) return [];

  const prefix = /^milk\b/i.test(value) ? plantMilk.exec(previous)?.[0]
    : /^semolina\b/i.test(value) ? nonWheatSemolina.exec(previous)?.[0] : undefined;
  const scopedValue = prefix ? prefix + value : value;
  const segments: { text: string; channel: SourceChannel }[] = [];
  for (const fragment of scopedValue.split(/[.;\n]+|,\s*(?=(?:but\s+)?(?:not|no|without|free from)\b)|\bbut\s+(?=contains?\b)/i)) {
    const text = clean(fragment);
    if (!text || negative.test(text)) continue;
    if (channelHeading.test(text)) channel = original;
    const warning = advisory.exec(text);
    if (!warning) {
      segments.push({ text, channel });
      continue;
    }
    if (warning.index > 0) segments.push({ text: text.slice(0, warning.index), channel });
    channel = 'precautionary';
    const advisoryText = text.slice(warning.index).split(/\b(?:does|do) not (?:contain|handle|process)\b/i)[0] ?? '';
    if (advisoryText) segments.push({ text: advisoryText, channel });
  }
  return segments;
}

function words(text: string, pattern: string, allergy: Allergy): MatchedTerm[] {
  const matches = text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, 'giu'));
  return [...matches].flatMap(({ 0: term, index }) => {
    const prefix = text.slice(0, index);
    if (allergy === 'milk' && /^milk$/i.test(term)
      && plantMilk.test(prefix)) return [];
    if (allergy === 'wheat' && /^semolina$/i.test(term)
      && nonWheatSemolina.test(prefix)) return [];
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

export function matchProfileAllergens(allergies: Allergy[], readings: Reading[]) {
  const byChannel: Record<Channel, Map<Allergy, Evidence[]>> = {
    ingredients: new Map(), declared: new Map(), precautionary: new Map(), uncertain: new Map(),
  };
  const seen = new Set<SourceChannel>();
  let incomplete = false;
  for (const reading of readings) {
    if (!Object.hasOwn(sourceChannels, reading.field)) continue;
    const source = sourceChannels[reading.field as keyof typeof sourceChannels];
    const text = normalized(reading.value);
    if (/^(?:\[?(?:unknown|unreadable|illegible|not visible|not available|not assessed|missing)\]?|n\/a|[-–—])\.?$/i.test(text)) {
      incomplete = true;
      continue;
    }
    if (/\[(?:unreadable|illegible|unclear|cropped)\]/i.test(text)) incomplete = true;
    const fragments = parts(reading, source);
    // A readable negative statement provides text to review, but not safety clearance.
    if (!fragments.length && reading.value.trim()) seen.add(source);
    for (const { text, channel } of fragments) {
      seen.add(channel);
      const explicit = (Object.keys(aliases) as Allergy[]).flatMap((allergy) => words(text, aliases[allergy], allergy));
      for (const match of explicit) {
        if (allergies.includes(match.allergy)) add(byChannel[channel], reading, match);
      }
      for (const group of groups) {
        for (const allergy of group.allergies.filter((item) => allergies.includes(item))) {
          for (const term of words(text, group.words, allergy)) {
            if (!explicit.some((match) => match.start < term.end && term.start < match.end)) {
              add(byChannel.uncertain, reading, term);
            }
          }
        }
      }
    }
  }

  const matches = (channel: Channel): Match[] => [...new Set(allergies)].flatMap((allergy) => {
    const sources = byChannel[channel].get(allergy);
    return sources?.length ? [{ allergy, sources }] : [];
  });
  return {
    ingredients: matches('ingredients'),
    declared: matches('declared'),
    precautionary: matches('precautionary'),
    uncertain: matches('uncertain'),
    incomplete,
    missing: (['ingredients', 'declared', 'precautionary'] as const).filter((channel) => !seen.has(channel)),
  };
}
