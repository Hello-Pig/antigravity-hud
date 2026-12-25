# Changelog

All notable changes to **Antigravity HUD** will be documented in this file.

## [1.2.4] - 2026-12-25

### Added

- **On-demand Quota refresh & manual refresh button**: hovering/opening the Quota popover now automatically triggers a live quota query whenever the cached snapshot is `>= 3 min` old, and both on-demand view refreshes and regular idle polls automatically bypass cooldown/TTL once when any bucket's `resetTime` has elapsed since `fetchedAtMs` (loop-free with a 10s minimum gap floor). Also added a subtle `Just now / Xm ago ↻` manual refresh button in the Quota popover title with spin feedback, multi-window `refreshAckIds` tracking, and an 8s spin-stop safety timeout.

### Fixed

- **`/compact` duplicate insertion on live Lexical command pills**: updated leading-token inspection (`extractDecoratorLabel` / `isCompactDecorator`) to accurately detect Antigravity's native `[data-lexical-decorator="true"]` `/compact` pill (which renders with a stripped leading slash `"compact"` alongside an icon node such as `[data-symbol-name]` or lowercase `<svg>` in the SVG namespace) while avoiding false positives on file mentions like `compact.md`, and prioritized `[contenteditable="true"][data-lexical-editor="true"]` in composer lookup.

## [1.2.3] - 2026-12-24

### Improved

- **Layered hover tooltips vs. click-to-expand details**: hovering **Speed**, **Session/Cache**, or **Context** now shows a clean, single-line compact tooltip (`pointer-events: none`) with key metrics so passing the cursor near the composer or Send button never covers the UI; clicking expands the full breakdown popover. Hovering the right-side **Quota** capsule continues to open the full multi-pool popover immediately for fast glances.
- **README preview compatibility**: sized the GitHub CI badge explicitly (`90×20`) and replaced third-party `img.shields.io` badges with clean inline metadata links so README renders cleanly in Antigravity's built-in plugin preview as well as on GitHub.

## [1.2.2] - 2026-12-24

### Added

- **Live Antigravity display language sync (`Auto | 中文 | EN`)**: automatically follows Antigravity's own i18n locale (`chrome.i18n.getUILanguage()` → `<html lang>` → `navigator.language`), switching live when the host language changes. All Chinese variants (`zh`, `zh-CN`, `zh-TW`, `zh-HK`, `zh-Hans`, etc.) render in Chinese, while English and all other locales (e.g. `ja`, `ko`, `fr`, `de`) cleanly fall back to English. Upgraded the Quota popover language toggle to `Auto | 中文 | EN` (defaulting to `Auto` for new installs, while preserving manual overrides).

## [1.2.1] - 2026-12-21

### Added

- **Footer version indicator & manual update check**: displays a subtle version label (e.g. `v1.2.1`) beside the language toggle in the Quota popover footer; clicking it triggers an immediate `check-now` request with inline `Checking…` / `Up to date ✓` / `Check failed` feedback (and un-dismisses a previously dismissed newer release if found).
- **Plugin manifest metadata**: added `homepage` and `repository` fields to `plugin.json`.

## [1.2.0] - 2026-12-20

### Added

- **Automatic GitHub Release Update Check & One-Click Update (`sidecars/hud/auto_updater.mjs`)**: checks `https://github.com/Hello-Pig/antigravity-hud/releases/latest` at most once every 12 hours via a single read-only `HEAD` 302 redirect (no GitHub API rate limit, zero local data uploaded, silent when offline, opt-out via `ANTIGRAVITY_HUD_UPDATE_CHECK=0`). When a newer version is available, a subtle `5px` dot appears on the Quota segment and an **Update now** card appears in the Quota popover with release notes and version-scoped dismiss.
- **Safe multi-mode self-update**: fast-forwards clean `git clone` installs (refusing dirty worktrees, verifying the updated version on disk, and smoothly restarting the sidecar without HUD flicker), atomically clones and repoints POSIX versioned `symlink-releases` installs, and falls back to OS-appropriate copyable update commands (including Windows PowerShell) for manual installs.
- **One-prompt Antigravity Agent installation**: added a copy-paste prompt as **Option 1 (Recommended)** in both `README.md` and `README.zh-CN.md` so Antigravity Agent can check Node.js, clone/update the plugin, run `npm run check`, inspect `DevToolsActivePort`, and guide enabling automatically.

