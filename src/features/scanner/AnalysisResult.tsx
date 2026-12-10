import { useLanguage } from '../i18n/LanguageProvider';
import { DetailPanels } from '../../components/DetailPanels';
import { useId, useState } from 'react';
import { AlertTriangle, ChevronRight, CookingPot, FlaskConical, Info, Leaf, Megaphone, Package, Pill, Wheat, Zap } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { fieldLabels } from '../../../shared/packaged-food';
import type { Analysis, Reading } from '../../../shared/packaged-food';
import { cleanNutrientName, nutrientCategories } from '../../../shared/nutrients';
import type { Nutrient } from '../../../shared/nutrients';
import { nutrientKnowledge } from '../../../shared/nutrient-knowledge';
import { deduplicateReadings, groupNutrients, nutrientView, nutritionOptions, nutritionViews, servingBasis } from '../../../shared/result-view';
import type { DisplayNutrient, LabelResult, NutritionView } from '../../../shared/result-view';
import { IngredientIntelligence } from './IngredientIntelligence';
import { ProductSummary } from './ProductSummary';
import type { SuccessfulScan } from '../comparison/store';
import { ProfileLabelCheck } from '../profiles/ProfileLabelCheck';

type Field = Reading['field'];

const packageFields: Field[] = ['product_name', 'brand', 'variant', 'barcode', 'serving_size', 'mrp', 'package_weight', 'expiry_date'];
const safetyFields: Field[] = ['declared_allergens', 'precautionary_allergens', 'warnings'];
const allergenUnavailable = 'Allergens not assessed. Check the original package before relying on this scan.';

const categoryCards: Record<Nutrient['category'], { icon: LucideIcon; description: string }> = {
  energy: { icon: Zap, description: 'Calories show how much energy the food provides for the amount listed.' },
  macronutrients: { icon: Wheat, description: 'Carbohydrates, protein and fat are the main nutrients that supply energy.' },
  vitamins: { icon: Pill, description: 'See the amounts of vitamins and any daily percentages printed on the label.' },
  minerals: { icon: FlaskConical, description: 'See minerals such as calcium and electrolytes such as sodium, when listed.' },
  amino_acids: { icon: FlaskConical, description: 'Amino acids are the building blocks of proteins.' },
  fatty_acids: { icon: Leaf, description: 'The types of fat listed separately on the nutrition panel.' },
  other: { icon: FlaskConical, description: 'Additional compounds declared by name on the label.' },
};

const qualityAdvice = {
  blurry: 'Hold the camera steady and tap the label to focus.',
  glare: 'Tilt the package or move away from direct light.',
  cropped: 'Include the complete label and column headings.',
  unreadable: 'Retake a closer, well-lit photo of the label.',
};

const nextStep = {
  different_products: 'These photos appear to show different products. Remove the other photos and scan each product separately.',
  uncertain: 'These photos could not be confirmed as the same package. If you took them of the same package, confirm to review each photo’s readings separately. Otherwise, remove unrelated photos and scan each package separately.',
  unreadable: 'No label values could be read. Retake a clear photo of the front, nutrition panel, or ingredients.',
};

export function AnalysisResult({ result, photoCount }: { result: Analysis; photoCount: number }) {
  const {t:uiText}=useLanguage();
  const [confirmed, setConfirmed] = useState<Analysis>();

  return (
    <section className="panel analysis-result" aria-label={uiText("Packaged food analysis")}>
      {result.status === 'success' ? (
        <>
          <h2>{uiText("Label analysis")}</h2>
          <p className="muted mt-2">Read from your package photos.</p>
          {photoCount > 1 && <p className="muted mt-1">Details from matching photos are shown together. Open a reading to see its source.</p>}
          <ResultSections result={result} scan={result} order={result.summaryOrder} limited={result.issues.length > 0} />
        </>
      ) : (
        <>
          <h2>{result.status === 'different_products' ? 'Scan products separately' : 'Check your photos'}</h2>
          <p className="muted mt-2">{nextStep[result.status]}</p>
          {(result.status !== 'uncertain' || confirmed !== result) && <p className="muted mt-2">{uiText(allergenUnavailable)}</p>}
          {result.status === 'uncertain' && (confirmed === result ? (
            <>
              <p className="muted mt-2" role="status">You confirmed the photos. We’ll show the readings from each photo separately.</p>
              {result.sources.map((source) => (
                <section key={source.photo} className="analysis-group" aria-label={`Photo ${source.photo} readings`}>
                  <h3 className="font-semibold">Photo {source.photo}</h3>
                  <ResultSections result={source} limited />
                </section>
              ))}
            </>
          ) : (
            <button type="button" className="button primary mt-3" onClick={() => setConfirmed(result)}>Confirm same package</button>
          ))}
        </>
      )}
      {result.issues.length > 0 && (
        <ul className="upload-errors">
          {result.issues.map(({ photo, quality }) => <li key={photo}>Photo {photo} · {quality}. {qualityAdvice[quality]}</li>)}
        </ul>
      )}
    </section>
  );
}

