# Product requirements

## Purpose and audience

FoodLens 360 helps shoppers compare packaged foods and helps people who eat Indian cooked meals build a nutrition diary. A household account can maintain separate preferences and diaries for family members. Tech Expo 2027 will demonstrate these workflows with a curated catalog and dish set. A subsequent pilot will test coverage and usefulness in day-to-day use.

## Requirements

| Feature | Expected behavior |
| --- | --- |
| Packaged scanning | Scan a barcode to find a candidate product. Confirm variant and pack size, allow a label photo or manual entry, and review extracted fields before accepting them. |
| Indian cooked food recognition | Suggest supported dishes, including regional names where available. Let users correct dishes, split a mixed plate, and confirm each portion before estimating nutrition. |
| Freshness detection | Flag visible cues for supported produce and offer an inconclusive result for weak evidence. Display that a photo cannot establish food safety or detect invisible contamination. |
| Nutrition analysis | Show energy, macronutrients, and available nutrients with evidence status per field. Preserve per-serving and per-100 g or per-100 mL bases and show the effect of portion changes. |
| Personalized food score | Explain how available evidence and profile goals affect the score. Show incomplete inputs and withhold the score if required inputs are missing. Keep allergens visible independently. |
| Allergen warnings | Highlight declared ingredients and precautionary statements separately. Flag unreadable or missing information and prompt users to check the package. Unknown information never produces a safe-to-eat result. |
| Product comparison | Compare like units and serving bases side by side, including evidence status, ingredients, and available prices. |
| Budget optimization | Accept a budget and user-entered or sourced prices. Show feasible options and cost per comparable quantity with price date and location when available. Make price gaps and unmet constraints visible. |
| Family profiles | Let the account owner manage household profiles, choose the active member before logging, and isolate each member’s goals, preferences, and history. |
| Nutrition tracking | Add, edit, and delete diary entries. Show daily totals and how much of the day's data is estimated or missing. Retain the basis of earlier entries when sources change. |
| Multilingual support | Start with English and Hindi for essential demo flows. Localize units and UI strings, preserve source label text, and review translated allergen wording. |
| AI meal coach | Suggest meals within stated preferences, budget, and available evidence. Explain recommendations and gaps. Require confirmation before saving any suggestion to a diary. |

## Nutrition evidence

| Status | Assignment rule |
| --- | --- |
| Verified label | A reviewed value matches a readable package label for the exact variant and declared quantity basis. A calculated serving value may retain this source status if the conversion and basis are shown. |
| Unverified label | OCR, manual transcription, or catalog data still awaiting review against the package. |
| Estimated | A value inferred from a recipe, reference table, model, or approximate portion. Display assumptions and a range where supported. Values derived from verified label data and an approximate portion are estimated. |
| Unknown | Evidence is missing, conflicting, or unreadable and no supported estimate is available. |

Personal data should be optional until needed for a feature. Show users which inputs are sent to external inference and offer manual entry when they decline. Provide export and deletion before a public pilot. Keep coaching focused on general meal planning.

## Expo acceptance

- Demonstrate a readable packaged label and normalized comparison, plus an unreadable-label case that keeps allergen information unknown.
- Demonstrate a supported cooked dish, portion correction, and an estimated diary entry for the selected profile.
- Finish the scripted flows in English and Hindi and exercise manual entry when inference fails.
- Before the Expo, agree on numerical thresholds and evaluate label transcription, dish recognition, estimate error against measured portions, and scan latency. Record results by food type and capture conditions. Track missed allergen declarations on the reviewed demo labels and fix any discovered before the demo.
