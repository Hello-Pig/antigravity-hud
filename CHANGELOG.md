# Changelog

All notable changes to **Antigravity HUD** will be documented in this file.

## [1.0.4] - 2026-12-20

### Added

- **Automatic system language detection**: defaults to Chinese or English from `navigator.language` on first launch when no saved preference exists.
- **Speed popover clarity & first-turn feedback**: displays both **Decode Speed** (TTFT excluded) and **Overall (incl. TTFT)** speed, stops mislabeling short streams (`<0.5s`) as decode speed, and shows a lightweight `Thinking…` / `生成中…` indicator while the first reply of a new conversation is still generating.
- **High-contrast Dark theme palette**: semantic status colors (`--hud-ok-txt`, `--hud-warn-txt`, `--hud-crit-txt`) automatically adapt to Light and Dark themes via live `themeObserver` tracking.
- **Better diagnostics**: tracks mounted page count (`mounted`) in `sidecar.log` when a page connects without matching composer selectors, and logs local Language Server quota failures and recoveries without spamming duplicate states.
- **Real-DOM smoke test**: added a headless Chrome smoke test (`tests/hud_dom_smoke.test.mjs`) verifying Shadow DOM mounting, live theme switching, speed/cache popovers, `/compact` insertion, and clean `dispose()`.

### Fixed

- **HTTP-only daemon hub files**: `resolveVerifiedOrigins` now accepts hub files that only declare `httpPort` (without `httpsPort`) and verifies both `127.0.0.1` and `localhost` loopback origins.

### Changed

- Split the monolithic injector into `sidecars/hud/bar_injector.mjs` (CDP injector & origin verification) and `sidecars/hud/hud_runtime.mjs` (in-page Shadow DOM runtime) with full backward-compatible exports.
- Refreshed all localized 2× preview screenshots and added **Updating** and **Troubleshooting** sections to `README.md` and `README.zh-CN.md`.

## [1.0.3] - 2026-12-13

### Fixed

- **HUD not showing after the Antigravity language server 2.40 update**: the UI is now served over `http://127.0.0.1:<httpPort>` instead of `https://…:<httpsPort>`, and the injector only trusted the https origin, so every page was filtered out. The injector now accepts loopback origins (either protocol) on the ports declared in the daemon hub file.
- **Speed reading inflated for thinking models**: speed now follows the industry-standard decode rate (output tokens ÷ streaming time, TTFT excluded, as in vLLM TPOT⁻¹ / GenAI-Perf ITL⁻¹). Streams shorter than 0.5s no longer report a decode rate (previously produced absurd values such as 98,083 tok/s); the end-to-end rate is shown instead.

### Added

- The sidecar log now records injector status changes (for example `no-page` with the accepted and seen origins) to make "HUD missing" diagnosable.

## [1.0.2] - 2026-12-03

### Fixed

- The HUD bar and Session Cumulative Usage popover now show cached input tokens divided by total input tokens across the session. A separate Latest Hit row shows the hit rate for the most recent request with recorded input usage.

### Changed

- Updated the English and Chinese installation guides with a Windows PowerShell clone command, an enablement screenshot, manual launch examples for Windows and Linux, and the conditions for automatic relaunch on macOS. Refreshed the localized preview screenshots.

## [1.0.1] - 2026-11-28

### Changed

- Updated the English and Chinese installation guides to use the verified `git clone` method. Clone the repository into `~/.gemini/config/plugins/antigravity-hud`, then enable Antigravity HUD under **Antigravity → Customizations → Installed**.
- Documented support for Node.js 22.13.0 or later within 22.x, or Node.js 24.x. CI runs the syntax checks and unit tests on Node.js 22.13.0, 22.x, and 24.x.

## [1.0.0] - 2026-11-28

### Added
- **Native-feel Dual-Shadow-DOM HUD** mounted directly beneath the Antigravity composer with zero external npm dependencies.
- **Asymmetric Spring-Physics Speedometer** (`0–1600 tok/s`) displaying pure streaming speed, TTFT vs. streaming breakdown, and output token counts.
- **Inline Context Meter** inside `.agy-composer-footer` with a 4-line paper-sheet gauge, post-`/compact` pending estimation, unreliable `>100%` guard, and smart `/compact` action button (auto-inserts into an empty Lexical composer; falls back to clipboard copy when non-empty).
- **Session & Cache Telemetry**: turn count, prompt cache hit rate, cumulative token breakdown, and estimated 5-minute prompt-cache window countdown.
- **Quota Monitoring & Warmup Helper**: 5-hour remaining quota capsule with micro progress bar, weekly remaining indicator, multi-pool popover, and collapsible official `/automation` warmup schedule generator with local IANA timezone auto-detection and one-click composer auto-insert (with clipboard fallback when non-empty).
- **Conservative Quota Polling**: 5-minute idle TTL + 10-second trailing debounced event-driven refresh + automatic background-window throttling.
- **macOS Cold-Start Auto-Relaunch** (optional, circuit-breaker protected, configurable via `ANTIGRAVITY_HUD_AUTO_RELAUNCH` and `ANTIGRAVITY_APP_PATH`).
- **Bilingual UI** (Chinese / English) and 38 `node:test` unit tests.
