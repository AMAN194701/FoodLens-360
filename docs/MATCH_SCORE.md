# FoodLens Match Score

Ruleset 2.2 assesses how comparable label amounts match a selected profile’s nutrition preferences. FoodLens uses a deterministic formula in the browser. It is a product heuristic for comparing preferences, with no clinical validation or interpretation of allergy risk. The score is separate from declared allergens, cross-contact statements and manufacturer warnings. Switching profiles recalculates the score without submitting another scan.

## Reference amounts and weights

FoodLens uses FDA Daily Values as reference denominators for protein, fibre, added sugars, sodium and saturated fat. The energy criterion uses the FDA’s 2,000 kcal general reference. These numbers are starting points for the formula and do not set personal targets. [FDA Daily Values](https://www.fda.gov/food/nutrition-facts-label/daily-value-nutrition-and-supplement-facts-labels) · [FDA Calories](https://www.fda.gov/food/nutrition-facts-label/calories-nutrition-facts-label)

| Criterion | Reference | Higher match for | Base weight | Goal adjustment |
| --- | ---: | --- | ---: | --- |
| Protein | 50 g | More on the selected basis | 1 | High protein +2, fitness +1 |
| Fibre | 28 g | More on the selected basis | 1 | Higher fibre +3 |
| Added sugars | 50 g | Less on the selected basis | 1 | Lower sugar +3 |
| Sodium | 2,300 mg | Less on the selected basis | 1 | Lower sodium +3 |
| Saturated fat | 20 g | Less on the selected basis | 1 | No adjustment |
| Calcium | 1,300 mg | More on the selected basis | 0 | Micronutrient preference +1 |
| Iron | 18 mg | More on the selected basis | 0 | Micronutrient preference +1 |
| Vitamin D | 20 mcg | More on the selected basis | 0 | Micronutrient preference +1 |
| Magnesium | 420 mg | More on the selected basis | 0 | Micronutrient preference +1 |
| Potassium | 4,700 mg | More on the selected basis | 0 | Micronutrient preference +1 |
| Energy | 2,000 kcal | Less on the selected basis | 0 | Weight management +3 |

Compatible boosts add together. Balanced nutrition keeps the base weights. Vegetarian preferences, custom notes and allergies do not change the numeric formula. The lower-sugar goal specifically uses added sugars. Calcium, iron, vitamin D, magnesium and potassium are considered only with the vitamin and mineral preference and when the scan or a correction mentions that nutrient. The amount determines its impact. Missing criteria reduce completeness and receive no zero or bonus in the weighted mean.

## Quantity and score calculations

1. Assess one basis at a time. Prefer a complete assessment, then an eligible partial one. Within each group, prefer per 100 g, then per 100 mL, then per serving. Direct readings take priority over converted amounts for the same nutrient and compatible units. A compatible, unambiguous serving size allows conversions between density and serving. Direct per-serving amounts can be used without serving weight when density is unavailable. Only compare scores on the same basis. When no reliable serving size is available, different printed servings can still produce different serving-only scores. FoodLens never estimates density, mixes mass and volume, uses prepared values with added ingredients, or scales printed RDA percentages.
2. Normalize mass units to the criterion’s unit. Prefer printed kcal and otherwise convert kJ using 4.184 kJ per kcal. Convert vitamin D from IU using 40 IU per microgram. Exclude conflicting scan amounts on the scoring basis. [NIST conversion factors](https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b8) · [NIH vitamin D reference](https://ods.od.nih.gov/factsheets/VITAMIND-HealthProfessional/)
3. Divide each amount on the selected basis by its reference. For per-serving scores FoodLens uses the FDA’s 5% and 20% landmarks as endpoints for a straight-line scale. FoodLens uses the same percentages of the reference per 100 g or per 100 mL for a **density comparison within that same basis**. This density scale is a FoodLens design choice and is not a serving recommendation or an FDA labelling threshold. For nutrients the profile favours, 5% or below earns zero points and 20% or above earns 100. For nutrients the profile limits, the scale is reversed. [FDA label interpretation guide](https://www.fda.gov/food/nutrition-facts-label/how-understand-and-use-nutrition-facts-label)
4. Add the weighted points supported by usable evidence and divide by the total active weight. Missing criteria earn no points, but remain in the denominator so they cannot raise a score. This is a conservative provisional result, not an estimate that a missing nutrient has zero quantity. An explicitly declared zero is a usable amount. Completeness is usable weight divided by total active weight, alongside the count of usable criteria. Partial data, score intervals, and manually confirmed amounts produce a provisional result. A correction requires an exact amount and printed basis. It stays with the current result while the scanner is open. Where the declared serving size supports conversion, the most recent applicable correction also applies to the equivalent basis. Corrections are removable, stay separate from extracted evidence, and do not change allergen warnings.
5. Treat “less than” and “greater than” values as intervals with the original bound and direction. Compatible ranges can be narrowed by other readings. Contradictory readings are withheld. Approximate values without a defined range are excluded. If the weighted result spans a range, show the conservative lower end and possible range, rounded outward. An exact result is rounded to the nearest whole number.

## When a score is withheld

FoodLens displays **Insufficient information** if any of these conditions applies.

- No comparable printed basis has adequate evidence. An ambiguous or conflicting serving size blocks serving conversion or use while independent density values can still be assessed.
- Fewer than three criteria are usable, fewer than 60% of active criteria are usable, or available readings cover just one direction of the formula.
- Printed bounds leave a possible score range wider than 20 points.

A missing goal is listed separately and does not automatically block the score. If no tracked micronutrient is present for the micronutrient preference, one unavailable criterion is reserved for that group. The ring uses red for 0–39, amber for 40–69, green for 70–100, and a neutral track when a score is unavailable. These colors describe preference match only.

Completeness measures available nutrition criteria. It does not measure transcription confidence, validate health claims or clear a product for an allergy.

The previous rules preferred the package serving. This could change the result for identical food when the manufacturer chose a different serving size. A standard comparison basis removes that effect when compatible amounts are available. The application rounds quantities for display. The original printed text and calculation inputs remain available.

## Printed basis normalization

FoodLens maps common printed spellings to the same internal comparison basis. For example, `PER 100 GMS`, `PER 100 GM`, `Per 100g`, and `Per 100 grams` mean per 100 g. `Amount/serving` means per serving. The original heading and photo evidence remain visible. Prepared amounts, percentage headings and unknown units do not become comparable amounts.

Readable amounts and score criteria are different. For example, protein, carbohydrate and total sugar can all be readable on the same label. Of those three, only protein is one of the five baseline criteria. Total sugar cannot replace added sugar, and carbohydrate does not add a baseline score criterion. This example reports one usable criterion and 20% completeness for a balanced profile. The score identifies the missing criteria and withholds a number.

The criteria count and the completeness percentage use different calculations. For example, with the higher-fibre and lower-sugar goals, fibre and added sugars each have weight 4, and protein, sodium and saturated fat each have weight 1. If protein, added sugars and sodium are usable, the count is 3 of 5 and completeness is 55% after rounding 6 of 11 possible weight points. A missing RDA percentage does not affect completeness when the nutrient amount is usable.
