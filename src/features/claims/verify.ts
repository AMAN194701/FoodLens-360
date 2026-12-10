import { normalized } from '../../../shared/label-text.ts';
import { comparableBasis, nutritionBasisText } from '../../../shared/nutrition-basis.ts';
import { nutrientView, servingBasis, unitScale } from '../../../shared/result-view.ts';
import { ingredientInsights } from '../../../shared/ingredient-intelligence.ts';
import { nutrientKnowledge } from '../../../shared/nutrient-knowledge.ts';
import type { Reading } from '../../../shared/packaged-food.ts';
import type { Nutrient } from '../../../shared/nutrients.ts';
import { comparisonRows, productIdentity } from '../comparison/compare.ts';
import type { ComparisonProduct, SuccessfulScan } from '../comparison/store.ts';
import { comparativeRule, compendium, labelling, noAddedSugar, original, rdaSource, scheduleRules } from './rules.ts';
import type { Basis, Rule } from './rules.ts';

export const outcomes = {
  supported: 'Supported by available evidence',
  discrepancy: 'Potential discrepancy',
  partial: 'Partially supported',
  insufficient: 'Insufficient evidence',
  external: 'Not verifiable from the label alone',
  'no-rule': 'No verified rule available',
};
type Status = keyof typeof outcomes;
type Category = Rule['category'] | 'composition' | 'health' | 'certification' | 'promotional' | 'unclassified';
export const categoryNames: Record<Category, string> = {
  content: 'Nutrient content', absence: 'Nutrient absence', 'non-addition': 'Non-addition', comparative: 'Comparative',
  composition: 'Ingredients and composition', health: 'Health and function', certification: 'Certification',
  promotional: 'General promotion', unclassified: 'Unclassified',
};
const basisNames: Record<Basis, string> = {
  hundred_g: 'per 100 g', hundred_ml: 'per 100 mL', hundred_kcal: 'per 100 kcal', serving: 'per serving', energy_percent: 'of energy',
};
type Claim = {
  wording: string; category: Category; type: string; nutrient?: string; subject?: string; qualifiers: string[];
  numbers: string[]; sources: Reading[]; uncertain: boolean; rule?: Rule;
};
type Evidence = { photo: number; evidence: string };
type Check = { basis: Basis; requirement: string; calculation?: string; status: 'pass' | 'fail' | 'unknown'; evidence: Evidence[] };
export type Assessment = { claim: Claim; status: Status; verdict: string; rule?: Rule; checks: Check[]; evidence: Evidence[];
  reference?: { title: string; url: string }; context?: string };

const phrase = (text: string) => normalized(text).replace(/[-‐‑–]+/g, ' ').replace(/\bfibers?\b/g, 'fibre')
  .replace(/\s+/g, ' ').replace(/[.!*†‡]+$/, '').trim();
const measures: [RegExp, string][] = [
  [/\badded sugars?\b/, 'added_sugars'], [/\bsugars?\b/, 'sugars'], [/\bsodium\b/, 'sodium'],
  [/\bsaturated fat\b/, 'saturated_fat'], [/\btrans fat\b/, 'trans_fat'], [/\bfat\b/, 'fat'],
  [/\bfibre\b/, 'fibre'], [/\bprotein\b/, 'protein'], [/\benergy|\bcalori(?:e|es)\b/, 'energy'],
  [/\biron\b/, 'iron'], [/\bcalcium\b/, 'calcium'], [/\bvitamin ([a-ek])\b/, 'vitamin'],
];
const wordingRule = [...scheduleRules, noAddedSugar];
const bare = /^(?:(?:total|added|saturated|trans|dietary)\s+)?(?:sugars?|fat|energy|calories?|protein|fibre|sodium|cholesterol|ingredients|allergens?|calcium|iron|vitamin [a-z]\d*)(?:\s*\(?(?:mg|g|kcal|kj)\)?)?$/i;

