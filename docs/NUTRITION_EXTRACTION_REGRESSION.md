# SEC-06 nutrition extraction regression

## Evidence and comparison

The labels and annotations came from the local `FoodLens-OCR-Benchmark` directory, read-only. I checked the eleven Réal values, the serving declaration, the column headings and the footnote symbols in `photos/Real Juice.jpg`. It prints **Serve Size: 150 ml**, **Servings per pack: 6.7**, and **Per Serve % contribution to RDA** beside **Per 100 ml**. The note on total sugars says fruit sugars are included. There is no separate fibre or saturated-fat amount.

[The authored provider fixtures](../tests/nutrition-label-fixtures.mjs) use the printed values, with row and heading quotes arranged in the scanner’s structured response format. The original failing Gemini response was unavailable during that investigation. The archived Gemini snapshots were synthetic cereal responses after the Worker normalized them. The comparison below describes the authored-response reproduction. The later captured response is covered separately.

Each cell below lists **correctly accepted / rejected / accepted with an incorrect identity, value, unit or basis**. The replay used the production `analyzeImages` entry point and a mocked Gemini transport in a detached v1.0.0 worktree at `803245d`, a copy of the existing pre-fix working tree, and the fixed working tree. v1.0.0 used the same numeric `headings` and `rows` structure but did not require `headingEvidence` or row quotes. Its own ingestion path received the same fields and ignored the extra evidence properties.

| Product and verified readings | v1.0.0 | Before this fix | After this fix |
|---|---:|---:|---:|
| Réal juice, 11 amounts and 8 printed RDA percentages | Amounts 10/0/1, RDA 4/4/0 | Amounts 0/11/0, RDA 0/8/0 | Amounts 11/0/0, RDA 8/0/0 |
| Parle-G Gold, 9 benchmark amounts and 6 corresponding RDA percentages | Amounts 9/0/0, RDA 6/0/0 | Amounts 9/0/0, RDA 6/0/0 | Amounts 9/0/0, RDA 6/0/0 |
| Horlicks Women’s Plus, back photograph with 6 RDA percentages and no nutrient amounts | RDA 5/0/1 | RDA 5/0/1 | RDA 6/0/0 |
| Dairy Milk Roast Almond, 9 annotated Indian per-100-g declarations | Amounts 9/0/0 | Amounts 9/0/0 | Amounts 9/0/0 |
| Gems, 9 annotated per-100-g declarations on the 17.4 g pack | Amounts 9/0/0 | Amounts 9/0/0 | Amounts 9/0/0 |

The Parle-G fixture uses `photos/parle gold.webp` and `ground-truth/parle-gold.json`. The Horlicks fixture uses `photos/Women horlicks back .jpg` and `ground-truth/women-horlicks-back.json`. The RDA-only values were checked against the photograph. The existing repository Horlicks powder fixtures cover a separate format. The Dairy Milk and Gems fixtures use `ground-truth/dairy-milk-roast-almond-back.json` and `ground-truth/gems.json` with their corresponding photos. Their running text is quoted as paired excerpts of the printed heading and individual nutrient clause. These are representative annotated subsets of the photographed panels.

## Rejected Réal readings

`9afe83f` introduced the provider table gate in `shared/nutrients.ts`, `tableRows`. A strict `sameLabelText(headingEvidence, headings)` check returned an empty table when the quoted header included serving metadata absent from the structured column list. Replaying the two adjacent revisions showed 10 correct amounts and one wrong identity at `76b3728`, and all 11 rejected at `9afe83f`. Before this fix the existing caption handling removed the title first. `Serve Size: 150 ml | Servings per pack: 6.7` still preceded the two exact column headings, so the gate rejected all of the following readings before per-row validation. The column order and both original headings were correct.

| Extracted amount | Unit | Basis | Authored row quote | Before this fix |
|---:|---|---|---|---|
| 53 | kcal | Per 100 ml | `Energy 53 kcal 4 %` | Header gate rejected the row |
| 0 | g | Per 100 ml | `Protein 0 g -` | Header gate rejected the row |
| 13.1 | g | Per 100 ml | `Carbohydrate 13.1 g -` | Header gate rejected the row |
| 12.6 | g | Per 100 ml | `Total Sugars* 12.6 g -` | Header gate rejected the row |
| 8.3 | g | Per 100 ml | `Added Sugars 8.3 g 25 %` | Header gate rejected the row |
| 0 | g | Per 100 ml | `Total Fat 0 g 0 %` | Header gate rejected the row |
| 0.7 | mg | Per 100 ml | `Sodium 0.7 mg 0.05%` | Header gate rejected the row |
| 0.04 | mg | Per 100 ml | `Iron 0.04 mg 0.3%#` | Header gate rejected the row |
| 18 | mg | Per 100 ml | `Vitamin C 18 mg 33.8%#` | Header gate rejected the row |
| 1.1 | mg | Per 100 ml | `Calcium 1.1 mg 0.2%#` | Header gate rejected the row |
| 33.8 | mg | Per 100 ml | `Potassium 33.8 mg 1.4%#` | Header gate rejected the row |

