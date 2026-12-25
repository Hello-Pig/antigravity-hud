const QUOTA_TTL_MS = 300_000;
const FORCE_MIN_GAP_MS = 10_000;
export const QUOTA_VIEW_MIN_AGE_MS = 180_000;

export function hasElapsedResetSinceFetch(quota, nowMs = Date.now()) {
  const groups = quota?.groups;
  if (!Array.isArray(groups) || !groups.length) return false;
  const fetchedAt = Number(quota?.fetchedAtMs) || 0;
  for (const g of groups) {
    for (const b of g?.buckets || []) {
      if (!b?.resetTime) continue;
      const resetMs = new Date(b.resetTime).getTime();
      if (Number.isFinite(resetMs) && resetMs <= nowMs && (!fetchedAt || fetchedAt < resetMs)) {
        return true;
      }
    }
  }
  return false;
}

function formatGroupTitle(raw) {
  const s = String(raw || '').trim();
  if (s === 'Gemini Models') return 'Gemini';
  if (s.toLowerCase().startsWith('claude')) return 'Claude & GPT';
  return s || 'Model';
}

function formatShortTitle(title) {
  const s = String(title || '').trim();
  if (s === 'Gemini') return 'Gemini';
  if (s.toLowerCase().includes('claude')) return 'Claude';
  return s || 'Model';
}

export function normalizeQuotaGroups(groups = []) {
  if (!Array.isArray(groups)) return [];
  const order = { '5h': 0, weekly: 1 };
  return groups.map(g => {
    const rawName = String(g.displayName || '').trim().toLowerCase();
    const title = formatGroupTitle(g.displayName);
    const shortTitle = formatShortTitle(title);
    const descMatch = String(g.description || '').match(/models within this group:\s*([^\n.]+)/i);
    const modelsInGroup = descMatch ? descMatch[1].toLowerCase() : '';
    const buckets = [...(g.buckets || [])]
      .map(b => {
        if (Number.isFinite(b?.remainingFraction)) {
          return { ...b, _fraction: b.remainingFraction };
        }
        // Proto3 omits default 0 values on wire; if window + resetTime exist, quota is 0%.
        if (b?.remainingFraction === undefined && b?.window && b?.resetTime) {
          return { ...b, _fraction: 0 };
        }
        return null;
      })
      .filter(Boolean)
      .sort((a, b) => (order[a.window] ?? 2) - (order[b.window] ?? 2))
      .map(b => {
        const pctLeft = Math.max(0, Math.min(100, Math.round(b._fraction * 100)));
        return {
          window: b.window === '5h' ? '5h' : b.window === 'weekly' ? 'weekly' : String(b.window || ''),
          pctLeft,
          exhausted: pctLeft === 0,
          resetTime: b.resetTime || null,
        };
      });
    return { title, shortTitle, rawName, modelsInGroup, buckets };
  });
}

/**
 * Create a cached client for Antigravity's local language server quota endpoint.
 * Uses a low-frequency idle fallback TTL (5 min) plus event-driven `force: true`
 * refreshes throttled with a trailing cooldown (10s) so bursts never spam the LS
 * while still converging to the latest quota right after a turn finishes.
 */
export function createQuotaClient(
  env = process.env,
  { ttlMs = QUOTA_TTL_MS, forceMinGapMs = FORCE_MIN_GAP_MS, now = () => Date.now(), onStatusChange = null } = {},
) {
  let cached = { groups: [], fetchedAtMs: 0 };
  let lastFetchMs = -Infinity;
  let lastAttemptMs = -Infinity;
  let inflight = null;
  let inflightForce = false;
  let pendingForce = false;
  let lastStatus = '';

  function reportStatus(nextStatus, detail = '') {
    if (nextStatus === lastStatus) return;
    const prevStatus = lastStatus;
    lastStatus = nextStatus;
    try {
      onStatusChange?.({ status: nextStatus, prevStatus, detail });
    } catch {}
  }

  async function loadQuota() {
    const lsAddr = env.ANTIGRAVITY_LS_ADDRESS;
    const csrf = env.ANTIGRAVITY_CSRF_TOKEN;
    if (!lsAddr || !csrf) {
      reportStatus('missing-env', 'ANTIGRAVITY_LS_ADDRESS or ANTIGRAVITY_CSRF_TOKEN missing');
      return cached;
    }

    try {
      const res = await fetch(`http://${lsAddr}/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-codeium-csrf-token': csrf },
        body: '{}',
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) {
        reportStatus(`http-${res.status}`, `HTTP ${res.status}`);
        return cached;
      }
      const data = await res.json();
      const rawGroups = data?.response?.groups ?? data?.groups;
      if (Array.isArray(rawGroups)) {
        const fetchedAtMs = now();
        cached = { groups: normalizeQuotaGroups(rawGroups), fetchedAtMs };
        lastFetchMs = fetchedAtMs;
        reportStatus('ok', `${cached.groups.length} group(s)`);
      } else {
        reportStatus('invalid-payload', 'missing groups array');
      }
      return cached;
    } catch (err) {
      reportStatus('network-error', err?.message || 'fetch failed');
      return cached;
    }
  }

  async function runLoad(isForce) {
    inflightForce = Boolean(isForce);
    pendingForce = false;
    lastAttemptMs = now();
    inflight = loadQuota();
    try {
      return await inflight;
    } finally {
      inflight = null;
      inflightForce = false;
    }
  }

  return async function fetchQuota({ force = false, maxAgeMs = null } = {}) {
    const ts = now();
    if (inflight) {
      if (!force || inflightForce) return inflight;
      await inflight;
      if (inflight) return inflight;
      return runLoad(true);
    }
    if (force) {
      if (ts - lastAttemptMs < forceMinGapMs) {
        pendingForce = true;
        return cached;
      }
      return runLoad(true);
    }
    if (pendingForce && ts - lastAttemptMs >= forceMinGapMs) {
      return runLoad(true);
    }
    const effectiveTtl = Number.isFinite(maxAgeMs) && maxAgeMs > 0
      ? Math.min(ttlMs, maxAgeMs)
      : ttlMs;
    const resetElapsed = hasElapsedResetSinceFetch(cached, ts);
    if (!resetElapsed && cached.groups.length > 0 && ts - lastFetchMs < effectiveTtl) {
      return cached;
    }
    if (ts - lastAttemptMs < forceMinGapMs) {
      return cached;
    }
    return runLoad(false);
  };
}
