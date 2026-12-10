# Authentication

Cloud accounts are optional. The official Supabase JavaScript SDK loads only when a valid project URL and publishable key are configured. FoodLens supports email signup, password login, optional email confirmation, password recovery, session restoration and sign-out. Google OAuth appears only after the operator has configured the provider and enabled the frontend feature flag. [Supabase Auth](https://supabase.com/docs/guides/auth) · [JavaScript SDK](https://supabase.com/docs/reference/javascript/installing)

## Flows

1. Registration delegates to Supabase. When confirmation is required, users follow the email link in the browser that started registration.
2. Confirmation and Google sign-in return to `/auth/callback`. The SDK exchanges the PKCE code and establishes the session. Password recovery returns to `/reset-password`, and requires the SDK's recovery event before accepting a new password.
3. The SDK restores and refreshes sessions. When an expired session cannot be refreshed, the app hides the account workspace and falls back to guest. Passwords are submitted to Supabase and are not retained by FoodLens. Messages for registration, recovery, and failed login avoid revealing whether an account exists.
4. Sign-out ends the local SDK session and opens the separate guest workspace. Account-scoped device data can be removed during sign-out or from Account Settings. Guest data and cloud copies are preserved unless separately changed.

Host the production app over HTTPS and restrict the redirect allowlist to the intended deployment. The publishable key is safe for client use when database grants and RLS are correct. Keep project secret keys, service-role keys, database passwords and Gemini credentials outside Vite. The Cloudflare scanner remains publicly usable by guests. It has input limits, origin checks and a best-effort request throttle. These controls are not a substitute for authenticated Supabase access or platform-wide rate limits. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys) · [PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow)

## Deletion workflow

Account Settings records a deletion request for the authenticated account after the user types DELETE. Requests are owner-bound and idempotent. The app tells users that deletion remains pending. An authorized operator reviews `account_settings.deletion_requested_at`, confirms the request using the verified account contact, and deletes the corresponding user through Supabase Auth administration. Cascading foreign keys remove cloud rows. The browser has no administrator credentials and cannot delete other accounts. Local data remains unless the user removes it. Assign operators, service windows, retention decisions, notification ownership and staging evidence before public launch. Follow the [deletion runbook](DEPLOYMENT_RUNBOOK.md#account-deletion-operations). This preview has not undergone legal compliance review.
