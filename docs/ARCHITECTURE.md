# Proposed system architecture

FoodLens uses a React web app and a TypeScript Cloudflare Worker focused on packaged food labels.

| Component | Responsibility |
| --- | --- |
| React, TypeScript and Tailwind CSS | Camera capture, scan review, profiles, comparisons, diary, and localized UI. Capture labels and barcodes in photos and provide manual confirmation of printed amounts. |
| Cloudflare | Host the web assets and route same-origin API calls through a Worker. Apply request and upload limits and rate limits at the API entry point. |
| Supabase | Use Auth and PostgreSQL for accounts, profiles, products, evidence records, diary entries, and price observations. Use private Storage only for uploads that need temporary persistence. |
| Gemini API | Use a server-side adapter for multimodal extraction and optional coach question interpretation. Validate structured output and enforce timeouts and budgets. Keep credentials server-side. |
| TypeScript domain modules | Normalize quantities, resolve evidence, apply allergen rules, compute scores and comparisons, and filter budget choices. Validate suggestions before presenting them. |

## Packaged analysis implementation

The browser submits only on **Analyze Product**. It checks image dimensions and re-encodes up to five photos as JPEGs, stripping metadata and original filenames. Vite proxies the same-origin multipart request to the local Worker at `127.0.0.1:8787`. The Worker validates the request size, image signatures, and field names before calling `gemini-3.1-flash-lite` with its server-side secret. There is no upload storage or profile payload. Only scanner photos are sent for extraction. Profile pictures are resized to 256 pixels square or smaller and stored in versioned browser storage.

The Worker checks the structured response and gates the entire batch on one product identity. Confirmed different products return no readings. The Worker compares printed identifiers and explicit shared visual evidence. Uncertain matches, including differing package sizes for the same named product, require user confirmation and remain separate by photo. Each package-sensitive value retains its source, and conflicts keep their original evidence available for review. The model transcribes nutrition column headings and cells separately. The Worker converts readable cells into an open-ended nutrient array with stable internal identifiers, printed names, categories, numeric amounts, comparison operators, units, bases, and photo-numbered evidence. RDA and daily-value percentages are kept separately and associated with amounts only when the printed basis supports it. Ingredients preserve the readable printed block in order. Readings preserve the original value, unit, and printed basis. The browser shows only extracted nutrient rows, reports conflicts with their individual source quotes, and asks for a better label photo when no amount can be read. Missing allergen information is explicitly unassessed. The browser labels the output as unverified and asks the user to check the original package. A quota response disables retry for the specified interval.

The result view deduplicates identical facts while keeping their source quotes. Its summary uses validated label readings and a reusable library of nutrient roles linked to public nutrition references. It computes [explainable shopping verdicts](PRODUCT_SUMMARY.md) from supported amounts and local profile goals, with no treatment recommendations. Nutrition and ingredients share a responsive master-detail layout, with independent scroll regions on desktop and searchable ingredient choices. The yellow allergen and warning area remains expanded above the detail cards. An optional second Gemini request prioritizes approved highlights by identifier only. If it fails, the app displays the same evidence-backed summary in its default order. Active-profile summaries rank points locally. The request does not include photos or a profile.

Nutrition profiles use versioned localStorage with separate preferences for each named profile. The scanner can change the active profile without sending another request. A browser-only label check reads the extracted facts to highlight relevant printed nutrient amounts and possible allergy word matches. It [matches selected allergens and common synonyms](ALLERGEN_MATCHING.md), keeps direct and cross-contact matches separate, and preserves the wording and photo reference. Unicode-aware English, Hindi and Gujarati rules identify specific sources independently of display language. Unclear terms, absence claims and missing evidence are shown explicitly. Saved and offline records reuse the current matcher. The yellow warning section is independent of the active profile, and neither the Worker nor Gemini receives preferences. The [FoodLens Match Score](MATCH_SCORE.md) also runs locally, using a standard quantity basis where supported and documented goal criteria. It reports completeness separately, uses distinct serving and density bases, and withholds a score when the evidence is insufficient. Users can correct a printed amount for the current scan and remove the correction without changing the extracted evidence. Ingredient Intelligence pairs extracted names and codes with [a referenced local library](INGREDIENT_INTELLIGENCE.md).

Sorting compares compatible quantities only within the same measurement basis. Mass is normalized internally for ordering, while UI values keep their printed units and bounds. Serving conversions use one unambiguous declared mass or volume and preserve source evidence. The application does not convert between mass and volume, scale reference percentages, or combine the product with preparation ingredients.

The Worker is configured for local use with public Worker and preview URLs disabled. The staging template serves static assets and routes API requests through the Worker on one origin. Public exposure depends on approved domain, edge admission, provider budgets and smoke testing. See the [deployment runbook](DEPLOYMENT_RUNBOOK.md).

## Scan and review

