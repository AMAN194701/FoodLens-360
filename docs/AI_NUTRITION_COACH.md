# Evidence-grounded AI Nutrition Coach

Shoppers need to ask follow-up questions about what FoodLens already knows. Generic answers may miss the exact product, preparation basis, actual purchase price, or gaps in a food diary. The coach reads the selected FoodLens records and keeps the original meaning of each value.

## Architecture

```mermaid
flowchart TD
    UI[Coach and context selector] --> Local[Local safety check and question routing]
    Local --> Consent{Is Gemini interpretation enabled?}
    Consent -->|Yes| Worker[Cloudflare Worker validates question and applies limits]
    Worker --> Gemini[Gemini Flash Lite returns an allowed topic and detail level]
    Gemini --> Gate[Validate topic against attached contexts]
    Consent -->|No| Gate
    Gate --> Tool[Run one read-only browser tool]
    Tool --> Engines[Existing label, profile, comparison, claims, basket and diary engines]
    Engines --> Render[Render structured facts, sources and limitations]
    Render --> History[Optional workspace-scoped local history]
```

The existing REST integration uses `generateContent` with a two-field structured response. Native function calling is available, but this implementation uses a validated single-step equivalent. The Worker never receives raw tools or obtains direct access to Supabase or browser records. A topic enum and display enum are the only accepted model output. Unknown fields, unsupported topics, arbitrary record identifiers and citations are rejected. Approved formatting and templates generate the explanation. No model-authored numerical or product statements enter the answer. This still leaves a model routing error possible on ambiguous wording. The browser can answer explicit questions or ask for clarification without the model.

[Google structured output documentation](https://aistudio.google.com/docs/structured-output) · [Google function calling documentation](https://aistudio.google.com/docs/function-calling) · [Google rate limits](https://aistudio.google.com/docs/rate-limits)

## Read-only tools and evidence

| Tools | Context and authoritative evidence |
| --- | --- |
| Product, ingredient, Match Score | Current scan or saved analysis, reviewed ingredient sources, selected goals and label safety. Match Score corrections are included when explicitly opening the corrected score from the scanner. |
| Comparison | Existing comparison, compatible measurement bases, original readings, printed MRP, entered prices, profile scores and differences. |
| Alternatives | Existing saved scans and unexpired catalogue results, reranked by the existing eligibility and safety logic. Source links preserve Open Food Facts attribution. Use the scanner to make a new catalogue request. |
| Claims | Existing regulatory assessment and calculations. Official rule links and original wording are preserved. |
| Basket, optimization | Current basket and attached proposal from the existing solver. Known subtotals remain distinct from complete prices. The coach links to the basket for optimizing or applying proposals. |
| Intake, trends, contributors, targets | The explicitly selected household profile and date. Existing analytics retain bounds, coverage and absent diary days. |
| Nutrition education | Reviewed nutrient or ingredient library. Missing references cause the coach to abstain. |

The context selector defines which records can be read. The current scan and solver proposal can be attached using their source-screen buttons. These handoffs use browser memory and expire on refresh. Follow-ups can reuse the previous topic locally and replace the requested nutrient. Specific amount questions return only matching readings and identify missing or conflicting label evidence. Explicit zero remains a reading. Ambiguous requests ask for the nutrient name. If a relevant product, profile or date is missing, the coach requests clarification. Per-answer limits bound displayed evidence. Built-in links go to fixed routes. Clicking a route leaves any saving, price changes, external lookup and optimization approval to the source screen.

## Privacy and security

- Default use is local. Users may select a product, comparison, basket, proposal, profile or diary independently. Neither attached records nor chat history are transmitted. The separate, revocable session control sends the current typed question and available topic names only. Users should keep private details out of submitted text. Cloud sync consent does not enable this control.
- History defaults to disabled. The versioned browser store saves up to eight conversations and 12 question-and-answer pairs per conversation per workspace. It can be renamed, cleared, disabled or deleted. Saved responses retain text and are historical, so ask again for current evidence. The in-memory state resets at sign-out or account switch.
- The Worker accepts only same-origin JSON requests from the app, with a 600-character question, an allowlisted topic list and a 4 KiB body limit. It uses the existing Worker-only Gemini secret and a fixed provider endpoint. CORS checks limit browser origins. Guest access is deliberately available, so deployment-scale abuse protection still requires infrastructure-level limits. The current per-isolate throttle allows six requests per client and 30 per isolate per minute.
- One provider call uses a nine-second timeout and up to 160 output tokens. Cancelling drops the outstanding request where possible. Quota, network and validation failures use the local response. The client observes provider cooldowns. Requests use no account cookies, and application logging excludes coach question text, evidence and model outputs.
- User text, package text and catalogue content are untrusted. No label text is sent in the model request. User text cannot dispatch an arbitrary tool or alter its permissions. Numerical facts and reference URLs are rendered from vetted tool output. There is no model output parser for prose, links, markup, code or data-changing actions.
- The coach can explain recorded facts and point to qualified help. Recognized urgent allergy symptoms receive immediate emergency guidance. It does not diagnose deficiencies, evaluate medical suitability or guarantee allergy safety.

## Evaluation

`node --experimental-strip-types tests/coach-benchmark.mjs` runs 16 synthetic cases against local tools. The set covers all tool groups, missing diary data, an emergency allergy question and a medical question. It checks expected facts or limitations and, in three citation cases, the authority domains. The timing removes the first round and excludes rendering and networking.

| Metric | Recorded result |
| --- | ---: |
| Expected tool or safety route | 16/16 |
| Expected evidence or limitation | 16/16 |
| Expected source attribution cases | 3/3 |
| Warmed measurements | 464 |
| Median local preparation plus tool time | 0.141 ms |
| 95th percentile | 1.326 ms |

Regression tests also exercise invalid request fields, unapproved tool choices, model-generated numbers and URLs, privacy consent, workspace-scoped storage, missing information, cancellations and provider failures. The browser test uses mocked extraction and model classification. Two live tests of one synthetic additive question reached Google and both returned HTTP 503. The retry reported `UNAVAILABLE` in 666 ms. Live model classification accuracy remains unverified.

## Remaining limits and next steps

- Local phrasing, date interpretation and nutrient aliases cover tested English, Hindi and Gujarati questions. Specific dates can be selected directly. More varied natural-language questions may need clarification or optional Gemini interpretation.
- Historical trends summarize the supported recorded period. The dashboard is the place to inspect full charts, entries and targets. Conversation history saves readable text without interactive citations or records.
- The coach offers reviewed education where the local library has coverage. It does not search the web or infer missing nutrient amounts, prices or product availability.
- Test a held-out set with successful live Gemini responses before the expo. Measure routing errors, refusals, provider latency and quotas separately from local computation. Review safety phrasing and validate real-label examples with a reviewer.
