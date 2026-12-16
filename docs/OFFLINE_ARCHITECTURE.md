# Offline architecture

After a successful first online visit, FoodLens can reopen the public application shell and run existing local engines. Guest mode does not need an account. A signed-in workspace stays accessible while the existing local session remains usable. When it expires, FoodLens hides that workspace until the user can sign in again. Guest and account records are never merged on reconnect.

## Online versus offline

| Feature | Offline after initial installation | Internet requirement |
| --- | --- | --- |
| Shell, homepage, language selection, themes and supported routes | Yes | First asset download and app updates |
| Saved products, summaries, Match Score, ingredients, allergies and marketing claim checks | Yes, from available local analyses | Extraction from a new photo |
| Manual label entry in Food Scanner | Yes, including local analysis and saving to history | Initial application download and updates |
| Product comparison and grocery optimization | Yes, from saved results and prices, or new manual label entries in Comparison | Extraction from new photos or catalogue discovery |
| Alternatives | Saved scans and eligible cached category records, with source and retrieval date | Broader Open Food Facts lookup |
| Nutrition Coach | Local meal planning, dietary and allergy filtering, and saved plans | Optional consent-gated Gemini schedule ordering |
| Camera, photo upload and pending drafts | Yes on capable secure-context browsers | Submission of a pending scan for Gemini analysis |
| Account registration, login, verification, recovery and synchronization | Local changes remain on the device | Supabase requests and current authentication |
| External source pages and product images | Depend on the external service or browser cache | New external content |

Connection status reflects browser signals. Provider failures are handled by the requesting feature even when the browser reports a connection. **Sync enabled data** and **Sync or retry** still check account ownership, prior opt-in and cloud revisions. Going online does not change sync preferences or begin uploads.

## What is stored

Existing versioned browser storage holds profiles, saved histories, comparisons and optional Coach conversations. (Retired basket records are left untouched and ignored.) Guest and account-specific keys remain unchanged, so existing records need no migration. The `foodlens-offline` IndexedDB database adds two stores. When a user confirms that uncertain multi-photo readings belong to one package, the merged unified analysis is written back into the draft (`confirmDraftResult`) under an updatedAt guard, so reopening the draft after a reload shows the single merged record with its per-photo evidence and user-confirmation attribution intact.

- `scan-drafts` keys records by workspace and draft ID. Each draft records creation and edit timestamps, up to five photos, an explicit approval timestamp, attempt count, expiring submission lease and retry time. After a successful analysis, it retains structured readings in place of stored photos. These results can be reopened or explicitly saved to Scan History, from which existing export and cloud consent flows apply.
- `public-catalogue` stores up to 12 bounded category results with retrieval timestamps. It retains validated catalogue data and attribution, using the same eligibility rules as online alternatives. Offline access expires after 24 hours. Old entries are pruned on the next successful write. Barcode lookup keys and individual barcode matches are not stored in this persistent cache. The store has no account identifiers or private application data. Use **Device storage** in the scanner to inspect or clear it. Images remain external and no generic image cache is added.

The version-one draft store upgrades to version two by adding the public catalogue store. Drafts and localStorage histories remain intact. Quota failures leave the selected photos visible and existing drafts untouched. Limits are eight drafts and 50 MiB of saved photo bytes per workspace, subject to browser quota. Browsers can evict offline files. Browser-local records have no FoodLens-managed encryption. Remove drafts on a shared device or use the account device-data removal control.

## Pending scan flow

1. Capture or choose one package’s photos. Choose **Save draft** to persist them on this device.
2. Use **Open draft** to preview or edit it. Apply any changed selection with **Update draft** before analysis. A saved draft can be deleted without submitting it.
3. After reconnecting, choose **Analyze Product**. A transaction acquires one 60-second lease per draft. The existing scanner submission strips source metadata, checks the image and uses a 45-second request deadline.
4. Failed or cancelled requests preserve the draft. Failures use a retry delay or the provider’s retry time. Retrying requires another user action. An abandoned lease eventually expires. A successful analysis removes the stored photos and leaves the original structured readings available for reopening.

No Service Worker background sync or background upload is used. Experimental offline OCR is **deferred**. Tesseract.js would require Worker, WebAssembly, and language-data downloads plus validation on dense tables and low-quality images in each language. Offline photos are pending evidence until the user explicitly requests online extraction. [Tesseract.js project and limitations](https://github.com/naptha/tesseract.js) · [IndexedDB storage guidance](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB)

## Manual label entry

After the production app has cached its assets, choose **Enter label values** in Food Scanner. Choose the label basis and add a serving size with its unit for per-serving entries. Enter any nutrients from the pack, including printed bounds such as “less than 0.1 g.” Blank values remain unknown and entered zeros remain zero. Values marked **Not sure** stay with the original entry and are excluded from calculations.

Manual analysis runs entirely in the browser without a Gemini key. It uses the bundled reference data and deterministic highlights. **Entered by you** identifies evidence. Match Scores appear as provisional when the required values can be used on a common basis. The result displays **No claims entered**. **Contains** and **May contain** are shown separately. Missing or unentered allergen statements show **Not verified. Check the pack.**

The result saves to the active workspace's existing device history with a timestamp and **Manual entry** attribution. In Scan History, **Edit label values** restores the original inputs. Saving recalculates the analysis locally and updates that record with its original timestamp. A failed save leaves the form available to retry. Adding an entry to a comparison retains its attribution. Photo drafts continue to use IndexedDB. Photo analysis, fresh alternatives lookup, sign-in and cloud sync need internet.

In Product Comparison, choose **Add product** and **Enter label values** to use the same form without leaving the comparison. Submitting adds the result to the active workspace's local comparison, up to four products total. **Back to photos** returns to the camera and image choices with any selected photos still in place.

## Benchmarks and tests

The nutrition benchmark used Node.js on arm64 macOS 15.6.1 with 50 synthetic snapshots, 18 nutrients per snapshot and the same 70-day history as Phase 10. The medians across nine runs were 5.44 ms, 9.06 ms, and 19.30 ms for 100, 1,000 and 5,000 entry aggregations. These timings exclude disk, rendering and network calls. See the [PWA browser benchmark](PWA.md#production-browser-benchmark) for cache and storage measurements.
