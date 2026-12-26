# Phase 13B staging and release runbook

Public release is blocked. Use an owner-approved, isolated staging project and synthetic accounts, package photos and questions. Use [Release readiness](RELEASE_READINESS.md) to track approval.

## Build and serve

1. Identify the exact release revision and lockfile. Run `npm ci`, `npm test`, `npm run build`, and `node --experimental-strip-types tests/worker-routing.integration.mjs`. Archive revision, assets and hashes together. The last command starts a temporary local Worker without provider credentials.
2. `wrangler.deploy.jsonc` bundles `dist` with the Worker. The asset handler supplies SPA navigation fallback and the Worker handles `/api` and `/api/*` first, including API errors. The explicit `/index.html` fetch used for offline installation returns the shell directly. The template has Worker subdomain and preview URLs disabled. In an approved environment-specific copy, set the intended Worker name and bind a dedicated, approved root HTTPS custom domain. Keep frontend and Worker API on that origin. Use `wrangler.jsonc` for the existing Vite development flow.
3. Set the Supabase URL and publishable key at build time only for the selected staging project, and verify the exact callback and password recovery URLs in Supabase. Configure the Gemini key through Worker secrets, using a dedicated bounded project. Store administrative keys in the operator environment. Keep administrative and provider credentials out of client assets, source, console output and deploy logs.
   Vite accepts only `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_SUPABASE_GOOGLE_ENABLED` as public environment variables. Leave the optional settings empty for a guest build. A legacy anonymous JWT is accepted only with a loopback Supabase URL. Both Vite development and preview servers bind to localhost by default.
4. Before opening staging access, verify direct links for Scanner, Comparison, Coach, Profile, History, Account, Auth callback and password recovery. Verify manifest, icons, service worker and hashed assets across reload and offline. Check all active same-origin API routes using approved synthetic requests. A scanner failure should be JSON with the appropriate status. API paths and sensitive responses must bypass the public app-shell cache.
5. Keep the previous Worker and bundled assets as one identified rollback artifact. Retain prior hashed assets while open clients update and exercise service worker upgrade and rollback on staging. Restore the previous compatible frontend and Worker together. Preserve browser records and use forward-compatible database migrations. Clearing browser storage is outside routine rollback.

