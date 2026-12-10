# Release readiness

**Decision — hold public release.** A successful build and green regression suite support continued controlled verification. Reproduced multilingual allergen misclassification is a safety blocker. Provider terms, deployment routing, account deletion operations, and native-device evidence are separate gates.

No issue was remediated during Phase 13A. The status below applies to the audited development files, including changes beyond commit `3b287ca`. Do not use that commit alone as the audited release candidate.

## Release gates

| Gate | Current state | Evidence needed to close |
| --- | --- | --- |
| Safety evidence and recommendations | **Blocked**, AUD-01 | Bilingual reference set, unsupported-language abstention, patient-safe test copy and independent signoff on scanner, warnings, comparison, alternatives and optimizer. Verify MT-05, MT-06, MT-13 and MT-24. |
| Hosted serving and recovery | **Open**, AUD-03 | Reproducible artifact from immutable source, staged root HTTPS origin, API forwarding, true deep-link routing, correct provider redirects, deployment rollback rehearsed. |
| Worker budgets and operations | **Open**, AUD-02 | Approved edge capacity and provider quotas, documented operator alarms, 429 behavior, controlled admission and sanitized failure handling. |
| Backend data security | **Open for hosted** | Apply both migrations in staging, compare grants and RLS with source, verify two independent accounts, guest restrictions and stale revisions. Test recovery, email, and optional OAuth on allowed origins. |
| Privacy lifecycle and age/territory | **Open**, AUD-08 and AUD-13 | Approved audience and provider-plan scope, plain-language consent, documented sensitive-data boundaries, retention and deletion operator, hosted execution and audit trail. |
| Durable storage and offline release | **Open**, AUD-04 and AUD-11 | Confirm accurate persistence status, account isolation, IndexedDB maintenance and recovery, app update and offline expiry on native devices. |
| Scientific and licensing review | **Open**, AUD-09/AUD-12 | Rule-by-rule Gazette subject-matter review and bilingual signoff. Review ODbL database and image obligations, attribution, source provenance and any data exports or reuse. |
| Accessibility and release QA | **Open** | Completed applicable manual cases with actual evidence, native installation and screen-reader checks. Reviewed placeholders and illustrative testimonial language. |

## Deployment and review checklist

1. **Prepare a reproducible candidate.** Identify the release revision and source artifact, including all migrations, Worker routes, locale dictionaries, icon assets, Service Worker generation, tests and docs. Install locked dependencies, run unit and browser gates and archive build hashes. Stop if production depends on ignored files, mixed versions, or untracked material outside the release revision.
2. **Serve the built app over HTTPS at the configured root.** Route known browser paths to the SPA for direct visits. Keep `/api/packaged-food/analyze`, `/api/packaged-food/catalogue` and `/api/coach` routed to the Worker. Verify response type and status through the real origin. Serve the manifest and Worker at their declared paths. Preserve hashed chunk files during a phased rollout so open tabs can finish. Rehearse failed pre-cache and rollback without touching users’ local records. A successful local Vite proxy test is not production evidence.
3. **Configure cloud sign-in only when ready.** Use just the Supabase URL and publishable key in the frontend. Keep Gemini, database admin and privileged Supabase credentials server-side. Confirm exact signup, password reset and optional OAuth origins. Install both migrations in a disposable hosted project before any target environment. Check table and RPC grants, expected owner checks, account deletion cascades and revision conflicts. Keep RLS and redirect verification as independent release gates. [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
4. **Establish a provider-use and privacy decision.** Review Gemini’s current regional, age and unpaid-input restrictions for the intended Indian audience and any other regions. Review whether photos or typed prompts could contain private material. Keep test data synthetic or consented and free of personal information. Check deployment logs and monitoring retention. Agree on incident response, provider quota handling and account deletion ownership before public enablement. [Gemini API terms](https://aistudio.google.com/docs/terms) · [Cloudflare Worker rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
5. **Review product catalogue rights.** Preserve visible source and retrieval dates. Treat India catalogue tags as catalogue metadata. Confirm current database licence, image-specific terms, redistribution, export and caching obligations. Review user-facing availability language. [Open Food Facts API licensing guide](https://openfoodfacts.github.io/openfoodfacts-server/api/)
6. **Review evidence and consumer disclosures.** Independently verify FSSAI rule dates, scopes, thresholds, exceptions, populations, comparative references and link accuracy. Treat ingredient hazard, exposure and individual sensitivity as distinct. Review the scoring policy and health language. Keep illustrative reviews identified as such and distinguish browser installation from Play Store publication. [FSSAI amendments](https://www.fssai.gov.in/food-law/regulations/amendments/advertising-claims)
7. **Complete the manual plan on physical devices.** Run all applicable [manual verification cases](MANUAL_TEST_PLAN.md), record positive and negative evidence, resolve all P0/P1 failures, and obtain an explicit owner acceptance for any remaining P2/P3 items.

## Recommended sequence

1. Close AUD-01 first. Withhold safety-dependent recommendations from unsupported-language or conflicting labels until independent validation.
2. Resolve deployment, quota, provider terms and account-deletion gates together. Run hosted ownership and consent checks before exposure to real users.
3. Correct misleading durable-save feedback and review offline or stale states. Then verify against quotas, provider outages, multiple tabs and native devices.
4. Complete bilingual and regulatory review, review recommendation scope and nutritional edge cases, and re-run the full acceptance plan. Release to a controlled pilot only after gates are satisfied.

Detailed findings and evidence are in the [technical audit](FINAL_TECHNICAL_AUDIT.md). No hosted service or native device has been approved by this audit.