export function classifyClaims(readings: Reading[]): Claim[] {
  const groups = new Map<string, Reading[]>();
  for (const row of readings) {
    if (row.field !== 'marketing_claims' || bare.test(phrase(row.value))) continue;
    const key = normalized(row.value);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].map((sources) => {
    const wording = sources[0]!.value;
    const text = phrase(wording).replace(/\s+(?:for sedentary adults?|for adult (?:men and women|women and men)|as sold)$/, '').replace(/\s+(?:per|in each) (?:100\s*(?:g|ml|kcal)|serv(?:e|ing))$/, '');
    const rule = wordingRule.find(({ wording }) => wording.includes(text));
    const nutrient = rule?.nutrient ?? measures.find(([pattern]) => pattern.test(text))?.[1];
    let category: Category = rule?.category ?? 'unclassified';
    let type = rule?.id ?? 'unclassified';
    let subject: string | undefined;
    if (!rule) {
      if (/\b(less|reduced|lower|more|higher|increased|twice|double|times|as much)\b/.test(text) && nutrient) category = 'comparative';
      else if (/\b(organic|vegan|certified|jaivik bharat|halal|kosher)\b/.test(text)) category = 'certification';
      else if (/\b(supports?|helps?|protects?|good for|improv\w+|maintains?|reduces? (?:the )?risk)\b/.test(text)) category = 'health';
      else if (/\b(no added|without added)\b/.test(text)) category = 'non-addition';
      else if (/\b(no|free|without|zero)\b/.test(text)) category = 'absence';
      else if (/\b(high|low|rich|source of)\b/.test(text)) category = 'content';
      else if (/\b(natural|real|contains|made with|fortified|juice|whole grains?|pure|100\s*%)\b/.test(text)) category = 'composition';
      else category = 'promotional';
      subject = text === 'no palm oil' ? 'palm oil'
        : /^no (?:artificial|synthetic) colou?rs?$/.test(text) ? 'artificial colours'
        : text === 'no preservatives' ? 'preservatives'
        : /\bgluten free\b/.test(text) ? 'gluten' : undefined;
      type = subject ?? (nutrient ? `${category}:${nutrient}` : category);
    }
    const qualifiers = [...new Set(sources.flatMap((item) => item.claimContext?.qualifiers ?? []))];
    const numbers = [...new Set([wording, ...qualifiers].flatMap((text) => text.match(/\b\d+(?:[.,]\d+)?\s*(?:%|mg\b|g\b|kcal\b|ml\b|times\b)/gi) ?? []))];
    const contexts = new Set(sources.map((row) => JSON.stringify(row.claimContext?.qualifiers.map(normalized) ?? [])).values());
    const materiallyDifferent = [...contexts].filter((value) => value !== '[]').length > 1;
    const uncertain = materiallyDifferent || (sources.every((row) => row.claimContext?.uncertain !== false)
      && (sources.some((row) => row.claimContext?.uncertain) || /[*†‡]\s*$/.test(wording)));
    return { wording, category, type, nutrient, subject, qualifiers, numbers, sources, uncertain, rule };
  });
}

const cleanBasis = (text: string) => comparableBasis(text) ?? (/^per 100\s*kcal$/.test(nutritionBasisText(text)) ? 'hundred_kcal' : undefined);
const prepared = /\b(?:as prepared|when prepared|(?:per|in) prepared|reconstitut\w*|as consumed|(?:made|mixed|prepare\w*) with|with (?:milk|water)|dilut\w*)\b/i;
const explicitlyAsSold = /\b(?:as sold|(?:unprepared|dry) (?:product|mix|powder)|(?:of|per 100\s*g) powder)\b/i;
const specialFood = /\b(?:health supplement|nutraceutical|food for special dietary use|food for special medical purpose|infant (?:formula|food)|meal replacement|sports supplement|protein (?:supplement|powder)|for infants)\b/i;
const edibleOil = /\b(?:oil|ghee|vanaspati|edible fat|shortening)\b/i;
type Range = { min: number; max: number; openMin: boolean; openMax: boolean };
const exact = (value: number): Range => ({min:value,max:value,openMin:false,openMax:false});
function interval(value: number, operator: string): Range | undefined {
  if (operator === '≈' || (operator === '<' && value === 0)) return undefined;
  if (operator === '<' || operator === '≤') return {min:0,max:value,openMin:false,openMax:operator==='<'};
  if (operator === '>' || operator === '≥') return {min:value,max:Infinity,openMin:operator==='>',openMax:true};
  return exact(value);
}
function divided(numerator: Range, denominator: Range, factor: number): Range | undefined {
  if (denominator.min <= 0 || !Number.isFinite(denominator.max)) return;
  return {min:numerator.min*factor/denominator.max,max:numerator.max*factor/denominator.min,
    openMin:numerator.min>0 && (numerator.openMin || denominator.openMax),openMax:numerator.openMax || denominator.openMin};
}
const number = new Intl.NumberFormat('en', { maximumSignificantDigits: 5 });
const formatted = (value: number) => number.format(value);
function bound(r: Range, limit: number, operator: '<' | '≤' | '≥'): Check['status'] {
  if (operator === '≥') return r.min >= limit ? 'pass' : r.max < limit || (r.max === limit && r.openMax) ? 'fail' : 'unknown';
  if (operator === '<') return r.max < limit || (r.max === limit && r.openMax) ? 'pass' : r.min >= limit ? 'fail' : 'unknown';
  return r.max <= limit ? 'pass' : r.min > limit || (r.min === limit && r.openMin) ? 'fail' : 'unknown';
}

