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

The project is in the documentation phase. Setup and run commands will arrive with the application.

## Project documents

- [Development standards](AGENTS.md)
- [Product requirements](docs/PRD.md)
- [System architecture](docs/ARCHITECTURE.md)
- [Development roadmap](docs/ROADMAP.md)
