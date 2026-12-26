# Product requirements

## Purpose and audience

FoodLens 360 helps shoppers compare packaged foods and understand their labels. Local household profiles store separate preferences. Tech Expo 2027 will demonstrate these workflows with a curated packaged food catalog.

## Requirements

| Feature | Expected behavior |
| --- | --- |
| Packaged scanning | Capture barcode digits in a label photo when visible. Catalog lookup is planned. Confirm variant and pack size, allow a label photo or manual entry, and review extracted fields before accepting them. |
| Packaged label photo analysis | Submit up to five JPEG, PNG or WebP photos of one packaged product after seeing the Gemini disclosure. Strip filenames and identifying metadata before provider processing. Explain when a photo is damaged, exceeds the upload limits or needs a retry. Show AI-transcribed label readings with units, serving bases, and source photos. Withhold unsupported values and keep conflicting readings visible. Mark unsupported fields unknown. Ask for separate scans when product identities conflict. Offer confirmation for uncertain matches and keep those readings separate by photo. |
| Consumer result summary | Show concise, rule-based guidance and a basis-aware verdict using readable label evidence, with allergens and package warnings visible above the responsive nutrition and ingredient detail panels. Deduplicate matching evidence and flag conflicts. Offer clearly labeled portion calculations when the printed basis and serving size support them. |
| Nutrition analysis | Show every readable declared nutrient, grouped by category, with its printed amount, units, basis, and evidence. Keep printed RDA percentages separate from amounts. Distinguish unreadable amounts from amounts withheld after evidence checks. Ask for a clearer label photo when no amount can be read. Preserve bases for future portion calculations. |
| Ingredient Intelligence | Explain recognized ingredients and additive codes with cited references, reference dates, and original label evidence. Flag unknowns and avoid inferring dose or safety from names. |
| Personalized food score | Explain how available evidence and profile goals affect the score. Show incomplete inputs and withhold the score if required inputs are missing. Keep allergens visible independently. |
| Allergen warnings | Highlight declared ingredients and precautionary statements separately. Match supported English, Hindi and Gujarati declarations regardless of interface language. Flag unreadable, unclear or missing information and prompt users to check the package. Unknown information never produces a safe-to-eat result. |
| Product comparison | Compare two to four scanned products on the same basis, including label evidence, ingredient differences, warnings, profile matches and available prices. Reuse existing scans locally. See [Phase 6A](COMPARISON.md). |
| Budget optimization | Accept a budget and user-entered or sourced prices. Show feasible options and cost per comparable quantity with price date and location when available. Make price gaps and unmet constraints visible. |
| Personal and household profiles | Add, edit and delete independent named profiles with local pictures, goals, dietary preferences, and allergies. Switch profiles from the packaged-food scanner. Store preferences locally and use them for browser-only label checks. Profiles can be synced with separate account consent. |
| Multilingual support | Offer English, Hindi and Gujarati preview copy. Format display values locally, keep evidence unchanged, and obtain bilingual review for safety and regulatory wording. |
| Offline and PWA | Install on supported browsers. Reopen cached public routes, use local algorithms and saved records, and queue photos only after explicit local saving. Reconnection never begins analysis. |
| AI Nutrition Coach | Personalized Nutrition & Meal Planner with 3-step lifestyle, allergy, cooking-setup, and Indian food-availability questionnaire; local ICMR–NIN meal schedule generation, safety & minor/clinical safeguards, single-meal swaps, practicality review, print/A4 multilingual PDF download, and optional consent-gated Gemini scheduling. |

## Nutrition evidence

| Status | Assignment rule |
| --- | --- |
| Verified label | A reviewed value matches a readable package label for the exact variant and declared quantity basis. A calculated serving value may retain this source status if the conversion and basis are shown. |
| Unverified label | OCR, manual transcription, or catalog data still awaiting review against the package. |
| Estimated | A value inferred from a recipe, reference table, model, or approximate portion. Display assumptions and a range where supported. Values derived from verified label data and an approximate portion are estimated. |
| Unknown | Evidence is missing, conflicting, or unreadable and no supported estimate is available. |

Production pages use an enforced browser policy that supports local scans and offline features alongside explicitly configured cloud accounts. Keep executable assets on the app origin and narrowly allow the external resources the app needs.

Personal data should be optional until needed for a feature. Show users which inputs are sent to external inference and offer manual entry when they decline. Provide export and deletion before a public pilot. Keep coaching focused on packaged-food evidence and reviewed nutrition education.

## Expo acceptance

- Demonstrate a readable packaged label and normalized comparison, plus an unreadable-label case that keeps allergen information unknown.
- Demonstrate ingredient explanations, profile-specific warnings and a scoring result from the same packaged label.
- Finish the scripted flows in English and Hindi and exercise manual entry when inference fails.
- Before the Expo, agree on numerical thresholds and evaluate label transcription, nutrient basis recognition, barcode extraction and scan latency. Record results by food type and capture conditions. Track missed allergen declarations on the reviewed demo labels and fix any discovered before the demo.

## Alternative discovery

Phase 6B offers on-demand alternatives from saved scans and India-tagged catalogue records. Recommendations need comparable nutrition and sufficient safety evidence for the active profile. Catalogue membership does not verify local stock. [Recommendation requirements](ALTERNATIVE_RECOMMENDATIONS.md)

## Marketing claim verification

Phase 7 classifies printed claims, independently checks supported rules, retains qualifiers and evidence, and explains when further information is needed. Claims are separate from product scores, rankings and allergy warnings. [Verification requirements and benchmark](CLAIM_VERIFICATION.md)

## Grocery basket optimization (retired)

The Phase 8 Smart Grocery Basket was retired before Phase 14 deployment and removed from navigation, routing, cloud sync datasets and the Coach. Existing local and cloud basket records are retained untouched and ignored; no database migration was performed. Shopping-list planning now lives in the AI Nutrition Coach meal planner.

## Optional accounts and cloud copies

Phase 9 supports verified email accounts, recovery, separate guest and account workspaces, and selective cloud sync with conflict review. Profiles and image-free analyses can remain local. Export and request deletion through Account Settings. [Privacy and sync requirements](CLOUD_SYNC.md)

## Nutrition Coach

Phase 13 redesigns AI Nutrition Coach into a Personalized Nutrition & Meal Planner (`POST /api/planner`) with local allergy, diet, cooking-setup, minor-age, and clinical-review enforcement, optional consent-gated Gemini variety scheduling over pre-filtered catalogue IDs and meal slots, and workspace-scoped local plan storage. [Coach and planner architecture](AI_NUTRITION_COACH.md)

## Multilingual and offline use

Phase 12 adds device language preferences, an installation manifest, versioned public shell caching and optional private scan drafts. Internet-dependent features expose their requirements independently of device connectivity. [Offline coverage](OFFLINE_ARCHITECTURE.md#online-versus-offline)