function amountFor(scan: SuccessfulScan, id: string, basis: Exclude<Basis, 'energy_percent'>, unit: string) {
  const serving = servingBasis(scan.readings, scan.conflicts);
  const get = (entries: Nutrient[]) => basis === 'hundred_kcal'
    ? entries.filter((entry) => cleanBasis(entry.basis) === basis).map((entry) => ({...entry, sources:[entry], calculated:false}))
    : nutrientView(entries, basis, serving);
  const values = get(scan.nutrients).filter((entry) => entry.id === id && entry.value !== null);
  const conflict = scan.nutrientConflicts.flatMap(({sources})=>get(sources)).filter((entry)=>entry.id===id);
  const candidates = id === 'energy' && values.some((entry) => normalized(entry.unit ?? '') === 'kcal')
    ? values.filter((entry) => normalized(entry.unit ?? '') === 'kcal') : values;
  const data = candidates.flatMap((entry) => {
    if (entry.value === null) return [];
    const sourceUnit = unitScale(entry.unit);
    const targetUnit = unitScale(unit);
    const scale = sourceUnit.dimension === targetUnit.dimension ? sourceUnit.scale / targetUnit.scale
      : unit === 'kcal' && sourceUnit.dimension === 'kj' ? 1 / 4.2 : undefined;
    if (scale === undefined) return [];
    const value = Number((entry.value * scale).toPrecision(12));
    return [{ value, operator:entry.operator, sources:entry.sources }];
  });
  const first = data[0];
  const evidence = [...values, ...conflict].flatMap(({sources})=>sources);
  if (conflict.length || !first || !data.every(({value,operator})=>value===first.value && operator===first.operator)) return { evidence };
  return { evidence:[...evidence, ...(values.some(({calculated})=>calculated) ? serving?.sources ?? [] : [])],
    range:interval(first.value,first.operator), text:`${first.operator==='='?'':first.operator}${formatted(first.value)} ${unit}` };
}

