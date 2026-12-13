import { nutrientQuestion, nutrientReferences, questionDigits, queryNutrient } from './nutrient-question.ts';
import type { CoachTool } from '../../../shared/coach.ts';
import { ingredientInsights, matchesIngredient } from '../../../shared/ingredient-intelligence.ts';
import { nutrientKnowledge } from '../../../shared/nutrient-knowledge.ts';
import { normalized } from '../../../shared/label-text.ts';
import { nutritionViews } from '../../../shared/result-view.ts';
import { buildSummary } from '../../../shared/product-summary.ts';
import { inferredCategory, rankAlternatives } from '../alternatives/rank.ts';
import type { Candidate } from '../alternatives/rank.ts';
import { assessClaims, outcomes } from '../claims/verify.ts';
import { compareIngredients, compareMatches, comparisonBases, comparisonPrice, comparisonRows, productIdentity } from '../comparison/compare.ts';
import type { ComparisonProduct } from '../comparison/store.ts';
import { calculatePortion } from '../nutrition/portion.ts';
import type { PortionUnit } from '../nutrition/portion.ts';
import { allergenReferences, matchProfileAllergens } from '../profiles/allergen-match.ts';
import type { ManualAmount } from '../profiles/match-score.ts';
import { explainCriterion, foodLensMatch } from '../profiles/match-score.ts';
import { allergyLabels, goalLabels } from '../profiles/profiles.ts';
import type { NutritionProfile } from '../profiles/profiles.ts';

type Quote = { photo?: number; evidence: string };
type Source = { title: string; url: string };
type Route = '/history' | '/scanner' | '/comparison' | '/profile';
export type EvidenceAnswer = {
  answer: string; facts?: string[]; evidence?: Quote[]; sources?: Source[]; products?: string[];
  route?: Route; limitation?: string;
};
export type CoachContext = {
  product?: ComparisonProduct; candidates?: Candidate[]; comparison?: ComparisonProduct[];
  profile?: NutritionProfile; corrections?: ManualAmount[];
  knownProducts?: ComparisonProduct[]; knownProfiles?: Pick<NutritionProfile,'id'|'name'>[];
};

const format = new Intl.NumberFormat('en', { maximumSignificantDigits: 6 });
const amount = (value: number) => format.format(value);
const productName = ({ result }: Candidate) => productIdentity(result).name;
const sourceFor = (product: Candidate): Source[] => product.source
  ? [{ title: 'Open Food Facts catalogue record', url: product.source.url }] : [];
const labelSource = (product: ComparisonProduct) => product.source ? 'Open Food Facts catalogue data' : 'Package analysis';
function chooseRows<T extends { id?: string | null; name: string; originalName?: string }>(rows: T[], question: string) {
  const {specific,reference}=nutrientQuestion(question);
  if (!specific) return rows;
  if (!reference) return [];
  const allowAddedForGenericSugar = reference.id === 'sugars' && !/\btotal\b/i.test(question);
  return rows.filter((row)=>{
    if (row.id===reference.id) return true;
    if (allowAddedForGenericSugar && row.id === 'added_sugars') return true;
    const names=[row.name,row.originalName].filter((name):name is string=>!!name);
    return names.some((name)=>normalized(name)===normalized(reference.name)
      || nutrientReferences(name).some(({id})=>id===reference.id));
  });
}

