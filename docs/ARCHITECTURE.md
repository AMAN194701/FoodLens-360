# Proposed system architecture

Start with a React web app and one TypeScript API with internal modules. Deploy Python inference separately when needed because model runtimes and compute requirements differ from the web API. This keeps the Expo deployment small and gives the team a way to replace a model or provider without changing the user workflow.

| Component | Responsibility |
| --- | --- |
| React, TypeScript and Tailwind CSS | Camera capture, scan review, profiles, comparisons, diary, and localized UI. Use local barcode decoding where supported and provide manual input. |
| Cloudflare | Host the web assets and route authenticated API calls through a Worker. Apply request and upload limits and rate limits at the API entry point. |
| Supabase | Use Auth and PostgreSQL for accounts, profiles, products, evidence records, diary entries, and price observations. Use private Storage only for uploads that need temporary persistence. |
| Python inference | Provide bounded image inference for dish classification and visible freshness cues. Evaluate open-source model candidates with licensed data. Expose structured candidates and confidence to the API. |
| Gemini API | Use a server-side adapter for optional multimodal extraction and meal coaching. Validate structured output and enforce timeouts and budgets. Keep credentials server-side. |
| TypeScript domain modules | Normalize quantities, resolve evidence, apply allergen rules, compute scores and comparisons, and filter budget choices. Validate suggestions before presenting them. |

## Packaged analysis implementation

The browser submits only on **Analyze Product**. It checks image dimensions and re-encodes up to five photos as JPEGs, stripping metadata and original filenames. Vite proxies the same-origin multipart request to the local Worker at `127.0.0.1:8787`. The Worker validates the request size, image signatures, and field names before calling `gemini-3.1-flash-lite` with its server-side secret. There is no upload storage or profile payload.

The Worker checks the structured response and gates the entire batch on one product identity. Confirmed different products return no readings. The Worker compares printed identifiers and explicit shared visual evidence. Uncertain matches, including differing package sizes for the same named product, require user confirmation and remain separate by photo. Each package-sensitive value retains its source, and conflicts keep their original evidence available for review. The model transcribes nutrition column headings and cells separately. The Worker converts readable cells into an open-ended nutrient array with stable internal identifiers, printed names, categories, numeric amounts, comparison operators, units, bases, and photo-numbered evidence. RDA and daily-value percentages are kept separately and associated with amounts only when the printed basis supports it. Ingredients preserve the readable printed block in order. Readings preserve the original value, unit, and printed basis. The browser shows only extracted nutrient rows, reports conflicts with their individual source quotes, and asks for a better label photo when no amount can be read. Missing allergen information is explicitly unassessed. The browser labels the output as unverified and asks the user to check the original package. A quota response disables retry for the specified interval.

The result view deduplicates identical facts while keeping their source quotes. Its summary uses validated label readings and a reusable library of nutrient roles linked to public nutrition references. It connects readable nutrients and ingredients to shopping goals without suggesting a treatment or a purchase verdict. Nutrition categories use a responsive grid with a separate detail panel. The yellow allergen and warning area remains expanded above the detail cards. An optional second Gemini request prioritizes approved highlights by identifier only. If it fails, the app displays the same evidence-backed summary in its default order. The request does not include photos or a profile.

Sorting compares compatible quantities only within the same measurement basis. Mass is normalized internally for ordering, while UI values keep their printed units and bounds. Serving conversions use one unambiguous declared mass or volume and preserve source evidence. The application does not convert between mass and volume, scale reference percentages, or combine the product with preparation ingredients.

The Worker is configured for local use with public Worker and preview URLs disabled. The planned authenticated API access applies to a future public rollout. Cooked food and freshness still use the local capture controls only.

## Scan and review

1. The browser accepts a barcode, image, or manual entry. Crop and resize images where practical and strip metadata before approved transfers.
2. The API checks the session, selects the product lookup, label extraction, or Python inference path, and returns reviewable fields or candidates. Missing products, low confidence, and timeouts lead to correction or manual entry.
3. The domain modules attach evidence and serving basis, determine warning status, and compute derived values. Verified fields take precedence only when the product and quantity basis match. Conflicting values remain unresolved until reviewed.
4. After user confirmation, save a diary snapshot with the selected profile, dish or product, portion, per-field evidence, and model or ruleset versions where applicable. Retries use an idempotency key so a confirmed scan creates one entry.

## Data contracts and access

- Record the source reference, evidence status, value, unit, quantity basis, and review or observation date per nutrition field. Track model confidence separately from evidence status.
- Store price observations with amount, currency, pack quantity, source, and observation date. Use comparable units only when a conversion is supported.
- Enforce ownership on profile and diary reads and writes. Use Supabase row-level security for user-owned rows and separate write permissions for catalog data. Keep the Python endpoint private or authenticate service-to-service requests.
- Process photos transiently by default. If asynchronous processing needs storage, use private objects with an expiry and deletion policy. Store scan history as structured records unless the user explicitly chooses to retain a photo.
- Minimize inputs sent to Gemini, use only necessary profile preferences, and verify provider terms and retention settings before enabling real-user data. Keep external inference optional and use manual entry or deterministic flows during outages.

## Cost and reliability

Prefer open-source components such as React, TypeScript, Tailwind CSS, PostgreSQL, and Python libraries. Treat managed Supabase, Cloudflare, and Gemini as service dependencies with quotas and operating costs. Check current terms before deployment and design the provider interfaces so the team can switch hosts or models. Measure scan latency, provider errors, and request usage without recording raw food photos or profile details.
