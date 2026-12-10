# Supabase setup

FoodLens runs in guest mode without Supabase configuration. No hosted project is connected by this repository.

## Create a hosted project

1. Create a Supabase account and choose a Free project for development. Store its database password in a password manager.
2. In the project Connect dialog or Settings → API Keys, find the project URL and **publishable** key.
3. Copy `.env.example` to `.env.local`. Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, then restart Vite. Leave the Google flag empty unless you configure Google. Only local development accepts the legacy public anon JWT. Leave Gemini secrets in `.dev.vars` for Wrangler.
4. Install the Supabase CLI or use `npx supabase`. Link the intended development project with `npx supabase link --project-ref <your-project-ref>`. Review `npx supabase db push --dry-run`. Apply with `npx supabase db push` after confirming the target and migration. The migration creates all Phase 9 tables, constraints, policies and functions. Check project backups and change-control procedures before using an existing production database.
5. In Authentication → Providers, enable email and set confirmation according to your test plan. Set the Site URL to the real frontend origin and add exact `/auth/callback` and `/reset-password` redirects for each authorized frontend origin. Add your localhost routes for development. Restart Vite after changing environment variables.
6. For Google, configure OAuth consent and credentials in Google Cloud and enable the provider in Supabase. Google’s authorized redirect is the Supabase Auth callback from the dashboard. The app redirect remains your frontend `/auth/callback`. Set `VITE_SUPABASE_GOOGLE_ENABLED=true` once these settings are verified.
7. FoodLens does not use cloud file storage. No buckets or storage policy configuration are required.

The Free plan currently includes a 500 MB database per project and a 50,000 monthly active user allowance. Inactive free projects can pause. Hosted built-in email is limited to project team addresses and two messages per hour. Configure a suitable SMTP service for real users. Check current limits before launch. [Supabase pricing](https://supabase.com/pricing) · [Auth SMTP limits](https://supabase.com/docs/guides/auth/auth-smtp) · [Google setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)

## Run local integration tests

Start Docker Desktop. From the FoodLens directory run:

```sh
npx supabase start
npm run test:supabase
```

The version-controlled local config uses API port 55421, database port 55422 and Mailpit port 55424. Tests only accept a loopback API and use two generated accounts and Mailpit messages. The local migration is applied on initial startup. For changes on a running instance, use `npx supabase migration up --local`. Reset only a disposable local database when you intentionally want to discard local test data. The integration test checks real Auth and REST calls with separate accounts and an anonymous client. It checks owner-only reads, rejection of direct writes, stale-revision protection, owned updates/removals and deletion requests.

For browser checks with local Supabase running:

```sh
PLAYWRIGHT_MODULE=/absolute/path/to/playwright-core/index.mjs \
CHROMIUM_PATH=/absolute/path/to/chrome node tests/cloud.browser.mjs
```

The browser check starts its own Vite server on port 55173. For manual local development, take **only** the API URL and publishable key from `npx supabase status`, put them in your ignored `.env.local`, and run `npm run dev`. Use a second terminal for `npm run dev:worker` if scanning with Gemini. Stop the test stack with `npx supabase stop`.

## Troubleshooting

- A guest-only banner usually means the public configuration is missing, invalid, or the frontend has not restarted. A secret or service-role key is rejected by the client configuration.
- An email link must return to the exact allowlisted frontend origin and be opened in the same browser that started the PKCE flow. With the local stack, look in Mailpit.
- An unavailable sync can mean the project is paused, the migration has not been applied, the session expired or the payload exceeded the group limit. Retry from Account Settings after fixing the issue.
- An empty cross-account SELECT or denied write is the expected isolation behaviour. Apply and verify the migration before using real household data. Keep API keys and test credentials out of source, logs, and support messages.
