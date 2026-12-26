# FoodLens 360

FoodLens 360 helps shoppers read packaged-food labels, compare products on consistent quantities, and plan meals around household preferences. Labels use different serving sizes, units, ingredient names, and advisory wording. FoodLens keeps the original evidence visible and explains which comparisons the available readings support.

Choose a photo scan for online, AI-assisted transcription or enter the label yourself for on-device analysis. Guest mode needs no account or API key. **Public release is on hold** pending independent label validation, hosted checks, and operational sign-off. [Release readiness](docs/RELEASE_READINESS.md)

[Quick start](#quick-start) · [Architecture](#architecture) · [Offline use](#online-and-offline) · [Security and privacy](#security-and-privacy) · [Testing](#testing-and-verification)

## What you can do

| Feature | Current behavior |
| --- | --- |
| **Food Scanner** | Capture or upload up to five photos of one package, or enter the label manually. Review nutrition, product highlights, ingredients, food additives, allergens, and package warnings alongside the available evidence. |
| **Ingredient Intelligence** | Open a searchable ingredient and additive list with source quotes, cited explanations, and context for recognized INS/E codes. Unidentified ingredients retain their printed wording. |
| **Match Score and household profiles** | Switch between local profiles with different goals and allergies. Scores and separate allergy warnings recalculate on-device without another scan. |
| **Product Comparison** | Compare up to four saved, scanned, or manually entered products on compatible bases. See ingredient differences, package warnings, and entered prices. Printed MRP stays separate from your purchase price. |
| **Scan History and drafts** | Reopen saved analyses, edit a manual entry in place, or explicitly save a photo draft to analyze later. |
| **Marketing Claim Verification** | Compare printed claims with available label evidence under a documented subset of Indian rules. Results cite the applicable rule and show uncertainty. |
| **AI Nutrition Coach** | Build a seven-day Indian meal plan locally with household filters, meal swaps, and A4 PDF export. Optional Gemini scheduling requires separate consent and an enabled Worker. |
| **Optional accounts and languages** | Use guest mode or configure Supabase email sign-in and selective sync. English, Hindi, and Gujarati interface strings are bundled. Hindi and Gujarati coverage is partial, and original label text is kept as printed. |

**Experimental and retained work.** Automatic offline image recognition is deferred. The Scanner can transcribe visible barcode digits from a photo, and the Worker still has an Open Food Facts catalogue endpoint. The Scanner alternatives panel has been removed. The Smart Grocery Basket, Nutrition Dashboard and diary, and free-text Coach endpoint are retired. Historical code, tests, and database migrations can still refer to them. [Roadmap](docs/ROADMAP.md) · [Offline OCR notes](docs/OFFLINE_ARCHITECTURE.md#pending-scan-flow)

## Architecture

| Layer | Technology | Purpose |
| --- | --- | --- |
| Browser UI | React, TypeScript, React Router, Tailwind CSS, Vite | Responsive interface, routing, local analysis, and production bundling |
| Offline and device state | Service worker, Cache Storage, IndexedDB, `localStorage` | Cache the public app shell, store private drafts separately, and keep workspace records on the device |
| API and quota enforcement | Cloudflare Workers, Wrangler, SQLite-backed Durable Object | Same-origin APIs, bounded upload processing, and shared Gemini admission and usage accounting |
| Optional inference | Gemini API, `gemini-3.1-flash-lite` | Structured label transcription, optional recovery and highlight ordering, and opt-in meal scheduling |
| Optional accounts | Supabase Auth and PostgreSQL | PKCE sign-in, account-scoped data, row-level security (RLS), and revision-checked sync |
| Verification | Node test runner, local workerd/Miniflare, Playwright with Chromium | Check deterministic rules, mock provider responses, and exercise the built app and offline behavior |

```mermaid
flowchart LR
    Browser["React workspace"] --> Rules["Deterministic rules and bundled references"]
    Browser --> Device["Device storage and public shell cache"]
    Browser -->|"Photo scan or opted-in scheduling"| Worker["Same-origin Cloudflare Worker"]
    Worker --> Ledger["SQLite Durable Object"]
    Worker --> Gemini["Gemini API"]
    Worker -->|"Catalogue route"| OFF["Open Food Facts"]
    Browser -->|"Optional sign-in and selected sync"| Supabase["Supabase Auth and PostgreSQL"]
```

[Architecture and data contracts](docs/ARCHITECTURE.md) · [Comparison](docs/COMPARISON.md) · [Planner](docs/AI_NUTRITION_COACH.md) · [Localization](docs/MULTILINGUAL_SUPPORT.md)

### From package photo to analysis

```mermaid
flowchart LR
    Upload["Capture or choose photos"] --> Submit["Explicit submission and browser re-encoding"]
    Submit --> Checks["Worker admission and image checks"]
    Checks --> Read["Gemini transcribes fields and quotes"]
    Read --> Normalize["Validate quotes, units, column order and photo references"]
    Normalize -->|"When eligible"| Recover["Bounded nutrition recovery"]
    Recover --> Result["Source-attributed readings and conflicts"]
    Normalize --> Result
    Result --> Review["Local summary, nutrition, Match Score and allergy warnings"]
```

- **Gemini transcribes.** It returns structured package details, nutrient rows, ingredients, allergen statements, and source quotes. Recovery may fill supported gaps using the same checks. Optional highlight ordering receives only IDs and categories of already-supported points. The meal planner sends only a meal count and locally filtered catalogue IDs, with slots added by the Worker.
- **FoodLens validates and calculates.** It checks product identity, photo references, and consistency between transcribed values and quotes. It keeps printed reference percentages such as % RDA separate from nutrient amounts and withholds contradictory readings from scoring. Unit and serving conversions require compatible measurements. AI quotes are consistency-checked transcriptions. Comparing them with the original package is a separate check.
- **The Match Score measures preference fit.** The browser applies documented weights to usable readings on one compatible basis: per 100 g, per 100 mL, or per serving. Completeness is the share of active criterion weight covered by usable evidence. Missing criteria cannot improve the score. Limited evidence may produce a provisional score or withhold it entirely. Any score from manual entry is provisional. The score is a shopping heuristic without clinical validation.
- **Allergy warnings are separate.** A local matcher recognizes supported English, Hindi, and Gujarati terms regardless of display language. It separates ingredients and direct declarations from possible cross-contact, flags uncertain evidence, and never treats a missing declaration as proof of absence. Check the pack for allergy decisions.

[Product summary](docs/PRODUCT_SUMMARY.md) · [Match Score rules](docs/MATCH_SCORE.md) · [Allergen matching](docs/ALLERGEN_MATCHING.md) · [Extraction regression and replay](docs/NUTRITION_EXTRACTION_REGRESSION.md)

### Data and reference sources

| Source | How FoodLens uses it | Coverage and limits |
| --- | --- | --- |
| Package photos and manual entries | Primary inputs for product analysis. Readings retain their source, units, and declared basis. | Photos depend on capture quality and transcription. Manual entries are attributed to the user. Missing amounts stay unknown. |
| [Nutrient reference notes](shared/nutrient-knowledge.ts) | Local explanations cite FDA label guidance, NIH Office of Dietary Supplements fact sheets, and MedlinePlus. | The bundled notes cover selected nutrients. They supply context rather than values missing from a product label. |
| [Ingredient and additive knowledge](docs/INGREDIENT_INTELLIGENCE.md) | Curated names and INS/E identities reference Codex, FAO/WHO JECFA, and agency assessments such as EFSA and FDA where relevant. | A listed identity rarely establishes dose or exposure. Regulatory decisions can vary by jurisdiction. |
| [FSSAI claims rules](docs/CLAIM_VERIFICATION.md) | Versioned checks use documented Indian regulations and applicable reference values. | Coverage is rule-specific, with partial or insufficient results where context is missing. |
| [Indian meal catalogue](shared/planner-catalog.ts) | Curated dishes and estimates based on ICMR–NIN dietary guidance and Indian Food Composition Tables references. | Nutrients and costs are planning estimates. Portions, recipes, and household prices vary. |
| [Open Food Facts](docs/ALTERNATIVE_RECOMMENDATIONS.md#licensing-and-limitations) | The retained API can look up barcodes or India-tagged categories and return attributed community records. | Records may be incomplete or stale. Review database and image reuse terms separately before redistribution. |

## Online and offline

Open the production build once while connected so the app shell and bundled references can be cached. The development server does not register the service worker. A supported browser can install the app from a secure origin, including localhost for testing. [PWA guide](docs/PWA.md)

| Capability | Offline after caching | When a connection is needed |
| --- | --- | --- |
| Manual entry, analysis, and history editing | Yes, in the current local workspace | Initial app download and updates |
| Saved results, comparisons, profile checks, and claim reviews | Yes, for available device records | An account workspace whose session has expired needs sign-in again |
| New photo capture and explicit draft saving | Yes, on supported browsers with permission | Submit photos for Gemini extraction or recovery |
| Local meal planning, saved plans, swaps, and PDF export | Yes | Optional consent-gated Gemini scheduling |
| Account signup, sign-in, recovery, and sync | Existing device data stays local | Supabase requests |
| Catalogue API and external references or product images | Depends on previously available data or browser cache | New external lookups and uncached content |

<details>
<summary>Manual-entry workflow</summary>

```mermaid
flowchart LR
    Cached["Cached app shell"] --> Enter["Choose a basis and enter label values"]
    Enter --> Validate["Local validation preserves bounds, zeros and unknowns"]
    Validate --> Analyze["Local result with manual attribution"]
    Analyze -->|"Scanner"| History["Save or edit a device history record"]
    Analyze -->|"Comparison"| Compare["Add to the local comparison"]
```

Use **Enter label values** in the Scanner or when adding a comparison product. Enter a serving size and unit for per-serving labels. **Entered by you** identifies the evidence. Direct allergens and cross-contact are entered separately. Missing allergen statements remain **Not verified. Check the pack.** Manual results show **No claims entered**. Reconnecting never starts a queued photo upload. [Offline architecture](docs/OFFLINE_ARCHITECTURE.md#manual-label-entry)

</details>

## Security and privacy

Profiles, drafts, scan records, and meal plans are local by default. The browser stores pending photo drafts in IndexedDB only after an explicit save. Supabase sync sends only selected groups when requested and excludes photos and thumbnails. Signing in does not import guest records. Account deletion requests require an authorized operator. Browser storage, including session tokens when accounts are enabled, remains accessible to the browser. FoodLens does not add its own at-rest encryption. [Authentication](docs/AUTHENTICATION.md) · [Sync and conflicts](docs/CLOUD_SYNC.md) · [Schema and access model](docs/DATABASE_SCHEMA.md#access-model)

Package photos can contain visible personal information even after metadata stripping. Frame only the package. Household profiles, account identifiers, and raw planner intake stay out of Gemini requests. Review the applicable Gemini terms for audience, regions, and data handling before enabling inference. Unpaid use may allow submitted content and outputs to be reviewed and used for product improvement. [Provider data and deployment approval](docs/DEPLOYMENT_RUNBOOK.md#sec-05-provider-data-and-deployment-approval)

| Control | Implemented in this branch | Verification boundary |
| --- | --- | --- |
| **SEC-01 / SEC-04** | Lockfile pins the patched Vite version used by this branch. Dev and preview bind to localhost by default. Build-time validation restricts public variables and rejects privileged Supabase credentials. | Local configuration, build, and automated tests |
| **SEC-02** | SQLite ledger enforces request and call budgets, concurrency, primary extraction reserves, provider cooldown, and a private halt. Invalid configuration or an unavailable ledger blocks inference. The ledger retains pseudonymous, expiring client counters and leases. | Local multi-Worker and restart tests. Hosted binding, edge admission, alerts, and capacity remain open. |
| **SEC-03 / SEC-05** | Bounded image and response handling, server-side image structure and limit checks, metadata stripping, minimized Planner payload, and default-disabled inference. | Mocked payload and limit tests. Representative devices, Worker resource headroom, and hosted provider approval remain open. |
| **SEC-06** | Treat package text as untrusted data. Validate evidence, avoid recovery overrides, and keep unsupported amounts and uncertain allergens out of conclusions. | Authored and captured-response replay. Live transcription and independent bilingual label review remain open. |
| **SEC-07** | Production CSP and security headers for pages and assets. API responses use a document-denying policy and bypass the public shell cache. | Local Wrangler and Chromium verified. Hosted HTTPS header delivery, redirects, and rollout remain open. |
| **Database and sessions (SEC-08 / SEC-09 pending)** | Owner-only RLS, revision-checked mutation RPCs, workspace isolation, and explicit sync. | Hosted Auth, permissions, and deletion still need validation. Legacy basket and diary RPC hardening and browser-session hardening remain pending. |

<details>
<summary>API admission and Gemini quota flow</summary>

```mermaid
flowchart TD
    Request["Same-origin Scanner or Planner POST"] --> Gate["Check origin, enablement and quota configuration"]
    Gate --> Admit["Ledger admits request and grants a lease"]
    Admit --> Body["Read and validate bounded input"]
    Body --> Reserve["Reserve each dispatch from project and model budgets"]
    Reserve --> Provider["Gemini extraction, recovery, ordering or scheduling"]
    Provider --> Result["Bound response reads and validate returned data"]
    Gate -->|"Unavailable"| Reject["Stop provider work and keep local options available"]
    Admit -->|"Request cap or cooldown"| Reject
    Reserve -->|"Call cap or primary reserve"| Reject
    Provider -->|"HTTP 429"| Cooldown["Record shared provider cooldown"]
```

One scan can make separate calls for extraction, recovery, and highlight ordering. Each actual dispatch is counted. Primary extraction has reserved capacity ahead of the optional scan calls. The API distinguishes FoodLens limits, Gemini throttling, and temporary unavailability. A skipped optional call leaves the accepted scan or local plan usable. [Quota policy and operator controls](docs/DEPLOYMENT_RUNBOOK.md#sec-02-configuration-and-operator-controls) · [Upload and response limits](docs/DEPLOYMENT_RUNBOOK.md#sec-03-upload-and-provider-response-limits)

</details>

## Repository layout

| Path | Contents |
| --- | --- |
| [`src/`](src/) | App routes, components, feature UI, local scoring, and workspace state |
| [`shared/`](shared/) | Validation contracts, nutrient and unit normalization, label evidence, and bundled knowledge and planner data |
| [`worker/`](worker/) | API handlers, image validation, Gemini dispatcher, quota ledger, and catalogue adapter |
| [`scripts/`](scripts/) and [`public/`](public/) | Build helpers, security header generation, service worker template, manifest, and app assets |
| [`supabase/`](supabase/) | Local service configuration and forward migrations for accounts and stored datasets |
| [`tests/`](tests/) and [`docs/`](docs/) | Unit, browser, integration, and replay fixtures, plus methodology and runbooks |

## Quick start

From a repository checkout, use **Node.js 22.12+** and npm. Start with guest mode. It supports manual analysis, local comparisons, and local meal planning without credentials.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite, usually `http://localhost:5173`. To exercise offline behavior, run `npm run build` followed by `npm run preview`. Open the preview once and wait for the public shell to cache before disconnecting.

### Environment configuration

Use [`.env.example`](.env.example) for the optional browser configuration. The Worker loads local settings from ignored `.dev.vars`; [`.dev.vars.example`](.dev.vars.example) contains the key placeholder. Follow the [quota configuration guide](docs/DEPLOYMENT_RUNBOOK.md#sec-02-configuration-and-operator-controls) for the other required inference settings. Guest use needs neither file.

| Variable or binding | Where | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Frontend build | Optional project origin. HTTPS for hosted setups or loopback HTTP for local development. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Frontend build | Public Supabase key. A legacy public anonymous JWT is accepted with a loopback URL only. |
| `VITE_SUPABASE_GOOGLE_ENABLED` | Frontend build | Optional flag to expose Google sign-in after configuring the provider in Supabase. |
| `GEMINI_ENABLED` | Worker | Defaults to `false`. Set `true` only for an approved inference environment. |
| `GEMINI_API_KEY`, `GEMINI_CLIENT_HMAC_KEY` | Worker secrets | Provider key and a separate stable random client-identifier secret of at least 32 characters. |
| `GEMINI_APP_ORIGIN` | Worker | Exact admitted origin. For the local Vite proxy, use `http://127.0.0.1:8787`. |
| `GEMINI_QUOTA_SCOPE`, `GEMINI_QUOTA_POLICY` | Worker | Stable provider project scope and JSON policy for client, ingress, project, and model limits. Use operator-approved ceilings and reserves. |
| `GEMINI_QUOTA`, `GEMINI_BURST` | Worker bindings | Required SQLite Durable Object for inference. Optional regional rate-limit prefilter for approved deployments. |

Keep provider and administrative credentials outside frontend variables and source control. See the [Supabase setup guide](docs/SUPABASE_SETUP.md) for migrations, email setup, and exact redirect URLs.

### Local Worker options

- **Photo Scanner with Vite.** After configuring approved local inference, start `npm run dev:worker` in a separate terminal. Wrangler listens on `127.0.0.1:8787`, and Vite proxies the Scanner and catalogue routes. In **Food Scanner**, add the photo set and choose **Check this food**. Camera capture requires permission and a secure browser context.
- **Combined app and API.** Build first, then run the staging template locally as shown below. Open `http://127.0.0.1:8787`. This serves `/api/planner` on the app origin as well as the Scanner and catalogue routes. The Vite development proxy does not route `/api/planner`. Local meal planning works in either setup.

```sh
npm run build
npm exec -- wrangler dev --config wrangler.deploy.jsonc --local --ip 127.0.0.1 --port 8787
```

| npm command | Purpose |
| --- | --- |
| `npm ci` | Install locked dependencies |
| `npm run dev` | Start Vite for frontend development |
| `npm run dev:worker` | Start the loopback Wrangler API Worker |
| `npm run build` | Type-check and create `dist/`, including security headers and service worker |
| `npm run preview` | Serve the built frontend locally with the generated asset headers |
| `npm test` | Run the automated Node suite |
| `npm run test:supabase` | Exercise real local Supabase Auth, Mailpit, and database permissions with synthetic accounts |

## Testing and verification

Local verification of implementation revision `d43aabc` used a guest production build and mocked external providers.

| Check | Result | What it covers |
| --- | --- | --- |
| `npm test` | 277 passed | Normalization, scoring, multilingual allergens, privacy, storage, and API boundary regression tests |
| `npm run build` | Passed | TypeScript, bundled app, asset security headers, and generated service worker |
| Worker quota and routing integration | 12 passed | SQLite accounting, request bounds and recovery, API and SPA routing, and security headers in local workerd and Wrangler |
| Guest Chromium regression suites | 11 passed | Scanner, comparison, Planner, saved history, claims, retired functionality, CSP, and cached/offline operation. Offline manual analysis produced zero requests. |
| Supabase integration and signed-in browser suite | Not run in this pass | The Docker daemon was unavailable for the disposable local stack. Hosted Auth, OAuth, and sync were outside this run. |

<details>
<summary>Run the local integration and browser checks</summary>

```sh
npm test
npm run build
node --experimental-strip-types --test \
  tests/gemini-quota.integration.mjs tests/worker-routing.integration.mjs

# Use a locally installed Chromium or Chrome executable.
CHROMIUM_PATH=/absolute/path/to/chrome node --experimental-strip-types --test \
  tests/premium.browser.mjs tests/comparison.browser.mjs tests/manual-label.browser.mjs \
  tests/offline.browser.mjs tests/offline-confirm.browser.mjs tests/coach.browser.mjs \
  tests/claims.browser.mjs tests/cloud.guest.browser.mjs tests/alternatives.browser.mjs \
  tests/grocery.browser.mjs tests/security-headers.browser.mjs
```

For database and signed-in browser checks, follow [local Supabase integration setup](docs/SUPABASE_SETUP.md#run-local-integration-tests). The [manual verification plan](docs/MANUAL_TEST_PLAN.md) is tracked separately. Fixture replays test validation and normalization, while future live scans still need independently reviewed labels.

</details>

## Deployment and next steps

[`wrangler.deploy.jsonc`](wrangler.deploy.jsonc) is a staging template. It serves the built SPA and public assets and sends `/api` traffic to the Worker first.

1. For an approved staging deployment, prepare an environment-specific copy of the template with an isolated Worker and the intended root HTTPS origin. Use a separate database for account testing, apply the reviewed forward migrations, and configure the exact Auth redirects.
2. Build with the staging public settings. Configure private Worker secrets and quota controls separately. Keep hosted inference disabled until the provider review is complete.
3. Deploy only with the approved staging configuration. For example, if the operator saves that configuration as `wrangler.staging.jsonc`, run `npm exec -- wrangler deploy --config wrangler.staging.jsonc`.
4. Follow the [deployment runbook](docs/DEPLOYMENT_RUNBOOK.md#build-and-serve) to verify routing, security headers, account flows, and service-worker updates. Rehearse rolling back the frontend and Worker together.

The [release gates](docs/RELEASE_READINESS.md#release-gates) prioritize independent multilingual label review and live extraction measurement, real-device camera and offline checks, hosted quota and HTTPS verification, consent and data handling review, and verified account deletion operations. The [roadmap](docs/ROADMAP.md) includes historical phases. Check the active app routes and release gates for current scope.

## Author, acknowledgements, and license

FoodLens 360 is developed by **Aman Kushwaha**. Thanks to the public reference publishers and Open Food Facts contributors whose work informs the features above, and to the maintainers of the libraries used in the project. Bootstrap Icons assets are distributed with their [MIT notice](public/brand/LICENSE.txt).

The repository currently has no project-wide license file. Third-party notices and catalogue or reference-data terms apply to their respective materials. See [development standards](AGENTS.md) for repository conventions.
