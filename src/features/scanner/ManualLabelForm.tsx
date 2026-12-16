import { useRef, useState } from 'react';
import type { ComponentProps, FormEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { Panel } from '../../components/ui';
import { useLanguage } from '../i18n/LanguageProvider';
import { categoryOptions } from '../alternatives/Alternatives';
import { allergyLabels } from '../profiles/profiles';
import { analyzeManualLabel, manualBases } from '../../../shared/packaged-food';
import type { ManualAnalysis, ManualLabel, ManualNutrient } from '../../../shared/packaged-food';
import { enteredDecimal } from '../../../shared/nutrition-basis';
import { enteredNutrient } from '../../../shared/nutrients';
import { ResultCollapsible } from './ResultCollapsible';

const main = [
  ['Energy', ['kcal', 'kJ']],
  ['Total sugars', ['g']],
  ['Added sugars', ['g']],
  ['Sodium', ['mg', 'g']],
  ['Salt', ['g']],
  ['Total fat', ['g']],
  ['Saturated fat', ['g']],
  ['Protein', ['g']],
] as const;
const more = [
  ['Carbohydrates', ['g']], ['Fibre', ['g']], ['Trans fat', ['g']], ['Cholesterol', ['mg']],
  ['Calcium', ['mg']], ['Iron', ['mg']], ['Potassium', ['mg']], ['Vitamin C', ['mg']], ['Vitamin B12', ['mcg']],
] as const;
const operators = [
  ['=', 'Exact amount'], ['<', 'Less than'], ['≤', 'At most'],
  ['>', 'More than'], ['≥', 'At least'], ['≈', 'About'],
] as const;
type Row = ManualNutrient & { id: string; operator: (typeof operators)[number][0]; units?: readonly string[]; writtenPrefix?: string };
const initialRows: Row[] = [...main, ...more].map(([name, units]) => ({
  id: name, name, amount: '', unit: units[0], operator: '=' as const, unsure: false, units,
}));
const errorText = 'Enter a nutrient name, a valid amount, and a unit, or choose “Not sure”.';

function ManualSelect(props: ComponentProps<'select'>) {
  return <span className="manual-label-select">
    <select {...props} className="field" />
    <ChevronDown size={16} aria-hidden="true" />
  </span>;
}

function restoreRows(nutrients: ManualNutrient[]) {
  const remaining = [...nutrients];
  function restore(nutrient: ManualNutrient, id: string, units?: readonly string[]): Row {
    const match = /^(<=|>=|[<>=≤≥~≈])\s*/u.exec(nutrient.amount);
    const sign = match?.[1];
    const operator = sign === '<=' ? '≤' : sign === '>=' ? '≥' : sign === '~' ? '≈'
      : operators.find(([value]) => value === sign)?.[0] ?? '=';
    return { ...nutrient, id, units, operator, writtenPrefix: match?.[0], amount: nutrient.amount.slice(match?.[0].length ?? 0) };
  }
  const presets = initialRows.map((row) => {
    const index = remaining.findIndex(({ name, unit }) => name === row.name && row.units?.includes(unit));
    const stored = index < 0 ? undefined : remaining.splice(index, 1)[0];
    return stored ? restore(stored, row.id, row.units) : row;
  });
  return [...presets, ...remaining.map((nutrient, index) => restore(nutrient, 'custom-' + (index + 1)))];
}

export function ManualLabelForm({ initialLabel, onAnalyze, onExit }: {
  initialLabel?: ManualLabel; onAnalyze: (analysis: ManualAnalysis) => void; onExit: () => void;
}) {
  const {t} = useLanguage();
  const [name, setName] = useState(initialLabel?.name ?? '');
  const [category, setCategory] = useState(initialLabel?.category ?? '');
  const [basis, setBasis] = useState<ManualLabel['basis'] | ''>(initialLabel?.basis ?? '');
  const [servingAmount, setServingAmount] = useState(initialLabel?.serving?.amount ?? '');
  const [servingUnit, setServingUnit] = useState<'g' | 'mL' | ''>(initialLabel?.serving?.unit ?? '');
  const [rows, setRows] = useState(() => initialLabel ? restoreRows(initialLabel.nutrients) : initialRows);
  const [ingredients, setIngredients] = useState(initialLabel?.ingredients ?? '');
  const [contains, setContains] = useState(initialLabel?.contains ?? []);
  const [mayContain, setMayContain] = useState(initialLabel?.mayContain ?? []);
  const [statementRead, setStatementRead] = useState(initialLabel?.statementRead ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const nextId = useRef(initialLabel?.nutrients.length ?? 0);
  const formError = useRef<HTMLParagraphElement>(null);

  function update(id: string, patch: Partial<Row>) {
    setRows((old) => old.map((row) => row.id === id ? { ...row, ...patch } : row));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!basis) nextErrors.basis = 'Choose how the amounts are listed.';
    const serving = enteredDecimal(servingAmount);
    if (basis === 'serving' && (!serving || !Number.isFinite(Number(serving)) || Number(serving) <= 0 || !servingUnit)) {
      nextErrors.serving = 'Enter a serving size greater than zero and choose its unit.';
    }
    const nutrients = rows.flatMap(({ id, name: nutrient, amount: typed, unit, operator, unsure, writtenPrefix }) => {
      if (!typed.trim() && !unsure && (!id.startsWith('custom-') || !nutrient.trim())) return [];
      const amount = typed.trim() ? (writtenPrefix ?? (operator === '=' ? '' : operator)) + typed.trim() : '';
      if (!nutrient.trim() || (!amount && !unsure)
          || (amount && !enteredNutrient(nutrient.trim(), amount, unit, basis ? manualBases[basis] : manualBases.hundred_g))) nextErrors[id] = errorText;
      return [{ name: nutrient, amount, unit, unsure }];
    });
    const result = basis && !Object.keys(nextErrors).length && analyzeManualLabel({
      name, category, basis, ingredients, contains, mayContain, statementRead, nutrients,
      ...(basis === 'serving' && servingUnit && { serving: { amount: servingAmount, unit: servingUnit } }),
    });
    if (!result) {
      nextErrors.form = Object.keys(nextErrors).length ? 'Review the highlighted fields.' : 'Enter at least one nutrient, ingredient, or allergen.';
      setErrors(nextErrors);
      requestAnimationFrame(() => formError.current?.focus());
      return;
    }
    setErrors({});
    onAnalyze(result);
  }

  function nutrientField(row: Row) {
    const errorId = 'manual-error-' + row.id.replaceAll(' ', '-');
    const unitId = 'manual-unit-' + row.id.replaceAll(' ', '-');
    const error = errors[row.id];
    return <fieldset key={row.id} className="min-w-0 rounded-lg border p-3">
      <legend className="px-1 font-bold text-[var(--dark-green)]">{row.units ? t(row.name) : t('Custom nutrient')}</legend>
      {!row.units && <label className="field-label">{t('Name on the label')}
        <input className="field" maxLength={200} value={row.name} onChange={(event) => update(row.id, { name: event.target.value })} />
      </label>}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="field-label">{t('How the amount is written')}
          <ManualSelect value={row.operator} onChange={(event) => update(row.id, { operator: event.target.value as Row['operator'], writtenPrefix: undefined })}>
            {operators.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
          </ManualSelect>
        </label>
        <label className="field-label">{t('Amount')}
          <input className="field" type="text" inputMode="decimal" maxLength={60}
            aria-label={t('{nutrient} amount', { nutrient: row.units ? t(row.name) : row.name || t('Custom nutrient') })}
            aria-invalid={!!errors[row.id] || undefined} aria-describedby={errors[row.id] ? errorId : undefined}
            value={row.amount} onChange={(event) => update(row.id, { amount: event.target.value })} />
        </label>
      </div>
      {row.units && row.units.length === 1
        ? <p className="muted mt-1">{t('Unit')}: {row.unit}</p>
        : <label className="field-label mt-2" htmlFor={unitId}>{t('Unit')}
          {row.units ? <ManualSelect id={unitId} aria-label={t('Unit')} value={row.unit} onChange={(event) => update(row.id, { unit: event.target.value })}>
            {row.units.map((unit) => <option key={unit}>{unit}</option>)}
          </ManualSelect> : <input className="field" id={unitId} list="manual-units" maxLength={40} value={row.unit}
            onChange={(event) => update(row.id, { unit: event.target.value })} />}
        </label>}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <label><input type="checkbox" checked={row.unsure} onChange={(event) => update(row.id, { unsure: event.target.checked })} /> {t('Not sure')}</label>
        {!row.units && <button className="button secondary" type="button"
          onClick={() => setRows((old) => old.filter(({ id }) => id !== row.id))}>{t('Remove nutrient')}</button>}
      </div>
      {error && <p className="upload-errors" id={errorId}>{t(error)}</p>}
    </fieldset>;
  }

  function allergens(title: string, selected: string[], setSelected: (items: string[]) => void) {
    return <fieldset className="min-w-0">
      <legend className="font-semibold">{t(title)}</legend>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {Object.values(allergyLabels).map((allergy) => <label className="flex min-w-0 items-start gap-2" key={allergy}>
          <input className="mt-1" type="checkbox" checked={selected.includes(allergy)} onChange={(event) => {
            setSelected(event.target.checked ? [...selected, allergy] : selected.filter((item) => item !== allergy));
          }} />
          {t(allergy)}
        </label>)}
      </div>
    </fieldset>;
  }

  return <Panel className="capture-panel capture-panel--scanner">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2>{t(initialLabel ? 'Edit label values' : 'Enter label values')}</h2>
      <button className="button secondary" type="button" onClick={onExit}>{t(initialLabel ? 'Cancel' : 'Back to photos')}</button>
    </div>
    <p className="muted mt-2">{t('Copy the numbers from the pack. Leave a box blank if the amount is missing.')}</p>
    <form className="mt-3 grid gap-4" onSubmit={submit} noValidate>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="field-label">{t('Product name (optional)')}
          <input className="field" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="field-label">{t('Category (optional)')}
          <ManualSelect value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">{t('Choose a category')}</option>
            {categoryOptions.map(({ tag, name: option }) => <option key={tag} value={option}>{t(option)}</option>)}
            {category && !categoryOptions.some(({ name: option }) => option === category) && <option value={category}>{category}</option>}
          </ManualSelect>
        </label>
      </div>
      <fieldset>
        <legend className="font-semibold">{t('How does the pack list the amounts?')}</legend>
        <div className="mt-2 flex flex-wrap gap-3">
          {Object.entries(manualBases).map(([key, label]) => <label key={key}>
            <input name="manual-basis" type="radio" checked={basis === key} aria-describedby={errors.basis ? 'manual-basis-error' : undefined}
              onChange={() => setBasis(key as ManualLabel['basis'])} /> {t(label)}
          </label>)}
        </div>
        {errors.basis && <p className="upload-errors" id="manual-basis-error">{t(errors.basis)}</p>}
        {basis === 'serving' && <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="field-label">{t('Serving size')}
            <input className="field" type="text" inputMode="decimal" maxLength={60} aria-invalid={!!errors.serving || undefined}
              aria-describedby={errors.serving ? 'manual-serving-error' : undefined} value={servingAmount}
              onChange={(event) => setServingAmount(event.target.value)} />
          </label>
          <label className="field-label">{t('Serving unit')}
            <ManualSelect aria-label={t('Serving unit')} value={servingUnit} aria-describedby={errors.serving ? 'manual-serving-error' : undefined}
              onChange={(event) => setServingUnit(event.target.value as typeof servingUnit)}>
              <option value="">{t('Choose a unit')}</option><option>g</option><option>mL</option>
            </ManualSelect>
          </label>
          {errors.serving && <p className="upload-errors col-span-2" id="manual-serving-error">{t(errors.serving)}</p>}
        </div>}
      </fieldset>
      <h3>{t('Key numbers')}</h3>
      <div className="grid gap-3 md:grid-cols-2">{rows.slice(0, main.length).map(nutrientField)}</div>
      <ResultCollapsible title={t('More nutrients')} summary={t('Carbohydrates, fibre, vitamins and more')}>
        <div className="grid gap-3 md:grid-cols-2">{rows.slice(main.length).map(nutrientField)}</div>
        <datalist id="manual-units">{['g', 'mg', 'mcg', 'kcal', 'kJ', 'IU', 'mmol', 'mEq'].map((unit) => <option key={unit} value={unit} />)}</datalist>
        <button className="button secondary mt-3" type="button" disabled={rows.length >= 150}
          onClick={() => {
            const id = 'custom-' + ++nextId.current;
            setRows((old) => [...old, { id, name: '', amount: '', unit: '', operator: '=', unsure: false }]);
          }}>{t('Add a nutrient')}</button>
      </ResultCollapsible>
      <ResultCollapsible title={t('Ingredients (optional)')} summary={t('Separate ingredients with commas')}>
        <label className="field-label">{t('Ingredients')}
          <textarea className="field" aria-label={t('Ingredients')} rows={4} maxLength={3500} value={ingredients} onChange={(event) => setIngredients(event.target.value)} />
        </label>
      </ResultCollapsible>
      <section aria-labelledby="manual-allergens-title">
        <h3 id="manual-allergens-title">{t('Allergens')}</h3>
        <fieldset className="mt-2">
          <legend>{t('Did you read the allergen statement on the pack?')}</legend>
          <div className="mt-2 flex gap-4">
            <label><input type="radio" name="manual-statement" checked={statementRead === true} onChange={() => setStatementRead(true)} /> {t('Yes')}</label>
            <label><input type="radio" name="manual-statement" checked={statementRead === false} onChange={() => setStatementRead(false)} /> {t('No')}</label>
          </div>
        </fieldset>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          {allergens('Contains', contains, setContains)}
          {allergens('May contain / cross-contact', mayContain, setMayContain)}
        </div>
      </section>
      {errors.form && <p ref={formError} tabIndex={-1} role="alert" className="upload-errors">{t(errors.form)}</p>}
      <div><button className="button primary" type="submit">{t(initialLabel ? 'Save changes' : 'Check entered values')}</button></div>
    </form>
  </Panel>;
}
