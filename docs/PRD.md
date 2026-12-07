# Product requirements

## Purpose and audience

FoodLens 360 helps shoppers compare packaged foods and understand their labels. Local household profiles store separate preferences. Tech Expo 2027 will demonstrate these workflows with a curated packaged food catalog. Future diaries can combine scanned products and manually entered meals.

## Requirements

| Feature | Expected behavior |
| --- | --- |
| Packaged scanning | Capture barcode digits in a label photo when visible. Catalog lookup is planned. Confirm variant and pack size, allow a label photo or manual entry, and review extracted fields before accepting them. |
| Packaged label photo analysis | Submit up to five photos of one packaged product after seeing the Gemini disclosure. Show readable label transcriptions with units, serving bases, and source photos. Mark unsupported fields unknown. Ask for separate scans when product identities conflict. Offer confirmation for uncertain matches and keep those readings separate by photo. |
| Consumer result summary | Show concise, rule-based guidance and a basis-aware verdict using readable label evidence, with allergens and package warnings visible above the responsive nutrition and ingredient detail panels. Deduplicate matching evidence and flag conflicts. Offer clearly labeled portion calculations when the printed basis and serving size support them. |
| Nutrition analysis | Show every readable declared nutrient, grouped by category, with its printed amount, units, basis, and evidence. Keep printed RDA percentages separate from amounts. Ask for a clearer label photo when no amount can be read. Preserve bases for future portion calculations. |
| Ingredient Intelligence | Explain recognized ingredients and additive codes with cited references, reference dates, and original label evidence. Flag unknowns and avoid inferring dose or safety from names. |
| Personalized food score | Explain how available evidence and profile goals affect the score. Show incomplete inputs and withhold the score if required inputs are missing. Keep allergens visible independently. |
| Allergen warnings | Highlight declared ingredients and precautionary statements separately. Flag unreadable or missing information and prompt users to check the package. Unknown information never produces a safe-to-eat result. |
| Product comparison | Compare like units and serving bases side by side, including evidence status, ingredients, and available prices. |
| Budget optimization | Accept a budget and user-entered or sourced prices. Show feasible options and cost per comparable quantity with price date and location when available. Make price gaps and unmet constraints visible. |
| Personal and household profiles | Add, edit and delete independent named profiles with local pictures, goals, dietary preferences, and allergies. Switch profiles from the packaged-food scanner. Store preferences locally and use them for browser-only label checks. Account-based profiles and diary history are planned. |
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
- Demonstrate ingredient explanations, profile-specific warnings and a scoring result from the same packaged label.
- Finish the scripted flows in English and Hindi and exercise manual entry when inference fails.
- Before the Expo, agree on numerical thresholds and evaluate label transcription, nutrient basis recognition, barcode extraction and scan latency. Record results by food type and capture conditions. Track missed allergen declarations on the reviewed demo labels and fix any discovered before the demo.
