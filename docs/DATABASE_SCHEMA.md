# Database schema

The migration under `supabase/migrations/` creates the private account model. Supabase Auth owns identities and password storage. FoodLens stores account data under the Auth user UUID.

```mermaid
erDiagram
  AUTH_USERS ||--o| ACCOUNT_SETTINGS : owns
  AUTH_USERS ||--o{ HOUSEHOLD_PROFILES : owns
  HOUSEHOLD_PROFILES |o--o| ACCOUNT_SETTINGS : active_profile
  AUTH_USERS ||--o{ SAVED_PRODUCT_ANALYSES : owns
  SAVED_PRODUCT_ANALYSES ||--o| SCAN_HISTORY : recorded_in
  AUTH_USERS ||--o{ SAVED_COMPARISONS : owns
  AUTH_USERS ||--o{ SAVED_GROCERY_BASKETS : owns
  SAVED_GROCERY_BASKETS ||--o{ GROCERY_BASKET_ITEMS : contains
  AUTH_USERS ||--o| USER_PREFERENCES : owns
  AUTH_USERS ||--o{ SYNC_METADATA : revises
  AUTH_USERS ||--o{ NUTRITION_PROFILE_SLOTS : owns
  AUTH_USERS ||--o{ NUTRITION_SNAPSHOTS : owns
  NUTRITION_PROFILE_SLOTS ||--o{ NUTRITION_CONSUMPTION : separates
  NUTRITION_SNAPSHOTS ||--o{ NUTRITION_CONSUMPTION : preserves
  NUTRITION_PROFILE_SLOTS ||--o| NUTRITION_TARGETS : configures
```

| Table | Purpose |
| --- | --- |
| `account_settings` | Active household profile and any account deletion request. |
| `household_profiles` | Independent profile records with stable client IDs and schema versions. Images are excluded. |
| `saved_product_analyses`, `scan_history` | Attributed extraction snapshots and chronological scan metadata. The history row can retain an archived marketing-claim assessment and ruleset version. |
| `saved_comparisons` | An active comparison plus up to eight named snapshots, with a stored basis and up to four source-attributed products each. |
| `saved_grocery_baskets`, `grocery_basket_items` | **Retired with the Smart Grocery Basket feature.** Tables and migrations are unchanged; existing rows are retained untouched and ignored by the app. No destructive migration was performed. |
| `user_preferences` | Explicitly synced appearance preferences. |
| `sync_metadata` | One monotonic revision per owner and dataset, with creation and update timestamps. |

Foreign keys and indexes handle identity, ownership, active-profile integrity, retired basket-table parentage and scan history. Analyses, ingredient arrays and dynamic nutrient readings stay in versioned JSONB. Comparison product snapshots retain the exact evidence behind a saved comparison, even when an analysis is later removed from scan history. These snapshots include source provenance and purchase price where entered. Current Match Scores are recalculated rather than stored as permanent verdicts. Source photos are excluded. Phase 10 adds an independent nutrition dataset for actual consumption.

## Access model

Every private table has RLS enabled. Only authenticated, non-anonymous owners can read their rows. The browser has no direct INSERT, UPDATE or DELETE grants. Mutations go through schema-qualified PostgreSQL functions that check `auth.uid()` against the expected session before using owner-filtered statements. The browser cannot supply owners for child rows. Composite foreign keys also reject cross-owner references independently of RLS. Functions use a fixed empty search path and are executable only by authenticated users. Auth user deletion cascades through the private tables.

Read and write functions accept only known dataset names. Transactions lock the corresponding revision row, reject stale updates, and write the normalized rows together. Structural constraints, size limits, bounded collections, and client validation apply separately. Server-side bulk payloads are capped at 2 MB per group. No FoodLens Storage buckets or storage grants are created. [Supabase RLS documentation](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Storage access control](https://supabase.com/docs/guides/storage/security/access-control)

## Phase 10 nutrition dataset

The additive nutrition migration adds `nutrition_profile_slots`, `nutrition_snapshots`, `nutrition_consumption`, and `nutrition_targets`. Slots are owner-scoped opaque profile identifiers and survive removal of an optional household profile. Composite foreign keys protect entries and targets by owner. Snapshot JSONB retains versioned product evidence and is immutable while retained. The diary records indexed local dates, quantities, notes and timestamped updates. The existing revision and deletion RPCs recognize the new dataset; existing groups keep their previous behaviour. See [Nutrition tracking](NUTRITION_TRACKING.md).
