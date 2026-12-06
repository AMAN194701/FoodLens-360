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
