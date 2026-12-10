import { nutrientQuestion, nutrientReferences, queryNutrient } from './nutrient-question.ts';
import type { CoachTool } from '../../../shared/coach.ts';
import { ingredientInsights, matchesIngredient } from '../../../shared/ingredient-intelligence.ts';
import { nutrientKnowledge } from '../../../shared/nutrient-knowledge.ts';
import { normalized } from '../../../shared/label-text.ts';
import { nutritionViews } from '../../../shared/result-view.ts';
import { buildSummary } from '../../../shared/product-summary.ts';
import { inferredCategory, rankAlternatives } from '../alternatives/rank.ts';
import type { Candidate } from '../alternatives/rank.ts';
import { basketCost, categoryName, proposalChanges } from '../basket/model.ts';
import type { BasketItem, Basket } from '../basket/store.ts';
import { assessClaims, outcomes } from '../claims/verify.ts';
import { compareIngredients, compareMatches, comparisonBases, comparisonPrice, comparisonRows, productIdentity } from '../comparison/compare.ts';
import type { ComparisonProduct } from '../comparison/store.ts';
import { aggregate, datesInRange, nutrientContribution, shiftDay, targetInsight, trends } from '../nutrition/analytics.ts';
import { calendarDate, localDay, profileEntries } from '../nutrition/store.ts';
import type { Diary } from '../nutrition/store.ts';
import { allergenReferences, matchProfileAllergens } from '../profiles/allergen-match.ts';
import type { ManualAmount } from '../profiles/match-score.ts';
import { explainCriterion, foodLensMatch } from '../profiles/match-score.ts';
import { allergyLabels, goalLabels } from '../profiles/profiles.ts';
import type { NutritionProfile } from '../profiles/profiles.ts';

type Quote = { photo?: number; evidence: string };
type Source = { title: string; url: string };
type Route = '/history' | '/scanner' | '/comparison' | '/basket' | '/nutrition' | '/profile';
export type EvidenceAnswer = {
  answer: string; facts?: string[]; evidence?: Quote[]; sources?: Source[]; products?: string[];
  route?: Route; limitation?: string;
};
export type CoachContext = {
  product?: ComparisonProduct; candidates?: Candidate[]; comparison?: ComparisonProduct[];
  profile?: NutritionProfile; corrections?: ManualAmount[]; diary?: Diary; day?: string; basket?: Basket;
  knownProducts?: ComparisonProduct[]; knownProfiles?: Pick<NutritionProfile,'id'|'name'>[];
  proposal?: { original: Basket; lines: BasketItem[]; status: string; reasons?: string[] };
};

const format = new Intl.NumberFormat('en', { maximumSignificantDigits: 6 });
const amount = (value: number) => format.format(value);
const money = (value: number, currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).format(value / 100);
const productName = ({ result }: Candidate) => productIdentity(result).name;
const sourceFor = (product: Candidate): Source[] => product.source
  ? [{ title: 'Open Food Facts catalogue record', url: product.source.url }] : [];
