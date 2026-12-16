# Personalized allergen matching

FoodLens compares the active browser profile with text already extracted from the ingredient list, allergen declaration, and advisory statements. It keeps direct ingredient and declaration matches separate from possible cross-contact. Quotes stay attached to their source photos. The feature uses no additional Gemini request and sends no profile data. The yellow package warning panel remains independent of profile selection and the numeric Match Score.

Ruleset v2 recognizes English, Hindi and Gujarati in the same scan, independently of the interface language. It uses Unicode normalization and script-aware word boundaries. The scanner requests verbatim source-language text and preserves qualifiers and photo evidence. Catalogue records retain original and available English ingredient text independently. The match is calculated from the stored readings on every reopen, including offline. Re-scan a package when an older extraction did not retain relevant evidence.

A direct match means the available words explicitly name that allergen or a specific source. Precautionary wording remains separate. Printed absence claims are shown as unverified and do not establish relevant absence. Photo quotes are Gemini transcriptions checked for internal consistency. The app does not independently match them to pixels. Current scan and catalogue inputs do not establish verified relevant absence. Broad groups, unreadable text, unexplained words in dedicated allergen declarations, and regional ingredient words outside the screened vocabulary leave uncertainty visible. A readable ingredient channel and no word hit cannot establish that a product is safe.

Comparison and ranking use the same allergy evidence as the scanner and Coach. Safety checks run before scoring and price. They withhold an unqualified recommendation when relevant evidence is unresolved. No programmatic recommendation replaces checking the package or advice from the user's allergy care team.

## Terms used by the matcher

| Profile allergy | Direct terms and common aliases |
| --- | --- |
| Milk | Milk, buttermilk, dairy, whey, casein, caseinates. Plant milk wording alone does not count as dairy. |
| Eggs | Egg, egg whites, egg yolks, albumen |
| Wheat | Wheat, maida, semolina, durum, spelt. Rice, corn and maize semolina wording is excluded from this match. |
| Soy | Soy, soya, soybeans |
| Peanuts | Peanut, groundnut |
| Tree nuts | Tree nuts, almond, cashew, walnut, pecan, pistachio, hazelnut, macadamia, Brazil nut |
| Fish | Fish, cod, salmon, tuna, anchovy, sardine |
| Crustaceans | Crustacean, shrimp, prawn, crab, lobster, crayfish |
| Molluscs | Mollusc or mollusk, clam, mussel, oyster, scallop, squid, octopus |
| Sesame | Sesame, tahini |
| Mustard | Mustard |
| Celery | Celery, celeriac |
| Lupin | Lupin, lupine |
| Sulfites | Sulfites or sulphites, sulfur dioxide or sulphur dioxide |

Unqualified **nuts**, **shellfish**, and **gluten** are flagged as unclear when relevant to a selected allergy. The app does not infer a specific food source from these broad terms. Lactose with no source context is also unclear for a milk-protein allergy. Coverage includes Hindi and Gujarati equivalents and common spelling variants for all fourteen categories. Examples include दूध, दुग्ध and દૂધ for milk, मूँगफली and મગફળી for peanuts, and गेहूँ and ઘઉં for wheat. Whole-phrase matching keeps plant-milk wording from becoming a direct milk hit. Source text remains attributable even if a variant is normalized for matching.

Reference cross-checks establish example terminology and canonical groups. Reviewed bilingual held-out labels, negative and precautionary wording, live extraction and full manual MT-05 and MT-06 are required before launch. [FSSAI Hindi training manual](https://fostac.fssai.gov.in/doc/Advanced%20Catering%20Manual_Hindi.pdf) · [Gujarati Vishwakosh milk entry](https://gujarativishwakosh.org/%E0%AA%A6%E0%AB%82%E0%AA%A7-%E0%AA%A6%E0%AB%81%E0%AA%97%E0%AB%8D%E0%AA%A7%E0%AA%B5%E0%AA%BF%E0%AA%A6%E0%AB%8D%E0%AA%AF%E0%AA%BE-%E0%AA%85%E0%AA%A8%E0%AB%87-%E0%AA%A1%E0%AB%87%E0%AA%B0%E0%AB%80/)

References for label terminology and how to distinguish an ingredient declaration from an advisory statement. [FDA food allergy label guidance](https://www.fda.gov/consumers/consumer-updates/have-food-allergies-read-label) · [UK Food Standards Agency allergen examples](https://www.food.gov.uk/business-guidance/labelling-guidance-for-prepacked-for-direct-sale-ppds-food-products)