An isolation replay quoted only the two column headings. Before this fix, all eleven numeric amounts were then retained, with the following normalization errors also present at v1.0.0.

- `nutrientIdentity` used `Total Sugars*` as an unfamiliar label ID, `label:total_sugars`, and used `label:added_sugar` for the Horlicks `Added Sugar*` percentage. Both now resolve to their known nutrient IDs in photo extraction. The source name is preserved and previously saved identities still validate.
- `tableRows` called `parseAmount` for RDA, then required an empty remainder or exactly `%`. `0.3%#`, `33.8%#`, `0.2%#`, and `1.4%#` left `%#`, so the Iron, Vitamin C, Calcium and Potassium reference values were excluded. The marker is now interpreted separately when parsing a reference percentage. The original printed percentage and heading stay with it.

The isolation replay passed the existing `Per 100 ml` normalization, amount-unit checks, decimal and zero handling, dashed-RDA rules, and multi-line `%`/`RDA` recognition. These did not cause the table-wide failure. A mocked upload through `handleRequest` returned HTTP 200 with zero amounts before the fix and called both extraction and recovery. Recovery returned the same rejected header in that replay. The fixed upload returned HTTP 200 with eleven amounts after primary extraction. The fixed code accepts the explicitly formatted serving declaration as header context and still requires the exact ordered columns. Its numbers cannot supply a nutrient amount or an amount basis. The separate serving-size observation still follows the existing evidence checks.

The balanced profile uses protein, added sugars and sodium on the per-100-mL basis for **3 of 5 criteria, 60% weighted completeness, and a provisional Match Score**. The separately printed per-serving percentages are neither scoring inputs nor scaled values. The verified 150 ml serving supports a volume-to-volume serving calculation. The fixture produces no per-100-g values.

## Captured-response replay

A later, approved diagnostic scan returned all eleven printed amounts in one `Per 100 ml` column. The headings matched exactly. Gemini put `kcal` in the structured `unit` field and `53` in the amount cell, while its row quote read `Energy 53 kcal 4 %`. The row validator assembled the separate unit before the cells and expected `Energy kcal 53 4 %`. All eleven rows failed that ordering check. Recovery was blocked by the local optional-call budget on that scan.

The offline replay now accepts a separate unit immediately after the sole amount cell. Full row agreement, the original heading order, photo binding, unit compatibility, and the existing plausibility checks still apply. The captured regression fixture contains only the nutrition table. Its eleven amounts and eight separate RDA percentages match the original photo. The balanced profile has 60% completeness and a provisional score per 100 ml. A separate serving-size validation condition still requires a bare numeric structured value and separate unit.

## Security regression coverage

| Protection | Regression coverage |
|---|---|
| Untrusted English, Hindi and Gujarati text stays data. Tool-like and incomplete responses stay out of the parser. | `multilingual resource text stays at the data boundary`, `an action-shaped Gemini response cannot enter the analysis parser`, and the bounded Gemini response tests. |
| A valid photo reference and matching product identity are required. Unreadable photos cannot contribute evidence. | `unreadable and mismatched photo references do not contribute evidence`, `a lone or inconsistent visual reference leaves photo identity for the user to confirm`, and the packaged-food identity tests. |
| Ordered quotes bind nutrient values, units and bases. Missing RDA cells cannot consume amounts, explicit zeroes or negative signs. Unsupported rows can be excluded independently. | `provider table amounts require matching printed headings`, `standalone evidence binds the amount`, `optional RDA dashes stay in their own slots`, `a header preamble cannot supply a missing basis`, and `unsupported rows are rejected without removing the independently evidenced liquid row`. |
| Convertible conflicts stay out of the score, including equivalent-unit energy disputes. Percentages stay separate from amounts. | `contradictions in convertible units are withheld`, `a same-unit energy conflict withholds every kcal and kJ reading`, `RDA remains separate from amounts`, and `serving metadata and a footnoted row keep reordered amount and RDA columns distinct`. |
| Recovery revalidates its evidence and preserves first-pass amounts, warnings and conflicts. Optional calls count against the shared budget. | `nutrition recovery reads the same verified table`, `nutrition recovery adds supported missing nutrients and preserves primary values`, `malformed or contradictory recovery references leave primary evidence unchanged`, and the SQLite recovery-reserve integration test. |
| Uncertain or missing allergen information does not imply absence. Ingredient and claim evidence stay scoped. | `a printed absence claim or a missing statement cannot imply allergen freedom`, `ingredient sections and additive identifiers need context`, and the Worker prompt-like-text and fabricated-evidence integration test. |

The offline verification establishes deterministic behavior for the authored and captured transcriptions. Gemini supplies both the structured fields and quotes. These tests do not measure the accuracy or repeatability of future provider responses.

## Local verification

- `npm test` passed 260 tests before edits and 271 after the change.
- The Worker quota and routing suites passed all 12 checks with mocked provider responses.
- The Chromium scanner/comparison suite, four offline-manual layouts, and a separate mocked Réal Scanner smoke test passed. Offline manual analysis generated zero requests.
- `npm run build` and `git diff --check` passed.
