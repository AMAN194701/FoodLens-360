# FoodLens 360

FoodLens 360 is a proposed AI-powered food intelligence ecosystem for Tech Expo 2027 and potential startup development. It helps people understand packaged foods, compare options, and plan household groceries.

## Product scope

- Scan packaged foods by barcode or label photo, compare products, and see allergen warnings.
- Personalize food scores, compare costs, and suggest options within a budget.
- Manage family profiles and ask an evidence-grounded Nutrition Coach about packaged foods and saved records. English, Hindi and Gujarati are available for supported parts of the interface.

A **Verified label** value has been checked against a readable label for the exact product variant and serving basis. It represents what the label declares. **Estimated** nutrition comes from reference data, portions, recipes, or model inference. Estimates show their assumptions and a range when supported. Missing values appear as **Unknown**.

## Tech Expo 2027

The proposed demo covers a packaged-food scan with barcode and label review, ingredient intelligence, profile-specific warnings, and comparison. The app uses React, TypeScript, and Tailwind CSS, with a Cloudflare Worker for Gemini label extraction.

## Run the frontend locally

Use Node.js 22.12 or newer and npm. Run these commands from the repository root.

```sh
npm ci
[ -f .dev.vars ] || (umask 077 && cp .dev.vars.example .dev.vars)
```

