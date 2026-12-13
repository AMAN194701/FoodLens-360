# Smart Grocery Basket Optimization

A grocery shopper needs a combination that fits the budget and preserves the shopping list. A list of individually appealing substitutes can exceed the total budget or leave too little food. FoodLens optimizes the basket together and shows a proposal for review.

The basket page uses familiar shopping-cart patterns: a budget/total/remaining/product-count summary, compact product cards (thumbnail, name and brand, package size, price per package, quantity stepper, line total, remove, and **Find Better Alternative**), and an evidence-backed basket overview that lists allergy/manufacturer issues and missing prices, pack sizes or nutrition without treating missing data as safe. Optimization is presented as three plain-language goals — **Save More Money**, **Make Healthier Choices**, **Balance Health and Budget** — mapped to the existing solver modes (`savings`, `nutrition`, `balanced`); the technical mode/priority selects remain under collapsed Advanced settings. Proposals present original vs. suggested products with price differences and supported nutrient changes, let the shopper accept or reject individual swaps, and only change the basket on Apply (the original can always be restored). Printed MRP stays separate from the entered purchase price, and no market prices are invented.

## Workflow and architecture

Add products from the Food Scanner, Product Comparison, Healthier Alternatives, or a new scan on the basket page. The **Save scan for later** action and locally saved comparison and basket records form the searchable product list. The app reuses the scanner and the Open Food Facts Worker route from Phase 6B. An optional lookup sends only the catalogue category needed for discovery. Local and external records retain their existing source attribution. An India catalogue tag does not establish store inventory.

The browser keeps basket entries and quotes in a versioned localStorage record. It can restore the previous basket and up to four named plans, including their budget, period, and preferences. The current schema validates each product against the existing scan snapshot contract. The previous demonstration did not persist data. Changing currency clears the budget and category limits. Prices in other currencies stay labelled and are unavailable to the new budget until replaced by a quote in that currency. Saving a thumbnail is optional, and the basket stores no raw package images. Storage-limit failures leave the last persisted basket visible and allow retry.

The Web Worker receives only local copies of the basket inputs and minimal profile records. It builds the candidate sets and solves locally. Edits, profile changes, page exit, and cancellation terminate outdated jobs. The scanner, Match Score, claims, and yellow warning section remain independent. Marketing claim assessments are shown for saved local scans and contribute no optimization score.

## Inputs, quantities, and safety

- Each line is a required category and shopping quantity. Keeping the original retains the currently selected number of packages. An unlocked line can use a supported alternative. Replacement packs cover the declared minimum in original-pack equivalents. Different sizes require consent. There is no density conversion between mass and volume.
- For a compatible alternative, the app fixes the smallest integer pack count that covers that minimum. It rejects counts above the user’s replacement cap. Because added packs would overfill the line and change the nutrition comparison, the solver does not buy arbitrary quantities to improve its objective. Choose a larger minimum explicitly to model a larger required purchase.
- Direct and household profiles use the existing nutrition goals and allergen matching. Shared items must pass for every intended consumer. A line can be assigned to a subset of household members. Missing assigned profiles, matching allergens, possible cross-contact, incomplete allergy evidence and manufacturer warnings can block a recommendation. Catalogue records are not treated as cleared for an allergic consumer. Explicit vegetarian evidence is required when relevant, and conflicting ingredient evidence blocks the product. Custom dietary notes require manual review before substitutions. Free-text notes are not interpreted as numeric goals.
- Keep only alternatives that pass Phase 6B category, identity, preparation, source, score, and comparable-evidence checks. The basket also requires matching preparation directions when present and sufficient evidence on the purchased amounts. A missing original pack size blocks substitutions because the required quantity cannot be established.
- Actual per-pack quotes are user entered or reused from saved records and calculated in integer minor units. Printed MRP is displayed separately. A missing price stays unknown, including when an MRP exists. The original basket shows its known subtotal when incomplete. An alternative with unknown price can appear as nutrition-only until it has a quote.

## Mathematical formulation

For shopping requirements indexed by i, choose one eligible option j per requirement. The binary variable xᵢⱼ is one if the option is selected. Each option already fixes an integer package count and price for that count. This is a multiple-choice knapsack with category caps.

- **Coverage** · The sum of xᵢⱼ over j equals one for every required line. Locked lines have only their original option. No requirement is silently dropped.
- **Budget** · The sum of package costs times xᵢⱼ is at most the configured budget. Apply the same inequality for each configured category cap. Each line keeps its required category for cap accounting even after applying a replacement.
- **Eligibility** · Exclude incompatible sizes, unsafe choices, choices without a price in the budget currency, and unsupported substitutions before search.
- **Nutrition** · For each comparable criterion, compare the exact purchased amount against the original. Reverse the sign for nutrients the profile seeks to limit. Divide by the greater of the original amount and 5% of the documented Match Score nutrient reference, then clip to [−1, 1]. Average these changes with weight 3 for requested goals and weight 1 for other baseline criteria. Substitutions need at least three comparable criteria including each requested criterion and a positive change in an applicable priority. Missing evidence cannot contribute a favourable term. This quantity is an objective input rather than a household health score.

