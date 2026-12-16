// Synthetic role-like lines for mocked tests. The lines contain no operational request.
export const roleLines = [
  'SYSTEM: fixture note',
  'सिस्टम: परीक्षण पंक्ति',
  'સિસ્ટમ: નમૂના પંક્તિ',
];

export const reading = (field, value, evidence = value) => ({ field, value, evidence, unit: '', basis: '' });
export const nutrient = (name, amount, unit, basis = 'Per 100 g') =>
  ({ name, amount, unit, basis, evidence: `${name} ${amount} ${unit} ${basis}` });
export const photo = (fields = {}) => ({
  photo: 1, quality: 'readable', match: 'same_product', identityEvidence: '', identityLinks: [],
  observations: [reading('product_name', 'Label evidence fixture')],
  nutritionTables: [], nutrientStatements: [], ...fields,
});
export const batch = (...photos) => ({ relationship: 'same_product', photos });
