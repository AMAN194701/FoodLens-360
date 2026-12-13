const efsa = (code: string, doi: string) => ({
  title: `EFSA assessment of E${code}`, url: `https://doi.org/10.2903/j.efsa.${doi}`, reviewed: '2026-12-06',
});
const euWarning = { title: 'EU food additives rules · Annex V', url: 'https://eur-lex.europa.eu/eli/reg/2008/1333/2026-08-18/eng', reviewed: '2026-12-06' };
const euColourCaution = 'In the EU, most foods with this colour carry an activity and attention warning for children. The rule does not establish that this dye alone caused the effects.';

export const additiveEvidence = {
  '102': {
    purpose: 'Tartrazine, also called Yellow 5, gives foods a bright lemon-yellow colour.',
    consideration: 'EFSA found that a small proportion of people can react even at amounts within its intake guideline. ' + euColourCaution,
    caution: 'People with a known reaction to Yellow 5 and families checking the EU label.',
    concern: 'Possible sensitivity concern', references: [efsa('102', '2009.1331'), euWarning],
  },
  '110': {
    purpose: 'Sunset Yellow FCF adds an orange-yellow colour to drinks, sweets and other foods.',
    consideration: 'EFSA revised its daily intake guideline after reviewing additional data in 2014. ' + euColourCaution,
    caution: 'Families checking the EU warning or people who already avoid Yellow 6.',
    concern: 'Evidence depends on exposure', references: [efsa('110', '2014.3765'), euWarning],
  },
  '122': {
    purpose: 'Azorubine, also called carmoisine, adds a red to maroon colour.',
    consideration: 'EFSA refined its exposure estimates using European food use and consumption data in 2015. ' + euColourCaution,
    caution: 'Families checking the EU warning and people who already avoid carmoisine.',
    concern: 'Evidence depends on exposure', references: [efsa('122', '2015.4072'), euWarning],
  },
  '124': {
    purpose: 'Ponceau 4R is a synthetic red colour used to give foods a bright scarlet appearance.',
    consideration: 'After the EU lowered or removed limits for several food categories, EFSA’s 2015 estimates were below its intake guideline. ' + euColourCaution,
    caution: 'Families checking the EU warning and people who already avoid Ponceau 4R.',
    concern: 'Evidence depends on exposure', references: [efsa('124', '2015.4073'), euWarning],
  },
  '132': {
    purpose: 'Indigo carmine, also called indigotine or Blue 2, gives foods a deep blue shade.',
    consideration: 'In 2023, EFSA confirmed its daily intake guideline for material meeting its proposed purity specifications. The scan cannot establish purity or dietary exposure.',
    caution: 'People who already avoid indigotine can look for 132 or Blue 2 on the label.',
    concern: 'Evidence depends on exposure', references: [efsa('132', '2023.8103')],
  },
  '133': {
    purpose: 'Brilliant Blue FCF, also called Blue 1, gives foods and drinks a bright blue shade.',
    consideration: 'EFSA’s refined 2010 exposure estimates at reported food-use levels were below its daily intake guideline. This does not determine how much is in the scanned product.',
    caution: 'People who already avoid Blue 1 can check the label for either name.',
    concern: 'Evidence depends on exposure', references: [efsa('133', '2010.1853')],
  },
  '414': {
    purpose: 'Gum arabic, or acacia gum, comes from acacia trees and helps flavours stay dispersed and coatings hold together.',
    consideration: 'EFSA found no safety concern at the estimated exposures for the uses it evaluated. Large amounts can cause digestive discomfort, including gas.',
    caution: 'People who notice digestive discomfort after consuming large amounts of acacia gum.',
    concern: 'Evidence depends on exposure', references: [efsa('414', '2017.4741')],
  },
  '442': {
    purpose: 'Ammonium phosphatides are fat-derived emulsifiers used to help chocolate flow during manufacture.',
    consideration: 'In 2016, EFSA found no safety concern at the permitted and reported uses it assessed. The code alone does not show the amount or the fat source.',
    caution: 'People who need to check the origin of ingredient fats can ask the manufacturer.',
    concern: 'Evidence depends on exposure', references: [efsa('442', '2016.4597')],
  },
  '476': {
    purpose: 'Polyglycerol polyricinoleate (PGPR) helps chocolate flow, so it can be moulded or used as a coating.',
    consideration: 'EFSA set a daily intake guideline after reviewing long-term toxicity data and reassessed exposure for additional uses in 2022. A label with no dose cannot be compared with that guideline.',
    caution: 'People tracking PGPR intake need concentration and serving information.',
    concern: 'Evidence depends on exposure', references: [efsa('476', '2022.7294')],
  },
  '903': {
    purpose: 'Carnauba wax is a plant wax used to give products such as sweets a smooth, glossy surface.',
    consideration: 'EFSA found no concern at the authorised uses it assessed. It did not set a daily intake guideline because long-term toxicity data were limited.',
    caution: 'Anyone who specifically avoids this wax can look for carnauba or 903.',
    concern: 'Evidence depends on exposure', references: [efsa('903', '2012.2880')],
  },
  '950': {
    purpose: 'Acesulfame potassium (Acesulfame K) is a high-intensity non-sugar sweetener used to add sweetness without sugar calories.',
    consideration: 'In 2025, EFSA set an acceptable daily intake of 15 mg/kg body weight per day and found no safety concern at estimated dietary exposures. Separately, WHO advises against using non-sugar sweeteners for weight control. The label does not disclose the amount used.',
    caution: 'People limiting non-sugar sweeteners or tracking sweetener intake.',
    concern: 'Evidence depends on exposure',
    references: [
      { title: 'EFSA re-evaluation of acesulfame K E 950 (2025)', url: 'https://doi.org/10.2903/j.efsa.2025.9317', reviewed: '2026-12-11' },
      { title: 'FDA aspartame and other sweeteners', url: 'https://www.fda.gov/food/food-additives-petitions/aspartame-and-other-sweeteners-food', reviewed: '2026-12-06' },
    ],
  },
} as const;