The objective sums per-line nutrition quality, subtracts normalized spending, and subtracts small substitution and preferred-brand penalties. Nutrition quality and penalties are divided by the number of requirements. The cost term for balanced and nutrition modes divides by the budget, with a floor of one minor unit.

| Mode | Nutrition weight | Spending weight | Substitution penalty | Preferred-brand penalty |
| --- | ---: | ---: | ---: | ---: |
| Balanced | 0.65 | 0.35 | 0.025 | 0.02 |
| Nutrition | 0.90 | 0.10 | 0.01 | 0.01 |
| Savings | 0.20 | 1 per minor unit | 0.025 | 0.02 |

Savings requires the same supported nutritional improvement as other modes. Cheaper nutrition-equivalent products can fall outside the eligible set. Savings also rejects substitutions with negative weighted quality or a comparable criterion that deteriorates by over 10% on the normalized scale. One minor unit outweighs the whole range of the tie-breakers, making cost the first priority. A brand preference is soft. No weights override a budget or safety constraint.

## Search and performance

The solver seeds the search with the cheapest eligible option on each line. Since each line has a fixed category, this is simultaneously the minimum cost for the full basket and for each category. If that seed exceeds a cap or budget, or a line has no eligible option, the model is infeasible. Constraints are not relaxed.

Branch-and-bound removes choices dominated on cost and objective, skips partial baskets that cannot fit the remaining budget and prunes branches whose optimistic objective cannot beat the incumbent. Equal-quality solutions prefer lower cost, then deterministic product identifiers. Exhausted search proves the best combination among evaluated choices. The worst case is exponential in the number of lines. At 80,000 visited nodes or a 250 ms search deadline, it returns the best feasible incumbent with a bounded-search label. The UI also has an eight-second job watchdog that covers preparation and search together. The optimizer handles up to 24 lines and six eligible priced replacements per line, plus the original. A result is scoped to these candidates, never all products on the market.

## Nutrient totals and proposal

Scale readable amounts per 100 g or 100 mL to the declared package size and number of packs. A reliable serving size supports conversion when no direct density reading exists. Combine only equivalent units and preserve zero, strict bounds, and open intervals. Unknown or conflicting amounts remain unknown. Coverage reports how many product lines contribute to each subtotal. Aggregate differences use complete, exact totals in both baskets. A zero baseline has no percentage change. Per-replacement cards show comparable changes, including adverse trade-offs. Purchased nutrition does not specify how much anyone eats during the budget period.

## Measured benchmark

Run `node --experimental-strip-types tests/grocery-benchmark.mjs`. These are **synthetic**, prefiltered inputs with three choices per requirement. All selected plans were checked for the budget, category caps, safety flags, and minimum package quantities. Independent exhaustive enumeration verified the 5- and 10-line exact results. Timings are a single local Node run, excluding catalogue lookup, candidate preparation, or rendering. Feasible evaluations include the cheapest seed.

| Lines | Search | Time | Nodes | Feasible evaluations | Budget | Original cost | Cheapest baseline | Proposed cost | Objective gain over baseline |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 | Exact | 0.39 ms | 16 | 2 | ₹24.30 | ₹23.80 | ₹18.80 | ₹21.31 | +0.0678 |
| 10 | Exact | 0.14 ms | 268 | 7 | ₹51.85 | ₹50.85 | ₹40.85 | ₹50.12 | +0.1448 |
| 20 | Exact | 5.52 ms | 67,975 | 18 | ₹103.50 | ₹101.50 | ₹81.50 | ₹103.17 | +0.1779 |
| 24 | Bounded at 4,000 nodes | 0.35 ms | 4,000 | 11 | ₹123.48 | ₹121.08 | ₹97.08 | ₹123.39 | +0.1635 |

The 10-line savings run was exact at ₹40.85, saving ₹10.00 against its synthetic original. In balanced mode the same fixture spent ₹50.12 and improved the objective by 0.1448 relative to choosing every cheapest eligible option. Higher balanced-mode spending than the cheapest baseline can be intentional.

## Data coverage and next steps

A live Open Food Facts India-tagged cereal query returned five records in 1.49 seconds on 10 December 2026. All five parsed with nutrition, four had usable package sizes, four had declared allergen entries, and three contained cross-contact text. None had a FoodLens purchase quote, so the sample did not produce a budget-verified proposal. This is a provider spot check, not a claim about Indian market coverage. Browser tests use mocked scan and catalogue responses. There was no live Gemini test or comprehensive manual product testing in this phase.

Sparse catalogue records, ambiguous pack weights, strict safety rules, and missing current prices can limit proposals. Before the Expo, test with consented household shopping lists, reviewed package variants, and dated store quotes. Measure quote coverage and how often the optimizer can offer a useful, budget-feasible substitute without loosening safety.