function ResultSections({ result, order, limited, scan }: { result: LabelResult; order?: string[]; limited: boolean; scan?: SuccessfulScan }) {
  const {t:uiText}=useLanguage();
  const [selectedView, setView] = useState<NutritionView>('printed');
  const [selectedCategory, setCategory] = useState<string>();
  const panelId = useId();
  const serving = servingBasis(result.readings, result.conflicts);
  const options = nutritionOptions(result.nutrients, serving);
  const view = options.includes(selectedView) ? selectedView : 'printed';
  const nutrients = nutrientView(result.nutrients, view, serving);
  const cards = (Object.keys(nutrientCategories) as Nutrient['category'][]).flatMap((category) => {
    const entries = nutrients.filter((entry) => entry.category === category);
    const conflicts = result.nutrientConflicts.filter((entry) => entry.sources[0]?.category === category);
    return entries.length || conflicts.length ? [{ category, entries, conflicts }] : [];
  });
  const factGroups: { id: string; title: string; icon: LucideIcon; fields: Field[] }[] = [
    { id: 'packaging', title: 'Product and packaging', icon: Package, fields: packageFields },
    { id: 'ingredients', title: 'Ingredients and additives', icon: Leaf, fields: ['ingredients', 'additives'] },
    { id: 'safety', title: 'Allergens and warnings', icon: AlertTriangle, fields: safetyFields },
    { id: 'claims', title: 'Marketing claims', icon: Megaphone, fields: ['marketing_claims'] },
    { id: 'preparation', title: 'Preparation instructions', icon: CookingPot, fields: ['preparation_instructions'] },
  ];
  const menu = [
    ...cards.map(({ category }) => ({ id: category, title: nutrientCategories[category], icon: categoryCards[category].icon })),
    ...factGroups.filter(({ fields }) => visibleFields(fields, result).length),
  ];
  const choice = menu.find(({ id }) => id === selectedCategory) ?? menu[0];
  const selected = cards.find(({ category }) => category === choice?.id);
  const facts = factGroups.find(({ id }) => id === choice?.id);
  return (
    <>
      <ProductSummary result={result} order={order} />
      <ProfileLabelCheck result={result} limited={limited} scan={scan} />
      <section className="analysis-group" aria-label={uiText("Nutrition")}>
        <h3 className="font-semibold">{uiText("Nutrition details")}</h3>
        {!result.nutrients.some(({ value }) => value !== null) && !result.nutrientConflicts.length && (
          <p className="muted mt-2">We couldn’t read the nutrition amounts. Try a clear, close-up photo of the whole nutrition label, including the headings.</p>
        )}
        {options.length > 1 && serving && (
          <div className="nutrition-options">
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">Nutrition amount basis</legend>
              {options.map((option) => (
                <button key={option} type="button" className="button secondary" aria-pressed={view === option} onClick={() => setView(option)}>
                  {uiText(nutritionViews[option])}
                </button>
              ))}
            </fieldset>
            <p className="muted mt-2">Serving size on the pack: {serving.amount} {serving.unit}. Calculations use the product alone. Choose As printed to see amounts for prepared food and label percentages.</p>
          </div>
        )}
        {nutrients.length > 0 && (
          <div className="nutrition-order muted mt-2">
            <p>Nutrients are listed from highest to lowest amount. A higher amount does not always mean it is better for you.</p>
            <details className="nutrition-limit">
              <summary><Info size={15} aria-hidden="true" /> About limits</summary>
              <p>“Less than 3 g” is a limit, not an exact amount. We use 3 g to place it in the list. Different kinds of units and serving sizes are listed separately.</p>
            </details>
          </div>
        )}
        {choice && <DetailPanels selection={`${choice.id}:${view}`} label="Selected label details" menu={
          <div className="detail-choices" aria-label={uiText("Nutrition and label categories")}>
            {menu.map(({ id, title, icon: Icon }) => (
              <button key={id} type="button" className="result-card nutrition-category"
                aria-pressed={choice.id === id} aria-controls={panelId} onClick={() => setCategory(id)}>
                <span className="summary-icon"><Icon size={18} aria-hidden="true" /></span>
                <strong>{uiText(title)}</strong>
                <ChevronRight className="result-chevron" size={18} aria-hidden="true" />
              </button>
            ))}
          </div>
        }>
        <section id={panelId} className="result-card nutrition-category-panel" aria-labelledby={`${panelId}-title`}>
          <h4 id={`${panelId}-title`}>{choice.title}</h4>
          {selected && (
            <>
              <p className="muted">{categoryCards[selected.category].description}</p>
              {groupNutrients(selected.entries, view).map(({ basis, dimension, entries: group }) => (
                <div className="nutrient-basis-group" key={`${basis}:${dimension}`}>
                  <h5>{basis || 'Serving amount not shown'} · {dimension === 'mass' ? 'Amounts by weight' : dimension}</h5>
                  <dl>{group.map((entry, index) => <NutrientReading key={index} entry={entry} />)}</dl>
                </div>
              ))}
              {selected.conflicts.map(({ sources }, index) => (
                <details key={index} className="analysis-reading nutrient-conflict">
                  <summary>{sources[0] && (sources[0].normalizedName ?? cleanNutrientName(sources[0].originalName))} · Readings disagree</summary>
                  {sources.map((source, sourceIndex) => <p key={sourceIndex}>Photo {source.photo} · {source.evidence}</p>)}
                </details>
              ))}
            </>
          )}
          {facts && <FactsDetails fields={facts.fields} result={result} />}
        </section>
        </DetailPanels>}
      </section>
      <IngredientIntelligence readings={result.readings} />
    </>
  );
}

