import {labelToken} from '../../../shared/allergen-language.ts';
import {normalized} from '../../../shared/label-text.ts';

const terms: [string, string, string][] = [
  ['added_sugars','added sugars','added[ -]sugars?|मिलाई गई शर्करा|अतिरिक्त चीनी|ઉમેરેલી ખાંડ'],
  ['sugars','total sugars','(?:total )?sugars?|चीनी|शर्करा|ખાંડ'],
  ['fibre','fibre','(?:dietary )?fib(?:re|er)|फाइबर|रेशा|ફાઇબર|રેસા'],
  ['protein','protein','proteins?|प्रोटीन|પ્રોટીન'],
  ['sodium','sodium','sodium|सोडियम|સોડિયમ'],
  ['saturated_fat','saturated fat','(?:saturated|sat) fat|संतृप्त वसा|સંતૃપ્ત ચરબી'],
  ['trans_fat','trans fat','trans fat|ट्रांस वसा|ટ્રાન્સ ચરબી'],
  ['fat','fat','(?:total )?fat|वसा|ચરબી'],
  ['energy','energy','calories|energy|kcal|कैलोरी|ऊर्जा|કૅલરી|ઊર્જા'],
  ['carbohydrates','carbohydrates','carbs?|carbohydrates?|कार्बोहाइड्रेट|કાર્બોહાઇડ્રેટ'],
  ['calcium','calcium','calcium|कैल्शियम|કૅલ્શિયમ|કેલ્શિયમ'],
  ['iron','iron','iron|लौह|आयरन|આયર્ન'],
  ['magnesium','magnesium','magnesium|मैग्नीशियम|મેગ્નેશિયમ'],
  ['potassium','potassium','potassium|पोटैशियम|પોટેશિયમ'],
  ['zinc','zinc','zinc|जिंक|ઝિંક'],
  ['iodine','iodine','iodine|आयोडीन|આયોડિન'],
  ['selenium','selenium','selenium|सेलेनियम|સેલેનિયમ'],
  ['phosphorus','phosphorus','phosphorus|फॉस्फोरस|ફોસ્ફરસ'],
  ['cholesterol','cholesterol','cholesterol|कोलेस्ट्रॉल|કોલેસ્ટેરોલ'],
  ['label:caffeine','caffeine','caffeine|कैफीन|कैफ़ीन|કૅફીન|કેફીન'],
  ['thiamine','thiamine','thiamine|थायमिन|થાયમિન'],
  ['riboflavin','riboflavin','riboflavin|राइबोफ्लेविन|રાઇબોફ્લેવિન'],
  ['niacin','niacin','niacin|नियासिन|નિયાસિન'],
  ['biotin','biotin','biotin|बायोटिन|બાયોટિન'],
  ['folate','folate','folate|फोलेट|ફોલેટ'],
  ['vitamin_b12','vitamin B12','cobalamin|कोबालामिन|કોબાલામિન'],
];
const referencePatterns = terms.map(([id,name,pattern])=>({id,name,pattern:labelToken(pattern)}));
const vitamin = labelToken('(?:vitamin|विटामिन|વિટામિન)[ -]*(?:([acdek])|(?:b|बी|બી)[ -]*(\\d{1,2}))|b(12)');
const amountQuestion = /\b(?:how (?:much|many)|amount of|quantity of|level of|content of)\b|कितन[ाीे]|मात्रा|કેટલ[ુંાી]|માત્રા/iu;
const presenceQuestion = /\b(?:does|do)\b.+?\b(?:contain|have|list|declare)\s+(.+?)[?!.]*$/iu;
const regionalFollowup = /^(?:और|તથા|અને)\s+/u;
const englishFollowup = /^(?:and\b|what about\b|how about\b)/iu;
export const nutrientFollowup = (question:string) => regionalFollowup.test(question) || englishFollowup.test(question);

export function questionDigits(question: string) {
  return normalized(question).replace(/[०-९૦-૯]/g,(digit)=>{
    const code=digit.codePointAt(0)!;
    return String(code-(code>=0x0ae6?0x0ae6:0x0966));
  });
}

export function nutrientReferences(question: string) {
  const text = questionDigits(question);
  const found = referencePatterns.flatMap(({id,name,pattern})=>[...text.matchAll(pattern)].map((match)=>({id,name,from:match.index,to:match.index+match[0].length})));
  for (const match of text.matchAll(vitamin)) {
    const code=match[1] ?? `b${match[2] ?? match[3]}`;
    found.push({id:`vitamin_${code}`,name:`vitamin ${code.toUpperCase()}`,from:match.index,to:match.index+match[0].length});
  }
  return [...new Map(found.filter((hit)=>!found.some((other)=>other.from<=hit.from&&other.to>=hit.to
    && other.to-other.from>hit.to-hit.from)).map(({id,name})=>[id,{id,name}])).values()];
}

export function nutrientQuestion(question: string) {
  const references = nutrientReferences(question);
  if (references.length === 1) return {specific:true,reference:references[0]};
  if (references.length > 1) return {specific:true};
  const text = questionDigits(question);
  const presence=presenceQuestion.exec(text);
  const explicit = amountQuestion.test(text) || nutrientFollowup(text) || !!presence;
  if (!explicit) return {specific:false};
  const subject = presence?.[1]?.trim() ?? text.match(/^(?:how (?:much|many)|(?:the )?(?:amount|quantity|level|content) of|and|what about|how about|और|અને)\s+(.+?)(?=\s+(?:is|are|does|do|did|have|has|per|in|on|this|that|was|were)\b|[?!.]|$)/iu)?.[1]?.trim();
  if (!subject || /^(?:it|that|this|there|the|any|my|food|nutrition|nutrients?|vitamins?(?: b)?|minerals?|grams?|milligrams?|is|are|do|does|did|have|has|was|were|per|show)\b/iu.test(subject)) return {specific:true};
  const slug = subject.replace(/[^\p{L}\p{M}\p{N}]+/gu,'_').replace(/^_|_$/g,'');
  return slug ? {specific:true,reference:{id:`label:${slug}`,name:subject}} : {specific:true};
}

export function queryNutrient(question: string) {
  return nutrientQuestion(question).reference?.id;
}
