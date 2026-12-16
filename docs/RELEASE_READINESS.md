# Release readiness

**Decision — hold public release.** Phase 13B corrected the reproduced Gujarati milk path in local fixtures, including the saved and offline paths. The safety gate still requires independent bilingual label review, live extraction validation and manual signoff. Hosted serving, capacity, provider terms and account-deletion operations remain release blockers.

Read the sixteen dispositions in the [Phase 13B remediation record](AUDIT_REMEDIATION.md) and the original findings in the [Phase 13A audit](FINAL_TECHNICAL_AUDIT.md). Use the [deployment runbook](DEPLOYMENT_RUNBOOK.md) for an approved staging rehearsal.

## Release gates

| Gate | Phase 13B state | Evidence needed to close |
| --- | --- | --- |
| Safety evidence and recommendations | **Blocked pending external verification**, AUD-01. The original Gujarati milk regression passes locally. | Independently reviewed English, Hindi, Gujarati and mixed labels, held-out live OCR false-negative measurement, package-only verification and expert signoff. MT-03/05/06/11/13/24/25. |
| Hosted serving and recovery | **Open**, AUD-03 and AUD-16. Local Wrangler served bundled assets, SPA navigation and the three API routes. | Approved root HTTPS origin, auth redirects and staged provider calls, asset and service worker rollout and rollback, client disconnect propagation. MT-27/29/31. |
| Worker budgets and operations | **SEC-02 locally implemented but pending hosted verification.** The SQLite ledger gates all five Gemini dispatch stages and denies exhausted capacity before reading request bodies. | Verify the hosted binding, project limits, edge admission, private shutoff, alerting and synthetic staging load. MT-31. |
| Backend ownership and lifecycle | **Open for hosted**, AUD-13. Real local tests verified owner and anonymous boundaries, Auth administration and deletion cascades. | Apply migrations on isolated staging, verify ownership and grants, then exercise hosted sign-in, email and optional OAuth. Assign a deletion operator and verify identity, retention, completion or failure notification and rollback handling. MT-15/16/21/30. |
| Provider use and privacy | **Open**, AUD-08. Provider input disclosures changed and existing consent boundaries passed local fixture checks. | Qualified approval for audience, age and region, enabled provider plan and terms, input policy and retention. MT-23/30. |
| Durable storage and offline | **Locally verified**, AUD-04/11. Browser regressions exercised rejected writes, retained form input, retry and cross-tab draft invalidation. | Native storage pressure and app eviction, overlapping local writes and hosted sync, expired offline sessions and device recovery. MT-20/21/26/27/28. |
| Scientific, localization and licensing review | **Open**, AUD-09/12. Changed safety and failure messages have preview translations. | Gazette rule and reference-product review, bilingual and assistive-technology signoff, and Open Food Facts database and image rights. MT-12/25/28/30. |
| Comprehensive acceptance | **Open**. All 31 manual cases remain **Not run**. | Complete the [manual verification plan](MANUAL_TEST_PLAN.md) with actual evidence. Obtain an explicit release-owner decision on any remaining findings. |

## Candidate verification

The [Phase 13B and Phase 13 final remediation record](AUDIT_REMEDIATION.md) identifies issue-specific automated regressions, corrected data contracts, and exact verification boundaries. Build the release candidate from an identified revision and repeat the checks using the same locked dependencies that will be deployed.

Phase 13 final remediation and Nutrition Dashboard removal verified **176 automated tests** (`npm test`, with retired diary-only unit/browser tests removed and all remaining packaged-food, Match Score, allergen, warning, comparison, claims, basket, coach, portion math, and offline tests preserved), TypeScript type-checking (`tsc --noEmit`), Vite production bundling, service worker generation (`scripts/build-sw.mjs`), the local Wrangler worker-routing smoke test (`tests/worker-routing.integration.mjs`), and `git diff --check`. Browser E2E (`tests/*.browser.mjs`, requiring `playwright-core`), live Gemini photo extraction, hosted Supabase auth/sync, and manual cases in [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md) remain **Not run** in this environment prior to Phase 14 deployment. The Smart Grocery Basket was retired before Phase 14 (184 automated tests pass after removal — basket solver/store tests replaced by removal guards, no unrelated coverage deleted; existing basket records retained untouched and ignored).
