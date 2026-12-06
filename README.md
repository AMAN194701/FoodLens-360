# FoodLens 360

FoodLens 360 is a proposed AI-powered food intelligence ecosystem for Tech Expo 2027 and potential startup development. It will help people understand packaged foods and Indian cooked meals, compare options, and track what they eat.

## Product scope

- Scan packaged foods by barcode or label photo, compare products, and see allergen warnings.
- Recognize Indian cooked dishes and estimate nutrition from a confirmed dish and portion.
- Flag visible freshness cues for supported foods and explain when a photo provides too little evidence.
- Personalize food scores, compare costs, and suggest options within a budget.
- Manage family profiles, track nutrition, use the app in multiple languages, and get suggestions from an AI meal coach.

A **Verified label** value has been checked against a readable label for the exact product variant and serving basis. It represents what the label declares. **Estimated** nutrition comes from reference data, portions, recipes, or model inference. Estimates show their assumptions and a range when supported. Missing values appear as **Unknown**.

## Tech Expo 2027

The proposed demo covers a packaged-food scan with label review, allergen information and a comparison, followed by a cooked-meal scan with dish and portion confirmation, an estimate, and a diary entry. The planned interface uses React, TypeScript, and Tailwind CSS. Supabase handles accounts and data, Cloudflare hosts the web app and API entry point, and Python models and the Gemini API support recognition and coaching.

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

The Worker reads this key locally. Keep it out of frontend environment variables and version control. Restart the Worker after editing `.dev.vars`.

In the first terminal, start the Worker on `127.0.0.1:8787`.

```sh
npm run dev:worker
```

In a second terminal, start Vite.

```sh
npm run dev
```

Open the URL printed by Vite, usually `http://localhost:5173`. Choose **Food Scanner → Packaged food**, add one to five photos of the same package, and select **Analyze Product**. Include the front, nutrition table, and ingredients when possible. Include overlapping packaging details when submitting several photos. The Vite server proxies the analysis request to your local Worker.

The scanner accepts JPEG, PNG, and WebP photos up to 10 MB each before preparing them for submission. The live camera needs HTTPS or localhost and camera permission. Photos selected in any mode stay in the browser until you submit a packaged-food scan. Submitted package photos go to Google Gemini through the Worker. The images are re-encoded, with original filenames and metadata removed. A separate optional request sends short, validated label points so Gemini can prioritize the summary. Google may use free-tier submissions to improve its products. Keep personal details out of the photos. Cooked food and freshness remain capture-only.

Each result opens with product-specific shopping guidance and a visible allergen and warning section. Select a nutrition category to open its details below the grid. Each reading retains its source photo, and nutrient explanations link to nutrition references where available. When the declared serving size and measurement basis are compatible, use the nutrition basis buttons to view values per serving or per 100 g/mL. Calculated values are labeled and use the product portion alone. **As printed** retains preparation-specific measurements and label percentages.

Run `npm test` for the packaged-food checks with a simulated Gemini response. Run `npm run build` to type-check the frontend and Worker and create the frontend bundle in `dist/`.

[Gemini model and free-tier details](https://aistudio.google.com/docs/models/gemini-3.1-flash-lite) · [Cloudflare local secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

Reusable components and the navigation shell live in `src/components/`, route views in `src/pages/`, and sample records in `src/data/`.

## Project documents

- [Development standards](AGENTS.md)
- [Product requirements](docs/PRD.md)
- [System architecture](docs/ARCHITECTURE.md)
- [Development roadmap](docs/ROADMAP.md)
