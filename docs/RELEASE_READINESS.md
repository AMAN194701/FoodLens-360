# Release readiness

**Decision — hold public release.** Phase 13B corrected the reproduced Gujarati milk path in local fixtures, including the saved and offline paths. The safety gate still requires independent bilingual label review, live extraction validation and manual signoff. Hosted serving, capacity, provider terms and account-deletion operations remain release blockers.

Read the sixteen dispositions in the [Phase 13B remediation record](AUDIT_REMEDIATION.md) and the original findings in the [Phase 13A audit](FINAL_TECHNICAL_AUDIT.md). Use the [deployment runbook](DEPLOYMENT_RUNBOOK.md) for an approved staging rehearsal.

## Release gates

| Gate | Phase 13B state | Evidence needed to close |
| --- | --- | --- |
| Safety evidence and recommendations | **Blocked pending external verification**, AUD-01. The original Gujarati milk regression passes locally. | Independently reviewed English, Hindi, Gujarati and mixed labels, held-out live OCR false-negative measurement, package-only verification and expert signoff. MT-03/05/06/11/13/24/25. |
| Hosted serving and recovery | **Open**, AUD-03 and AUD-16. Local Wrangler served bundled assets, SPA navigation and the three API routes. | Approved root HTTPS origin, auth redirects and staged provider calls, asset and service worker rollout and rollback, client disconnect propagation. MT-27/29/31. |
| Worker budgets and operations | **Open**, AUD-02. The local scanner rejects throttled requests before reading multipart uploads. | Deployed edge admission, fleet-wide provider budgets, controls, alarms and sanitized staging smoke load. MT-31. |
| Backend ownership and lifecycle | **Open for hosted**, AUD-13. Real local tests verified owner and anonymous boundaries, Auth administration and deletion cascades. | Apply migrations on isolated staging, verify ownership and grants, then exercise hosted sign-in, email and optional OAuth. Assign a deletion operator and verify identity, retention, completion or failure notification and rollback handling. MT-15/16/21/30. |
| Provider use and privacy | **Open**, AUD-08. Provider input disclosures changed and existing consent boundaries passed local fixture checks. | Qualified approval for audience, age and region, enabled provider plan and terms, input policy and retention. MT-23/30. |
| Durable storage and offline | **Locally verified**, AUD-04/11. Browser regressions exercised rejected writes, retained form input, retry and cross-tab draft invalidation. | Native storage pressure and app eviction, overlapping local writes and hosted sync, expired offline sessions and device recovery. MT-20/21/26/27/28. |
| Scientific, localization and licensing review | **Open**, AUD-09/12. Changed safety and failure messages have preview translations. | Gazette rule and reference-product review, bilingual and assistive-technology signoff, and Open Food Facts database and image rights. MT-12/25/28/30. |
| Comprehensive acceptance | **Open**. All 31 manual cases remain **Not run**. | Complete the [manual verification plan](MANUAL_TEST_PLAN.md) with actual evidence. Obtain an explicit release-owner decision on any remaining findings. |

## Candidate verification

The [Phase 13B remediation record](AUDIT_REMEDIATION.md) identifies issue-specific automated and browser regressions and the boundary of each result. Build the release candidate from an identified revision and repeat the checks using the same locked dependencies that will be deployed.

Phase 13B completed **181 automated tests**, **ten Chromium suites**, the local Wrangler routing smoke test, and the real local Supabase suite. Type checking, the production bundle, service worker generation and the working-tree whitespace check passed. Hosted and live provider qualification, native-device work and the comprehensive manual plan remain open.
