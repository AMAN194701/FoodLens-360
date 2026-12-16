# Phase 13B staging and release runbook

Public release is blocked. Use an owner-approved, isolated staging project and synthetic accounts, package photos and questions. Use [Release readiness](RELEASE_READINESS.md) to track approval.

## Build and serve

1. Identify the exact release revision and lockfile. Run `npm ci`, `npm test`, `npm run build`, and `node tests/worker-routing.integration.mjs`. Archive revision, assets and hashes together. The last command starts a temporary local Worker without provider credentials.
2. `wrangler.deploy.jsonc` bundles `dist` with the Worker. The asset handler supplies SPA navigation fallback and the Worker handles `/api/*` first, including API errors. The template has Worker subdomain and preview URLs disabled. In an approved environment-specific copy, set the intended Worker name and bind a dedicated, approved root HTTPS custom domain. Keep frontend and Worker API on that origin. Use `wrangler.jsonc` for the existing Vite development flow.
3. Set the Supabase URL and publishable key at build time only for the selected staging project, and verify the exact callback and password recovery URLs in Supabase. Configure the Gemini key through Worker secrets, using a dedicated bounded project. Store administrative keys in the operator environment. Keep administrative and provider credentials out of client assets, source, console output and deploy logs.
   Vite accepts only `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_SUPABASE_GOOGLE_ENABLED` as public environment variables. Leave the optional settings empty for a guest build. A legacy anonymous JWT is accepted only with a loopback Supabase URL. Both Vite development and preview servers bind to localhost by default.
4. Before opening staging access, verify direct links for Scanner, Comparison, Coach, Profile, History, Account, Auth callback and password recovery. Verify manifest, icons, service worker and hashed assets across reload and offline. Check all three same-origin API routes using approved synthetic requests. A scanner failure should be JSON with the appropriate status. API paths and sensitive responses must bypass the public app-shell cache.
5. Keep the previous Worker and bundled assets as one identified rollback artifact. Retain prior hashed assets while open clients update and exercise service worker upgrade and rollback on staging. Restore the previous compatible frontend and Worker together. Preserve browser records and use forward-compatible database migrations. Clearing browser storage is outside routine rollback.

[Cloudflare static asset routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/) · [Cloudflare request cancellation](https://developers.cloudflare.com/workers/runtime-apis/request/)

## Capacity and provider controls

- Resource owners must define the supported guest burst, per-client and fleet capacity, provider request and token ceilings, and escalation contacts before staging exposure. Include both the extraction and optional highlight calls in the scanner budget, Coach interpretations in the shared Gemini budget, and Open Food Facts lookup and cache behavior in its own budget. Derive limits from the least upstream capacity and observed healthy latency.
- Enforce route-specific request and upload admission at the edge before Worker body processing. Configure fleet-wide provider budgets independently of the Worker isolate counters. The scanner's local counter now runs before multipart reads. Client disconnects feed into the provider requests, but a provider may have started processing and may still count the call.
- Verify normal guest access, approved peak volume, overload and recovery using bounded traffic owned by the staging operator. Check `429` and `Retry-After`, upstream calls per accepted request, provider ceilings, alarms and the operator escalation or shutoff path. Keep metrics and alert payloads free of photos, questions, profiles and identifiers.
- The release owner must approve the intended audience, territories, provider plan, protections and data handling before enabling external inference publicly. Google's Gemini terms restrict use in services likely to be accessed by under-18s, limit supported regions and specify protections for unpaid inputs. Use synthetic inputs and package-only imagery during qualification. Form copy and separate consent controls support the operator's review.

[Cloudflare Worker rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) · [Gemini API terms](https://aistudio.google.com/docs/terms)

## Account deletion operations

1. Assign an authorized primary operator and backup, and publish the agreed review and completion windows and privacy disclosure. Agree on cloud backup retention, restore suppression, deletion evidence retention and how users can remove local copies on each device.
2. Review pending requests through approved administrative tooling. Confirm the request against the verified account contact and authenticated account identifier. Keep the pending request visible and retain the request timestamp.
3. After the approved identity and retention checks, perform the hard Auth-user deletion in the correct project through Supabase Auth administration. Verify Auth removal and owner-row cascades across account, preferences, profile, history and comparison groups, and across the retained (retired) basket and diary tables, which remain in the schema untouched. Verify an unrelated account remains intact.
4. Send completion or failure information through the approved contact workflow. Record limited audit evidence and assign failed or delayed jobs for retry and escalation. The application records the request. Operator review, hosted deletion and notification are operational steps.

[Authentication and deletion design](AUTHENTICATION.md#deletion-workflow)
