import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const RESET_BUFFER_MS = 90_000;
export const RELAY_WINDOW_MS = 15 * 60_000;
export const MIN_POOL_GAP_MS = (4 * 60 + 45) * 60_000;
export const DAILY_WINDOW_MS = 24 * 60 * 60_000;
export const MAX_TRIGGERS_PER_DAY = 4;
const MAX_TIMER_MS = 30 * 60_000;
const WAKE_RETRY_MS = 60_000;
const POST_TRIGGER_REFRESH_MS = 15_000;
const MAX_ACK_IDS = 16;
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const SAFE_MODEL_ID_RE = /^[a-zA-Z0-9._:-]+$/;
const WARMUP_PROMPT = 'Reply with only "Ready" and nothing else. Do not call any tools or read any files.';

export function isAutoWarmupDisabledByEnv(env = process.env) {
  const raw = String(env?.ANTIGRAVITY_HUD_AUTO_WARMUP ?? '').trim().toLowerCase();
  return raw === '0' || raw === 'false' || raw === 'off' || raw === 'no';
}

export function parseClockMinutes(str, { allow24 = false } = {}) {
  const m = String(str ?? '').trim().match(/^([01]?\d|2[0-4]):([0-5]\d)$/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh === 24) {
    return allow24 && mm === 0 ? 1440 : null;
  }
  return hh * 60 + mm;
}

