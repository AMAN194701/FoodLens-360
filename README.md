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

Use Node.js 20.19+ on the 20.x line or Node.js 22.12 or newer, and npm.

```sh
npm ci
npm run dev
```

Open the address printed by Vite, typically `http://localhost:5173`. Run `npm run build` to type-check and create the production bundle in `dist/`. Run `npm run preview` to serve that build locally.

The React frontend includes all eight workspace pages. The scanner supports multiple JPEG, PNG, or WebP photos up to 10 MB each through the file picker or drag and drop. Open the live camera on HTTPS or localhost and grant camera permission. For camera testing from a phone, use an HTTPS frontend URL. The file picker works independently of camera permission. Photos stay in the current scan session, and the scanner does not analyze them. The other pages use labeled demonstration data. No API credentials, database configuration, or environment variables are needed.

Reusable components and the navigation shell live in `src/components/`, route views in `src/pages/`, and sample records in `src/data/`.

## Project documents

- [Development standards](AGENTS.md)
- [Product requirements](docs/PRD.md)
- [System architecture](docs/ARCHITECTURE.md)
- [Development roadmap](docs/ROADMAP.md)
