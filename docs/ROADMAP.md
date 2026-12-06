# Development roadmap

These phases are proposed. Schedule the Expo rehearsal once the event date is confirmed, and use the exit criteria to decide what enters the live demo.

| Phase | Deliverables | Exit criteria |
| --- | --- | --- |
| 0. Foundation | Establish tooling, shared contracts, evidence rules, privacy defaults, and a small reviewed catalog and dish set. Confirm asset and dataset usage rights. | Team can reproduce local checks and trace each fixture to its source. |
| 1. Packaged-food workflow | Start with label capture and Gemini transcription in the local Worker. Add verified label review, barcode lookup, profile-aware allergen warnings, and normalized comparison. | Reviewed packages display the expected values and declarations. Missing or unreadable labels lead to actionable unknown states. |
| 2. Expo demo | Add recognition and portion confirmation for curated Indian dishes, nutrition estimates, a profile selector, diary, and English/Hindi coverage for demo flows. | Meet the [Expo acceptance criteria](PRD.md#expo-acceptance), rehearse with representative inputs, and prepare local sample images and manual entry for service outages. |
| 3. Personalization and household pilot | Add score explanations, richer family profiles and nutrition trends, dated prices, and budget suggestions. Validate user data export, deletion, and isolation. | Pilot participants can understand score and budget assumptions and manage their own records. |
| 4. Freshness and coaching | Validate visual cues by food category, test inconclusive states, and introduce the AI meal coach behind a limited rollout. Expand language and dish coverage where evaluation supports it. | Held-out evaluation and user review support the intended claims. Meal suggestions preserve constraints and freshness results communicate their limits. |
| 5. Startup readiness | Measure repeat use, correction rates, coverage, cost per scan, and data quality. Address operating costs and dataset, model, and provider terms before expanding. | Evidence from the pilot supports a decision on which workflows to scale. |
