# Changelog

All notable changes to **Antigravity HUD** will be documented in this file.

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