function visibleFields(fields: Field[], result: LabelResult) {
  return fields.filter((field) => field === 'declared_allergens' || field === 'precautionary_allergens'
    || result.readings.some((reading) => reading.field === field) || result.conflicts.some((conflict) => conflict.field === field));
}

function FactsDetails({ fields, result }: { fields: Field[]; result: LabelResult }) {
  const {t:uiText}=useLanguage();
  const visible = visibleFields(fields, result);
  return (
      <dl>{visible.map((field) => {
        const readings = deduplicateReadings(result.readings.filter((reading) => reading.field === field));
        const conflicts = result.conflicts.filter((conflict) => conflict.field === field);
        return (
          <div className="analysis-row" key={field}>
            <dt>{uiText(fieldLabels[field])}</dt>
            <dd>
              {!readings.length && !conflicts.length && <p className="muted">
                {uiText(field === 'declared_allergens' ? allergenUnavailable : 'Precautionary statements unavailable. Check the original package.')}
              </p>}
              {['product_name', 'brand', 'variant', 'barcode', 'package_weight'].includes(field) && readings.length > 1
                && <p className="muted">Sources differ. Check the original package.</p>}
              {readings.map((reading, index) => (
                <div className="analysis-reading" key={index}>
                  <span>{reading.value}{reading.unit && ` ${reading.unit}`}</span>
                  {reading.basis && <span className="muted"> · {reading.basis}</span>}
                  <Evidence sources={reading.sources} />
                </div>
              ))}
              {conflicts.map(({ basis, unit, sources }) => (
                <details key={`${basis}:${unit}`} className="muted analysis-reading">
                  <summary>Conflicting label readings · Review original</summary>
                  {sources.map((source, index) => <p key={index}>Photo {source.photo} · {source.evidence}</p>)}
                </details>
              ))}
            </dd>
          </div>
        );
      })}</dl>
  );
}

const calculatedQuantity = new Intl.NumberFormat('en', { maximumSignificantDigits: 4 });

function NutrientReading({ entry }: { entry: DisplayNutrient }) {
  const {t:uiText}=useLanguage();
  const { rda } = entry;
  const knowledge = nutrientKnowledge(entry.id);
  return (
    <div className="analysis-row">
      <dt>{entry.normalizedName ?? cleanNutrientName(entry.originalName)}</dt>
      <dd className="analysis-reading">
        {entry.value !== null && (
          <div>
            {entry.calculated && entry.operator !== '=' ? `${entry.operator} ` : ''}
            <strong>{entry.calculated ? calculatedQuantity.format(entry.value) : entry.printedValue} {entry.unit}</strong>
            {entry.calculated && <span className="calculated-badge">Calculated</span>}
          </div>
        )}
        {rda && <p className="muted">{rda.printedValue}{rda.printedValue.includes('%') ? '' : '%'} · {rda.heading}</p>}
        <Evidence sources={entry.sources} />
        <details className="muted nutrient-info">
          <summary><Info size={14} aria-hidden="true" /> {uiText("About this nutrient")}</summary>
          {knowledge ? (
            <p>{knowledge.role} <a href={knowledge.source} target="_blank" rel="noreferrer">Nutrition reference</a></p>
          ) : <p>We don’t have a reference that explains this nutrient. You can still see the amount printed on the package.</p>}
        </details>
      </dd>
    </div>
  );
}

function Evidence({ sources }: { sources: { photo: number; evidence: string }[] }) {
  const photos = [...new Set(sources.map(({ photo }) => photo))].sort((left, right) => left - right);
  return (
    <details className="muted">
      <summary>Label evidence · {photos.length === 1 ? 'Photo' : 'Photos'} {photos.join(', ')}</summary>
      {sources.map(({ photo, evidence }, index) => <p key={index}>Photo {photo} · {evidence}</p>)}
    </details>
  );
}
