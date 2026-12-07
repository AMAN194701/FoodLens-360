# Ingredient Intelligence

The Worker transcribes ingredients and additive declarations. The browser joins equivalent codes and names while keeping all matching label quotes and photo numbers. A two-panel view supports searching longer lists. It shows identification, purpose, reference links and any available health context separately. Identifying a code does not establish dose, local authorization, suitability or health risk.

## Sources and reuse

- The [versioned local identity list](../shared/additive-identities.ts) includes regularly encountered identifiers, names and aliases. It uses independently recorded factual identifiers and app-written function descriptions, with about 90 code mappings across colour, texture, preservation, acidity, flavour and other categories.
- Identification references include the [Codex INS standard](https://www.fao.org/fao-who-codexalimentarius/sh-proxy/en/?lnk=1&url=https%253A%252F%252Fworkspace.fao.org%252Fsites%252Fcodex%252FStandards%252FCXG%2B36-1989%252FCXG_036e.pdf), [Codex GSFA](https://codex.fao.org/codex-texts/codex-online-databases/gsfa), [FAO JECFA specifications and publications](https://www.fao.org/food/food-safety-quality/scientific-advice/jecfa/jecfa-additives/en), and the [WHO JECFA evaluation database](https://apps.who.int/food-additives-contaminants-jecfa-database/Home/).
- The sources offer public browser access. A supported public API and blanket commercial redistribution permission were not verified. The app does not query, scrape or bundle their databases or reproduce evaluation text. Any future bulk import requires permission under the applicable terms. [FAO reuse terms](https://www.fao.org/contact-us/terms/en/) · [WHO copyright and permissions](https://www.who.int/about/policies/publishing/copyright)

## Evidence levels

Additive identity can be available when health impact remains unassessed. The note and references record what was reviewed and when. Country-specific decisions are attributed to the relevant regulator. Titanium dioxide, for example, includes separate EFSA and JECFA findings. The library distinguishes fully hydrogenated oils from partially hydrogenated oils and leaves the amount of trans fat to the declared nutrition table. Unknown compounds remain visible with the original label evidence. [FDA ingredient functions](https://www.fda.gov/food/food-additives-and-gras-ingredients-information-consumers/types-food-ingredients) · [WHO trans fat fact sheet](https://www.who.int/news-room/fact-sheets/detail/trans-fat/)

The lookup and reviewed explanations are deterministic and do not call Gemini or rely on it for ingredient safety judgments. The yellow allergen panel remains independent.

## Ingredient-specific evidence and common names

Reviewed evidence for the priority colour and additive codes is stored in [the ingredient evidence module](../shared/additive-evidence.ts). It cites original EFSA assessments, distinguishes the EU’s colour-label rule from toxicology, and describes the U.S. FDA’s Red No. 3 decision separately from the underlying animal evidence. Titanium dioxide lists both EFSA’s conclusion and JECFA’s separate evaluation. The detail view links to one or two relevant references. The exposure view leaves unknown concentrations and personal intake unknown.

Grouped lists preserve the original label quote while resolving entries such as milk solids, cocoa solids, liquid glucose, refined wheat flour, whey permeate and maltodextrin. Additive codes and aliases remain searchable. Sources include the [Codex dairy permeate standard](https://www.fao.org/fao-who-codexalimentarius/sh-proxy/en/?lnk=1&url=https%253A%252F%252Fworkspace.fao.org%252Fsites%252Fcodex%252FStandards%252FCXS%2B331-2017%252FCXS_331e.pdf), [FSSAI food standards](https://fssai.gov.in/food-law/regulations/compendium/food-products-standards), and the [U.S. maltodextrin standard](https://www.govinfo.gov/content/pkg/CFR-2025-title21-vol3/xhtml/CFR-2025-title21-vol3-sec184-1444.html).