const adultReferences: Record<string, {unit: string; min: number; max: number}> = {
  calcium: {unit:'mg',min:1000,max:1000}, iron: {unit:'mg',min:19,max:29}, vitamin_c: {unit:'mg',min:65,max:80},
};
function numeric(scan: SuccessfulScan, claim: Claim, rule: Rule): Assessment {
  const all = [...scan.nutrients, ...scan.nutrientConflicts.flatMap(({sources})=>sources)];
  const identity = scan.readings.filter(({field})=>field==='product_name' || field==='variant' || field==='warnings').map(({value})=>value).join(' ');
  const fail = (status: Status, verdict: string): Assessment => ({claim, rule, status, verdict, checks:[], evidence:[]});
  if (specialFood.test(identity) || (rule.id==='trans_fat-free' && edibleOil.test(identity))) {
    return fail('no-rule', 'This category has separate provisions that FoodLens has not implemented.');
  }
  const full = [claim.wording,...claim.qualifiers].join(' ');
  if (prepared.test(full) || ((scan.readings.some(({field})=>field==='preparation_instructions') || all.some(({basis})=>prepared.test(basis)))
    && !explicitlyAsSold.test(full))) {
    return fail('insufficient','The claim’s preparation basis needs to be linked to the correct nutrition panel. The dry and prepared amounts are kept separate.');
  }
  const density = new Set(all.map(({basis})=>cleanBasis(basis)).filter((basis)=>basis==='hundred_g' || basis==='hundred_ml'));
  const serving = servingBasis(scan.readings,scan.conflicts);
  if (!density.size && serving) density.add(serving.unit==='g'?'hundred_g':'hundred_ml');
  if (density.size>1) return fail('insufficient','The label has both mass and volume readings. FoodLens could not establish which food form the claim describes.');
  const naturalBasis = [...density][0] ?? (all.some(({basis})=>cleanBasis(basis)==='serving') ? 'serving' : undefined);
  const conditions = rule.alternatives.filter((path)=>!path.some(({basis})=>
    (basis==='hundred_g' || basis==='hundred_ml') && naturalBasis && naturalBasis!=='serving' && basis!==naturalBasis));
  const name = rule.nutrient!;
  // Adult reference ranges are used only for explicitly identified general adult claims.
  const adult = /\b(?:sedentary adults?|adult (?:men and women|women and men)|icmr[ -]nin 2020 (?:adult|sedentary))\b/i.test(full);
  const reference = adult ? name==='protein' ? {unit:'g', min:46,max:54} : adultReferences[name] : undefined;
  const qtyUnit = (unit: string)=>unit==='% RDA' ? (name==='protein'?'g':'mg') : unit==='% energy' ? 'g' : unit;
  const paths = conditions.map((path)=>path.map((condition): Check=>{
    const {basis,unit,operator,limit,nutrient=name} = condition;
    const requirement = `${nutrient.replaceAll('_',' ')} ${operator} ${limit} ${unit} ${basisNames[basis]}`;
    const u = qtyUnit(unit);
    const needsEnergy = basis==='hundred_kcal' || basis==='energy_percent';
    const direct = basis==='hundred_kcal' ? amountFor(scan,nutrient,basis,u) : undefined;
    const base = needsEnergy ? naturalBasis : basis;
    const amount = direct?.range ? direct : base ? amountFor(scan,nutrient,base,u) : direct;
    let range = amount?.range;
    let calculation = range ? `${amount?.text} ${basisNames[direct?.range ? 'hundred_kcal' : base!]}` : undefined;
    let evidence = [...(amount?.evidence ?? [])];
    if (range && needsEnergy && !direct?.range && base) {
      const energy = amountFor(scan, 'energy', base, 'kcal');
      const factor = basis==='energy_percent' ? 9 : 1;
      range = energy.range ? divided(range, energy.range, 100*factor) : undefined;
      evidence = [...evidence,...energy.evidence];
      calculation = range ? `${amount?.text}${factor===9?' × 9 kcal/g':''} ÷ ${energy.text} × 100` : 'Readable energy and nutrient amounts on the same basis are needed.';
    }
    if (unit==='% RDA') {
      if (!reference) {
        range = undefined;
        calculation = `${calculation ? calculation+' · ' : ''}The applicable Indian RDA and target group could not be established. A generic printed %DV or %RDA does not establish that reference.`;
      } else if (range) {
        range = divided(range,{...exact(reference.min),max:reference.max},100);
        calculation = `${calculation} ÷ ${reference.min===reference.max?reference.min:`${reference.min}–${reference.max}`} ${reference.unit} RDA × 100`;
      }
    }
    if (calculation && range && (needsEnergy || unit==='% RDA')) {
      calculation += ` = ${formatted(range.min)}${range.min===range.max?'':` to ${formatted(range.max)}`} ${unit}`;
    }
    return {basis,requirement,calculation,status:range ? bound(range,limit,operator) : 'unknown',evidence};
  }));
  const checks = paths.flat();
  const energy = naturalBasis && amountFor(scan,'energy',naturalBasis,'kcal');
  const protein = name==='protein' && naturalBasis && amountFor(scan,'protein',naturalBasis,'g');
  const proteinEnergy = protein && protein.range && energy && energy.range && divided(protein.range,energy.range,400);
  const context = proteinEnergy && proteinEnergy.min===proteinEnergy.max && protein && energy
    ? `${protein.text} protein × 4 kcal/g ÷ ${energy.text} × 100 = ${formatted(proteinEnergy.min)}% of energy. The protein claim uses the RDA conditions below.` : undefined;
  const status = paths.some((path)=>path.every(({status})=>status==='pass')) ? 'supported'
    : paths.length && paths.every((path)=>path.some(({status})=>status==='fail')) ? 'discrepancy'
    : checks.some(({status})=>status==='pass') ? 'partial' : 'insufficient';
  const messages = {
    supported:'The declared values meet at least one applicable nutrition condition.',
    discrepancy:'The declared values fall outside the applicable conditions checked here.',
    partial:'Some declared values meet a condition, but other evidence is still needed.',
    insufficient:'A compatible, unambiguous label value is needed for at least one available verification route.',
  };
  return {claim,rule,status,verdict:messages[status],checks,evidence:context && protein && energy ? [...protein.evidence,...energy.evidence] : [],
    context,reference:reference ? {title:'ICMR–NIN adult RDA table',url:rdaSource}
      : context ? {title:'FSSAI labelling energy factors',url:labelling} : undefined};
}

