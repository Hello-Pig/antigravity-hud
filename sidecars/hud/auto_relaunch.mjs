import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';

const REMOTE_DEBUG_RE = /(?:^|\s)--remote-debugging-port(?:=|\s|$)/i;
const DEFAULT_BUNDLE_PATH = process.env.ANTIGRAVITY_APP_PATH || '/Applications/Antigravity.app';
const COLD_START_MAX_SEC = 45;
const MIN_RETRY_GAP_MS = 15_000;
const WINDOW_MS = 120_000;
const MAX_ATTEMPTS_PER_WINDOW = 2;
const STRIP_ENV_RE = /^(?:ELECTRON_RUN_AS_NODE|ELECTRON_.*|NODE_OPTIONS|NODE_PATH|NODE_EXTRA_CA_CERTS|ANTIGRAVITY_.*|CHROME_DEVTOOLS_MCP_.*|AGY_REQUIRE_AUTHENTICATED_UI_BOOTSTRAP|JETSKI_.*|PLUGIN_DATA|PLUGIN_ROOT|XPC_SERVICE_NAME|__CFBundleIdentifier)$/i;

/**
 * Strip sidecar-injected Electron/Node/Antigravity/LaunchServices env vars so
 * `open -a Antigravity` boots a fresh desktop GUI process cleanly.
 */
export function buildSanitizedRelaunchEnv(baseEnv = process.env) {
  const clean = {};
  for (const [key, val] of Object.entries(baseEnv || {})) {
    if (val === undefined || val === null) continue;
    if (STRIP_ENV_RE.test(key)) continue;
    clean[key] = String(val);
  }
  return clean;
}

/**
 * Parse macOS `ps -o etime=` output (`SS`, `MM:SS`, `HH:MM:SS`, `D-HH:MM:SS`) into seconds.
 * Returns `Infinity` on malformed input so cold-start checks fail safe.
 */
export function parseMacEtimeSeconds(etimeStr) {
  const s = String(etimeStr ?? '').trim();
  if (!s) return Infinity;
  let days = 0;
  let timePart = s;
  if (s.includes('-')) {
    const dashParts = s.split('-');
    if (dashParts.length !== 2 || !/^\d+$/.test(dashParts[0])) return Infinity;
    days = Number(dashParts[0]);
    timePart = dashParts[1];
  }
  const segs = timePart.split(':');
  if (segs.length < 1 || segs.length > 3 || segs.some(p => !/^\d+$/.test(p))) {
    return Infinity;
  }
  let hours = 0;
  let mins = 0;
  let secs = 0;
  if (segs.length === 1) {
    secs = Number(segs[0]);
  } else if (segs.length === 2) {
    mins = Number(segs[0]);
    secs = Number(segs[1]);
  } else {
    hours = Number(segs[0]);
    mins = Number(segs[1]);
    secs = Number(segs[2]);
  }
  const total = ((days * 24 + hours) * 60 + mins) * 60 + secs;
  return Number.isFinite(total) ? total : Infinity;
}

/**
 * Inspect the running Antigravity main Electron process on macOS without touching app files.
 */
export function inspectAntigravityMainProcess(bundlePath = DEFAULT_BUNDLE_PATH) {
  if (process.platform !== 'darwin') {
    return { found: false, pid: 0, uptimeSec: Infinity, hasDebugFlag: false, command: '' };
  }
  const prefix = `${bundlePath.replace(/\/+$/, '')}/Contents/MacOS/`;
  let out = '';
  try {
    out = execFileSync('ps', ['-awwxo', 'pid=,etime=,command='], { encoding: 'utf8', timeout: 3000 });
  } catch {
    return { found: false, pid: 0, uptimeSec: Infinity, hasDebugFlag: false, command: '' };
  }

  for (const rawLine of out.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || !line.includes(prefix)) continue;
    const match = line.match(/^(\d+)\s+(\S+)\s+([\s\S]+)$/);
    if (!match) continue;
    const pid = Number(match[1]);
    const etime = match[2];
    const command = match[3];
    if (/helper/i.test(command)) continue;
    return {
      found: true,
      pid,
      uptimeSec: parseMacEtimeSeconds(etime),
      hasDebugFlag: REMOTE_DEBUG_RE.test(command),
      command,
    };
  }
  return { found: false, pid: 0, uptimeSec: Infinity, hasDebugFlag: false, command: '' };
}

function resolveStatePath(dataDir) {
  const baseDir = dataDir
    || process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR
    || join(homedir(), '.gemini', 'antigravity', 'sidecar_data', 'antigravity-hud', 'hud', 'data');
  return join(baseDir, 'relaunch_state.json');
}

export function isAutoRelaunchDisabledByEnv(env = process.env) {
  const raw = String(env?.ANTIGRAVITY_HUD_AUTO_RELAUNCH ?? '').trim().toLowerCase();
  return raw === '0' || raw === 'false' || raw === 'off' || raw === 'no';
}