function requestedPortion(question: string): { quantity: number; unit: PortionUnit; label: string } | undefined {
  const digits = questionDigits(question);
  const match = /\b(?:in|per|for|across)\s+(\d+(?:[.,]\d+)?)\s*(grams?|gm|gms|g|ml|m[lℓ]|servings?|portions?|packs?|packages?|pieces?|pcs?)\b/i.exec(digits)
    ?? /\b(\d+(?:[.,]\d+)?)\s*(grams?|gm|gms|g|ml|m[lℓ]|servings?|portions?|packs?|packages?|pieces?|pcs?)\b/i.exec(digits);
  if (!match) return;
  const quantity = Number(match[1]!.replace(',', '.'));
  if (!(quantity > 0) || !Number.isFinite(quantity)) return;
  const raw = match[2]!.toLowerCase();
  if (/^(?:g|gm|gms|grams?)$/.test(raw)) return { quantity, unit: 'g', label: `${amount(quantity)} g` };
  if (/^(?:ml|m[lℓ])$/.test(raw)) return { quantity, unit: 'mL', label: `${amount(quantity)} mL` };
  if (/^(?:servings?|portions?)$/.test(raw)) return { quantity, unit: 'serving', label: `${amount(quantity)} ${quantity === 1 ? 'serving' : 'servings'}` };
  if (/^(?:packs?|packages?)$/.test(raw)) return { quantity, unit: 'package', label: `${amount(quantity)} ${quantity === 1 ? 'pack' : 'packs'}` };
  if (/^(?:pieces?|pcs?)$/.test(raw)) return { quantity, unit: 'piece', label: `${amount(quantity)} ${quantity === 1 ? 'piece' : 'pieces'}` };
}
const range = (min: number, max: number, unit: string, openMin = false, openMax = false) => min === max
  ? `${amount(min)} ${unit}` : max === Infinity ? `${openMin ? '>' : '≥'}${amount(min)} ${unit}`
    : min === 0 ? `${openMax ? '<' : '≤'}${amount(max)} ${unit}` : `${openMin ? '(' : '['}${amount(min)}, ${amount(max)}${openMax ? ')' : ']'} ${unit}`;

function safety(product: ComparisonProduct, profile?: NutritionProfile) {
  const { readings, conflicts } = product.result;
  const warnings = [...readings,...conflicts.flatMap(({sources})=>sources)].filter(({field}) => ['declared_allergens','precautionary_allergens','warnings'].includes(field));
  const match = profile && matchProfileAllergens(profile.allergies, readings);
  return [
    ...warnings.slice(0, 10).map(({field,value}) => `${field === 'declared_allergens' ? 'Declared allergens' : field === 'precautionary_allergens' ? 'Possible cross-contact' : 'Manufacturer warning'} — ${value}`),
    ...(match?.declared.length || match?.ingredients.length ? ['Matches an allergy selected in this profile. A nutrition score cannot override this warning.'] : []),
    ...(match?.precautionary.length ? ['Possible cross-contact matches a selected allergy.'] : []),
    ...(profile?.allergies.length && (match?.incomplete || match?.missing.length || match?.uncertain.length)
      ? ['The available allergen declaration or ingredient information is incomplete. Check the original package.'] : []),
    'The available information cannot establish that a product is allergy-safe.',
  ];
}