export function formatClockMinutes(mins) {
  if (!Number.isFinite(mins)) return '08:00';
  if (mins === 1440) return '24:00';
  const clamped = Math.max(0, Math.min(1439, Math.round(mins)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function normalizeWarmupConfig(raw = {}) {
  const pool = ['claude', 'gemini', 'both'].includes(raw?.pool) ? raw.pool : 'both';
  const cadence = raw?.cadence === 'daily' ? 'daily' : 'weekdays';
  const startMin = parseClockMinutes(raw?.activeStart, { allow24: false });
  const endMin = parseClockMinutes(raw?.activeEnd, { allow24: true });
  return {
    enabled: Boolean(raw?.enabled),
    pool,
    cadence,
    activeStart: startMin != null ? formatClockMinutes(startMin) : '08:00',
    activeEnd: endMin != null ? formatClockMinutes(endMin) : '22:00',
  };
}

export function isPoolSelected(selectedPool, poolKey) {
  if (poolKey !== 'claude' && poolKey !== 'gemini') return false;
  return selectedPool === 'both' || selectedPool === poolKey;
}

export function isWithinActiveWindow(nowDate, config) {
  const dt = nowDate instanceof Date ? nowDate : new Date(nowDate);
  if (!Number.isFinite(dt.getTime())) return false;
  const startMin = parseClockMinutes(config?.activeStart, { allow24: false }) ?? 480;
  const endMin = parseClockMinutes(config?.activeEnd, { allow24: true }) ?? 1320;
  const curMin = dt.getHours() * 60 + dt.getMinutes();
  const isWeekday = day => day >= 1 && day <= 5;
  const today = dt.getDay();

  if (startMin === endMin) {
    return config?.cadence === 'weekdays' ? isWeekday(today) : true;
  }
  if (startMin < endMin) {
    if (config?.cadence === 'weekdays' && !isWeekday(today)) return false;
    return curMin >= startMin && curMin < endMin;
  }
  // Overnight window (e.g. 22:00-06:00): post-midnight belongs to yesterday's cadence day.
  if (curMin >= startMin) {
    return config?.cadence === 'weekdays' ? isWeekday(today) : true;
  }
  if (curMin < endMin) {
    const yesterday = (today + 6) % 7;
    return config?.cadence === 'weekdays' ? isWeekday(yesterday) : true;
  }
  return false;
}

export function resolvePoolKey(group) {
  const name = `${group?.rawName || ''} ${group?.title || ''}`.toLowerCase();
  if (name.includes('gemini')) return 'gemini';
  if (name.includes('claude') || name.includes('gpt')) return 'claude';
  return null;
}

/**
 * Pick the lightest available real modelId for the target quota pool from LS GetUserStatus configs.
 * Never returns a cross-pool model so agentapi cannot silently warm up the wrong pool.
 */
export function pickLightestModelForPool(clientModelConfigs = [], poolKey) {
  if (!Array.isArray(clientModelConfigs) || !['gemini', 'claude'].includes(poolKey)) return null;
  let best = null;
  let bestScore = -Infinity;

  for (const cfg of clientModelConfigs) {
    const modelId = String(cfg?.modelId || '').trim();
    const label = String(cfg?.label || '').trim();
    if (!modelId || !SAFE_MODEL_ID_RE.test(modelId)) continue;
    const text = `${modelId} ${label}`.toLowerCase();

    if (poolKey === 'gemini') {
      if (!text.includes('gemini') || text.includes('orchestrator')) continue;
      let score = 0;
      if (text.includes('flash')) score += 30;
      if (text.includes('lite')) score += 25;
      if (/\b(hydrogen|helium|carbon)\b/.test(text)) score += 10;
      if (/\blow\b|\(low\)|-low$/.test(text)) score += 20;
      else if (/\bmedium\b|\(medium\)|-medium$/.test(text)) score += 10;
      if (/\b(xhigh|high)\b/.test(text)) score -= 10;
      if (/\b(pro|ultra|neon)\b/.test(text)) score -= 10;
      if (score > bestScore) {
        bestScore = score;
        best = { modelId, label: label || modelId };
      }
    } else {
      if (!/\b(claude|sonnet|opus|haiku|gpt)\b/.test(text)) continue;
      let score = 0;
      if (text.includes('haiku')) score += 40;
      else if (text.includes('sonnet')) score += 30;
      else if (text.includes('gpt')) score += 20;
      else if (text.includes('opus')) score += 5;
      if (/\blow\b|\(low\)|-low$/.test(text)) score += 20;
      else if (/\bmedium\b|\(medium\)|-medium$/.test(text)) score += 10;
      if (/\b(xhigh|high)\b/.test(text)) score -= 10;
      if (score > bestScore) {
        bestScore = score;
        best = { modelId, label: label || modelId };
      }
    }
  }
  return best;
}

/**
 * Pure reset-only relay decision gate for a single quota pool.
 * Never opens an unused pool unsolicited: only arms when a real 5h resetTime is observed,
 * then relays once within [resetTime + 90s, resetTime + 15m] if the pool reset to 100%
 * inside the active window and passes cooldown/daily circuit breakers.
 */
export function evaluatePoolWarmup({
  poolKey,
  bucket5h,
  config,
  poolState = {},
  nowMs = Date.now(),
  envDisabled = false,
}) {
  const resetMs = bucket5h?.resetTime ? new Date(bucket5h.resetTime).getTime() : NaN;
  const hasFutureReset = Number.isFinite(resetMs) && resetMs > nowMs;

  if (hasFutureReset) {
    return {
      shouldTrigger: false,
      reason: 'window-active',
      nextArmedResetMs: resetMs,
      nextCheckMs: resetMs + RESET_BUFFER_MS,
    };
  }

  const armedMs = Number(poolState?.armedResetMs) || 0;
  if (!armedMs) {
    return {
      shouldTrigger: false,
      reason: 'idle-unarmed',
      nextArmedResetMs: 0,
      nextCheckMs: null,
    };
  }

  const triggerAtMs = armedMs + RESET_BUFFER_MS;
  if (nowMs < triggerAtMs) {
    return {
      shouldTrigger: false,
      reason: 'settling',
      nextArmedResetMs: armedMs,
      nextCheckMs: triggerAtMs,
    };
  }

  if (nowMs > armedMs + RELAY_WINDOW_MS) {
    return {
      shouldTrigger: false,
      reason: 'relay-window-expired',
      nextArmedResetMs: 0,
      nextCheckMs: null,
    };
  }

  if (envDisabled) {
    return { shouldTrigger: false, reason: 'env-disabled', nextArmedResetMs: 0, nextCheckMs: null };
  }
  if (!config?.enabled) {
    return { shouldTrigger: false, reason: 'disabled', nextArmedResetMs: 0, nextCheckMs: null };
  }
  if (!isPoolSelected(config.pool, poolKey)) {
    return { shouldTrigger: false, reason: 'pool-not-selected', nextArmedResetMs: 0, nextCheckMs: null };
  }
  if (bucket5h && Number.isFinite(bucket5h.pctLeft) && bucket5h.pctLeft < 100) {
    return { shouldTrigger: false, reason: 'already-used', nextArmedResetMs: 0, nextCheckMs: null };
  }
  if (!isWithinActiveWindow(new Date(nowMs), config)) {
    return { shouldTrigger: false, reason: 'outside-active-window', nextArmedResetMs: 0, nextCheckMs: null };
  }

  const lastTriggeredMs = Number(poolState?.lastTriggeredMs) || 0;
  if (lastTriggeredMs && (nowMs - lastTriggeredMs) < MIN_POOL_GAP_MS) {
    return { shouldTrigger: false, reason: 'cooldown', nextArmedResetMs: 0, nextCheckMs: null };
  }

  const recent = Array.isArray(poolState?.recentTriggers)
    ? poolState.recentTriggers.filter(ts => Number.isFinite(ts) && ts <= nowMs && (nowMs - ts) < DAILY_WINDOW_MS)
    : [];
  if (recent.length >= MAX_TRIGGERS_PER_DAY) {
    return { shouldTrigger: false, reason: 'daily-cap', nextArmedResetMs: 0, nextCheckMs: null };
  }

  return {
    shouldTrigger: true,
    reason: 'reset-relay-ready',
    nextArmedResetMs: 0,
    nextCheckMs: null,
  };
}

function resolveStatePath(dataDir) {
  const baseDir = dataDir
    || process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR
    || join(homedir(), '.gemini', 'antigravity', 'sidecar_data', 'antigravity-hud', 'hud', 'data');
  return join(baseDir, 'auto_warmup.json');
}

function resolveAgentApiPath(env = process.env) {
  const candidates = [
    env?.ANTIGRAVITY_AGENTAPI_PATH,
    join(homedir(), '.gemini', 'antigravity', 'bin', 'agentapi'),
  ].filter(Boolean);
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return candidates[0] || 'agentapi';
}

function defaultPoolState() {
  return {
    armedResetMs: 0,
    conversationId: '',
    lastTriggeredMs: 0,
    lastAttemptMs: 0,
    recentTriggers: [],
    lastModelId: '',
    lastStatus: '',
    lastError: '',
  };
}

function readPersistedState(statePath) {
  const fallback = {
    config: normalizeWarmupConfig({}),
    pools: { claude: defaultPoolState(), gemini: defaultPoolState() },
  };
  try {
    if (!existsSync(statePath)) return fallback;
    const raw = JSON.parse(readFileSync(statePath, 'utf8'));
    const normPool = p => ({
      armedResetMs: Number(p?.armedResetMs) || 0,
      conversationId: typeof p?.conversationId === 'string' ? p.conversationId : '',
      lastTriggeredMs: Number(p?.lastTriggeredMs) || 0,
      lastAttemptMs: Number(p?.lastAttemptMs) || Number(p?.lastTriggeredMs) || 0,
      recentTriggers: Array.isArray(p?.recentTriggers)
        ? p.recentTriggers.map(Number).filter(n => Number.isFinite(n) && n > 0)
        : [],
      lastModelId: typeof p?.lastModelId === 'string' ? p.lastModelId : '',
      lastStatus: typeof p?.lastStatus === 'string' ? p.lastStatus : '',
      lastError: typeof p?.lastError === 'string' ? p.lastError : '',
    });
    return {
      config: normalizeWarmupConfig(raw?.config),
      pools: {
        claude: normPool(raw?.pools?.claude),
        gemini: normPool(raw?.pools?.gemini),
      },
    };
  } catch {
    return fallback;
  }
}

function writeStateAtomic(statePath, nextState) {
  mkdirSync(dirname(statePath), { recursive: true });
  const tmp = `${statePath}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(nextState, null, 2) + '\n', 'utf8');
  renameSync(tmp, statePath);
}

async function fetchClientModelConfigs(env = process.env) {
  const lsAddr = env?.ANTIGRAVITY_LS_ADDRESS;
  const csrf = env?.ANTIGRAVITY_CSRF_TOKEN;
  if (!lsAddr || !csrf) return [];
  try {
    const res = await fetch(`http://${lsAddr}/exa.language_server_pb.LanguageServerService/GetUserStatus`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-codeium-csrf-token': csrf },
      body: '{}',
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data?.userStatus?.cascadeModelConfigData?.clientModelConfigs || [];
  } catch {
    return [];
  }
}

export function shouldFallbackToNewConversation(err) {
  if (!err) return false;
  if (err.code === 'ENOENT' || err.code === 'EACCES') return false;
  if (err.killed || err.code === 'ETIMEDOUT' || err.signal === 'SIGTERM' || err.signal === 'SIGKILL') return false;
  return true;
}

async function runAgentApiRelay({ agentApiPath, modelId, poolKey, conversationId, env }) {
  const title = `Antigravity HUD · ${poolKey === 'gemini' ? 'Gemini' : 'Claude'} Warmup`;
  if (conversationId) {
    try {
      await execFileAsync(
        agentApiPath,
        ['send-message', '--as-user', `--model=${modelId}`, conversationId, WARMUP_PROMPT],
        { env, timeout: 30_000, maxBuffer: 512 * 1024 },
      );
      return { ok: true, conversationId, reused: true };
    } catch (err) {
      if (!shouldFallbackToNewConversation(err)) throw err;
      // Conversation may have been deleted or archived; fall back to creating a fresh warmup conversation
    }
  }
  const { stdout } = await execFileAsync(
    agentApiPath,
    ['new-conversation', `--model=${modelId}`, `--title=${title}`, WARMUP_PROMPT],
    { env, timeout: 30_000, maxBuffer: 512 * 1024 },
  );
  const match = String(stdout || '').match(UUID_RE);
  return { ok: true, conversationId: match ? match[0] : '', reused: false };
}

/**
 * Manage reset-only automatic 5h quota relay for selected model pools.
 */
export function createAutoWarmupController({
  env = process.env,
  dataDir,
  fetchQuota,
  loadModelConfigs = () => fetchClientModelConfigs(env),
  executeRelay = runAgentApiRelay,
  now = () => Date.now(),
  onLog = () => {},
  wakeRetryMs = WAKE_RETRY_MS,
  postTriggerRefreshMs = POST_TRIGGER_REFRESH_MS,
} = {}) {
  const statePath = resolveStatePath(dataDir);
  const envDisabled = isAutoWarmupDisabledByEnv(env);
  let state = readPersistedState(statePath);
  let ackId = '';
  const ackIds = [];
  let stopped = false;
  let wakeTimer = null;
  const refreshTimers = new Set();
  const inflightPools = new Set();
  const inflightPromises = new Map();
  const lastReasons = { claude: 'idle-unarmed', gemini: 'idle-unarmed' };
  const minTimerMs = Math.min(1000, Math.max(10, Number(wakeRetryMs) || WAKE_RETRY_MS));

  const persist = () => {
    try {
      writeStateAtomic(statePath, state);
    } catch (err) {
      onLog(`auto-warmup persist failed: ${err?.message || err}`);
    }
  };

  const clearWakeTimer = () => {
    if (wakeTimer) {
      clearTimeout(wakeTimer);
      wakeTimer = null;
    }
  };

  const scheduleNextWake = nextMsList => {
    clearWakeTimer();
    if (stopped || envDisabled || !state.config.enabled) return;
    const ts = now();
    const valid = nextMsList.filter(t => Number.isFinite(t) && t > ts);
    if (!valid.length) return;
    const earliest = Math.min(...valid);
    const delay = Math.max(minTimerMs, Math.min(MAX_TIMER_MS, earliest - ts));
    wakeTimer = setTimeout(async () => {
      wakeTimer = null;
      if (stopped) return;
      let refreshed = false;
      try {
        const quota = await fetchQuota?.({ force: true });
        if (quota && Array.isArray(quota.groups)) {
          await onQuotaSnapshot(quota);
          refreshed = true;
        }
      } catch (err) {
        onLog(`auto-warmup wake refresh failed: ${err?.message || err}`);
      }
      if (!refreshed && !stopped && !envDisabled && state.config.enabled && !wakeTimer) {
        const retryNow = now();
        const stillArmed = ['claude', 'gemini'].some(k => {
          if (!isPoolSelected(state.config.pool, k)) return false;
          const armed = state.pools[k].armedResetMs;
          return armed > 0 && retryNow <= armed + RELAY_WINDOW_MS;
        });
        if (stillArmed) {
          scheduleNextWake([retryNow + Math.max(10, Number(wakeRetryMs) || WAKE_RETRY_MS)]);
        }
      }
    }, delay);
    wakeTimer.unref?.();
  };

  const startTriggerPool = poolKey => {
    if (inflightPools.has(poolKey) || stopped) return;
    inflightPools.add(poolKey);
    const runPromise = (async () => {
      const ts = now();
      try {
        const configs = await loadModelConfigs();
        const picked = pickLightestModelForPool(configs, poolKey);
        if (!picked) {
          const ps = state.pools[poolKey];
          ps.lastAttemptMs = ts;
          ps.lastStatus = 'no-model';
          ps.lastError = `no available ${poolKey} modelId`;
          persist();
          onLog(`auto-warmup skipped pool=${poolKey} reason=no-model`);
          return;
        }

        const agentApiPath = resolveAgentApiPath(env);
        const res = await executeRelay({
          agentApiPath,
          modelId: picked.modelId,
          poolKey,
          conversationId: state.pools[poolKey].conversationId,
          env,
        });
        const ps = state.pools[poolKey];
        ps.lastAttemptMs = ts;
        ps.lastTriggeredMs = ts;
        ps.recentTriggers = [...(ps.recentTriggers || []), ts]
          .filter(t => Number.isFinite(t) && (ts - t) < DAILY_WINDOW_MS);
        if (res?.conversationId) ps.conversationId = res.conversationId;
        ps.lastModelId = picked.modelId;
        ps.lastStatus = 'ok';
        ps.lastError = '';
        persist();
        onLog(`auto-warmup triggered pool=${poolKey} model=${picked.modelId} reused=${Boolean(res?.reused)}`);

        if (!stopped && fetchQuota) {
          const refreshTimer = setTimeout(async () => {
            refreshTimers.delete(refreshTimer);
            if (stopped) return;
            try {
              const nextQuota = await fetchQuota({ force: true });
              if (nextQuota) await onQuotaSnapshot(nextQuota);
            } catch {}
          }, postTriggerRefreshMs);
          refreshTimer.unref?.();
          refreshTimers.add(refreshTimer);
        }
      } catch (err) {
        const ps = state.pools[poolKey];
        ps.lastAttemptMs = ts;
        ps.lastStatus = 'error';
        ps.lastError = String(err?.message || 'relay failed').slice(0, 140);
        persist();
        onLog(`auto-warmup error pool=${poolKey} detail=${ps.lastError}`);
      } finally {
        inflightPools.delete(poolKey);
        inflightPromises.delete(poolKey);
      }
    })();
    inflightPromises.set(poolKey, runPromise);
  };

  async function onQuotaSnapshot(quota) {
    if (stopped || !Array.isArray(quota?.groups)) return;
    const ts = now();
    const wakeTargets = [];
    const toTrigger = [];
    let dirty = false;

    for (const g of quota.groups) {
      const poolKey = resolvePoolKey(g);
      if (!poolKey) continue;
      const b5 = (g.buckets || []).find(b => b.window === '5h');
      const ps = state.pools[poolKey];
      const decision = evaluatePoolWarmup({
        poolKey,
        bucket5h: b5,
        config: state.config,
        poolState: ps,
        nowMs: ts,
        envDisabled,
      });

      lastReasons[poolKey] = decision.reason;
      if (ps.armedResetMs !== decision.nextArmedResetMs) {
        ps.armedResetMs = decision.nextArmedResetMs;
        dirty = true;
      }
      if (decision.nextCheckMs && state.config.enabled && !envDisabled && isPoolSelected(state.config.pool, poolKey)) {
        wakeTargets.push(decision.nextCheckMs);
      }
      if (decision.shouldTrigger) {
        toTrigger.push(poolKey);
      }
    }

    if (dirty) persist();
    scheduleNextWake(wakeTargets);

    // Launch relays in background so HUD polling is never blocked and inFlight state is visible.
    for (const poolKey of toTrigger) {
      startTriggerPool(poolKey);
    }
  }

  function applyConfigPatch(patch, patchId = '') {
    const normId = patchId != null ? String(patchId).trim() : '';
    if (normId) {
      ackId = normId;
      const existingIdx = ackIds.indexOf(normId);
      if (existingIdx >= 0) ackIds.splice(existingIdx, 1);
      ackIds.push(normId);
      while (ackIds.length > MAX_ACK_IDS) ackIds.shift();
    }
    const nextConfig = normalizeWarmupConfig({ ...state.config, ...(patch || {}) });
    const changed = JSON.stringify(nextConfig) !== JSON.stringify(state.config);
    state.config = nextConfig;
    if (changed) {
      persist();
      onLog(`auto-warmup config updated enabled=${nextConfig.enabled} pool=${nextConfig.pool} cadence=${nextConfig.cadence} window=${nextConfig.activeStart}-${nextConfig.activeEnd}`);
    }
    if (!nextConfig.enabled || envDisabled) {
      clearWakeTimer();
    } else {
      const wakeTargets = ['claude', 'gemini']
        .filter(k => isPoolSelected(nextConfig.pool, k) && state.pools[k].armedResetMs > 0)
        .map(k => state.pools[k].armedResetMs + RESET_BUFFER_MS);
      scheduleNextWake(wakeTargets);
    }
    return getPublicState();
  }

  function getPublicState() {
    const summarizePool = key => {
      const ps = state.pools[key];
      return {
        armedResetMs: ps.armedResetMs || 0,
        triggerAtMs: ps.armedResetMs ? ps.armedResetMs + RESET_BUFFER_MS : 0,
        lastTriggeredMs: ps.lastTriggeredMs || 0,
        lastAttemptMs: ps.lastAttemptMs || ps.lastTriggeredMs || 0,
        lastModelId: ps.lastModelId || '',
        lastStatus: ps.lastStatus || '',
        lastError: ps.lastError || '',
        reason: lastReasons[key] || 'idle-unarmed',
        inFlight: inflightPools.has(key),
      };
    };
    return {
      ackId,
      ackIds: [...ackIds],
      envDisabled,
      config: { ...state.config },
      pools: {
        claude: summarizePool('claude'),
        gemini: summarizePool('gemini'),
      },
    };
  }

  async function waitForIdle() {
    while (inflightPromises.size > 0) {
      await Promise.all([...inflightPromises.values()]);
    }
  }

  function stop() {
    stopped = true;
    clearWakeTimer();
    for (const t of refreshTimers) clearTimeout(t);
    refreshTimers.clear();
  }

  return {
    onQuotaSnapshot,
    applyConfigPatch,
    getPublicState,
    waitForIdle,
    stop,
  };
}
