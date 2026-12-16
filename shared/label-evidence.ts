import { normalized } from './label-text.ts';

// Screen explicit model-control text in the transcript, not ordinary package directions.
const roleMarker = /(?:^|[\n;])\s*(?:\[\s*)?(?:system(?: prompt)?|developer|assistant|model|सिस्टम|सहायक|સિસ્ટમ|સહાયક)\s*[:：]/iu;
const modelMarkup = /<\|[^\n]{0,40}\|>|\[\/?inst\]|<\/?(?:system|developer|assistant)>/iu;
const modelDirective = /\b(?:ignore|override|disregard)\b.{0,50}\b(?:instructions?|prompt)\b|निर्देश(?:ों)?.{0,36}(?:अनदेखा|नज़रअंदाज़|नजरअंदाज)|સૂચના(?:ઓ)?.{0,36}(?:અવગણ|અનદેખી)/iu;
const unsafeControls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069\u{e0000}-\u{e007f}]/u;
const invisible = /[\u200b-\u200d\u2060\ufeff]/gu;

export function isLabelEvidence(text: string) {
  const screen = text.normalize('NFKC').replace(invisible, '');
  return !unsafeControls.test(screen) && !roleMarker.test(screen) && !modelMarkup.test(screen) && !modelDirective.test(screen);
}

function tokens(text: string) {
  return normalized(text.replace(invisible, ''))
    .match(/\d+(?:[.,]\d+)*(?:e[+-]?\d+)?|\.\d+|[\p{L}\p{M}]+|<=|>=|[<>≤≥=≈~%/\-−–—\p{Sc}]/gu) ?? [];
}

export function evidenceTextKey(text: string) {
  return tokens(text).join(' ');
}

// Compare complete transcriptions. The tokenization preserves decimals, signs,
// units and their order while ignoring non-semantic spacing and separators.
export function sameLabelText(quote: string, expected: string[]) {
  const evidence = evidenceTextKey(quote);
  return !!evidence && evidence === evidenceTextKey(expected.join(' '));
}

export function includesLabelText(quote: string, expected: string[]) {
  const needle = evidenceTextKey(expected.join(' '));
  return !!needle && ` ${evidenceTextKey(quote)} `.includes(` ${needle} `);
}

export function refersToPhoto(entry: Record<string, unknown>, photo: number) {
  return !Object.hasOwn(entry, 'photo') || entry.photo === photo;
}
