# Alternative recommendations

Use **Find alternatives** after a successful packaged-food scan. Confirm the category shown above the button. When a printed barcode is available, a barcode lookup can suggest catalogue categories. The package remains the source of truth for product identity and warnings. The user can choose a related category explicitly and search again. Sparse results never relax ranking or safety thresholds.

## Sources and evidence

FoodLens reuses successful scans saved in the comparison workspace. Its first external provider is [Open Food Facts](https://world.openfoodfacts.org/). The Worker uses the [v2 barcode and search API](https://openfoodfacts.github.io/documentation/docs/Product-Opener/v2/search/get-search/) with an allowlisted host, an identified User-Agent, a category taxon and an India catalogue filter. India tags indicate market metadata. FoodLens has no store inventory feed or current-price feed. A barcode never supplies market information. Comparable catalogue alternatives can be added to the same four-product workspace and kept beside a later package scan.

The adapter validates barcodes and extracts attributable nutrition, ingredient, allergen, additive, serving, quantity and preparation data. It preserves explicit zero and comparison operators. Unrecognized fields and ambiguous measurement units are omitted. Mass and volume remain separate, and prepared amounts are excluded from ranking. Catalogue values retain their source and retrieval date. When available, the original update date is also shown. Catalogue evidence remains distinct from package photo readings, even for the same barcode. Catalogue prices are not imported. Manually entered purchase prices use the comparison workspace's quantity and currency rules.

## Ranking and safety

The browser reuses [FoodLens scoring](MATCH_SCORE.md), [comparison rules](COMPARISON.md), [Ingredient Intelligence](INGREDIENT_INTELLIGENCE.md) and [allergen matching](ALLERGEN_MATCHING.md). Open Food Facts receives no profile data, allergy selections, health preferences, photos or scores. Changing profiles reranks the retrieved records locally.

A candidate must share the selected category and a compatible preparation state. Known category collisions, flagged catalogue records and duplicate variants are screened. A recommendation requires both products to be scorable on the same basis with the same active criteria and weights, at least three exact usable factors, and enough evidence for the selected quantitative goals. The default configurable thresholds are a five-point gain and at least one beneficial change of 10% of the original amount or 1% of the applicable scoring reference, whichever is larger. A zero original amount supports absolute differences. Total sugar is separate from added sugar. Missing or bounded values cannot create a ranking advantage. Increases in comparable total sugars can appear separately as a trade-off. Ingredient concern flags are used as trade-offs and a tie-breaker. Saved scans take precedence on otherwise equal evidence.

A manufacturer warning, direct allergy conflict, possible cross-contact or missing evidence relevant to a selected allergy blocks recommendation. Catalogue allergen and trace fields can be empty even when a package carries a warning. Catalogue data can show a reason for exclusion, and recommendations for allergic profiles require package evidence. A product card never confirms allergy safety. The comparison workspace shows individual scores and evidence without declaring a winner when catalogue values are involved.

## Request handling

The Worker retrieves up to 18 records per search, with a 350 KB response limit, a four-second timeout per attempt and one retry for network failures or upstream server errors. It respects upstream rate limits and `Retry-After`. Successes are cached for 20 minutes in a bounded per-isolate cache, and overlapping identical requests share an upstream fetch. A per-isolate cap limits new lookups. The browser cancels outdated lookups and briefly reuses successful searches. A shared Worker fetch can finish after one browser cancels. Saved scans can be evaluated when the provider fails.

## Licensing and limitations

See [Open Food Facts licensing guidance](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/) and [API limits](https://openfoodfacts.github.io/openfoodfacts-server/api/). Attribute the database under ODbL 1.0, individual contents under DbCL where applicable and unmodified product images under CC BY-SA 3.0 where published as such. Linked source records provide contributor attribution. Keep external records identifiable. Review redistribution, share-alike requirements for derived databases and any applicable packaging rights before commercial deployment.

Community records can be stale, incomplete or incorrectly categorized. Exact evidence requirements can yield no supported alternatives, especially for lower-added-sugar goals or allergy profiles. Taxonomy search uses an English category slug, and automatic inference from package names covers common cases. Prepared mixes and unknown measurement dimensions need stronger proof before they can be ranked. The next step is to benchmark catalogue records against real Indian pack labels and expand verified category identification.

## Live catalogue spot check

On 10 December 2026, two India-tagged search requests each returned a page of 12 records. The same adapter and ranker evaluated those records with a catalogue record as the comparison baseline.

| Category | Response time | Retrieved | Usable nutrition | Added sugar | Declared allergens | Cross-contact | Balanced-profile results |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Breakfast cereals | 1.67 s | 12 | 11 (9–23 entries each) | 6 | 9 | 4 | One from Chocos, with a six-point gain on the same per-100-g basis and 80% criterion completeness |
| Fruit juices | 1.24 s | 12 | 10 (8–17 entries each) | 7 | 3 | 0 | No supported alternative from Pulpy Orange |
| Biscuits | 0.89 s, 0.50 s on retry | 0 | — | — | — | — | Provider returned HTTP 503 twice |

For cereals, 11 records were excluded (one baseline, two category conflicts, three catalogue or preparation issues, and five with insufficient evidence or improvement). For juices, one record failed parsing and the other 11 were excluded (three baseline or equivalent records, three category conflicts and five with insufficient evidence or improvement). Neither baseline yielded an eligible alternative when the profile selected lower added sugar or a wheat allergy. The barcode endpoint returned HTTP 200 for Chocos in 0.42 seconds. This sample does not estimate coverage across India. Browser tests use labelled test fixtures and intercepted requests. No live Gemini request was made for this phase.
