type NutrientKnowledge = { name: string; role: string; source: string; goal?: string };

const nutritionFacts = 'https://www.fda.gov/food/nutrition-facts-label/how-understand-and-use-nutrition-facts-label';
const medline = 'https://www.medlineplus.gov/ency/article/002458.htm';
const ods = 'https://ods.od.nih.gov/factsheets/';

const knowledge: Record<string, NutrientKnowledge> = {
  calcium: { name: 'Calcium', role: 'Calcium helps build and maintain bones and teeth.', goal: 'more calcium in their diet', source: ods + 'Calcium-Consumer/' },
  vitamin_d: { name: 'Vitamin D', role: 'Vitamin D helps your body absorb calcium, which it needs for strong bones.', goal: 'more vitamin D in their diet', source: ods + 'VitaminD-Consumer/' },
  vitamin_k: { name: 'Vitamin K', role: 'Your body needs vitamin K for normal blood clotting and healthy bones.', goal: 'more vitamin K in their diet', source: ods + 'VitaminK-Consumer/' },
  iron: { name: 'Iron', role: 'Iron helps red blood cells carry oxygen around your body.', goal: 'more iron in their diet', source: ods + 'Iron-Consumer/' },
  magnesium: { name: 'Magnesium', role: 'Magnesium helps your muscles and nerves work normally.', goal: 'more magnesium in their diet', source: ods + 'Magnesium-Consumer/' },
  fibre: { name: 'Fibre', role: 'Fibre can help keep bowel movements regular.', goal: 'more fibre in their diet', source: nutritionFacts },
  protein: { name: 'Protein', role: 'Your body uses protein to build and repair tissues, including muscle.', goal: 'more protein in their diet', source: medline },
  carbohydrates: { name: 'Carbohydrates', role: 'Your body uses carbohydrates for energy.', goal: 'a food that provides carbohydrates for energy', source: medline },
  energy: { name: 'Energy', role: 'Calories measure the energy your body can get from a food.', source: nutritionFacts },
  sugars: { name: 'Total sugars', role: 'Sugars are carbohydrates that the body can use for energy. Total sugars includes naturally present and added sugars.', source: nutritionFacts },
  added_sugars: { name: 'Added sugars', role: 'Added sugars provide energy. This number covers sugars added during processing or preparation.', source: nutritionFacts },
};

export function nutrientKnowledge(id: string): NutrientKnowledge | undefined {
  // These forms share the cited general role. The label's exact name remains visible.
  const key = id.replace(/^vitamin_d[23]$/, 'vitamin_d').replace(/^vitamin_k[12]$/, 'vitamin_k');
  return Object.hasOwn(knowledge, key) ? knowledge[key] : undefined;
}