### Improved

- **Streamlined Auto Relay panel**: embedded the toggle switch directly into the Auto Relay header (allowing one-click toggle even when collapsed), condensed the description to a single plain line, merged active hours and the `24h` / `全天` toggle into one row, and tightened status labels. Updated localized preview screenshots to match.

## [1.1.0] - 2026-12-20

### Added

- **Smart Reset-Only Auto Relay (`sidecars/hud/auto_warmup.mjs`)**: watches active model pools' real 5-hour `resetTime` and automatically sends a minimal warmup message via local `agentapi` within `[resetTime + 90s, resetTime + 15m]` inside your configured active hours (disabled by default; strictly reset-only — never opens unused pools unsolicited).
- **Dynamic lightest same-pool model & dedicated conversation reuse**: queries the local Language Server `GetUserStatus` config to pick the lightest available model within the target pool (never crossing pools) and reuses one dedicated warmup conversation per pool (`send-message --as-user`, safely falling back to `new-conversation` only when the conversation is missing/archived).
- **Collapsible Auto Relay panel in Quota popover**: choose target pool (`Claude` / `Gemini` / `Both`), cadence (`Weekdays` / `Daily`, with overnight weekday boundary handling), and active window presets or custom `HH:MM–HH:MM` hours; synced over CDP using unique `patchId`/`ackIds`, with non-blocking background execution, live `Relaying…` status, wake-retry resilience, and persistent `auto_warmup.json` state (can be disabled globally via `ANTIGRAVITY_HUD_AUTO_WARMUP=0`).

### Fixed

- **Native `/compact` slash-command insertion**: clicking `/compact` now inserts Antigravity's native serialized slash command `[/compact](slashCommand;compact)` at the **very beginning** of the composer (preserving any existing draft with a clean separator, syncing Lexical selection via `selectionchange`, preventing duplicate insertion when a text or Lexical decorator `/compact` is already at the start, and copying `[/compact](slashCommand;compact)` on clipboard fallback).

### Removed

- **Legacy static `/automation` prompt generator**: completely removed the old static cron schedule generator (`parseScheduleTimes`, `buildWarmupPrompt`, and `mb-sched-*` UI) in favor of real reset-driven Auto Relay.

## [1.0.5] - 2026-12-20

### Improved

- **Unified sans-serif `tabular-nums` typography**: metric values and localized text in the bar and popovers now inherit the native sans-serif font with tabular numerals (keeping monospace strictly for `/compact`, schedule inputs, and `/automation` command previews).
- **Bar alignment, hierarchy & Dark theme polish**: aligned horizontal bar padding (`12px`) with the composer interior, rounded main-bar speeds `>= 100 tok/s` to integers (keeping 1-decimal precision in popovers and below `100 tok/s`), muted units, refined Dark theme pill highlights and popover elevation, and added an intermediate `460px` responsive breakpoint.
- **Subtle motion, pin affordance & accessibility**: added a gentle CSS-only pulse to the gauge hub during first-turn waiting (respecting `prefers-reduced-motion`), an idle pin icon button in unpinned popovers, and `aria-haspopup`/`aria-expanded`/`aria-label` attributes across interactive segments.
- **Clearer copy**: fixed English singular/plural (`1 turn` vs. `2 turns`), renamed English bar prefix `Hit` → `Cache`, clarified Chinese `累计输出` → `累计回复`, and tightened the non-empty composer copy notice.

### Fixed

- **Quota popover label overlap**: widened the left label column (`64px`) in `.mb-qrow` so `Weekly Left` no longer touches the progress bar.
- **Exact theme class matching**: replaced the `\bdark\b` regex in `detectDarkTheme()` with exact whitespace-separated token matching so hyphenated classes like `scrollbar-dark` cannot misclassify Light mode as Dark.
- **First-turn waiting timeout**: capped first-turn `Thinking…` / `生成中…` display to 5 minutes of recent step activity (with automatic fallback to `--`) and cleared gauge waiting attributes when leaving a conversation.
- **Injector state hygiene & log timestamps**: separated `pageError` from transient `tickError`, cleared stale pages/sockets/errors on `port-missing` / `port-invalid` / `cdp-unreachable`, validated `<= 65535` ports, and added ISO timestamps to `sidecar.log` status lines.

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