export function answerWithEvidence(tool: CoachTool, question: string, context: CoachContext, _now = new Date()): EvidenceAnswer {
  const { product, profile, comparison = [] } = context;
  const goals = profile?.goals ?? [];
  const result = product?.result;
  const scope = product ? { products: [productName(product)], sources: sourceFor(product), route: '/history' as const } : {};
  switch (tool) {
    case 'product': {
      if (!result || !product) return { answer: 'Choose a scanned or saved product so I know which label to read.', route: '/history' };
      const allergies = allergenReferences(question);
      if (allergies.length && /\b(?:allergens?|allergy|contain|traces?)\b|एलर्जी|એલર્જી/u.test(question.toLowerCase())
        && !nutrientReferences(question).length) {
        const label = matchProfileAllergens(allergies,result.readings);
        const direct = [...label.declared,...label.ingredients];
        const hits = [...direct,...label.precautionary,...label.uncertain,...label.absenceClaims];
        const names = (items: typeof hits) => [...new Set(items.map(({allergy})=>allergyLabels[allergy]))].join(', ');
        return {...scope,
          answer: direct.length ? `The available label explicitly names ${names(direct)} or a related ingredient.`
            : label.precautionary.length ? `The label indicates possible cross-contact with ${names(label.precautionary)}.`
            : 'The available label evidence does not establish whether the requested allergen is present.',
          facts: [...(label.precautionary.length && direct.length ? [`Possible cross-contact: ${names(label.precautionary)}.`] : []),
            ...(label.absenceClaims.length ? ['The label includes an absence claim that needs verification.'] : []),
            ...safety(product,profile)],
          evidence: [...hits.flatMap(({sources})=>sources),...label.unresolved],
          limitation: labelSource(product),
        };
      }
      const lookup = nutrientQuestion(question);
      if (lookup.specific && !lookup.reference) return {...scope,answer:'Which nutrient amount would you like to check? Give one name from the label.'};
      const portion = requestedPortion(question);
      if (portion) {
        const calc = calculatePortion(product, { unit: portion.unit, quantity: portion.quantity });
        const matched = chooseRows(calc.nutrients, question).slice(0, 10);
        const warnings = result.readings.filter(({field}) => ['declared_allergens','precautionary_allergens','warnings'].includes(field));
        if (matched.length) {
          return {
            ...scope,
            answer: `In ${portion.label} of ${productName(product)}: ${matched.slice(0, 3).map((item) => `${item.name} is ${item.operator === '=' ? '' : item.operator}${amount(item.amount)} ${item.unit}`).join(', ')}.`,
            facts: [
              ...matched.map((item) => `${item.name} (per ${portion.label}): ${item.operator === '=' ? '' : item.operator}${amount(item.amount)} ${item.unit}`),
              ...safety(product, profile),
            ],
            evidence: [...warnings, ...matched.flatMap((item) => item.sources)],
            limitation: `${labelSource(product)}. Portion estimate scaled proportionally from the declared label basis.`,
          };
        }
        return {
          ...scope,
          answer: calc.reason ?? `Cannot calculate ${lookup.reference?.name ?? 'nutrients'} for ${portion.label} from the available label data.`,
          facts: safety(product, profile),
          evidence: warnings,
          limitation: labelSource(product),
        };
      }
      const summary = lookup.specific ? undefined : buildSummary(result, goals);
      const nutrients = chooseRows(result.nutrients.map((row) => ({ ...row, name: row.normalizedName ?? row.originalName })), question)
        .filter(({ value }) => value !== null).slice(0, 10);
      const wanted=lookup.reference?.name;
      const disputes=wanted ? chooseRows(result.nutrientConflicts.flatMap(({sources})=>sources)
        .map((row)=>({...row,name:row.normalizedName??row.originalName})),question) : [];
      const importantWarnings = safety(product, profile);
      const warnings = result.readings.filter(({field}) => ['declared_allergens','precautionary_allergens','warnings'].includes(field));
      return { ...scope, answer: summary ? `${summary.verdict}. ${summary.overview}`
        : nutrients.length ? `Here are the readable amounts for ${productName(product)}.`
        : `The amount of ${wanted} is unavailable. ${disputes.length
          ? 'The available label readings conflict.' : 'The selected evidence has no readable amount for this nutrient.'}`, facts: [
        ...importantWarnings, ...nutrients.map((item) => `${item.name}: ${item.operator === '=' ? '' : item.operator ?? ''}${amount(item.value!)} ${item.unit ?? ''} · ${item.basis}`),
        ...(summary?.points.slice(0, 3).map(({text}) => text) ?? []),
      ], evidence: [...warnings, ...nutrients, ...disputes], limitation: labelSource(product) };
    }
    case 'match': {
      if (!product || !result) return { answer: 'Choose one product and one nutrition profile to explain its Match Score.', route: '/profile' };
      if (!profile) {
        const summary = buildSummary(result, []);
        return { ...scope, route: '/profile', answer: `${summary.verdict}. ${summary.overview} Choose a nutrition profile in settings to see a personalized Match Score.`,
          facts: [...safety(product), ...summary.points.slice(0, 3).map(({text}) => text)],
          limitation: 'No nutrition profile is attached. Medical suitability and allergy safety require separate assessment.' };
      }
      const score = foodLensMatch(result, goals, context.corrections);
      const sortedCriteria = /\blow\b|\bwhy\b|\breason\b/i.test(question)
        ? [...score.criteria].sort((a, b) => Number(a.impact === 'lowers' || a.impact === 'unavailable') - Number(b.impact === 'lowers' || b.impact === 'unavailable') || (a.impact === 'lowers' ? -1 : 1))
        : score.criteria;
      const limiting = score.criteria.filter(({impact}) => impact === 'lowers').map((criterion) => criterion.label.toLowerCase());
      return { ...scope, answer: score.status === 'scored'
        ? `${score.completeness.percent < 100 ? 'Provisional ' : ''}Match Score: ${score.score}/100.${limiting.length ? ` Main limiting factors: ${limiting.join(', ')}.` : ''}`
        : score.reason,
        facts: [...safety(product, profile), `Goals: ${goals.map((goal) => goalLabels[goal]).join(', ') || 'Balanced nutrition'}.`,
          `${score.completeness.count} of ${score.completeness.total} criteria available · ${score.completeness.percent}% weighted coverage.`,
          ...sortedCriteria.map((criterion) => `${criterion.label}: ${criterion.impact === 'unavailable' ? '' : range(...criterion.amountRange,criterion.unit,criterion.openLow,criterion.openHigh) + (criterion.confirmed ? ' (your correction). ' : '. ')}${explainCriterion(criterion, score.basis, goals)}`),
          ...score.unassessedGoals.map((goal) => `Unassessed goal: ${goalLabels[goal]}.`)],
        evidence: score.criteria.flatMap(({sources}) => sources),
        limitation: `${nutritionViews[score.basis]}. This score measures preference fit. Medical suitability and allergy safety require separate assessment.` };
    }
    case 'ingredient': {
      const code = question.match(/\b(?:ins\s*[-:]?\s*|e\s*[-:]?\s*)(\d{3,4}[a-z]?(?:\([ivx]+\))?)/i)?.[1];
      const lookup = code ? `INS ${code}` : question.replace(/[?!.]+$/, '').replace(/^(?:what (?:is|does|are)|tell me about|explain)\s+/i,'').replace(/\s+mean$/i,'').trim();
      const declared = ingredientInsights(result?.readings ?? []);
      const selected = declared.filter((item) => matchesIngredient(item,lookup)
        || normalized(question).includes(normalized(item.info?.name ?? item.printed)));
      const isGeneralOrFollowup = /which|concern|listed|ingredients in|should i limit|this ingredient|limit/i.test(question);
      const entries = selected.length ? selected : declared.length && isGeneralOrFollowup && !code
        ? [...declared].sort((a,b) => Number(!!b.info?.highlight)-Number(!!a.info?.highlight))
        : ingredientInsights([{ field: code ? 'additives' : 'ingredients', value: lookup, photo: 1, evidence: '', unit: '', basis: '' }]).filter(({info}) => info);
      if (!entries.length) return { answer: 'The reviewed ingredient library could not identify that term. Try the printed name or INS/E code.' };
      const item = entries[0]!;
      return { ...scope, answer: item.info ? `${item.info.name}${item.code ? ` · INS/E ${item.code}` : ''}. ${item.info.purpose} ${item.info.consideration}` :
        `${item.printed} appears in the available declaration. Its identity or effects are uncertain.`,
        facts: [...(item.info ? [item.info.caution] : []), ...entries.slice(1, 6).map(({info,printed}) => info?.name ?? printed)],
        evidence: item.sources.filter(({ evidence }) => evidence), sources: [...(item.info?.references.slice(0, 2) ?? []), ...(scope.sources ?? [])],
        limitation: 'Ingredient identity alone does not establish the amount consumed or individual safety.' };
    }
    case 'education': {
      const knowledge = nutrientKnowledge(queryNutrient(question) ?? '');
      return knowledge ? { answer: knowledge.role, sources: [{ title: `${knowledge.name} reference`, url: knowledge.source }],
        limitation: 'General nutrition education.' } :
        { answer: 'I don’t have a reviewed explanation for that question. Try asking about protein, fibre, total versus added sugars, or a printed ingredient code.' };
    }
    case 'claims': {
      if (!result) return { answer: 'Choose the product whose printed claim you want to review.', route: '/history' };
      const assessments = assessClaims(result, comparison);
      const asked = queryNutrient(question);
      const exact = assessments.filter(({claim}) => normalized(question).includes(normalized(claim.wording)));
      const items = (exact.length ? exact : asked ? assessments.filter(({claim}) => claim.nutrient === asked) : assessments).slice(0, 4);
      return { ...scope, answer: items.length ? 'Here is the evidence behind the printed claim assessment.' : 'No matching printed claim is available in this analysis.',
        facts: items.flatMap(({claim,status,verdict,checks}) => [`“${claim.wording}” · ${outcomes[status]}. ${verdict}`,
          ...checks.slice(0,3).map(({requirement,calculation,status}) => `${requirement} ${calculation ?? ''} (${status === 'unknown' ? 'missing evidence' : status}).`)]),
        sources: items.flatMap(({reference,rule}) => [
          ...(rule ? [{title:`${rule.regulation} · ${rule.clause}`,url:rule.source}] : []), ...(reference ? [reference] : []),
        ]).concat(scope.sources ?? []),
        evidence: items.flatMap(({claim,evidence,checks}) => [...claim.sources,...evidence,...checks.flatMap((check)=>check.evidence)]),
        limitation: 'FoodLens assessments are separate from official compliance decisions.' };
    }
    case 'comparison': {
      if (comparison.length < 2) return { answer: 'Attach the current comparison after adding at least two products.', route: '/comparison' };
      const available = comparisonBases(comparison);
      const requested = /100\s*m[lℓ]/i.test(question) ? 'hundred_ml' : /100\s*g/i.test(question) ? 'hundred_g' : /serving/i.test(question) ? 'serving' : undefined;
      const basis = requested ?? available[0];
      const matches = basis && available.includes(basis) ? compareMatches(comparison, basis, profile) : undefined;
      const prices = /price|cost/i.test(question);
      const ingredients = /ingredients?|additives?/i.test(question);
      const rows = matches && basis ? chooseRows(comparisonRows(comparison, basis), question).slice(0, 6) : [];
      const evidence = rows.flatMap(({cells,disputes}) => [...cells.flatMap((cell) => cell?.sources ?? []), ...disputes.flat()]);
      return { answer: prices ? 'Here are the package prices recorded for the compared products.'
        : ingredients ? 'Here are ingredients identified in the compared products.'
        : !rows.length ? 'No comparable reading for that nutrient and measurement basis is available.'
        : matches?.preferred ? `${matches.preferred.name} has the better-supported Match Score on this basis.` : `Comparison on a shared basis. ${matches?.reason ?? ''}`,
        facts: [...rows.flatMap(({name,cells}) => {
          if (!/\b(?:less|lower|more|higher|lowest|highest)\b/i.test(question)
            || !cells.every((cell) => cell?.operator === '=')) return [];
          const ordered = cells.map((cell,index) => ({ amount: cell!.amount, product: comparison[index]! }))
            .sort((a,b)=>a.amount-b.amount);
          if (/\b(?:more|higher|highest)\b/i.test(question)) ordered.reverse();
          return ordered[0]!.amount===ordered[1]!.amount ? [] :
            [`${productName(ordered[0]!.product)} lists the ${/\b(?:more|higher|highest)\b/i.test(question)?'highest':'lowest'} ${name.toLowerCase()} amount on this basis${matches?.categoriesMatch ? '' : ' (product categories differ)'}.`];
        }), ...comparison.flatMap((item,index) => {
          const price = comparisonPrice(item);
          const formatPrice = (entry: NonNullable<typeof price.printed>) => `${amount(entry.amount)} ${entry.currency}${entry.per100 === undefined ? '' : ` · ${amount(entry.per100)} ${entry.currency} per 100 ${entry.unit}`}`;
          return [`${productName(item)} · ${labelSource(item)}`, ...safety(item, profile),
            ...(prices ? [`Printed MRP: ${price.printed ? formatPrice(price.printed) : 'unavailable'}`,
              `Entered purchase price: ${price.purchase ? formatPrice(price.purchase) : 'unavailable'}`] : []),
            ...(ingredients ? (compareIngredients(comparison)[index] ?? []).slice(0,5).map(({info,printed,shared}) => `${info?.name ?? printed}${shared ? ' · shared' : ''}`) : []),
            ...(!prices && !ingredients ? rows.map(({name,unit,cells}) => {
              const cell = cells[index];
              return `${name}: ${cell ? `${cell.operator === '=' ? '' : cell.operator}${amount(cell.amount)} ${unit}${cell.calculated ? ' (calculated)' : ''}` : 'unavailable'}`;
            }) : [])];
        })], products: comparison.map(productName), evidence, sources: comparison.flatMap(sourceFor), route: '/comparison',
        limitation: !prices && !ingredients && basis ? `${nutritionViews[basis]}. Missing, bounded, or incompatible readings can prevent a reliable preference comparison.` : undefined };
    }
    case 'alternatives': {
      if (!product || !result) return { answer: 'Choose a product before reviewing alternatives.', route: '/history' };
      const category = product.source?.categories.find((item) => item === inferredCategory(result)) || inferredCategory(result);
      if (!category) return { ...scope, answer: 'The category is uncertain. Use the scanner’s Find Alternatives action to select a comparable category.' };
      const ranked = rankAlternatives(result, context.candidates ?? [], category, profile ?? {goals: [], allergies: []});
      const items = ranked.items.slice(0,3);
      return { answer: items.length ? 'These available records meet the evidence and safety checks for alternatives.' :
        'No sufficiently supported alternatives found in saved scans or available catalogue results.',
        facts: items.flatMap((entry) => [`${productName(entry.product)} · ${entry.score}/100 on comparable evidence · ${entry.completeness}% coverage · ${nutritionViews[entry.basis]}.`,
          ...entry.improvements.map(({label,delta,unit,percent}) => `${label}: ${amount(Math.abs(delta))} ${unit} ${delta < 0 ? 'less' : 'more'}${percent === undefined ? '' : ` (${amount(percent)}%)`}.`),
          ...entry.tradeoffs.map(({label,delta,unit}) => `Trade-off: ${amount(Math.abs(delta))} ${unit} ${delta<0?'less':'more'} ${label}.`),
          ...entry.ingredientTradeoffs.map((ingredient) => `Ingredient consideration: ${ingredient}.`)]).concat(
            Object.entries(ranked.rejected).slice(0,4).map(([reason,count]) => `${count} excluded: ${reason}.`)),
        products: items.map(({product}) => productName(product)), sources: items.flatMap(({product}) => sourceFor(product)), route: '/scanner',
        limitation: 'Results use existing evidence. Catalogue entries do not establish local availability.' };
    }
  }
}

export function boundedAnswer(answer: EvidenceAnswer): EvidenceAnswer {
  const urls = new Set<string>();
  return { ...answer, answer: answer.answer.slice(0,800), facts: answer.facts?.slice(0,40).map((text)=>text.slice(0,560)),
    evidence: answer.evidence?.filter(({evidence})=>!!evidence).slice(0,12).map(({photo,evidence})=>({photo,evidence:evidence.slice(0,560)})),
    sources: answer.sources?.filter(({url}) => {
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:' || parsed.username || parsed.password || urls.has(url)) return false;
        urls.add(url);
        return true;
      } catch {return false;}
    }).slice(0,8) };
}
