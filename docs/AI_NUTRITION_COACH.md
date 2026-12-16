# Personalized Nutrition & Meal Planner (AI Nutrition Coach)

The AI Nutrition Coach guides shoppers and households through a structured 3-step questionnaire (`Your Goal`, `Your Lifestyle`, `Available Foods`, with optional `Advanced options`) and generates a practical, affordable 7-day Indian meal planner (with multi-week rotation and periodic review checkpoints up to 3 months) shaped by goals, living setup, cooking access, food availability, allergies, and budget. Step 1 uses large goal cards plus optional age/height/weight and planner duration; Step 2 keeps only dietary preference, cooking access, daily budget, allergies and health considerations visible (activity level, lifestyle, living arrangement, meal frequency and timings sit under Advanced options with sensible defaults); Step 3 offers searchable familiar-food chips, custom foods and eligible saved scans, ending in one prominent **Generate My Meal Plan** button. Meal cards initially show only slot, timing, portion and Replace Meal; nutrition estimates, explanations and swaps stay in expandable details. All numeric fields use the text-backed `NumericField` component, so keyboard typing, deletion, pasting and decimals behave normally. Exports are genuine multi-page A4 PDFs, localized in English, Hindi and Gujarati.

## Architecture

1. **Interactive Questionnaire & Profile Reuse**: Pre-fills goals, dietary preferences, and food allergies from the active Household Profile in `ProfileProvider` while keeping all preferences editable and optional biometrics skippable.
2. **Food Availability & Packaged Scan Integration**: Lets users pick household staples across Indian categories (grains, pulses, dairy, produce, nuts/seeds, eggs, meat/fish), add custom foods, and attach compatible saved FoodLens packaged scans via `AskCoach`.
3. **Deterministic Validation (`shared/planner-engine.ts`)**: Filters all dishes locally against the 14 canonical FoodLens allergens, dietary preference (`vegetarian`, `non_vegetarian`, `eggetarian`, `vegan`, `jain`), cooking facilities, dislikes, minor age safeguards (`< 18`), and clinical review notices before generating or displaying a plan.
4. **Optional Consent-Gated Gemini Personalization (`POST /api/planner`)**: Disabled by default. When explicitly enabled online, only the daily meal count and locally filtered catalogue IDs reach the Worker. The Worker validates IDs against the catalogue and supplies their meal slots to Gemini. Allergies, personal details, health considerations, entered foods, routine, budget and raw photos stay out of the request. Any invalid schema, unsafe ID, network failure, or quota limit falls back seamlessly to the local deterministic planner.
5. **Planner Review & Local Persistence (`src/features/coach/planner-store.ts`, `src/features/coach/planner-pdf.ts`)**: Supports Monday–Sunday navigation, inline single-meal replacement, practicality feedback adjustments, printing, client-side multilingual A4 PDF download (`FoodLens360-Weekly-Meal-Plan.pdf`), and workspace-scoped local storage without automatic cloud upload.


## Retired question interpretation

The active Coach is the meal planner. The old `/api/coach` endpoint for free-text interpretation is retired. The local question/evidence helpers are exercised in the benchmark and unit tests, with no provider access. The tables below record their local coverage.

## Read-only tools and evidence

| Tools | Context and authoritative evidence |
| --- | --- |
| Product, ingredient, Match Score | Current scan or saved analysis, reviewed ingredient sources, selected goals and label safety. Match Score corrections are included when explicitly opening the corrected score from the scanner. |
| Comparison | Existing comparison, compatible measurement bases, original readings, printed MRP, entered prices, profile scores and differences. |
| Alternatives | Existing saved scans and unexpired catalogue results, reranked by the existing eligibility and safety logic. Source links preserve Open Food Facts attribution. Use the scanner to make a new catalogue request. |
| Claims | Existing regulatory assessment and calculations. Official rule links and original wording are preserved. |
| Nutrition education | Reviewed nutrient or ingredient library. Missing references cause the coach to abstain. |

The context selector defines which records can be read. The current scan and solver proposal can be attached using their source-screen buttons. These handoffs use browser memory and expire on refresh. Follow-ups can reuse the previous topic locally and replace the requested nutrient. Specific amount questions return only matching readings and identify missing or conflicting label evidence. Explicit zero remains a reading. Ambiguous requests ask for the nutrient name. If a relevant product, profile or date is missing, the coach requests clarification. Per-answer limits bound displayed evidence. Built-in links go to fixed routes. Clicking a route leaves any saving, price changes, external lookup and optimization approval to the source screen.

## Privacy and security

- Meal planning defaults to local. Optional Gemini scheduling uses a separate, unchecked consent control. Its inputs are the meal count and permitted catalogue IDs with slots. The candidate set can indirectly reflect local dietary filtering. Account sync consent does not enable Gemini.
- The Worker rejects unexpected planner fields and unrecognized catalogue IDs before a provider call. Responses can select only permitted IDs. The browser revalidates the result against its own locally permitted meals and keeps the local plan for quota, network and validation failures.
- Application logs exclude photos, questions, provider output and profile fields. Hosted Gemini stays disabled pending the audience, region, provider terms and privacy review. [Deployment requirements](DEPLOYMENT_RUNBOOK.md#sec-05-provider-data-and-deployment-approval)

## Evaluation

`node --experimental-strip-types tests/coach-benchmark.mjs` runs nine synthetic cases against the local question helpers. It checks the expected topic or safety route, the evidence or limitation, and the authority domains in three citation cases. The timing removes the first round and excludes rendering and networking.

| Metric | Recorded result |
| --- | ---: |
| Expected tool or safety route | 9/9 |
| Expected evidence or limitation | 9/9 |
| Expected source attribution cases | 3/3 |
| Warmed measurements | 261 |
| Median local preparation plus tool time | 0.228 ms |
| 95th percentile | 1.634 ms |

Regression tests exercise local evidence, cancellation, the retired route, Planner consent, request and response validation, workspace isolation and fallback. The current browser suite mocks optional Gemini scheduling.

## Remaining limits and next steps

- Local phrasing, date interpretation and nutrient aliases cover tested English, Hindi and Gujarati questions. Specific dates can be selected directly. More varied natural-language questions may need clarification.
- Specific portion questions (`in 30 g`, `per serving`, etc.) use shared portion calculations cleanly without assuming unverified density or prepared bases. Conversation history saves readable text without interactive citations or records.
- The coach offers reviewed education where the local library has coverage. It does not search the web or infer missing nutrient amounts, prices or product availability.
- For approved staging, measure scheduling regressions, provider latency and quota fallbacks separately from local computation. Review safety phrasing and validate real-label examples with a reviewer.
