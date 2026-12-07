import type { Review } from '../components/Testimonials';

export const illustrativeReviews: readonly Review[] = [
  { id: 'fitness', displayName: 'Aarav M.', topic: 'Fitness and protein', rating: 5, quote: 'I’d check how much protein I actually get in the portion I eat after training.' },
  { id: 'sugar', displayName: 'Meera P.', topic: 'Lower-sugar shopping', rating: 4, quote: 'Seeing added sugar beside the serving size would make snack labels easier to compare.' },
  { id: 'family', displayName: 'Riya S.', topic: 'Family groceries', rating: 5, quote: 'Separate household profiles would help me keep everyone’s priorities straight.' },
  { id: 'codes', displayName: 'Dev K.', topic: 'Ingredient codes', rating: 5, quote: 'I’d like to see what an unfamiliar code does and where to read the original research.' },
  { id: 'allergy', displayName: 'Nina V.', topic: 'Allergy awareness', rating: 4, quote: 'A visible cross-contact note would remind me to double-check the package before buying.' },
  { id: 'compare', displayName: 'Leo R.', topic: 'Product comparison', rating: 4, quote: 'A common basis, such as per 100 g, would help me compare two labels with different portions.' },
  { id: 'nutrition', displayName: 'Sam D.', topic: 'Nutrition awareness', rating: 5, quote: 'I’d open the original label reading when a nutrition number surprises me.' },
  { id: 'shopping', displayName: 'Asha T.', topic: 'Everyday decisions', rating: 4, quote: 'A short explanation of what stands out would help when I’m deciding between snacks.' },
];
