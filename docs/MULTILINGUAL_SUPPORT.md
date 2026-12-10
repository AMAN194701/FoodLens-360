# Multilingual support

English is the default. Choose **English**, **हिन्दी**, or **ગુજરાતી** near the top of the workspace. The choice takes effect immediately and is stored as a device preference under `foodlens.language.v1`. It also updates the root document language and synchronizes across open tabs. Language preference is shared across workspaces on the same device. It is excluded from account sync.

## Implementation and coverage

The React language provider reads exact application messages from separate TypeScript locale dictionaries. English copy supplies the default. Unknown keys fall back to English. The app bundles all three locales so they are available offline. No translation service or new dependency is required. Use `useLanguage()` for application strings and `Intl` formatters for locale-specific date, time, number, currency, percentage and plural rules. Storage retains original dates, quantities and identifiers.

| Area | Hindi and Gujarati coverage |
| --- | --- |
| Navigation and homepage | Sidebar labels, page titles, hero, feature headings and primary home actions. Some homepage descriptions and illustrative reviews remain in English. |
| Scanner and product results | Capture actions, draft controls and offline states, result headings, core summary verdicts, nutrition categories, measurement view labels and key allergy warnings. |
| Comparison, alternatives, claims and basket | Main headings, common actions and claim statuses. Individual regulatory explanations, evidence details, solver reasons and portions of price and comparison UI remain English. |
| Nutrition dashboard, Coach and profiles | Main headings, common food log and target actions, profile goal labels and selected nutrient explanations. Some form help, dynamic details and saved conversation text remain English. |
| Accounts and informational pages | Key titles, labels, selected validation messages, footer links and selected information section headings. Legal and policy prose falls back to English where no translation is available. |

The translations are preview copy and require bilingual review before a public release, particularly for scientific, health and regulatory text. Product names, brand names, exact claims, package quotations, amounts, units, canonical nutrient IDs, additive codes and references retain their source form. The app retains original evidence. The local matcher recognizes allergen terms directly in English, Hindi and Gujarati, independently of the selected UI language. Unassessed wording is shown for review. Use untranslated English for detailed explanations where a translation has not been reviewed.

## Local Nutrition Coach

Local patterns recognize selected Hindi and Gujarati nutrition terms, packaged-label questions, recorded intake, comparison, basket and claim topics, and INS/E codes. These patterns map to the existing read-only tools and preserve dates and codes. Common answers, unavailable nutrient messages and selected templates localize the displayed facts, independently of the original evidence. Unsupported wording may require a simpler question or explicitly enabled Gemini interpretation. The original typed question is used when consent permits a request. Offline mode answers supported local questions without making a request. Conversation snapshots remain in the language saved with the record.

Test fixtures exercise language fallbacks, restoration across reloads, locale formatting, Gujarati coach education while offline, Hindi diary prompts, source preservation and unchanged score calculations. This is limited coverage of actual user phrasing, not a test of all Indian regional usage.
