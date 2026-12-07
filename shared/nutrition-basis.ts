import { normalized } from './label-text.ts';

const mass = /^(?:g|gms?\.?|grams?)$/;
const volume = /^(?:ml|millilit(?:er|re)s?)$/;

export function canonicalMeasureUnit(unit: string) {
  const text = normalized(unit);
  if (mass.test(text)) return 'g';
  if (volume.test(text)) return 'ml';
  return text;
}

export function nutritionBasisText(text: string) {
  return normalized(text)
    .replace(/^(?:(?:approximate )?(?:amount|quantity|value))\s*\/\s*/, 'per ')
    .replace(/^(?:approximate )?(?:amount|quantity|value)\s+(?=per\b)/, '')
    .replace(/(\d)\s*(grams?|gms?\.?|millilit(?:er|re)s?|g|ml)(?=$|[\s)])/g,
      (_, digit: string, unit: string) => `${digit} ${canonicalMeasureUnit(unit)}`)
    .replace(/^(?:per|each)\s+(?:(?:one|1)\s+)?serv(?:e|ing)\b/, 'per serving');
}

export function comparableBasis(text: string) {
  const basis = nutritionBasisText(text);
  const hundred = /^(?:per\s+)?100\s+(g|ml)(?:\s+(?:(?:of\s+)?(?:powder|product)|as sold))?$/.exec(basis);
  if (hundred) return hundred[1] === 'g' ? 'hundred_g' : 'hundred_ml';
  if (basis === 'per serving') return 'serving';
}

export function nutritionBasisKey(text: string) {
  return comparableBasis(text) ?? nutritionBasisText(text);
}
