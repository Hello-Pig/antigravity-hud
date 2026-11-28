# Changelog

All notable changes to **Antigravity HUD** will be documented in this file.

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
