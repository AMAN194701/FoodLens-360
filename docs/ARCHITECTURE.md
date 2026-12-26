# Proposed system architecture

FoodLens uses a React web app and a TypeScript Cloudflare Worker focused on packaged food labels.

| Component | Responsibility |
| --- | --- |
| React, TypeScript and Tailwind CSS | Camera capture, scan review, profiles, comparisons, and localized UI. Capture labels and barcodes in photos and provide manual confirmation of printed amounts. |
| Cloudflare | Host the web assets and route same-origin API calls through a Worker. Apply request and upload limits and rate limits at the API entry point. |
| Supabase | Use Auth and PostgreSQL for accounts, profiles, products, evidence records and comparisons. Use private Storage only for uploads that need temporary persistence. |
| Gemini API | Use a server-side adapter for multimodal extraction and optional meal scheduling. Validate structured output and enforce timeouts and budgets. Keep credentials server-side. |
| TypeScript domain modules | Normalize quantities, resolve evidence, apply allergen rules, compute scores and comparisons, and filter budget choices. Validate suggestions before presenting them. |

## Packaged analysis implementation

The Scanner also accepts an on-device manual label entry. Manual records use the shared result shape with an explicit `manual` source, zero photos and original entered quantities and units. The browser validates and normalizes them, then uses the existing deterministic summary, nutrition, allergen and profile rules. Manual analysis makes no Worker request and uses the local summary order. [Offline manual entry](OFFLINE_ARCHITECTURE.md#manual-label-entry)

The browser submits only on **Analyze Product**. It checks original photo dimensions before decoding and re-encodes up to five photos as JPEGs, stripping metadata and original filenames. Vite proxies the same-origin multipart request to the local Worker at `127.0.0.1:8787`. After quota admission, the Worker bounds the multipart read and validates field names, declared MIME type, image structure, dimensions and batch pixels before reserving a provider call. It strips identifying and free-form metadata from validated JPEG, PNG and WebP files and forwards the image pixels to `gemini-3.1-flash-lite` with its server-side secret. Recovery may resend the same sanitized batch. The shared dispatcher bounds Gemini success and error response bytes before JSON parsing. There is no upload storage or profile payload. Only scanner photos are sent for extraction. Profile pictures are resized to 256 pixels square or smaller and stored in versioned browser storage. [Upload and provider limits](DEPLOYMENT_RUNBOOK.md#sec-03-upload-and-provider-response-limits)

The Worker checks the structured response and gates the entire batch on one product identity. Confirmed different products return no readings. The Worker compares printed identifiers (barcode, brand, product name, variant, package size) and matching descriptions of a shared visual mark quoted from both photos; a shared brand alone never establishes identity, while a same or contained product name with a compatible variant does; missing identity fields are not contradictions — they route the pair to user confirmation — and conflicting names, variants, barcodes or sizes never merge silently. When identity remains uncertain without contradictory evidence, the user can confirm the photos show one package; confirmation merges all photo readings into one unified product record (`confirmSamePackage` in `shared/packaged-food.ts`, flagged `userConfirmed` with per-photo source counts) that feeds the summary, Match Score, allergen check, claims, alternatives, comparison, history and Coach handoff. Genuinely conflicting package values and nutrient readings stay in the conflict lists with their source quotes. The model transcribes nutrition column headings and cells separately. The Worker converts readable cells into an open-ended nutrient array with stable internal identifiers, printed names, categories, numeric amounts, comparison operators, units, bases, and photo-numbered evidence. RDA and daily-value percentages are kept separately and associated with amounts only when the printed basis supports it. Ingredients preserve the readable printed block in order. Readings preserve the original value, unit, and printed basis. The browser shows only extracted nutrient rows, reports conflicts with their individual source quotes, and asks for a better label photo when no amount can be read. Missing allergen information is explicitly unassessed. The browser labels the output as unverified and asks the user to check the original package. A quota response disables retry for the specified interval.

### Gemini evidence boundary

Primary extraction and nutrition recovery treat image text in every language as untrusted. The Worker requests only bounded structured transcription and accepts text response parts. It provides no tool, browsing or execution capability. For fresh scans the Worker checks upload-relative photo identifiers, reciprocal visual-link descriptions, ingredient and allergen context, and the consistency of quotes with structured nutrient fields. Table headings and row quotes must support their printed names, units and cells in order. Standalone amounts must be bound to their quoted nutrient and basis. Conflicting values and missing evidence stay separate from accepted readings. Recovery can add usable missing nutrients without replacing primary numeric readings or conflicts, and its readings are labelled separately.

The table validator allows a printed nutrition caption and a clearly labelled serving declaration before the exact ordered column headings. Numeric serving metadata cannot supply a table cell or its basis. If a row name already includes the unit, the model's separate unit field can repeat the same printed unit. A blank and a standalone dash can represent the same missing RDA cell. An explicit zero remains a value, and other cells still need matching evidence in order. The Worker retains printed footnote markers while identifying the underlying nutrient name or reference percentage. When the first pass returns an otherwise successful scan with rejected amounts, the Worker can attempt metered recovery even without a serving-size reading. If the amounts are still withheld, `nutritionEvidenceRejected` distinguishes this outcome from missing or unreadable amounts. It carries no rejected values. [Label replay and evidence checks](NUTRITION_EXTRACTION_REGRESSION.md)

When a row has one amount column, its separately transcribed unit can follow that exact amount in the quote. The full row must still match in order, including any RDA cells.

Gemini supplies both the structure and the quoted text. These checks can reject mismatches, unsupported units, impossible mass quantities and model-control markers. They cannot establish that a matching quote actually appears in the image. The UI labels photo data as AI-transcribed and calculated amounts as derived from label data. Manual values retain their separate attribution. Existing saved analyses retain their evidence and are not reprocessed by Gemini on reopen; a fresh scan is needed to apply the new ingestion checks to an old image.

The result view deduplicates identical facts while keeping their source quotes. Its summary uses validated label readings and a reusable library of nutrient roles linked to public nutrition references. It computes [explainable shopping verdicts](PRODUCT_SUMMARY.md) from supported amounts and local profile goals, with no treatment recommendations. Nutrition and ingredients share a responsive master-detail layout, with independent scroll regions on desktop and searchable ingredient choices. The yellow allergen and warning area remains expanded above the detail cards. An optional Gemini request prioritizes approved highlights using point IDs and positive or caution categories. If it fails, the app displays the same evidence-backed summary in its default order. Active-profile summaries rank points locally. The request does not include photos or a profile.

Nutrition profiles use versioned localStorage with separate preferences for each named profile. The scanner can change the active profile without sending another request. A browser-only label check reads the extracted facts to highlight relevant printed nutrient amounts and possible allergy word matches. It [matches selected allergens and common synonyms](ALLERGEN_MATCHING.md), keeps direct and cross-contact matches separate, and preserves the wording and photo reference. Unicode-aware English, Hindi and Gujarati rules identify specific sources independently of display language. Unclear terms, absence claims and missing evidence are shown explicitly. Saved and offline records reuse the current matcher. The yellow warning section is independent of the active profile, and neither the Worker nor Gemini receives preferences. The [FoodLens Match Score](MATCH_SCORE.md) also runs locally, using a standard quantity basis where supported and documented goal criteria. It reports completeness separately, uses distinct serving and density bases, and withholds a score when the evidence is insufficient. Users can correct a printed amount for the current scan and remove the correction without changing the extracted evidence. Ingredient Intelligence pairs extracted names and codes with [a referenced local library](INGREDIENT_INTELLIGENCE.md).

Sorting compares compatible quantities only within the same measurement basis. Mass is normalized internally for ordering, while UI values keep their printed units and bounds. Serving conversions use one unambiguous declared mass or volume and preserve source evidence. The application does not convert between mass and volume, scale reference percentages, or combine the product with preparation ingredients.

The production build generates Cloudflare's `_headers` file for documents, SPA fallback and static assets. Vite preview reads the built policy. The document CSP permits same-origin scripts, styles, the service worker and app API, with specific image sources and at most one configured Supabase origin. JSON API responses apply an independent document-denying CSP. The service worker caches the public shell with its response headers, and policy changes update its cache version. [Browser security and staging checks](DEPLOYMENT_RUNBOOK.md#sec-07-browser-security-headers)

The Worker is configured for local use with public Worker and preview URLs disabled. The staging template serves static assets and routes API requests through the Worker on one origin. Public exposure depends on approved domain, edge admission, provider budgets and smoke testing. See the [deployment runbook](DEPLOYMENT_RUNBOOK.md).

Inference routes share a SQLite Durable Object for request admission, provider call accounting, priority reserves, and cooldown. A private operator halt stops new Gemini reservations. Local analysis and manual entry remain available without the provider. [SEC-02 configuration](DEPLOYMENT_RUNBOOK.md#sec-02-configuration-and-operator-controls)

## Scan and review

1. The browser accepts a barcode, image, or manual entry. Crop and resize images where practical and strip metadata before approved transfers.
2. The API checks the session, selects the product lookup or label extraction path, and returns reviewable fields or candidates. Missing products, low confidence, and timeouts lead to correction or manual entry.
3. The domain modules attach evidence and serving basis, determine warning status, and compute derived values. Verified fields take precedence only when the product and quantity basis match. Conflicting values remain unresolved until reviewed.

## Data contracts and access

- Record the source reference, evidence status, value, unit, quantity basis, and review or observation date per nutrition field. Track model confidence separately from evidence status.
- Store price observations with amount, currency, pack quantity, source, and observation date. Use comparable units only when a conversion is supported.
- Enforce ownership on profile and workspace dataset reads and writes. Use Supabase row-level security for user-owned rows and separate write permissions for catalog data.
- Process photos transiently by default. If asynchronous processing needs storage, use private objects with an expiry and deletion policy. Store scan history as structured records unless the user explicitly chooses to retain a photo.
- Minimize inputs sent to Gemini, exclude private profile data, and verify provider terms and retention settings before enabling real-user data. Keep external inference optional and use manual entry or deterministic flows during outages.

## Cost and reliability

Prefer open-source components such as React, TypeScript, Tailwind CSS, and PostgreSQL. Treat managed Supabase, Cloudflare, and Gemini as service dependencies with quotas and operating costs. Check current terms before deployment and design the provider interfaces so the team can switch hosts or models. Measure scan latency, provider errors, and request usage without recording raw food photos or profile details.

## Public information routes

The website footer and information-centre navigation use the same route registry. Each destination documents current preview capabilities or channel availability. Policy drafts reflect local profile storage and provider processing and require review before commercial deployment. Social icons are bundled from the MIT-licensed Bootstrap Icons release. The footer uses a text-only Google Play status until publication and brand approval.

## Product comparison

[Phase 6A comparison](COMPARISON.md) embeds the existing capture and analysis path and saves validated successful results in browser-local, versioned storage. Deterministic comparison rules use the same unit, serving, scoring and allergen logic as the scanner. Comparison photo capture uses the same explicit submission and upload path as Scanner. Comparison records, profiles and prices stay out of Gemini requests.

**Add product** also opens the shared manual-entry form inside Comparison. Its locally analyzed results use the same four slots as photo scans and retain the original entered evidence, provisional scoring and allergen warnings.

## Alternative discovery

The Worker validates requests to Open Food Facts, rate-limits upstream lookups and normalizes attributed records. The browser combines those records with local scans and runs scoring and allergy checks locally. [Architecture and evidence rules](ALTERNATIVE_RECOMMENDATIONS.md)

## Marketing claim verification

The existing multimodal scan returns optional qualifying context on marketing readings. The Worker validates quotes, and the browser applies versioned FSSAI rules. Scan and comparison render the same assessments with independent scores and safety warnings. [Architecture and sources](CLAIM_VERIFICATION.md)

## Grocery basket optimization (retired)

The Smart Grocery Basket was retired before Phase 14: its page, routes, navigation, provider, solver, Web Worker, cloud-sync dataset and Coach tools were removed, and existing local/cloud basket records are retained untouched and ignored (no destructive migration). Shopping planning is covered by the AI Nutrition Coach meal planner below.

## Supabase accounts and ownership

Phase 9 adds a lazy Supabase SDK, account-scoped local workspaces, owner-only database reads, and revision-aware mutation RPCs. Only explicitly selected groups leave the browser. See the [schema](DATABASE_SCHEMA.md), [authentication flow](AUTHENTICATION.md), and [cloud sync design](CLOUD_SYNC.md).

## Personalized Nutrition & Meal Planner (AI Nutrition Coach)

The browser collects user preferences via a 3-step questionnaire (goal with large selection cards, lifestyle with sensible defaults and an Advanced options section for activity, meal frequency and timings, then available foods with search/chips/custom entries and eligible saved scans; reusing active Household Profile goals/allergies via `AskCoach`), applies deterministic dietary, cooking, 14-allergen, minor-age, and clinical-review rules (`shared/planner-engine.ts`), and builds a calendar-style 7-day Indian meal plan grounded in ICMR–NIN references, with details collapsed behind expanders and a real multi-page PDF export (`src/features/coach/planner-pdf.ts`, localized EN/HI/GU). Numeric fields are text-backed so typing, deletion, pasting and decimals work without coercion (`src/components/NumericField.tsx`). With explicit consent, `POST /api/planner` (`worker/planner.ts`) sends the meals-per-day count and locally pre-filtered catalogue IDs. The Worker validates every ID against the reviewed catalogue, adds each meal slot and requests a schedule. Goals, routine, budget, entered foods, allergies, account information and other profile details stay out of Gemini requests. The former `/api/coach` question route is retired. Generated plans are saved locally per workspace (`foodlens.planner.v1`). [Planner and coach architecture](AI_NUTRITION_COACH.md)

## Multilingual and offline architecture

The locale provider translates app-owned presentation strings and formats amounts at display time. Deterministic inputs and source evidence are language-independent. Build-generated service worker assets contain only public shell files. IndexedDB isolates draft photos and completed results by workspace and retains a bounded, separate public catalogue cache. Sync still uses the account consent and conflict controls. [Localization](MULTILINGUAL_SUPPORT.md) · [Offline architecture](OFFLINE_ARCHITECTURE.md) · [PWA](PWA.md)
