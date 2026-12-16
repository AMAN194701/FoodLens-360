import { normalized } from './label-text.ts';

const mass = /^(?:g|gms?\.?|grams?)$/;
const volume = /^(?:ml|millilit(?:er|re)s?)$/;
const micro = /^(?:mcg|ug|µg|μg|micrograms?)$/;
const milli = /^(?:mg|milligrams?)$/;
const kilo = /^(?:kg|kilograms?)$/;
const litre = /^(?:l|lit(?:er|re)s?)$/;
const kilojoule = /^(?:kj|kilojoules?)$/;
const kilocalorie = /^(?:kcal|kilocalories?)$/;

export function canonicalMeasureUnit(unit: string) {
  const text = normalized(unit).replace(/\*+$/, '').trim();
  if (mass.test(text)) return 'g';
  if (volume.test(text)) return 'ml';
  if (micro.test(text)) return 'mcg';
  if (milli.test(text)) return 'mg';
  if (kilo.test(text)) return 'kg';
  if (litre.test(text)) return 'l';
  if (kilojoule.test(text)) return 'kj';
  if (kilocalorie.test(text)) return 'kcal';
  return text;
}

const massScales: ReadonlyMap<string, number> = new Map([['kg', 1000], ['g', 1], ['mg', 0.001], ['mcg', 0.000001]]);

export function unitScale(unit: string) {
  const key = canonicalMeasureUnit(unit);
  const scale = massScales.get(key);
  return scale === undefined ? { dimension: key, scale: 1 } : { dimension: 'mass', scale };
}

export function saltToSodiumMg(gramsOfSalt: number) {
  return gramsOfSalt * 400;
}

export function enteredDecimal(text: string) {
  const digits = text.normalize('NFKC').trim().replace(/[०-९૦-૯]/gu, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code - (code >= 0x0ae6 ? 0x0ae6 : 0x0966));
  });
  return /^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(digits) ? digits.replace(',', '.').replace(/^\./, '0.') : undefined;
}

export function splitConcentrationUnit(raw: string): { unit: string; basis?: string } | undefined {
  const text = raw.trim();
  const match = /^([a-zµμ]+)\s*\/\s*(100\s*(?:gms?\.?|grams?|g|millilit(?:er|re)s?|m[lℓ])|serv(?:e|ing)|portion|pack)$/iu.exec(text);
  if (!match?.[1] || !match[2]) return;
  const unit = match[1];
  const base = match[2].toLowerCase();
  if (/^100\s*(?:g|gm|gms|gram)/.test(base)) return { unit, basis: 'Per 100 g' };
  if (/^100\s*(?:ml|millilit)/.test(base)) return { unit, basis: 'Per 100 mL' };
  return { unit, basis: `Per ${base.replace(/^serv(?:e|ing)$/, 'serving')}` };
}

export function nutritionBasisText(text: string) {
  const digits = normalized(text).replace(/[०-९૦-૯]/g, (digit) => {
    const code = digit.codePointAt(0)!;
    return String(code - (code >= 0x0ae6 ? 0x0ae6 : 0x0966));
  });
  const end = '(?=$|\\s|[,.)*†‡])';
  const regional = digits
    .replace(/[*†‡]+$/g, '')
    .replace(new RegExp(`^(?:प्रति|પ્રતિ)\\s*100\\s*(?:ग्राम|ग्रा\\.?|ગ્રામ)${end}`, 'u'), 'per 100 g')
    .replace(new RegExp(`^(?:प्रति|પ્રતિ)\\s*100\\s*(?:मिली|एमएल|મિલી|એમએલ)${end}`, 'u'), 'per 100 ml')
    .replace(new RegExp(`^(?:प्रति|પ્રતિ)\\s*(?:सर्विंग|सर्व|સર્વિંગ)${end}`, 'u'), 'per serving')
    .replace(new RegExp(`100\\s*(?:ग्राम|ગ્રામ)${end}`, 'gu'), '100 g')
    .replace(new RegExp(`100\\s*(?:मिली|મિલી)${end}`, 'gu'), '100 ml');
  return regional
    .replace(/^\s*\(\s*(per\b[^()]*?)\)\s*$/i, '$1')
    .replace(/^(?:(?:nutritional\s+(?:information|facts|value)|nutrition\s+(?:facts|information|value|values?)|nutrients?|information|composition|particulars|parameters|amount|quantity|qty|values?)\s*(?:[:\-]\s*)?\(?\s*)(?=per\b|each\b)/i, '')
    .replace(/^(per\b[^()]*?)\s*\)\s*$/i, '$1')
    .replace(/^(?:(?:approximate|approx\.?|avg\.?|average|typical)\s+)?(?:nutritional\s+(?:information|facts|value)|nutrition\s+(?:facts|information|value)|composition|amount|quantity|qty|values?)\s*\/\s*/i, 'per ')
    .replace(/^(?:(?:approximate|approx\.?|avg\.?|average|typical)\s+)+(?:(?:nutritional\s+(?:information|facts|value)|nutrition\s+(?:facts|information|value)|composition|amount|quantity|qty|values?)\s+)?(?=per\b)/i, '')
    .replace(/(\d)\s*(grams?|gms?\.?|gram|millilit(?:er|re)s?|g|ml)(?=$|[\s)*†‡])/g,
      (_, digit: string, unit: string) => `${digit} ${canonicalMeasureUnit(unit)}`)
    .replace(/^(?:per|each)\s+(?:(?:one|1)\s+)?(?:serv(?:e|ing)|portion)\b/, 'per serving')
    .replace(/\s*\((?:approx\.?|approximate|typical|as\s+(?:packed|sold)|dry|unprepared)\)\s*$/i, '')
    .replace(/\s+(?:approx\.?|approximate)\s*$/i, '')
    .trim();
}

export function comparableBasis(text: string) {
  const basis = nutritionBasisText(text);
  const hundred = /^(?:per\s+|\/\s*)?100\s+(g|ml)(?:\s+(?:(?:of\s+)?(?:powder|product|biscuits?|cookies?|cereals?|food|mix|pack)|as sold|as packed|dry|unprepared))?$/.exec(basis);
  if (hundred) return hundred[1] === 'g' ? 'hundred_g' : 'hundred_ml';
  const ratio = /^(?:g|gm|gms|mg|mcg|ug|µg|μg|kcal|kj|iu)\s*\/\s*100\s+(g|ml)$/.exec(basis);
  if (ratio) return ratio[1] === 'g' ? 'hundred_g' : 'hundred_ml';
  if (basis === 'per serving') return 'serving';
}

export function nutritionBasisKey(text: string) {
  return comparableBasis(text) ?? nutritionBasisText(text);
}