1. The browser accepts a barcode, image, or manual entry. Crop and resize images where practical and strip metadata before approved transfers.
2. The API checks the session, selects the product lookup or label extraction path, and returns reviewable fields or candidates. Missing products, low confidence, and timeouts lead to correction or manual entry.
3. The domain modules attach evidence and serving basis, determine warning status, and compute derived values. Verified fields take precedence only when the product and quantity basis match. Conflicting values remain unresolved until reviewed.
4. Only an explicit Log Consumption action creates a diary entry. Save the selected profile, manually entered ingredient or packaged product, actual portion and per-field evidence as an image-free snapshot. Scans and basket purchases do not create intake entries.

## Data contracts and access

- Record the source reference, evidence status, value, unit, quantity basis, and review or observation date per nutrition field. Track model confidence separately from evidence status.
- Store price observations with amount, currency, pack quantity, source, and observation date. Use comparable units only when a conversion is supported.
- Enforce ownership on profile and diary reads and writes. Use Supabase row-level security for user-owned rows and separate write permissions for catalog data.
- Process photos transiently by default. If asynchronous processing needs storage, use private objects with an expiry and deletion policy. Store scan history as structured records unless the user explicitly chooses to retain a photo.
- Minimize inputs sent to Gemini, exclude private profile data, and verify provider terms and retention settings before enabling real-user data. Keep external inference optional and use manual entry or deterministic flows during outages.

## Cost and reliability

Prefer open-source components such as React, TypeScript, Tailwind CSS, and PostgreSQL. Treat managed Supabase, Cloudflare, and Gemini as service dependencies with quotas and operating costs. Check current terms before deployment and design the provider interfaces so the team can switch hosts or models. Measure scan latency, provider errors, and request usage without recording raw food photos or profile details.

## Public information routes

The website footer and information-centre navigation use the same route registry. Each destination documents current preview capabilities or channel availability. Policy drafts reflect local profile storage and provider processing and require review before commercial deployment. Social icons are bundled from the MIT-licensed Bootstrap Icons release. The footer uses a text-only Google Play status until publication and brand approval.

## Product comparison

[Phase 6A comparison](COMPARISON.md) embeds the existing capture and analysis path and saves validated successful results in browser-local, versioned storage. Deterministic comparison rules use the same unit, serving, scoring and allergen logic as the scanner. No comparison, profile or price data is sent to Gemini.

## Alternative discovery

The Worker validates requests to Open Food Facts, rate-limits upstream lookups and normalizes attributed records. The browser combines those records with local scans and runs scoring and allergy checks locally. [Architecture and evidence rules](ALTERNATIVE_RECOMMENDATIONS.md)

## Marketing claim verification

The existing multimodal scan returns optional qualifying context on marketing readings. The Worker validates quotes, and the browser applies versioned FSSAI rules. Scan and comparison render the same assessments with independent scores and safety warnings. [Architecture and sources](CLAIM_VERIFICATION.md)

## Grocery basket optimization

A versioned browser store keeps shopping lists, quotes and saved plans. A Web Worker combines eligible scan and catalogue alternatives under budget and household constraints, independently of Gemini. [Solver design and benchmark](GROCERY_OPTIMIZATION.md)

## Supabase accounts and ownership

Phase 9 adds a lazy Supabase SDK, account-scoped local workspaces, owner-only database reads, and revision-aware mutation RPCs. Only explicitly selected groups leave the browser. See the [schema](DATABASE_SCHEMA.md), [authentication flow](AUTHENTICATION.md), and [cloud sync design](CLOUD_SYNC.md).

## Nutrition diary and dashboard

Phase 10 stores image-free snapshots and versioned entries in account-scoped browser storage. Deterministic portion and history calculations use existing normalization modules. The editor reports a local save after browser storage confirms it and keeps inputs available for retry. A separately opted-in database dataset adds owner-only persistence without sending intake to Gemini. [Model and algorithms](NUTRITION_TRACKING.md)

## Evidence-grounded Nutrition Coach

The browser resolves the selected workspace and attachments, then runs one read-only tool against existing FoodLens engines. With explicit consent, the Worker can request a topic and detail level from Gemini. Its response cannot contain product facts, links or action instructions. Chats use an opt-in browser store scoped to the guest or signed-in workspace. [Architecture and evidence flow](AI_NUTRITION_COACH.md)

## Multilingual and offline architecture

The locale provider translates app-owned presentation strings and formats amounts at display time. Deterministic inputs and source evidence are language-independent. Build-generated service worker assets contain only public shell files. IndexedDB isolates draft photos and completed results by workspace and retains a bounded, separate public catalogue cache. Sync still uses the account consent and conflict controls. [Localization](MULTILINGUAL_SUPPORT.md) · [Offline architecture](OFFLINE_ARCHITECTURE.md) · [PWA](PWA.md)