Create an API key for a free-tier project in [Google AI Studio](https://aistudio.google.com/api-keys). Open the local, Git-ignored `.dev.vars` file in your editor and set:

```dotenv
GEMINI_API_KEY="replace-with-your-key"
```

The Worker reads this key locally. Keep it out of frontend environment variables and version control. Photo analysis also requires the [SEC-02 Worker settings](docs/DEPLOYMENT_RUNBOOK.md#sec-02-configuration-and-operator-controls). Inference defaults to disabled. Manual entry works without those settings or an API key. Restart the Worker after editing `.dev.vars`.

In the first terminal, start the Worker on `127.0.0.1:8787`.

```sh
npm run dev:worker
```

In a second terminal, start Vite.

```sh
npm run dev
```

Open the URL printed by Vite, usually `http://localhost:5173`. Open **Food Scanner**, add one to five photos of the same package, and select **Check this food**. Include the front, nutrition table, and ingredients when possible. Include overlapping packaging details when submitting several photos. The Vite server proxies the analysis request to your local Worker.

The scanner accepts JPEG, PNG, and WebP photos up to 10 MB each before preparing them for submission. The live camera needs HTTPS or localhost and camera permission. Selected photos stay in the browser until you submit a packaged-food scan. Submitted package photos go to Google Gemini through the Worker. The images are re-encoded, with original filenames and metadata removed. A separate optional request sends short, validated label points so Gemini can prioritize the summary. Google may use free-tier submissions to improve its products. Keep personal details out of the photos.

Each result opens with [label-based shopping guidance](docs/PRODUCT_SUMMARY.md) and a visible allergen and warning section. Select a nutrition category or ingredient to read it in the adjacent detail panel. On desktop the panels scroll independently. On smaller screens they stack. Each reading retains its source photo, and nutrient explanations link to nutrition references where available. When the declared serving size and measurement basis are compatible, use the nutrition basis buttons to view values per serving or per 100 g/mL. Calculated values are labeled and use the product portion alone. **As printed** retains preparation-specific measurements and label percentages.

Use **User Profile** to create separate local profiles with nutrition goals, allergies and custom notes. Change the active profile in the packaged-food scanner to update the personal label check without rescanning. Profiles and resized profile pictures are stored locally by default. Account sync is optional. Profiles are excluded from Worker requests to Gemini. Check the original package for any allergy.

Use **Product Comparison** to compare two to four scanned packages. Select **Add to comparison** after a successful scan, or add a product directly on the comparison page. Comparison records stay in this browser. [Comparison methodology](docs/COMPARISON.md)

Choose Light, Dark or System in the header. The theme and sidebar preference stay in this browser. The sticky header and sidebar stay visible while the workspace scrolls. The homepage includes a looping illustrative review carousel and a footer that links to dedicated company, help, policy and channel-status pages. FAQs live in the information centre. Social marks are bundled from [Bootstrap Icons 1.13.1](https://github.com/twbs/icons/tree/v1.13.1) under the [included MIT license](public/brand/LICENSE.txt). The packaged-grocery hero uses an original generated image stored locally as WebP. Other tools are identified as previews with demonstration data.

Run `npm test` for the packaged-food checks with a simulated Gemini response. Run `npm run build` to type-check the frontend and Worker and create the frontend bundle in `dist/`.

[Gemini model and free-tier details](https://aistudio.google.com/docs/models/gemini-3.1-flash-lite) · [Cloudflare local secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

Reusable components and the navigation shell live in `src/components/`, route views in `src/pages/`, and public page copy in `src/data/`.

## Browser regression checks

The optional browser test uses a local Chromium browser and the free `playwright-core` package. It runs against the production preview with a simulated scanner response and requires no Gemini credentials.

```sh
npm run build
PLAYWRIGHT_MODULE=/absolute/path/to/playwright-core/index.mjs \
CHROMIUM_PATH=/absolute/path/to/chrome node --experimental-strip-types tests/premium.browser.mjs
# Use tests/comparison.browser.mjs for the Phase 6A browser checks.
```

## Project documents

- [Development standards](AGENTS.md)
- [Product requirements](docs/PRD.md)
- [System architecture](docs/ARCHITECTURE.md)
- [Product comparison](docs/COMPARISON.md)
- [FoodLens Match Score methodology](docs/MATCH_SCORE.md)
- [Product summary rules](docs/PRODUCT_SUMMARY.md)
- [Ingredient Intelligence](docs/INGREDIENT_INTELLIGENCE.md)
- [Personalized allergen matching](docs/ALLERGEN_MATCHING.md)
- [Development roadmap](docs/ROADMAP.md)

## Finding alternatives

After a scan, use **Find alternatives** to check saved scans and Open Food Facts for products with a better-supported match to your profile. Catalogue values are attributed and can be added to comparison. [How recommendations work](docs/ALTERNATIVE_RECOMMENDATIONS.md)

## Verifying marketing claims

After a scan, open **Marketing Claim Verification** to see how printed claims compare with readable nutrition and ingredient evidence under reviewed Indian rules. The cards show calculations, uncertainty and source photos. [Claim verification methodology](docs/CLAIM_VERIFICATION.md)

## Planning meals

Use the **AI Nutrition Coach** meal planner to build a weekly plan around your goals, available foods, cooking access, allergies and budget. [Planner guide](docs/AI_NUTRITION_COACH.md)

## Optional accounts and cloud sync

FoodLens can continue as a guest. To enable email accounts and opt-in sync, see the [Supabase setup guide](docs/SUPABASE_SETUP.md), [schema](docs/DATABASE_SCHEMA.md), [authentication](docs/AUTHENTICATION.md), and [cloud sync guide](docs/CLOUD_SYNC.md).

## AI Nutrition Coach (Personalized Meal Planner)

Open **AI Nutrition Coach** to complete a 3-step lifestyle, food-availability, and allergy questionnaire and generate a practical 7-day Indian meal planner (supporting multi-week rotation, single-meal swaps, practicality reviews, print, and A4 PDF download in English, Hindi, and Gujarati). Filtering against allergies, dietary rules, cooking facilities, and saved FoodLens packaged scans happens locally first. Optional Gemini variety personalization requires explicit consent and receives only pre-filtered safe meal IDs—never personal names, allergies, age/height/weight, or medical notes. Saved plans remain in your browser workspace. [Coach & planner architecture](docs/AI_NUTRITION_COACH.md)

## Language, installation and offline use

Select **English**, **हिन्दी**, or **ગુજરાતી** at the top of the workspace. Original label text stays as printed. After opening the production build online once, supported pages and saved records can reopen offline. Save photos as a pending draft, then explicitly choose **Check this food** when connected. New Gemini analysis, broader catalogue discovery and cloud sync require a connection.

[Language coverage](docs/MULTILINGUAL_SUPPORT.md) · [Offline feature matrix](docs/OFFLINE_ARCHITECTURE.md#online-versus-offline) · [PWA installation and measured performance](docs/PWA.md)