function readState(statePath, env = process.env) {
  const envDisabled = isAutoRelaunchDisabledByEnv(env);
  const defaults = { autoRelaunch: !envDisabled, lastAttemptMs: 0, lastAttemptPid: 0, recentAttempts: [] };
  try {
    if (!existsSync(statePath)) return defaults;
    const raw = JSON.parse(readFileSync(statePath, 'utf8'));
    const recentAttempts = Array.isArray(raw?.recentAttempts)
      ? raw.recentAttempts.map(Number).filter(n => Number.isFinite(n) && n > 0)
      : [];
    return {
      autoRelaunch: !envDisabled && raw?.autoRelaunch !== false,
      lastAttemptMs: Number(raw?.lastAttemptMs) || 0,
      lastAttemptPid: Number(raw?.lastAttemptPid) || 0,
      recentAttempts,
    };
  } catch {
    return defaults;
  }
}

function writeStateAtomic(statePath, nextState) {
  mkdirSync(dirname(statePath), { recursive: true });
  const tmp = `${statePath}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(nextState, null, 2) + '\n', 'utf8');
  renameSync(tmp, statePath);
}

/**
 * Pure decision gate ensuring auto-relaunch only fires on cold starts missing CDP,
 * never interrupts an active session, and caps retries with a 2-tier circuit breaker.
 */
export function evaluateAutoRelaunch({
  platform = process.platform,
  cdpStatus,
  mainProc,
  state,
  nowMs = Date.now(),
  coldStartMaxSec = COLD_START_MAX_SEC,
  minRetryGapMs = MIN_RETRY_GAP_MS,
  windowMs = WINDOW_MS,
  maxAttemptsPerWindow = MAX_ATTEMPTS_PER_WINDOW,
}) {
  if (platform !== 'darwin') return { shouldRelaunch: false, reason: 'non-darwin' };
  if (!state?.autoRelaunch) return { shouldRelaunch: false, reason: 'disabled' };
  if (cdpStatus === 'ok') return { shouldRelaunch: false, reason: 'cdp-ok' };
  if (!mainProc?.found) return { shouldRelaunch: false, reason: 'host-not-found' };
  if (mainProc.hasDebugFlag) return { shouldRelaunch: false, reason: 'already-has-debug-flag' };
  if (mainProc.uptimeSec > coldStartMaxSec) {
    return { shouldRelaunch: false, reason: 'session-already-active' };
  }
  if (state.lastAttemptPid && state.lastAttemptPid === mainProc.pid) {
    return { shouldRelaunch: false, reason: 'same-pid-attempted' };
  }
  if (state.lastAttemptMs && (nowMs - state.lastAttemptMs) < minRetryGapMs) {
    return { shouldRelaunch: false, reason: 'cooldown' };
  }
  const recent = Array.isArray(state.recentAttempts)
    ? state.recentAttempts.filter(ts => Number.isFinite(ts) && ts <= nowMs && (nowMs - ts) < windowMs)
    : [];
  if (recent.length >= maxAttemptsPerWindow) {
    return { shouldRelaunch: false, reason: 'cooldown' };
  }
  return { shouldRelaunch: true, reason: 'cold-start-missing-cdp' };
}

/**
 * Spawn a detached shell script with sanitized env that gracefully quits Antigravity,
 * cleans stale DevToolsActivePort, and relaunches Antigravity with `--remote-debugging-port=0`.
 */
export function triggerMacRelaunch({
  bundlePath = DEFAULT_BUNDLE_PATH,
  portFilePath,
  statePath,
  mainPid = 0,
}) {
  const now = Date.now();
  const current = readState(statePath);
  const recentAttempts = [...(current.recentAttempts || []), now]
    .filter(ts => Number.isFinite(ts) && (now - ts) < WINDOW_MS);
  writeStateAtomic(statePath, {
    ...current,
    lastAttemptMs: now,
    lastAttemptPid: Number(mainPid) || 0,
    recentAttempts,
  });

  const cleanBundle = bundlePath.replace(/\/+$/, '');
  const appName = basename(cleanBundle, '.app') || 'Antigravity';
  const bundleMacOsPrefix = `${cleanBundle}/Contents/MacOS/`;
  const logDir = join(dirname(dirname(statePath)), 'logs');
  mkdirSync(logDir, { recursive: true });
  const relaunchLogPath = join(logDir, 'relaunch.log');

  const shScript = [
    'unset ELECTRON_RUN_AS_NODE NODE_OPTIONS NODE_PATH',
    'log_msg() { printf "[%s] %s\\n" "$(date "+%Y-%m-%d %H:%M:%S")" "$1" >> "$AGY_RELAUNCH_LOG" 2>/dev/null || true; }',
    'log_msg "relaunch triggered (target=$AGY_RELAUNCH_APP)"',
    'sleep 0.45',
    'find_main_pids() { ps -awwxo pid=,command= 2>/dev/null | awk -v self="$$" \'BEGIN { pat = ENVIRON["AGY_BUNDLE_MACOS"] } pat != "" && $1 != self && index($0, pat) > 0 && tolower($0) !~ /helper/ { print $1 }\'; }',
    'find_bundle_pids() { ps -awwxo pid=,command= 2>/dev/null | awk -v self="$$" \'BEGIN { pat = ENVIRON["AGY_BUNDLE_MACOS"] } pat != "" && $1 != self && index($0, pat) > 0 { print $1 }\'; }',
    'is_alive() { [ -n "$(find_main_pids)" ]; }',
    'quit_rc=1',
    'if osascript -e \'on run argv\' -e \'tell application (item 1 of argv) to quit\' -e \'end run\' -- "$AGY_RELAUNCH_APP" >/dev/null 2>&1 || osascript -e \'on run argv\' -e \'tell application (item 1 of argv) to quit\' -e \'end run\' -- "$AGY_APP_NAME" >/dev/null 2>&1; then quit_rc=0; i=0; while [ $i -lt 25 ] && is_alive; do sleep 0.2; i=$((i+1)); done; fi',
    'log_msg "osascript quit rc=$quit_rc alive=$(is_alive && echo 1 || echo 0)"',
    'if is_alive; then pids="$(find_bundle_pids)"; if [ -n "$pids" ]; then kill -TERM $pids >/dev/null 2>&1 || true; fi; j=0; while [ $j -lt 20 ] && is_alive; do sleep 0.2; j=$((j+1)); done; fi',
    'if is_alive; then pids="$(find_bundle_pids)"; if [ -n "$pids" ]; then kill -KILL $pids >/dev/null 2>&1 || true; fi; k=0; while [ $k -lt 15 ] && is_alive; do sleep 0.2; k=$((k+1)); done; fi',
    'if [ -n "$AGY_PORT_FILE" ]; then rm -f "$AGY_PORT_FILE"; fi',
    'sleep 0.4',
    'open -a "$AGY_RELAUNCH_APP" --args --remote-debugging-port=0 >/dev/null 2>&1',
    'open_rc=$?',
    'log_msg "open -a rc=$open_rc"',
  ].join('; ');

  const env = {
    ...buildSanitizedRelaunchEnv(process.env),
    AGY_APP_NAME: appName,
    AGY_RELAUNCH_APP: cleanBundle,
    AGY_BUNDLE_MACOS: bundleMacOsPrefix,
    AGY_PORT_FILE: portFilePath || '',
    AGY_RELAUNCH_LOG: relaunchLogPath,
  };

  const child = spawn('/bin/sh', ['-c', shScript], {
    detached: true,
    stdio: 'ignore',
    env,
  });
  child.unref();
  return { ok: true, relaunching: true, pid: Number(child.pid || 0) };
}

/**
 * Manage automatic cold-start relaunch checks and manual Aux Pane relaunch requests.
 */
export function createAutoRelaunchController({
  getCdpStatus,
  portFilePath,
  dataDir,
  bundlePath = DEFAULT_BUNDLE_PATH,
} = {}) {
  const statePath = resolveStatePath(dataDir);
  let lastDecisionReason = 'checking';
  let mainUptimeSec = null;
  let hasDebugFlag = false;
  let relaunching = false;
  let stopped = false;
  const timers = [];

  const stopTimers = () => {
    while (timers.length) clearTimeout(timers.pop());
  };

  const checkOnce = () => {
    if (stopped || relaunching) return;
    const cdpStatus = getCdpStatus?.() || 'unknown';
    const mainProc = inspectAntigravityMainProcess(bundlePath);
    mainUptimeSec = Number.isFinite(mainProc.uptimeSec) ? mainProc.uptimeSec : null;
    hasDebugFlag = Boolean(mainProc.hasDebugFlag);

    const state = readState(statePath);
    const decision = evaluateAutoRelaunch({
      platform: process.platform,
      cdpStatus,
      mainProc,
      state,
      nowMs: Date.now(),
    });
    lastDecisionReason = decision.reason;

    if (decision.shouldRelaunch) {
      relaunching = true;
      stopTimers();
      try {
        triggerMacRelaunch({ bundlePath, portFilePath, statePath, mainPid: mainProc.pid });
      } catch {
        relaunching = false;
      }
    } else if (cdpStatus === 'ok' || mainProc.hasDebugFlag) {
      stopTimers();
    }
  };

  timers.push(setTimeout(checkOnce, 2500));
  timers.push(setTimeout(checkOnce, 5000));

  return {
    getState() {
      const state = readState(statePath);
      return {
        autoRelaunch: state.autoRelaunch,
        lastDecisionReason,
        mainUptimeSec,
        hasDebugFlag,
        relaunching,
      };
    },
    setAutoRelaunch(enabled) {
      const state = readState(statePath);
      const next = { ...state, autoRelaunch: Boolean(enabled) };
      writeStateAtomic(statePath, next);
      return { ok: true, ...this.getState() };
    },
    triggerManualRelaunch() {
      if (relaunching) return { ok: true, relaunching: true };
      relaunching = true;
      stopTimers();
      const mainProc = inspectAntigravityMainProcess(bundlePath);
      try {
        return triggerMacRelaunch({ bundlePath, portFilePath, statePath, mainPid: mainProc.pid });
      } catch (err) {
        relaunching = false;
        return { ok: false, error: err?.message || 'relaunch failed' };
      }
    },
    stop() {
      stopped = true;
      stopTimers();
    },
  };
}