function nonAddition(scan: SuccessfulScan, claim: Claim): Assessment {
  const rule = noAddedSugar;
  const ingredients = scan.readings.filter(({field})=>field==='ingredients');
  // Only flag clearly declared sugar ingredients. Concentrates and fruit pastes need formulation context.
  const sugarNames = /^(?:(?:cane|brown|table|white|invert(?:ed)?|raw|refined) )?sugars?\b|^(?:sucrose|dextrose|glucose(?: syrup)?|liquid glucose|fructose|maltose|honey|molasses|jaggery|corn syrup|rice syrup|date syrup|maple syrup|sweetened chocolate|sweetened fruit)\b|^(?:jam|jelly)\b(?!.*\bsugar free\b)/i;
  const addedIngredients = ingredientInsights(ingredients).filter(({printed})=>sugarNames.test(phrase(printed)));
  const amounts = (['hundred_g','hundred_ml','serving'] as const).map((basis)=>amountFor(scan,'added_sugars',basis,'g'));
  const knownAdded = amounts.find(({range})=>range && (range.min>0 || (range.min===0 && range.openMin)));
  const declaredZero = amounts.some(({range})=>range?.max===0);
  const naturallyPresent = declaredZero && (['hundred_g','hundred_ml','serving'] as const)
    .some((basis)=>(amountFor(scan,'sugars',basis,'g').range?.min ?? 0)>0);
  const disclosure = claim.qualifiers.some((text)=>/\bcontains naturally occurring sugars\b/.test(phrase(text)));
  const evidence = [...ingredients, ...amounts.flatMap((item)=>item.evidence)];
  const base = {claim,rule,checks:[],evidence};
  if (addedIngredients.length || knownAdded) return {...base,status:'discrepancy',
    verdict:addedIngredients.length ? `The ingredient list declares ${addedIngredients.map(({printed})=>printed).join(', ')}, which appears inconsistent with this claim.`
      : 'The nutrition label declares a positive amount of added sugars.'};
  if (!ingredients.length) return {...base,status:'insufficient',verdict:'The ingredient list is needed. A printed zero alone does not verify this claim.'};
  return {...base,status:declaredZero?'partial':'external',verdict:
    `${declaredZero ? 'The printed zero and readable ingredients do not show a clear added sugar.' : 'The ingredient text alone cannot establish how sugars were added or produced.'} Formulation and process records are needed.${
      naturallyPresent && !disclosure ? ' The photos did not establish the required naturally occurring sugars disclosure.' :
        disclosure ? ' The label includes a naturally occurring sugars disclosure.' : ''}`};
}

