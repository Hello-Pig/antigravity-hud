<div align="center">

<img src="./logo.svg" width="56" height="56" alt="Antigravity HUD Logo" />

# Antigravity HUD

**A lightweight, native-feel telemetry & quota HUD mounted directly below the Antigravity composer.**

[English](./README.md) · [简体中文](./README.zh-CN.md)

[![CI](https://github.com/Hello-Pig/antigravity-hud/actions/workflows/ci.yml/badge.svg)](https://github.com/Hello-Pig/antigravity-hud/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](./LICENSE)
[![Node.js 22.x (22.13.0+) or 24.x](https://img.shields.io/badge/Node.js-22.x%20%2822.13.0%2B%29%20%7C%2024.x-339933.svg)](https://nodejs.org/)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-0ea5e9.svg)](#architecture--privacy)

<br />

<img src="./docs/assets/preview-states.png" width="840" alt="Antigravity HUD across Light/Dark themes, high-speed stream, >=85% /compact alert, post-compact estimate, and bilingual UI" />

</div>

---

## Features

- **Decode & Overall Speedometer (`tok/s`)** — 260° open-bottom gauge (`0–1600 tok/s`) driven by asymmetric spring physics (`requestAnimationFrame` with automatic idle stop & `prefers-reduced-motion` support), first-turn `Thinking…` status feedback, and a hover/pin popover showing both Decode Speed (TTFT excluded) and Overall speed (incl. TTFT) alongside TTFT vs. streaming breakdown.
- **Inline Context Meter & One-Click `/compact`** — Skeuomorphic 4-line paper-sheet icon tucked right inside the composer footer next to the Send button. Handles post-`/compact` pending estimates (`≈xx%`) and guards against unreliable `>100%` readings. At `>=85%`, an independent `/compact` pill appears — clicking it inserts `[/compact](slashCommand;compact)` at the beginning of the composer (preserving any existing draft, with clipboard fallback).
- **Session & Prompt Cache Insights** — Turn count, prompt cache hit rate, cumulative input/cached/thinking/reply tokens, and an estimated 5-minute cache warmth countdown.
- **5h & Weekly Quota Capsule + Auto Relay on Reset** — Compact 5-hour remaining capsule with a 1%-precision bottom micro progress line, weekly remaining indicator beside it, multi-pool breakdown popover, and an optional **Auto Relay on Reset** panel (disabled by default): watches active pools' real 5h `resetTime` and automatically sends a minimal message via local `agentapi` (dynamically picking each pool's lightest available model and reusing one dedicated warmup conversation per pool) after reset within your chosen active hours — never opens unused pools.
- **Bilingual & Theme-Aware UI** — Automatically follows Antigravity's live display language (`chrome.i18n.getUILanguage()` → `<html lang>` → `navigator.language`; Chinese for `zh*` locales, English for English and all other locales), with an `Auto / 中文 / EN` toggle inside the Quota popover (persisted in `localStorage`) and high-contrast color tokens tuned for both Light and Dark themes.
- **Low-Overhead & Gentle on Local Services** — Zero npm dependencies, isolated Shadow DOM + Top-Layer Popovers, 5-minute idle quota TTL with 10-second debounced turn-completion refresh, and full background-window throttling when the window is hidden.

---

## Interactive Popovers

Hover any metric segment to preview, or click to pin:

<p align="center">
  <img src="./docs/assets/preview-popovers.png" width="860" alt="Speed, Session & Cache, and Context Window popovers" />
</p>

<p align="center">
  <img src="./docs/assets/preview-quota-warmup.png" width="840" alt="Multi-pool Quota popover with collapsible Auto Relay on Reset panel and Dark mode" />
</p>

---

## Requirements & Platform Support

| Platform | HUD Injection & Metrics | Cold-Start Auto-Relaunch |
| :--- | :--- | :--- |
| **macOS** | Full support | Supported (optional) |
| **Windows** | Supported (start Antigravity with `--remote-debugging-port=0`) | Manual launch flag required |
| **Linux** | Supported (start Antigravity with `--remote-debugging-port=0`) | Manual launch flag required |

- **Node.js 22.13.0 or later in the 22.x line, or Node.js 24.x** (uses built-in `node:sqlite` and native `WebSocket` / `fetch`; no `npm install` needed).

---

## Installation & Enabling

### Option 1 (Recommended): Let Antigravity Agent Install It for You

Copy the prompt below and paste it directly into any **Antigravity** chat — the agent will check your environment, install the plugin, verify the local debugging port, and give you a one-click enable link:

```text
Help me install and set up the Antigravity HUD plugin from https://github.com/Hello-Pig/antigravity-hud.git:
1. Check my Node.js version (requires 22.13.0+ in 22.x, or 24.x).
2. Clone the repo into Antigravity's global plugins directory (~/.gemini/config/plugins/antigravity-hud on macOS/Linux, or %USERPROFILE%\.gemini\config\plugins\antigravity-hud on Windows). If it already exists and is clean, update it with `git pull --ff-only`.
3. Run `npm run check` inside the plugin directory to verify it loads cleanly on my machine.
4. Check whether Antigravity's local CDP debugging port (`DevToolsActivePort`) is active; if not, tell me the exact launch command with `--remote-debugging-port=0` for my OS.
5. Do not hand-edit `~/.gemini/config/config.json`. Give me the direct plugin link `[Antigravity HUD](customization://antigravity-hud)` so I can enable it with one click, and check `~/.gemini/antigravity/sidecar_data/antigravity-hud/hud/logs/sidecar.log` once enabled to confirm the HUD mounted.
```

Then click the **Antigravity HUD** link the agent gives you and toggle it **Enable** (as shown below):

<p align="center">
  <img src="./docs/assets/guide-enable.png" width="840" alt="Enable Antigravity HUD under Customizations > Installed > Plugins" />
</p>

### Option 2: Manual Installation

#### Step 1: Clone into Antigravity's plugins folder

Clone this repository into Antigravity's global user plugins directory — Antigravity automatically discovers any plugin placed here:

```bash
# macOS / Linux
git clone https://github.com/Hello-Pig/antigravity-hud.git ~/.gemini/config/plugins/antigravity-hud
```

```powershell
# Windows (PowerShell)
git clone https://github.com/Hello-Pig/antigravity-hud.git "$env:USERPROFILE\.gemini\config\plugins\antigravity-hud"
```

#### Step 2: Enable in Antigravity

1. Click **Customizations** in the left sidebar (right below **Automations**).
2. Switch the top-right toggle to **Installed**.
3. Under **Plugins**, locate **Antigravity HUD** (with the dark obsidian arc icon). If it shows a **Disabled** badge, click the **⋮** menu on the right and choose **Enable** (or open the card and toggle it on).

#### Step 3: First-time activation

- **macOS**. If Antigravity starts without a working debugging port and without `--remote-debugging-port=0`, the HUD can relaunch it with the flag during the first 45 seconds, provided auto-relaunch is enabled and its retry limits allow it. For a manual launch, quit Antigravity completely and run the following command.

  ```bash
  open -a Antigravity --args --remote-debugging-port=0
  ```

- **Windows (PowerShell)**. Quit Antigravity completely. Replace the example path with the full path to your installed Antigravity executable and run the following command.

  ```powershell
  & 'C:\path\to\Antigravity.exe' '--remote-debugging-port=0'
  ```

- **Linux**. Quit Antigravity completely. Replace the example path with the full path to your installed Antigravity executable and run the following command.

  ```bash
  "/absolute/path/to/antigravity" --remote-debugging-port=0
  ```

### Why `--remote-debugging-port=0` is needed

Antigravity HUD mounts its Shadow DOM bar into the Electron renderer over the local Chrome DevTools Protocol (CDP) port listed in Antigravity's `DevToolsActivePort` file.

### Configuration (Environment Variables)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `ANTIGRAVITY_HUD_AUTO_RELAUNCH` | enabled (`1`) | Set to `0`, `false`, `off`, or `no` to disable macOS cold-start auto-relaunch. |
| `ANTIGRAVITY_HUD_AUTO_WARMUP` | allowed (`1`) | Set to `0`, `false`, `off`, or `no` to hard-disable the optional Auto Relay on Reset feature. |
| `ANTIGRAVITY_HUD_UPDATE_CHECK` | enabled (`1`) | Set to `0`, `false`, `off`, or `no` to disable periodic GitHub Release update checks. |
| `ANTIGRAVITY_APP_PATH` | `/Applications/Antigravity.app` | Custom macOS `.app` bundle path if Antigravity is installed outside `/Applications`. |

You can also disable auto-relaunch persistently by setting `"autoRelaunch": false` in:
`~/.gemini/antigravity/sidecar_data/antigravity-hud/hud/data/relaunch_state.json`

### Updating

Antigravity HUD checks GitHub Releases at most once every 12 hours (disable anytime with `ANTIGRAVITY_HUD_UPDATE_CHECK=0`). When a newer version is available, a subtle dot appears on the Quota segment and an **Update now** card appears inside the Quota popover — clicking it safely updates clean `git clone` (with automatic sidecar restart) or versioned release-symlink installs.

You can also update manually at any time by pulling the latest changes and toggling **Antigravity HUD** off and back on under **Customizations → Installed**:

```bash
# macOS / Linux
git -C ~/.gemini/config/plugins/antigravity-hud pull --ff-only
```

```powershell
# Windows (PowerShell)
git -C "$env:USERPROFILE\.gemini\config\plugins\antigravity-hud" pull --ff-only
```

### Troubleshooting

If the HUD does not appear after enabling, check the sidecar log:

```bash
tail -n 30 ~/.gemini/antigravity/sidecar_data/antigravity-hud/hud/logs/sidecar.log
```

| Log status | Meaning & fix |
| :--- | :--- |
| `status=port-missing` / `cdp-unreachable` | Antigravity was launched without `--remote-debugging-port=0`. Quit Antigravity completely and relaunch with the flag (see Step 3). |
| `status=no-page` | The CDP page origin did not match the verified local hub origins. The log prints `accepted` vs. `seen` origins — pull the latest plugin update if Antigravity changed its local port scheme. |
| `status=ok pages=1 mounted=0` | Connected to the renderer, but the composer DOM selector was not found (e.g. you are on a screen without a composer, or an Antigravity UI update changed selectors). |
| `quota status=http-...` / `network-error` | Local Language Server quota endpoint returned an error or was unreachable; the HUD retries automatically and logs `quota status=ok` upon recovery. |

### Uninstallation

1. Disable or uninstall **Antigravity HUD** in Antigravity's **Plugins Manager**.
2. Optionally remove `~/.gemini/config/plugins/antigravity-hud`.

---

## Architecture & Privacy

**Local-first telemetry, zero data collection, optional read-only release check.**

- **Conversation metrics** (`sidecars/hud/metrics_reader.mjs`): Opens local conversation SQLite databases (`~/.gemini/antigravity/conversations/*.db`) in **read-only** mode using `node:sqlite`.
- **Quota summary** (`sidecars/hud/quota_client.mjs`): Calls only the **local** Antigravity Language Server (`http://127.0.0.1:<port>/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary`) using host-injected environment variables (`ANTIGRAVITY_LS_ADDRESS` and `ANTIGRAVITY_CSRF_TOKEN`). It never sends metrics or quota data to external servers.
- **Auto Relay on Reset** (`sidecars/hud/auto_warmup.mjs`): **Disabled by default.** Only when explicitly enabled in the Quota popover does it watch active pools' local `resetTime` and invoke local `~/.gemini/antigravity/bin/agentapi` to relay the next 5h window using each pool's lightest available model from local `GetUserStatus`.
- **Release update check** (`sidecars/hud/auto_updater.mjs`): At most once every 12 hours, sends a single read-only `HEAD` request to `https://github.com/Hello-Pig/antigravity-hud/releases/latest` to read the 302 tag redirect (zero local data uploaded, silent when offline, opt-out via `ANTIGRAVITY_HUD_UPDATE_CHECK=0`). Code updates only run when you explicitly click **Update now**.
- **DOM injection** (`sidecars/hud/bar_injector.mjs`): Connects only to the verified local Antigravity renderer origin over `127.0.0.1` CDP and renders strictly inside isolated Shadow DOM roots (`#antigravity-hud-host` and `#antigravity-hud-ctx`) without mutating Antigravity's app bundle files.

```text
antigravity-hud/
├── plugin.json                    # Plugin manifest
├── logo.svg                       # Plugin icon
├── sidecars/hud/
│   ├── sidecar.json               # Headless sidecar manifest
│   ├── server.mjs                 # Sidecar entry & payload orchestration
│   ├── bar_injector.mjs           # Local CDP injector & origin verification
│   ├── hud_runtime.mjs            # In-page Shadow DOM HUD runtime
│   ├── metrics_reader.mjs         # Read-only SQLite + protobuf metrics parser
│   ├── quota_client.mjs           # Cached/debounced local LS quota client
│   ├── auto_warmup.mjs            # Optional reset-only 5h Auto Relay controller
│   ├── auto_updater.mjs           # Read-only GitHub release check & one-click updater
│   └── auto_relaunch.mjs          # Optional macOS cold-start relaunch helper
└── tests/                         # Built-in node:test suite (incl. real-DOM smoke test)
```

---

## Development & Testing

No build step or dependencies are required:

```bash
npm run check   # Syntax-check all sidecar modules
npm test        # Run all unit tests via node:test
```

---

## Disclaimer

- This is an **unofficial community plugin** and is not affiliated with or endorsed by Google.
- It does not patch Antigravity binaries, does not bypass any authentication or quota limits, and collects no user data.
- Because it relies on internal Antigravity DOM selectors, local SQLite schemas, and local Language Server RPCs, future Antigravity updates may temporarily break compatibility until updated.

## License

[MIT](./LICENSE) © 2026 Hello-Pig