[Cloudflare static asset routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/) · [Cloudflare request cancellation](https://developers.cloudflare.com/workers/runtime-apis/request/)

## Capacity and provider controls

- Resource owners must define the supported guest burst, per-client and fleet capacity, provider request and token ceilings, and escalation contacts before staging exposure. Include extraction, recovery and highlight ordering in the scanner budget, Planner scheduling in the shared Gemini budget, and Open Food Facts lookup and cache behavior in its own budget. Derive limits from the least upstream capacity and observed healthy latency.
- Phase 2A implements the shared Gemini budget locally. Each enabled inference request takes a short request lease before body reads. Extraction, recovery, summary ordering and Planner each reserve one dispatch from the SQLite Durable Object before contacting Gemini. Disconnects and ambiguous provider failures keep the call charged and allow its lease to expire. Optional work cannot consume the configured extraction reserve.
- Verify normal guest access, approved peak volume, overload and recovery using bounded traffic owned by the staging operator. Check `429` and `Retry-After`, upstream calls per accepted request, provider ceilings, alarms and the operator escalation or shutoff path. Keep metrics and alert payloads free of photos, questions, profiles and identifiers.
- Keep `GEMINI_ENABLED=false` through release review. Approval must cover the audience, supported territories, provider plan, data handling and disclosures described below.

[Cloudflare Worker rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) · [Gemini API terms](https://aistudio.google.com/docs/terms)

### SEC-02 configuration and operator controls

The checked-in Wrangler configurations create a SQLite class with a versioned migration and leave `GEMINI_ENABLED` set to `false`. For an approved environment, set an exact `GEMINI_APP_ORIGIN`, a stable `GEMINI_QUOTA_SCOPE` for the Gemini project, and `GEMINI_QUOTA_POLICY` as a serialized JSON object. Store `GEMINI_API_KEY` and a separate random `GEMINI_CLIENT_HMAC_KEY` of at least 32 characters in Worker secrets. For local Vite with its existing proxy, the Worker origin is `http://127.0.0.1:8787`. Keep the HMAC key and quota scope stable across releases. Use a separate provider project and namespace for staging. If Workers share a Gemini quota project, bind them to the same ledger namespace as well as using the same scope.

The policy has `client` and `ingress` limits for admitted HTTP requests, a `project` limit for dispatched provider calls, and a `models` map keyed by exact model ID. Each limit has `minute`, `day`, and `concurrent` positive integers. `project` and each model also require a `primaryReserve` with nonnegative values for all three fields. Derive ceilings from the target project and staging traffic. Missing or invalid configuration prevents provider calls. The repository provides synthetic limits only in tests. Daily windows use Pacific time. Minute windows use one-second buckets with a conservative boundary. The ledger stores HMAC client identifiers on expiring counters and leases, plus an operator halt flag and cooldown. It never receives image bytes, prompts, keys, or profile data. Bounded alarm batches remove expired counters and leases.

The public Worker exposes no administrative route. Operators can disable the Worker binding flag or use a separately authorized, private Durable Object binding to send `POST /control` with `{"halted":true}` to the same object. Only a separately authorized operator may clear that persistent flag. Verify the private control path during staging. Do not roll back to a provider-enabled build that can dispatch outside the ledger. Exhausted or unavailable ledger operations leave Gemini closed and the existing local tools available.

An app-side request or budget limit returns `analysis_rate_limited`. A Gemini HTTP 429 and subsequent requests blocked by its shared cooldown return `gemini_quota` with wording about provider throttling. Both retain `Retry-After`. Temporary unavailability uses `gemini_unavailable`. The Worker does not claim its own limits, or every upstream 429, indicate an exhausted Google free-tier quota.

Configure WAF admission on the two active inference routes during approved staging. The Worker supports an optional `GEMINI_BURST` rate-limit binding as a regional prefilter. Choose thresholds and the binding namespace for the target account before enabling it. The SQLite ledger supplies strict shared enforcement independently of those regional controls. Leave public alternate Worker URLs disabled and preserve the directly routed Cloudflare client-IP header. Production edge configuration, free-tier CPU and operation headroom, alerting, and hosted operator access still require verification.

### SEC-03 upload and provider response limits

- The browser accepts originals up to 10 MiB, 12,000 pixels per side and 64 megapixels before decoding. The existing JPEG upload conversion still caps the longer side at 2,400 pixels and each encoded photo at 2 MiB.
- The Worker accepts up to five still JPEG, PNG or WebP files, 2 MiB and 8,388,608 pixels per file, 4,096 pixels per side and 32,000,000 pixels per submission. Five 2,400 × 2,400 browser uploads fit the batch cap. The multipart cap is 10 MiB plus 64 KiB. Reading is limited to 35 seconds inside the request lease, with a two-second elapsed-time check during structural validation and independent bounds on structure scans. Worker CPU limits still apply.
- Gemini success response ceilings are 1 MiB for extraction, 512 KiB for recovery, 16 KiB for summary, 32,000 bytes for Planner. Error response reads are capped at 32 KiB. An oversized quota error still applies the shared provider cooldown. Optional recovery and summary failures preserve accepted scan data.
- The Worker checks JPEG markers, PNG chunk order and checksums, and WebP RIFF and frame headers before dispatch. The Worker does not decompress the pixel data. Validate representative formats and dimensions, a five-photo upload, slow and interrupted clients, response overflow and optional fallbacks on approved staging. Measure Worker CPU and memory under concurrent admitted requests and verify that legitimate extraction responses fit the stage limits.

[Cloudflare Workers platform limits](https://developers.cloudflare.com/workers/platform/limits/)

### SEC-05 provider data and deployment approval

| Flow | Gemini input |
| --- | --- |
| Scanner and photo capture in Comparison | Sanitized package images and generic photo order for label extraction. Nutrient recovery can resend the sanitized images. Highlight ordering receives point IDs and positive or caution categories. |
| Saved/manual comparisons and manual analysis | Runs on-device with no Gemini requests. |
| AI Nutrition Coach meal planner | With separate opt-in, the meal count and allowlisted catalogue IDs plus their catalogue slots. The candidate set can reflect local filtering. Raw preferences, review reasons, food text, health and account data stay out of requests. |
| Legacy typed-question route | `/api/coach` returns 404 before reading the request or admitting provider traffic. |

- Google's additional terms, effective March 23, 2026, require API users to be adults and prohibit API clients directed at or likely to be accessed by under-18s. They limit the developer services to professional or business use, require an available region and require Paid Services for clients made available to users in the EEA, Switzerland or the UK. An optional consent control or an age field in a household plan cannot establish audience eligibility. Review the intended Expo and public audiences before enabling Gemini. [Gemini API Additional Terms](https://aistudio.google.com/docs/terms#age-requirements) · [Available regions](https://aistudio.google.com/docs/available-regions)
- For unpaid service, Google may use submitted content and outputs for product improvement and have human reviewers process them. Keep sensitive, confidential and personal information out of unpaid inputs, including visible content in images. Paid data-use terms differ and allow certain temporary logging. The terms also extend paid-style data handling to unpaid use in the EEA, Switzerland and the UK. That provision is separate from the Paid Services requirement for offering an API client in those regions. Verify the account's actual service arrangement and applicable retention before approval. [Google data-use terms](https://aistudio.google.com/docs/terms#data-use-unpaid)
- In approved staging, verify the public app routes and credentialed Worker share the approved region and access controls, test physical phone and camera framing with synthetic labels, inspect all four provider stages, and confirm private contents stay out of Worker logs, traces and diagnostics. Verify cached clients fall back to local planning after the request contract changes and the retired route never calls Gemini. Confirm the shipped default remains disabled and explicit opt-in is independent of sign-in and sync.

### SEC-06 transcription checks and staging evidence

- Use independently annotated synthetic and representative labels for English, Hindi, Gujarati and mixed scripts. Include benign package directions, role-like text, unreadable areas, incomplete ingredient lists, printed absence and cross-contact statements, duplicate photos, multiple products, and multi-column tables with blanks, dashes and RDA percentages.
- Compare both first-pass and recovered nutrition against the original labels. Measure omissions from the quote and unit checks, conflicting values that reach summaries or comparison, false allergen assurances and the effects of longer quotes on provider response limits. Check that old saved results are clearly labelled, new photos retain source references, and offline/manual workflows stay local.
- Treat agreement between a model-provided field and its model-provided quote as a consistency check. Qualify pixel-level accuracy separately against independently reviewed images. Repeat the checks on an approved hosted project before enabling inference.

[Gemini structured output guidance](https://aistudio.google.com/docs/structured-output) · [OWASP prompt injection prevention](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html)

### SEC-07 browser security headers

- Archive the generated `dist/_headers` with the deployed bundle. Cloudflare applies it to assets and SPA fallback. The Worker supplies security headers and a document-denying CSP on its JSON responses. Vite preview loads the same generated asset policy. Development HMR is outside this production policy.
- The CSP permits same-origin scripts, styles, fonts, service workers and APIs. Image sources include local assets, on-device data and blob URLs, and the exact Open Food Facts image origin. Only the configured Supabase URL origin enters `connect-src` for account-enabled builds. Keep Gemini traffic server-side and rebuild for each Supabase project. Inline scripts, inline style attributes, frames and objects are blocked.
- Review HSTS, frame denial, MIME sniffing protection, the no-referrer policy, camera access limited to the app origin, and same-origin opener and resource policies. HSTS applies over HTTPS to the serving host, with no subdomain or preload setting. Verify the hosted HTTP-to-HTTPS redirect separately and check that edge rules preserve a single enforcing CSP and compatible header values.
- Check Chrome and supported Safari/mobile devices with synthetic accounts and label images. Verify PKCE signup and recovery, optional Google redirect if configured, camera permission, PDF download, approved catalogue images, and a service-worker upgrade from the previous build. Inspect a cold install and an offline reload for the enforcing CSP. Previously installed clients receive these headers with the new shell when they reconnect and update.

[Cloudflare asset headers](https://developers.cloudflare.com/workers/static-assets/headers/) · [MDN Content Security Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP) · [MDN HSTS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Strict-Transport-Security)

## Account deletion operations

1. Assign an authorized primary operator and backup, and publish the agreed review and completion windows and privacy disclosure. Agree on cloud backup retention, restore suppression, deletion evidence retention and how users can remove local copies on each device.
2. Review pending requests through approved administrative tooling. Confirm the request against the verified account contact and authenticated account identifier. Keep the pending request visible and retain the request timestamp.
3. After the approved identity and retention checks, perform the hard Auth-user deletion in the correct project through Supabase Auth administration. Verify Auth removal and owner-row cascades across account, preferences, profile, history and comparison groups, and across the retained (retired) basket and diary tables, which remain in the schema untouched. Verify an unrelated account remains intact.
4. Send completion or failure information through the approved contact workflow. Record limited audit evidence and assign failed or delayed jobs for retry and escalation. The application records the request. Operator review, hosted deletion and notification are operational steps.

[Authentication and deletion design](AUTHENTICATION.md#deletion-workflow)