const reduced = /\b(?:less|reduced|lower)\b/;
const increased = /\b(?:more|increased|higher|twice|double|times)\b/;
function compare(scan: SuccessfulScan, claim: Claim, products: ComparisonProduct[]): Assessment {
  const rule = comparativeRule;
  const unresolved = (verdict: string): Assessment => ({claim,rule,checks:[],evidence:[],status:'insufficient',verdict});
  const target = claim.qualifiers.map((text)=>/^compared (?:with|to) (.+)$/i.exec(text.trim())?.[1]).find(Boolean)
    ?? /\b(?:compared (?:with|to)|than) (.+)$/i.exec(claim.wording)?.[1];
  if (!target) return unresolved('The label does not identify the reference product. FoodLens will not pick a substitute.');
  const id = productIdentity(scan);
  const targets = products.filter(({source,result})=>{
    if (source || result===scan) return false;
    const named = productIdentity(result);
    // Require a printed name and, when separately declared, the brand and variant.
    const forms = [`${named.brand ?? ''} ${named.name} ${named.variant ?? ''}`, `${named.name} ${named.variant ?? ''}`];
    return named.name!=='Unnamed product' && forms.some((value)=>phrase(value)===phrase(target)) && named.category && id.category===named.category;
  });
  const reference = targets[0];
  if (!reference || targets.length!==1) return unresolved('A single matching scan with the explicitly named reference and a comparable food category is needed.');
  const comparable = ['energy','protein','fibre','fat','sugars','saturated_fat','carbohydrates','sodium'];
  if (!claim.nutrient || !comparable.includes(claim.nutrient)) {
    return {...unresolved('FoodLens has not implemented the comparative rule for this nutrient.'),status:'no-rule'};
  }
  const labelNeedsPreparation = (result: SuccessfulScan) => result.readings.some(({field,value})=>
    (field==='product_name' && (edibleOil.test(value) || /^(?:table |iodi[sz]ed )?salt\b/i.test(value) || specialFood.test(value)))
    || field==='preparation_instructions') || result.nutrients.some(({basis})=>prepared.test(basis));
  if (labelNeedsPreparation(scan) || labelNeedsPreparation(reference.result) || prepared.test([claim.wording,...claim.qualifiers].join(' '))) {
    return unresolved('FoodLens could not confirm compatible food forms for this comparison.');
  }
  const wording = phrase(claim.wording);
  const stated = /\b(\d+(?:[.,]\d+)?)\s*%/.exec(wording)?.[1];
  const multiple = /\b(\d+(?:[.,]\d+)?)\s*times\b/.exec(wording)?.[1];
  const promised = stated ? Number(stated.replace(',','.')) : /\b(twice|double)\b/.test(wording) ? 100 :
    multiple ? (Number(multiple.replace(',','.')) - 1)*100 : undefined;
  const direction = reduced.test(wording) ? -1 : increased.test(wording) ? 1 : 0;
  if (!direction) return unresolved('The printed direction of change could not be interpreted.');
  const match = {id:'claim-subject',result:scan,photoCount:1};
  const readings = (['hundred_g','hundred_ml'] as const).flatMap((basis)=> {
    const row = comparisonRows([match,reference],basis).find(({id,unit})=>id===claim.nutrient
      && (id==='energy'?unit==='kcal':unitScale(unit).dimension==='mass'));
    const [current,other] = row?.cells ?? [];
    if (!row || !current || !other || current.operator!=='=' || other.operator!=='=' || !(other.amount>0)) return [];
    return [{basis,row,current,other}];
  });
  const equal = readings[0];
  if (!equal || readings.length!==1) return unresolved('Both labels need consistent, directly comparable amounts and a nonzero reference.');
  const {basis,row,current,other} = equal;
  const change = (current.amount-other.amount)*direction/other.amount*100;
  const minimum = claim.nutrient==='sodium' ? 25 : 30;
  const pass = change + 1e-9 >= Math.max(minimum,promised ?? 0);
  const evidence = current.sources;
  const referenceName = productIdentity(reference.result).name;
  const check: Check = {basis, status:pass?'pass':'fail', requirement:
    `At least ${minimum}% difference in the claimed direction, plus the printed comparison where measurable.`,
    calculation:`(${formatted(direction<0?other.amount:current.amount)} − ${formatted(direction<0?current.amount:other.amount)}) ${row.unit} ÷ ${formatted(other.amount)} ${row.unit} reference × 100 = ${formatted(change)}% in the claimed direction, ${basisNames[basis]}.`, evidence};
  return {claim,rule,status:pass?'partial':'discrepancy',checks:[check],evidence,
    verdict:pass?'The scanned amounts support the numeric comparison. Product equivalence and placement of the declaration still need review.'
      : 'The scanned amounts appear inconsistent with the claimed difference or regulatory minimum.',
    reference:{title:'FSSAI comparison and disclosure requirements',url:compendium+'#page=3'},
    context:`Reference scan · ${referenceName}: ${other.sources.map(({photo,evidence})=>`Photo ${photo} · ${evidence}`).join(' / ')}`};
}

