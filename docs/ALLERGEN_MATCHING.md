# Personalized allergen matching

FoodLens compares the active browser profile with text already extracted from the ingredient list, allergen declaration, and advisory statements. It keeps direct ingredient and declaration matches separate from possible cross-contact. Quotes stay attached to their source photos. The feature uses no additional Gemini request and sends no profile data. The yellow package warning panel remains independent of profile selection and the numeric Match Score.

The matcher recognizes whole words and phrases. It handles common case, spacing, hyphen and spelling variations. A statement about possible traces or shared equipment stays precautionary even if the scan placed it in the ingredient text. A term excluded by a negative statement does not count as a match. Such statements never verify absence. FoodLens reports missing sections and unclear text. Always check the original package, including when the scan finds no matching words.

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

Unqualified **nuts**, **shellfish**, and **gluten** are flagged as unclear when relevant to a selected allergy. The app does not infer a specific food source from these broad terms. The mapping covers common English label wording. It is not an exhaustive ingredient dictionary or a food safety assessment.

References for label terminology and how to distinguish an ingredient declaration from an advisory statement. [FDA food allergy label guidance](https://www.fda.gov/consumers/consumer-updates/have-food-allergies-read-label) · [UK Food Standards Agency allergen examples](https://www.food.gov.uk/business-guidance/labelling-guidance-for-prepacked-for-direct-sale-ppds-food-products)
