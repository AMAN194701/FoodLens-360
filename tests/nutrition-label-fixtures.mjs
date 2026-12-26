import { batch, photo, reading } from './label-evidence-fixtures.mjs';

function tableCase(product, headings, headingEvidence, rows, observations = []) {
  return {
    product,
    input: batch(photo({ observations, nutritionTables: [{ headings, headingEvidence, rows: rows.map(
      ([, label, unit, amount, rda, writtenRda = rda]) => ({
        label, unit, cells: [amount, rda], evidence: [label, unit, amount, writtenRda].filter(Boolean).join(' '),
      }),
    ) }] })),
    expected: rows.map(([id, name, unit, amount, rda]) => ({
      id, name, value: amount ? Number.parseFloat(amount) : null,
      unit: amount ? (unit || amount.split(' ').at(-1)) : null,
      basis: headings[amount ? 0 : 1],
      ...(rda && { rda: { heading: headings[1], printedValue: rda, value: Number.parseFloat(rda.replace(/^</, '')) } }),
    })),
  };
}

// Authored production-schema response from photos/Real Juice.jpg and
// ground-truth/real-juice.json in the separate OCR benchmark. The serving line
// in headingEvidence reproduces a full header quote. It is not a column.
const realHeadings = ['Per 100 ml', 'Per Serve %\ncontribution\nto RDA'];
export const realJuice = tableCase('Réal juice', realHeadings,
  'NUTRITIONAL INFORMATION\n(APPROXIMATE VALUES)\nServe Size: 150 ml | Servings per pack: 6.7\n' + realHeadings.join(' | '), [
    ['energy', 'Energy', '', '53 kcal', '4 %'],
    ['protein', 'Protein', '', '0 g', '', '-'],
    ['carbohydrates', 'Carbohydrate', '', '13.1 g', '', '-'],
    ['sugars', 'Total Sugars*', '', '12.6 g', '', '-'],
    ['added_sugars', 'Added Sugars', '', '8.3 g', '25 %'],
    ['fat', 'Total Fat', '', '0 g', '0 %'],
    ['sodium', 'Sodium', '', '0.7 mg', '0.05%'],
    ['iron', 'Iron', '', '0.04 mg', '0.3%#'],
    ['vitamin_c', 'Vitamin C', '', '18 mg', '33.8%#'],
    ['calcium', 'Calcium', '', '1.1 mg', '0.2%#'],
    ['potassium', 'Potassium', '', '33.8 mg', '1.4%#'],
  ], [{ ...reading('serving_size', '150', 'Serve Size: 150 ml'), unit: 'ml' }]);

// Nutrition table only, transcribed from the captured real Gemini response.
// The printed quotes and structured fields are intentionally kept as returned.
export const capturedRealTable = {
  headings: ['Per 100 ml', 'Per Serve % contribution to RDA'],
  headingEvidence: 'Per 100 ml Per Serve % contribution to RDA',
  rows: [
    ['Energy', 'kcal', '53', '4 %', 'Energy 53 kcal 4 %'],
    ['Protein', 'g', '0', '-', 'Protein 0 g -'],
    ['Carbohydrate', 'g', '13.1', '-', 'Carbohydrate 13.1 g -'],
    ['Total Sugars*', 'g', '12.6', '-', 'Total Sugars* 12.6 g -'],
    ['Added Sugars', 'g', '8.3', '25 %', 'Added Sugars 8.3 g 25 %'],
    ['Total Fat', 'g', '0', '0 %', 'Total Fat 0 g 0 %'],
    ['Sodium', 'mg', '0.7', '0.05 %', 'Sodium 0.7 mg 0.05 %'],
    ['Iron', 'mg', '0.04', '0.3%#', 'Iron 0.04 mg 0.3%#'],
    ['Vitamin C', 'mg', '18', '33.8%#', 'Vitamin C 18 mg 33.8%#'],
    ['Calcium', 'mg', '1.1', '0.2%#', 'Calcium 1.1 mg 0.2%#'],
    ['Potassium', 'mg', '33.8', '1.4%#', 'Potassium 33.8 mg 1.4%#'],
  ].map(([label, unit, amount, rda, evidence]) => ({ label, unit, cells: [amount, rda], evidence })),
};