const labelSource = (product: ComparisonProduct) => product.source ? 'Open Food Facts catalogue data' : 'Package analysis';
function chooseRows<T extends { id?: string | null; name: string; originalName?: string }>(rows: T[], question: string) {
  const {specific,reference}=nutrientQuestion(question);
  if (!specific) return rows;
  if (!reference) return [];
  return rows.filter((row)=>{
    if (row.id===reference.id) return true;
    const names=[row.name,row.originalName].filter((name):name is string=>!!name);
    return names.some((name)=>normalized(name)===normalized(reference.name)
      || nutrientReferences(name).some(({id})=>id===reference.id));
  });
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

export function answerWithEvidence(tool: CoachTool, question: string, context: CoachContext, now = new Date()): EvidenceAnswer {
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
      if (!product || !result || !profile) return { answer: 'Choose one product and one nutrition profile to explain its Match Score.', route: '/profile' };
      const score = foodLensMatch(result, goals, context.corrections);
      return { ...scope, answer: score.status === 'scored' ? `${score.completeness.percent < 100 ? 'Provisional ' : ''}Match Score: ${score.score}/100.` : score.reason,
        facts: [...safety(product, profile), `Goals: ${goals.map((goal) => goalLabels[goal]).join(', ') || 'Balanced nutrition'}.`,
          `${score.completeness.count} of ${score.completeness.total} criteria available · ${score.completeness.percent}% weighted coverage.`,
          ...score.criteria.map((criterion) => `${criterion.label}: ${criterion.impact === 'unavailable' ? '' : range(...criterion.amountRange,criterion.unit,criterion.openLow,criterion.openHigh) + (criterion.confirmed ? ' (your correction). ' : '. ')}${explainCriterion(criterion, score.basis, goals)}`),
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
      const entries = selected.length ? selected : declared.length && /which|concern|listed|ingredients in/i.test(question) && !code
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
          if (!matches?.categoriesMatch || !/\b(?:less|lower|more|higher)\b/i.test(question)
            || !cells.every((cell) => cell?.operator === '=')) return [];
          const ordered = cells.map((cell,index) => ({ amount: cell!.amount, product: comparison[index]! }))
            .sort((a,b)=>a.amount-b.amount);
          if (/\b(?:more|higher)\b/i.test(question)) ordered.reverse();
          return ordered[0]!.amount===ordered[1]!.amount ? [] :
            [`${productName(ordered[0]!.product)} lists the ${/\b(?:more|higher)\b/i.test(question)?'highest':'lowest'} ${name.toLowerCase()} amount on this basis.`];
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
    case 'basket': {
      const basket = context.basket;
      if (!basket?.items.length) return { answer: 'Attach a nonempty grocery basket to review its spending.', route: '/basket' };
      const cost = basketCost(basket.items, basket.currency);
      const price = (value: number) => money(value,basket.currency);
      const budget = basket.budget === undefined ? 'No budget is set.' : !cost.complete ? 'Unknown prices prevent a budget check.'
        : cost.subtotal > basket.budget ? `${price(cost.subtotal-basket.budget)} over budget.` : `${price(basket.budget-cost.subtotal)} of the budget remains.`;
      return { answer: `${cost.complete ? 'Basket total' : 'Known subtotal'}: ${price(cost.subtotal)}. ${budget}`,
        facts: [`${cost.packages} packages · ${cost.missing} items without a usable price.`,
          ...Object.entries(cost.categories).sort((a,b) => b[1]-a[1]).slice(0,6).map(([key,minor]) => `${categoryName(key)}: ${price(minor)} known spending.`)],
        route: '/basket', limitation: 'Basket amounts describe purchases. Prices can be entered by the shopper or read from printed MRP.' };
    }
    case 'optimization': {
      const saved = context.proposal;
      if (!saved || context.basket !== saved.original) return { answer: 'There is no current proposal attached. Run Optimize Basket, then open its proposal in the coach.', route: '/basket' };
      const before = basketCost(saved.original.items,saved.original.currency);
      const after = basketCost(saved.lines,saved.original.currency);
      const formatCost = (value:number) => money(value,saved.original.currency);
      const difference = before.subtotal-after.subtotal;
      return { answer: before.complete && after.complete
        ? `Original: ${formatCost(before.subtotal)}. Proposal: ${formatCost(after.subtotal)}. ${formatCost(Math.abs(difference))} ${difference>=0?'less':'more'}.`
        : 'Unknown prices prevent a reliable savings estimate.', facts: [
        ...saved.lines.flatMap((line,index) => {
          const old = saved.original.items[index];
          return old && old.product.id !== line.product.id ? [`${productName(old.product)} → ${productName(line.product)} · ${line.quantity} packages.`] : [];
        }),
        ...(saved.reasons ?? []),
        ...proposalChanges(saved.original.items,saved.lines).slice(0,6).map((item) => `${item.name}: ${amount(item.original)} → ${amount(item.proposed)} ${item.unit}.`),
      ], route: '/basket', limitation: `Solver status: ${saved.status}. Review changes and approve them in the basket.` };
    }
    case 'diary': case 'trends': case 'contributors': case 'targets': {
      const diary = context.diary;
      if (!profile || !diary) return { answer: 'Choose a household profile and attach its diary before asking about intake or targets.', route: '/nutrition' };
      const specified = question.match(/\b\d{4}-\d{2}-\d{2}\b/g);
      if ((specified && (specified.length > 1 || !calendarDate(specified[0]))) || /last (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|\bago\b/i.test(question)) {
        return { answer: 'Choose an exact date in the coach, or ask for today, yesterday, the last seven days or the last 30 days.', route: '/nutrition' };
      }
      const today = localDay(now);
      const day = specified?.[0] ?? (/yesterday/i.test(question) ? shiftDay(today,-1) : /today/i.test(question) ? today : context.day ?? today);
      const targets = diary.targets[profile.id] ?? [];
      if (tool === 'targets') {
        const selected = chooseRows(targets.map((target) => ({...target,name:target.id.replaceAll('_',' ')})),question);
        return { answer: selected.length ? 'Here are the selected profile’s daily settings.' : 'No matching daily target is configured.',
          facts: selected.slice(0,8).map((target) => `${target.name}: ${target.kind === 'min' ? 'minimum ' + target.low : target.kind === 'max' ? 'maximum ' + target.high : target.low + '–' + target.high} ${target.unit}`), route: '/nutrition' };
      }
      const count = /month|30 days/i.test(question) ? 30 : 7;
      const dates = tool === 'trends' ? datesInRange(shiftDay(day,1-count),day) : [day];
      const expected = new Set(dates);
      const entries = profileEntries(diary,profile.id).filter((entry) => expected.has(entry.day));
      if (!entries.length) return { answer: 'There are no food entries for the selected profile in this period. Intake is unknown.', route: '/nutrition' };
      const logged = new Set(entries.map(({day}) => day)).size;
      const aggregateRows = aggregate(diary,entries).nutrients;
      const lookup=nutrientQuestion(question);
      if (lookup.specific && !lookup.reference) return {answer:'Which nutrient amount would you like to check? Give one nutrient name.',route:'/nutrition'};
      const rows = chooseRows(aggregateRows,question).slice(0,8);
      const missingAsked = /missing|unavailable|incomplete/i.test(question);
      const facts = rows.flatMap((row) => {
        const target = targets.find((item) => item.id === row.id && item.unit === row.unit);
        const total = `${row.name}: ${range(row.minimum,row.maximum,row.unit,row.openMin,row.openMax)} · ${row.covered} of ${row.total} entries.`;
        if (missingAsked) return row.covered < row.total
          ? [`${row.name}: no usable reading in ${row.total-row.covered} of ${row.total} entries.`] : [];
        if (tool === 'contributors') return [total,...nutrientContribution(row).slice(0,3).map(({entry,value,percent}) =>
          `${diary.snapshots[entry.snapshot] ? productName(diary.snapshots[entry.snapshot]!) : 'Logged product'} · ${value.operator === '=' ? '' : value.operator}${amount(value.amount)} ${value.unit}${percent === undefined ? '' : ` (${amount(percent)}% of the recorded total)`} · ${entry.portion.quantity} ${entry.portion.unit}.`)];
        return [total,...(target && tool === 'diary' ? [`${row.name}: ${targetInsight(row,target)}.`] : [])];
      });
      if (missingAsked) {
        for (const target of targets.filter((target) => !aggregateRows.some(({id,unit})=>id===target.id && unit===target.unit)).slice(0,6)) {
          facts.push(`${target.id.replaceAll('_',' ')}: no comparable reading for this target.`);
        }
        if (!facts.length) facts.push('No gaps were found among the displayed nutrients. Other nutrients may be missing from every entry.');
      }
      if (tool === 'trends' && rows[0] && !missingAsked) {
        const metric = rows[0];
        for (const item of trends(diary,entries,dates).filter(({count}) => count).slice(-7)) {
          const row = item.nutrients.find(({id,unit})=>id===metric.id && unit===metric.unit);
          facts.push(`${item.day}: ${row ? range(row.minimum,row.maximum,row.unit,row.openMin,row.openMax) : 'amount missing'}.`);
        }
      }
      return { answer: `${rows.length ? 'Recorded nutrition' : `${lookup.reference?.name ?? 'The requested nutrient'} was unavailable`} · ${logged} of ${dates.length} days logged.`,
        facts, route: '/nutrition', evidence: rows.flatMap(({contributions}) => contributions.slice(0,2).flatMap(({value})=>value.sources)),
        limitation: 'Totals include supported contributions from logged foods. Missing label readings and unlogged meals or days are unknown.' };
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
