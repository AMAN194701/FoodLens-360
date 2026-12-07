export const products = [
  { name: 'Rolled oats', energy: 380, protein: 13, fiber: 10, allergens: 'Unknown' },
  { name: 'Wheat flakes', energy: 355, protein: 9, fiber: 6, allergens: 'Example declaration: wheat' },
  { name: 'Rice cereal', energy: 372, protein: 7, fiber: 2, allergens: 'Unknown' },
] as const;

export const nutrition = [
  { name: 'Energy', value: 1240, target: 2000, unit: 'kcal' },
  { name: 'Protein', value: 54, target: 75, unit: 'g' },
  { name: 'Carbohydrates', value: 163, target: 250, unit: 'g' },
  { name: 'Fat', value: 42, target: 65, unit: 'g' },
] as const;

export const groceries = [
  { name: 'Toor dal', pack: '500 g', price: 95 },
  { name: 'Brown rice', pack: '1 kg', price: 110 },
  { name: 'Seasonal vegetables', pack: '1 kg', price: 75 },
] as const;

export const meals = [
  { name: 'Oats and fruit', detail: 'Packaged rolled oats with banana and plain yogurt', energy: '290–360' },
  { name: 'Whole-grain sandwich', detail: 'Packaged whole-grain bread with hummus and sliced vegetables', energy: '420–500' },
  { name: 'Chickpea salad', detail: 'Packaged chickpeas with cucumber, tomato, and lime', energy: '300–380' },
] as const;
