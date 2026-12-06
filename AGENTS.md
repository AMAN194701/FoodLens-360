# FoodLens 360 development standards

Read the [PRD](docs/PRD.md), [architecture](docs/ARCHITECTURE.md), and [roadmap](docs/ROADMAP.md) before changing shared behavior. Update those documents when a change affects scope, interfaces, or rollout. Run `npm run build` to type-check and bundle the current frontend.

## Code and dependencies

- Use strict TypeScript for React and API contracts, Tailwind CSS for UI styling, and typed Python for model interfaces. Validate untrusted data at every boundary.
- Keep UI, domain rules, persistence, and provider integrations separate. Keep nutrition conversions, allergen evidence, and scoring in deterministic functions. Route Gemini and ML calls through replaceable adapters.
- Prefer free and open-source libraries and formats. Review licenses for code, datasets, and model weights separately, including commercial use and attribution. Pin dependencies with lockfiles and document setup commands when tooling is added.
- Version database migrations and model or ruleset changes. Preserve compatibility with saved entries and explain any backfill.

## Data and privacy

- Preserve source, evidence status, units, serving basis, and assumptions for every nutrition value. Treat missing values as unknown and require reviewed evidence before assigning verified status.
- Apply task-specific confidence thresholds and provide correction or manual entry when evidence is weak. Keep allergy warnings independent of model confidence and food scores.
- Enforce account and profile access at the server and with Supabase row-level security. Keep privileged keys server-side and use synthetic or consented data for development. Exclude raw photos, dietary details, and identifiers from routine logs.

## Quality checks

- Run the relevant formatter, lint, type, test, and build checks once tooling exists. Test mixed evidence, unit and portion conversions, allergen uncertainty, and incomplete inputs.
- Exercise profile isolation and deletion in integration tests. Check camera denial, unavailable providers, and manual entry in end-to-end tests.
- Evaluate model changes on held-out examples by food type and capture conditions. Record the model version, test set, metrics, and known limitations.
- Use accessible labels, keyboard controls and text equivalents for warning colors. Externalize UI strings and review translated food and allergen terms.
