# Product summary rules

FoodLens computes shopping guidance locally from the readable label and, when selected, the current profile goals. The original warning panel is independent of the verdict. Gemini can transcribe the label and reorder already-approved points in the generic view. It cannot choose the verdict, add claims, or access the active profile.

## Which readings count

- Use comparable per-serving, per-100-g or per-100-mL values. A declared, unambiguous serving permits conversion between compatible bases. Prepared food, unknown bases, label percentages, conflicting amounts, and approximate numbers do not support a claim. A bound can support a claim only when it proves the relevant threshold was reached.
- A nutrient has to provide at least 10% of its FDA Daily Value reference to appear as an advantage. Use a supported serving first, otherwise use the printed 100 g or 100 mL. The protein check also requires at least 10 g per 100 g or mL when density is available and never presents confectionery as a protein source. The classifier uses generic confectionery wording in the label name or variant and does not use a product list.
- Raise a concern at 10 g added sugar, 4 g saturated fat or 460 mg sodium per supported amount. These correspond to 20% of the respective FDA Daily Value. Flag total sugar at 25 g only when a significant added-sugar concern has not already covered it. Total sugar has no FDA Daily Value, so 25 g is a FoodLens screening threshold, not a daily limit. Ingredient identity alone never establishes intake.

These comparisons are shopping heuristics. Applied per 100 g/mL they describe density and are not FDA serving claims or regulatory thresholds. [FDA label and Daily Value guidance](https://www.fda.gov/food/nutrition-facts-label/how-understand-and-use-nutrition-facts-label) · [WHO healthy diet guidance on free sugars](https://www.who.int/news-room/fact-sheets/detail/healthy-diet)

## Verdicts

A flagged serving or a density of at least 25 g added sugar or 35 g total sugar per 100 g/mL receives **Best enjoyed occasionally**. A relevant sugar or sodium flag, or a proven small amount of protein for a protein/fitness goal, can yield **Consider alternatives for your goals**. Otherwise three distinct readable measurements on one comparable basis are required for a general verdict. A supported advantage matching the goals, or a demonstrably small added-sugar amount for a lower-sugar preference without a sugar concern, can yield **Better aligned with your goals**. Otherwise the summary offers portion-based guidance or reports that information is insufficient. Some readable facts can still be shown when the overall assessment is insufficient.

Benefits and concerns are conditional. At most two of each appear in the overview, with selected ingredient notes and full label readings available separately. Allergy checks stay visible and are never replaced by the verdict or Match Score.

The summary uses the same normalized bases as the Match Score. It can describe useful protein, vitamins or minerals and flag total sugar even when the Match Score lacks enough of its specific inputs. A valid per-100-g reading supports a density comparison without a serving weight. It does not suggest the user eats 100 g or imply that total sugar is all added sugar.