// Authored from photos/parle gold.webp and ground-truth/parle-gold.json.
// The mocked transcription keeps the printed dash in the row quote.
const parleHeadings = ['AMOUNT\nPER 100 g', 'PER SERVE %\nCONTRIBUTION\nTO RDA*'];
const parleGold = tableCase('Parle-G Gold', parleHeadings, parleHeadings.join(' | '), [
  ['energy', 'ENERGY', 'kcal', '462', '4.3'],
  ['protein', 'PROTEIN', 'g', '6.7', '', '-'],
  ['carbohydrates', 'CARBOHYDRATE', 'g', '75.9', '', '-'],
  ['sugars', 'TOTAL SUGARS', 'g', '27.7', '', '-'],
  ['added_sugars', 'ADDED SUGARS', 'g', '26.9', '10.1'],
  ['fat', 'TOTAL FAT', 'g', '14.6', '4.1'],
  ['saturated_fat', 'SATURATED FAT', 'g', '6.8', '5.8'],
  ['trans_fat', 'TRANS FAT', 'g', '0', '0'],
  ['sodium', 'SODIUM', 'mg', '281', '2.6'],
]);

// This particular Horlicks photograph declares six reference percentages and
// no nutrient amounts. Ground truth deliberately has no numeric amounts.
const horlicksHeading = '% RDA^ per Serve (30 g)';
const horlicks = {
  product: 'Horlicks Women’s Plus',
  input: batch(photo({ nutritionTables: [{ headings: [horlicksHeading], headingEvidence: horlicksHeading,
    // The row quotes join the printed name and percentage as separate excerpts.
    rows: [ ['Energy', '5%'], ['Added Sugar*', '0%'], ['Total Fat', '<2%'], ['Saturated Fat', '<2%'],
      ['Trans Fat', '<2%'], ['Sodium', '<10%'] ].map(([label, percentage]) => ({
      label, unit: '', cells: [percentage], evidence: `${label} ${percentage}`,
    })),
  }] })),
  expected: [ ['energy', 'Energy', '5%'], ['added_sugars', 'Added Sugar*', '0%'], ['fat', 'Total Fat', '<2%'],
    ['saturated_fat', 'Saturated Fat', '<2%'], ['trans_fat', 'Trans Fat', '<2%'], ['sodium', 'Sodium', '<10%'] ]
    .map(([id, name, printedValue]) => ({ id, name, value: null, unit: null, basis: horlicksHeading,
      rda: { heading: horlicksHeading, printedValue, value: Number.parseFloat(printedValue.replace(/^</, '')) },
    })),
};

function runningTextCase(product, rows) {
  const basis = 'per 100 g';
  return {
    product,
    // Quote the printed basis and each original clause as separate excerpts.
    input: batch(photo({ nutrientStatements: rows.map(([, name, amount, unit]) => ({
      name, amount, unit, basis, evidence: `(${basis})\n${name} ${amount} ${unit}`,
    })) })),
    expected: rows.map(([id, name, amount, unit]) => ({ id, name, value: Number(amount), unit, basis })),
  };
}

// Verified per-100-g subsets from the corresponding benchmark annotations and
// photographs (Indian Dairy Milk Roast Almond back, not the separate US panel).
const dairyMilk = runningTextCase('Dairy Milk Roast Almond', [
  ['energy', 'Energy', '560', 'kcal'], ['protein', 'Protein', '9.7', 'g'], ['carbohydrates', 'Carbohydrate', '52.7', 'g'],
  ['sugars', 'Total Sugars', '46.7', 'g'], ['added_sugars', 'Added Sugars', '38.1', 'g'], ['fat', 'Total Fat', '35.2', 'g'],
  ['saturated_fat', 'Saturated Fat', '19.1', 'g'], ['trans_fat', 'Trans Fat', '0.1', 'g'], ['sodium', 'Sodium', '104', 'mg'],
]);
const gems = runningTextCase('Gems', [
  ['energy', 'Energy', '468', 'kcal'], ['protein', 'Protein', '3.6', 'g'], ['carbohydrates', 'Carbohydrate', '75.1', 'g'],
  ['sugars', 'Total Sugars', '70.0', 'g'], ['added_sugars', 'Added Sugars', '61.6', 'g'], ['fat', 'Total Fat', '17.5', 'g'],
  ['saturated_fat', 'Saturated Fat', '17.3', 'g'], ['trans_fat', 'Trans Fat', '0.2', 'g'], ['sodium', 'Sodium', '74', 'mg'],
]);

export const nutritionLabelCases = [realJuice, parleGold, horlicks, dairyMilk, gems];