function labelLimits(scan: SuccessfulScan, claim: Claim): Assessment {
  const base = {claim,checks:[],evidence:[]};
  const text = phrase([claim.wording,...claim.qualifiers].join(' '));
  if (claim.category==='health') {
    const namedNutrient = claim.nutrient ?? (/\bvitamin d\b/.test(text)?'vitamin_d':undefined);
    const role = namedNutrient && scan.nutrients.some(({id})=>id===namedNutrient) ? nutrientKnowledge(namedNutrient) : undefined;
    return {...base,status:'external',verdict:'A label can describe a nutrient function. Evidence about this product and any required approval are needed to establish the claimed benefit.',
      context:role?.role,reference:role?{title:`General nutrition reference · ${role.name}`,url:role.source}:
        {title:'FSSAI health claims · Regulation 7',url:compendium+'#page=4'}};
  }
  if (claim.category==='certification' || claim.subject==='gluten') {
    return {...base,status:'external',verdict:claim.subject==='gluten'
      ? 'Checking a gluten-free claim requires reliable gluten measurements and cross-contact evidence. A package scan cannot establish safety.'
      : 'A printed logo, certificate number or statement is package evidence. The issuing body and scope must be verified independently.'};
  }
  if (claim.subject) {
    const found = ingredientInsights(scan.readings).filter(({printed,info,code}) => claim.subject==='palm oil'
      ? /^(?:refined )?palm (?:oil|olein|stearin)\b/i.test(printed)
      : claim.subject==='artificial colours'
        ? !!code && /^(?:102|110|122|124|127|132|133)$/.test(code) && /colou?r/i.test(info?.category ?? '')
        : /^preservatives?\s*[:([]/i.test(printed) || /preservative/i.test(info?.category ?? ''));
    const evidence = found.flatMap(({sources})=>sources);
    const reference = claim.subject==='palm oil' ? undefined
      : {title:'FSSAI non-addition of additives · Regulation 6(3)',url:compendium+'#page=4'};
    if (found.length) return {...base,evidence,reference,status:'discrepancy',
      verdict:`The package declares ${[...new Set(found.map(({printed,info})=>info?.name ?? printed))].join(', ')}. Review the declaration against the printed claim.`};
    return {...base,reference,status:'external',verdict:'An ingredient list can show a declared ingredient. Carry-over ingredients or production records may be needed to verify absence.'};
  }
  if (claim.category==='composition') return {...base,status:'external',
    verdict:'Verifying this composition claim can require ingredient percentages, sourcing or process records beyond the printed wording.',
    reference:/\b100\s*%/.test(text)
      ? {title:'FSSAI advisory on “100%” labelling',url:'https://fssai.gov.in/upload/advisories/2025/05/683854948c294Advisory%20-%20100_%20claim.pdf'}
      : /\bnatural\b/.test(text) ? {title:'FSSAI conditional claims · Schedule V',url:original+'#page=33'} : undefined};
  return {...base,status:'no-rule',verdict:'FoodLens has no verified check for this wording. The original claim is shown for review.'};
}

export function assessClaims(scan: SuccessfulScan, products: ComparisonProduct[] = []): Assessment[] {
  return classifyClaims(scan.readings).map((claim)=>{
    if (claim.uncertain) return {claim,status:'insufficient',verdict:'The claim or its linked conditions could not be read clearly or disagree across photos.',checks:[],evidence:[]};
    if (claim.rule===noAddedSugar) return nonAddition(scan,claim);
    if (claim.rule) return numeric(scan,claim,claim.rule);
    return claim.category==='comparative' ? compare(scan,claim,products) : labelLimits(scan,claim);
  });
}
