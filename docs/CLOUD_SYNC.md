# Local-first cloud synchronization

Guest data keeps its existing localStorage keys. Signed-in workspaces use separate keys scoped to the Auth user UUID. Providers remount on account change, discard the old network job, and load only the new workspace. Device copies remain in the browser until explicitly cleared. Account scoping protects against accidental display inside FoodLens. It does not encrypt browser storage against someone with operating-system or developer-tools access.

## Consent and migration

Signing in or registering does not import or upload guest information. Account Settings detects existing guest records and previews eligible groups. Choose **Keep on this device** or select groups to **Import and sync**. Only import guest records you own, especially on a shared device.

- Household profiles include names, goals, allergies, dietary notes and active profile selection. Profile photos stay local.
- History includes explicitly saved extraction results, source references, claims and historical assessment metadata. Package photos and scan thumbnails are excluded.
- Comparisons include current products and named snapshots, prices, and the selected measurement basis.
- Baskets include budgets, categories, purchase prices, assignments, and optimization settings. Raw photos, basket library caches, undo history, and unapplied optimization proposals are excluded.
- Preferences include selected theme and sidebar state.
- Private nutrition logs and targets require their own opt-in. This group includes portions, local dates and notes, image-free label snapshots, and personal limits. Previously enabled groups never enable the diary.

Import compares stable IDs. Existing identical records deduplicate; conflicting records with the same ID require review. If current comparison, basket or preference data differs, import preserves both workspaces and avoids automatic replacement. Guest records are retained even after successful import.

## Sync and conflicts

Enabling a group permits sending it when the user explicitly runs Sync. The import button is also an explicit sync action for the chosen groups. There are no background uploads or real-time subscriptions.

Each group has a revision and a canonical content digest of its last synchronized baseline. Identical snapshots need no write. A device-only change can update the recorded cloud revision; a cloud-only change can be restored to the original device workspace. Unknown baselines or changes on both sides require explicit review. The user can inspect each copy and choose it. The server compares the expected revision at write time, and the app rechecks reviewed data before overwriting. Interrupted, timed-out or offline operations leave local data intact and show a retry status. Job cancellation and the server's expected-owner check prevent a stale account action from writing into a new account.

Cloud deletion replaces the selected dataset with an empty copy after confirmation. It disables sync for that group and retains device data. The account export is an explicit JSON download of the account's structured device and cloud copies, excluding photos and credentials. A user can separately clear the account's browser data. Account deletion requests are handled as described in [Authentication](AUTHENTICATION.md).

## Limits

This phase uses dataset-level conflict review, manual sync, and a 2 MB payload limit per group. Comparisons permit four products per snapshot. Named comparison and grocery basket limits are eight and four respectively. Saved history is capped at 50 records. A signed-out or expired account workspace is inaccessible through the normal UI until the same account signs in again. Shared household membership between separate Supabase users and private image backup remain future work.

## Nutrition Coach conversations

Coach history is an opt-in local store scoped to the current workspace. Existing cloud consent cannot enable model sharing or upload chat history. Manage saved conversations from the coach.
