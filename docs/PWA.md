# Progressive Web App

Build FoodLens with `npm run build`. The build writes `dist/manifest.webmanifest` and generates a versioned `dist/sw.js` from the published shell, icon files, home imagery and all emitted JavaScript and CSS chunks, including the grocery optimizer Worker. Serve the built app from the root of an HTTPS origin, or use localhost for development checks. The Vite development server does not install the Worker.

## Installation

Visit the app once while online. Use **Install FoodLens** if the browser provides its installation prompt. When a browser has its own installation menu, use that menu, for example Safari’s **Add to Home Screen**. The manifest declares standalone display, a root start URL and scope, and regular and maskable icons. Installation is independent of Google Play publication. [MDN installation guidance](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Trigger_install_prompt)

## Cache and updates

Precached assets use cache-first lookups. Supported top-level workspace and information routes use a network-first attempt and a public shell fallback. Requests with query strings, authorization, byte ranges, non-GET methods or other origins bypass the cache. API endpoints and authentication callbacks are outside the navigation allowlist. Authentication, Gemini, Supabase and external image responses are never added to the shell cache.

The build content hash governs the cache name. A Worker waits when clients are already using an earlier version. FoodLens shows an update prompt after the new version has cached the required files. Save edits before choosing **Restart to update**. Only that tab reloads in response to its explicit action. One older cache is kept to support open tabs with older chunks. Earlier FoodLens shell caches are removed. A precache failure leaves the active version available. [MDN Service Worker lifecycle](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers)

If a version cannot load, reconnect and refresh or close and reopen the installed app. In browser developer tools, unregister the Worker or delete only the `foodlens-shell-*` Cache Storage entries, then reload online. Leave IndexedDB and localStorage intact to retain drafts, profiles, histories and other device records. Clearing all site data removes local records.

## Production browser benchmark

Automated desktop Chromium and dark-mode mobile emulation used the built production app on arm64 macOS 15.6.1. Browser offline mode prevented real network requests. The analysis route served a synthetic package fixture. The app cached 22 public files totaling 1,154,655 bytes in this run.

| Operation | Observed |
| --- | ---: |
| Cached history navigation to visible heading | 840.76 ms |
| Reopen saved analysis to visible ingredient section | 105.88 ms |
| IndexedDB read, median of 10 reads | 0.20 ms |
| Save draft click to confirmation | 50.06 ms |
| Language selection to translated navigation | 75.15 ms |

Navigation, write and locale figures include browser text or locator waits and are single observations. They are not production latency estimates. Tests verified native service-worker registration, offline direct route loading, version update consent, locale persistence, migration from the first draft store, workspace isolation, a simulated quota failure that preserved the unsaved photos, one analysis submission across competing tabs, a saved catalogue lookup without a network call, and completion and deletion of the draft. Native installation prompt acceptance and cross-browser device testing remain to be verified.
