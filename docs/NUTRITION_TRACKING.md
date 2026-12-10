# Nutrition Tracking Dashboard

FoodLens tracks portions people explicitly say they ate. A scan, a saved comparison, an alternative recommendation, and a grocery purchase remain separate. They only become a diary entry after someone opens **Log Consumption**, enters a portion, and saves it.

## Recording food

Open **Log Consumption** from the scanner, a saved scan, comparison, alternatives, or grocery basket. The dashboard's **Add Food** picker searches available saved products in the active workspace. It also accepts separately measured ingredients and amounts from a known source. The manual form keeps the source text and identifies readings as user-entered. No cooked-food recognition or additional Gemini request is used.

Each entry stores the household profile, meal, portion and unit, local date and time, recorded timezone, optional notes, source type, and creation and update timestamps. To duplicate a meal entry, open a prefilled copy and confirm the portion. To remove an entry, confirm deletion. Editing an entry recalculates totals against its saved snapshot. If device storage rejects a write, the editor keeps the portion and notes for retry and retains the last saved diary. Device-save confirmation and opt-in cloud sync are separate. Deleting a household profile does not merge its entries into another profile. An archived slot stays selectable so users can review, reassign, or delete those records.

## Portion calculations

The versioned diary stores image-free snapshots of the original nutrient, ingredient, and package evidence. New entries can share an identical snapshot. A changed extraction or catalogue record gets a new snapshot, leaving prior intake unchanged.

- Mass and volume use compatible per-100-g or per-100-mL values. For 20 g protein per 100 g, 30 g contributes 6 g. FoodLens performs no density conversion between grams and millilitres.
- Direct per-serving declarations work when the serving basis is unambiguous. Converting from a serving to a mass or volume requires a compatible printed serving size. Dry and prepared headings stay separate. Where mixing instructions leave a serving basis unclear, FoodLens withholds the amount until a compatible portion is available.
- Whole and fractional packages require a readable net weight or volume. Piece portions require a printed link between piece count and weight, such as “2 pieces (30 g)” with a 30 g serving amount. FoodLens does not guess a piece weight.
- Water, milk and other ingredients are never silently added to a packaged product's nutrition. Log the added ingredients separately if their own amounts are known.

Compatible units are converted before summing, and original headings, amounts, and quotes are kept for review. Energy uses kcal and can be calculated from kJ using 4.184 kJ per kcal. Mass nutrients are combined by canonical nutrient identity and unit. Other compatible units are retained separately. Reference percentages, approximate values without bounds, or conflicting values are excluded from arithmetic.

## Totals and history

An explicit zero is a recorded amount. Missing data contributes no amount and is reported separately from zero. A printed limit such as less than 2 g scales to the portion and retains its bound. Sums show lower and upper bounds when appropriate. Every nutrient reports the number of entries with usable amounts out of the entries in the selected view. Totals can be known subtotals without representing complete intake.

Daily presentation includes energy, macronutrients, fibre, added sugars, sodium, and dynamic nutrient details including micronutrients. Contributions are sorted by available amounts, with bounds visible. Shares are calculated only for a positive, exact sum of known contributions, independently of targets.

History provides today and yesterday in the daily view, and seven-day, 30-day, and custom history ranges covering up to 366 days. A custom range over 366 inclusive days is rejected before calculation. The chart, totals, coverage and averages share the displayed period. Dates are grouped by the local calendar date written when logging, with the original timezone saved alongside the wall-clock time. Moving to another timezone does not shift prior diary dates. Empty days stay unknown. Trend bars show exact known daily totals and leave gaps on days that cannot be comparable. Averages show the count of days included, and omit days with unknown or bounded totals. Meal distribution, frequently logged foods, and exact nutrient contributors use recorded entries only.

Targets are optional and user-entered, with minimums, maximums or preferred ranges. Progress indicates recorded amounts against the chosen threshold and can show a maximum exceeded. A lower recorded amount does not establish a dietary deficiency or advise the user to eat more. FoodLens does not assign daily requirements or weight-loss plans. Product alternatives are optional and reuse Phase 6B eligibility and safety checks.

## Safety and privacy

The logging form retains package warnings and applies existing personalized allergy checks. A past entry can be recorded even when a warning is present. Factual logging does not establish safety. Notes, health preferences and diary history stay on the device by default and are excluded from Gemini and Open Food Facts requests.

Guests and different accounts have separate browser workspaces. **Private nutrition logs and targets** is a new, independent opt-in group in Account Settings. The Phase 9 settings cannot implicitly enable it. When explicitly synced, the new additive migration stores profile slots, immutable product snapshots, entries, targets and a group revision with owner-only RLS and composite owner foreign keys. Profile slots are opaque to the diary and can be retained without syncing a name or allergy profile. The existing export, conflict review, and scoped deletion workflow applies. Raw photos are excluded.

## Limits and measurements

The local version supports up to 5,000 entries, subject to browser quota. Cloud payloads retain the existing 2 MB per-group limit. Prepared-only panels and missing package sizes can limit conversions. No diary reflects foods the user has not logged.

Run `node --experimental-strip-types tests/nutrition-benchmark.mjs`. The benchmark uses 50 synthetic snapshots, 18 nutrient rows per snapshot, and a 70-day range. Times are median milliseconds across nine local Node runs, excluding browser rendering, network calls, and localStorage access.

| Entries | Parse and validate | Aggregate selected entries | Historical trends |
| ---: | ---: | ---: | ---: |
| 100 | 3.90 ms | 5.68 ms | 5.98 ms |
| 1,000 | 5.14 ms | 11.80 ms | 9.54 ms |
| 5,000 | 14.16 ms | 19.90 ms | 19.35 ms |

The largest synthetic diary serialized to 1,585,287 bytes. Cache lookups reuse normalized label amounts for the same snapshot and basis within an aggregation. Unit tests cover boundaries, missing and bounded values, dynamic nutrients, profile separation, unchanged historical evidence and consent. Browser tests exercise the diary with mocked scan responses. The local Supabase API tests use real authentication and two disposable accounts. Comprehensive manual testing, live Gemini extraction for new piece wording and hosted Supabase testing remain deferred.
