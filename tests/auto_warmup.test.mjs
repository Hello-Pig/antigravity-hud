import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MIN_POOL_GAP_MS,
  RELAY_WINDOW_MS,
  RESET_BUFFER_MS,
  createAutoWarmupController,
  evaluatePoolWarmup,
  isAutoWarmupDisabledByEnv,
  isWithinActiveWindow,
  normalizeWarmupConfig,
  pickLightestModelForPool,
  shouldFallbackToNewConversation,
} from '../sidecars/hud/auto_warmup.mjs';

test('normalizeWarmupConfig validates pools, cadence, and clock boundaries including 24:00', () => {
  assert.deepEqual(normalizeWarmupConfig({}), {
    enabled: false,
    pool: 'both',
    cadence: 'weekdays',
    activeStart: '08:00',
    activeEnd: '22:00',
  });
  assert.deepEqual(normalizeWarmupConfig({
    enabled: true,
    pool: 'gemini',
    cadence: 'daily',
    activeStart: '00:00',
    activeEnd: '24:00',
  }), {
    enabled: true,
    pool: 'gemini',
    cadence: 'daily',
    activeStart: '00:00',
    activeEnd: '24:00',
  });
  assert.deepEqual(normalizeWarmupConfig({
    pool: 'invalid',
    activeStart: '24:00',
    activeEnd: '99:99',
  }), {
    enabled: false,
    pool: 'both',
    cadence: 'weekdays',
    activeStart: '08:00',
    activeEnd: '22:00',
  });
});

test('isAutoWarmupDisabledByEnv honors explicit opt-out values only', () => {
  for (const val of ['0', 'false', 'OFF', 'no', ' False ']) {
    assert.equal(isAutoWarmupDisabledByEnv({ ANTIGRAVITY_HUD_AUTO_WARMUP: val }), true);
  }
  for (const val of [undefined, '', '1', 'true', 'yes']) {
    assert.equal(isAutoWarmupDisabledByEnv({ ANTIGRAVITY_HUD_AUTO_WARMUP: val }), false);
  }
});

test('isWithinActiveWindow respects weekdays vs daily and time boundaries', () => {
  // 2026-12-21 is Monday; 2026-12-20 is Sunday
  const monMorning = new Date(2026, 11, 21, 8, 0, 0);
  const monLate = new Date(2026, 11, 21, 22, 0, 0);
  const sunNoon = new Date(2026, 11, 20, 12, 0, 0);

  const wdCfg = normalizeWarmupConfig({ cadence: 'weekdays', activeStart: '08:00', activeEnd: '22:00' });
  assert.equal(isWithinActiveWindow(monMorning, wdCfg), true);
  assert.equal(isWithinActiveWindow(monLate, wdCfg), false);
  assert.equal(isWithinActiveWindow(sunNoon, wdCfg), false);

  const dailyAllDay = normalizeWarmupConfig({ cadence: 'daily', activeStart: '00:00', activeEnd: '24:00' });
  assert.equal(isWithinActiveWindow(sunNoon, dailyAllDay), true);
  assert.equal(isWithinActiveWindow(new Date(2026, 11, 20, 23, 59, 0), dailyAllDay), true);

  // Overnight weekdays window (22:00-06:00): Sat 02:00 belongs to Fri night (allowed), Mon 02:00 belongs to Sun night (blocked)
  const overnightWd = normalizeWarmupConfig({ cadence: 'weekdays', activeStart: '22:00', activeEnd: '06:00' });
  assert.equal(isWithinActiveWindow(new Date(2026, 11, 18, 23, 0, 0), overnightWd), true);  // Fri 23:00
  assert.equal(isWithinActiveWindow(new Date(2026, 11, 19, 2, 0, 0), overnightWd), true);   // Sat 02:00 (Fri night)
  assert.equal(isWithinActiveWindow(new Date(2026, 11, 19, 23, 0, 0), overnightWd), false); // Sat 23:00
  assert.equal(isWithinActiveWindow(new Date(2026, 11, 21, 2, 0, 0), overnightWd), false);  // Mon 02:00 (Sun night)
});

test('pickLightestModelForPool chooses lightest same-pool modelId and never crosses pools', () => {
  const liveConfigs = [
    { label: 'Gemini Neon (Low)', modelId: 'gemini-4-neon-low' },
    { label: 'Gemini Neon (High)', modelId: 'gemini-4-neon-high' },
    { label: 'Gemini Carbon (Low)', modelId: 'gemini-4-carbon-low' },
    { label: 'Orchestrator (Neon)', modelId: 'orchestrator-neon' },
    { label: 'Claude Opus 5.5 (Low)', modelId: 'claude-opus-5-5-low' },
    { label: 'Claude Sonnet 5.5 (High)', modelId: 'claude-sonnet-5-5-high' },
    { label: 'Claude Sonnet 5.5 (Low)', modelId: 'claude-sonnet-5-5-low' },
  ];
  assert.equal(pickLightestModelForPool(liveConfigs, 'gemini')?.modelId, 'gemini-4-carbon-low');
  assert.equal(pickLightestModelForPool(liveConfigs, 'claude')?.modelId, 'claude-sonnet-5-5-low');

  // If Claude models are unavailable, never fall back to Gemini
  const geminiOnly = [{ label: 'Gemini Flash (Low)', modelId: 'gemini-3.8-flash-low' }];
  assert.equal(pickLightestModelForPool(geminiOnly, 'claude'), null);
  assert.equal(pickLightestModelForPool(geminiOnly, 'gemini')?.modelId, 'gemini-3.8-flash-low');
});

test('shouldFallbackToNewConversation blocks retries on missing binary or timeout', () => {
  assert.equal(shouldFallbackToNewConversation({ code: 'ENOENT' }), false);
  assert.equal(shouldFallbackToNewConversation({ code: 'EACCES' }), false);
  assert.equal(shouldFallbackToNewConversation({ code: 'ETIMEDOUT' }), false);
  assert.equal(shouldFallbackToNewConversation({ killed: true, signal: 'SIGTERM' }), false);
  assert.equal(shouldFallbackToNewConversation({ code: 1, message: 'conversation not found' }), true);
});

test('evaluatePoolWarmup enforces reset-only relay, settling buffer, expiry, active window, and circuit breakers', () => {
  const mon14 = new Date(2026, 11, 21, 14, 0, 0).getTime();
  const cfg = normalizeWarmupConfig({ enabled: true, pool: 'both', cadence: 'weekdays', activeStart: '08:00', activeEnd: '22:00' });

  // 1. Unused pool at 100% with no resetTime and not armed -> never triggers unsolicited
  const idle = evaluatePoolWarmup({
    poolKey: 'claude',
    bucket5h: { window: '5h', pctLeft: 100, resetTime: null },
    config: cfg,
    poolState: { armedResetMs: 0 },
    nowMs: mon14,
  });
  assert.equal(idle.shouldTrigger, false);
  assert.equal(idle.reason, 'idle-unarmed');

  // 2. Active 5h window with future resetTime -> arms and schedules resetTime + 90s
  const resetIso = new Date(mon14 + 3600_000).toISOString();
  const armed = evaluatePoolWarmup({
    poolKey: 'gemini',
    bucket5h: { window: '5h', pctLeft: 75, resetTime: resetIso },
    config: cfg,
    poolState: {},
    nowMs: mon14,
  });
  assert.equal(armed.shouldTrigger, false);
  assert.equal(armed.reason, 'window-active');
  assert.equal(armed.nextArmedResetMs, mon14 + 3600_000);
  assert.equal(armed.nextCheckMs, mon14 + 3600_000 + RESET_BUFFER_MS);

  // 3. Within 90s settling buffer after reset -> wait, keep armed
  const resetMs = mon14;
  const settling = evaluatePoolWarmup({
    poolKey: 'gemini',
    bucket5h: { window: '5h', pctLeft: 100, resetTime: null },
    config: cfg,
    poolState: { armedResetMs: resetMs },
    nowMs: resetMs + 30_000,
  });
  assert.equal(settling.shouldTrigger, false);
  assert.equal(settling.reason, 'settling');
  assert.equal(settling.nextArmedResetMs, resetMs);

  // 4. Inside golden relay window [reset+90s, reset+15m] and 100% unused -> trigger & disarm
  const ready = evaluatePoolWarmup({
    poolKey: 'gemini',
    bucket5h: { window: '5h', pctLeft: 100, resetTime: null },
    config: cfg,
    poolState: { armedResetMs: resetMs },
    nowMs: resetMs + RESET_BUFFER_MS + 5_000,
  });
  assert.equal(ready.shouldTrigger, true);
  assert.equal(ready.reason, 'reset-relay-ready');
  assert.equal(ready.nextArmedResetMs, 0);

  // 5. User already sent a message after reset (pctLeft < 100) -> skip & disarm
  const used = evaluatePoolWarmup({
    poolKey: 'gemini',
    bucket5h: { window: '5h', pctLeft: 95, resetTime: null },
    config: cfg,
    poolState: { armedResetMs: resetMs },
    nowMs: resetMs + RESET_BUFFER_MS + 5_000,
  });
  assert.equal(used.shouldTrigger, false);
  assert.equal(used.reason, 'already-used');
  assert.equal(used.nextArmedResetMs, 0);

  // 6. Expired past 15m (e.g. laptop woke from sleep) -> disarm, never late-fire
  const expired = evaluatePoolWarmup({
    poolKey: 'gemini',
    bucket5h: { window: '5h', pctLeft: 100, resetTime: null },
    config: cfg,
    poolState: { armedResetMs: resetMs },
    nowMs: resetMs + RELAY_WINDOW_MS + 1000,
  });
  assert.equal(expired.shouldTrigger, false);
  assert.equal(expired.reason, 'relay-window-expired');
  assert.equal(expired.nextArmedResetMs, 0);

  // 7. Reset occurred outside active window (23:30) -> skip & disarm
  const monNight = new Date(2026, 11, 21, 23, 30, 0).getTime();
  const night = evaluatePoolWarmup({
    poolKey: 'gemini',
    bucket5h: { window: '5h', pctLeft: 100, resetTime: null },
    config: cfg,
    poolState: { armedResetMs: monNight - RESET_BUFFER_MS - 1000 },
    nowMs: monNight,
  });
  assert.equal(night.shouldTrigger, false);
  assert.equal(night.reason, 'outside-active-window');
  assert.equal(night.nextArmedResetMs, 0);

  // 8. Cooldown (<4h45m) and daily cap (4/24h) block duplicate fires
  const cool = evaluatePoolWarmup({
    poolKey: 'gemini',
    bucket5h: { window: '5h', pctLeft: 100, resetTime: null },
    config: cfg,
    poolState: { armedResetMs: resetMs, lastTriggeredMs: resetMs - MIN_POOL_GAP_MS + 180_000 },
    nowMs: resetMs + RESET_BUFFER_MS + 5_000,
  });
  assert.equal(cool.shouldTrigger, false);
  assert.equal(cool.reason, 'cooldown');

  const capped = evaluatePoolWarmup({
    poolKey: 'gemini',
    bucket5h: { window: '5h', pctLeft: 100, resetTime: null },
    config: cfg,
    poolState: {
      armedResetMs: resetMs,
      lastTriggeredMs: resetMs - MIN_POOL_GAP_MS - 60_000,
      recentTriggers: [mon14 - 20 * 3600_000, mon14 - 15 * 3600_000, mon14 - 10 * 3600_000, mon14 - 5 * 3600_000],
    },
    nowMs: resetMs + RESET_BUFFER_MS + 5_000,
  });
  assert.equal(capped.shouldTrigger, false);
  assert.equal(capped.reason, 'daily-cap');
});

test('createAutoWarmupController persists config, triggers non-blocking relay with inFlight, and reuses conversationId', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-hud-warmup-'));
  let fakeNow = new Date(2026, 11, 21, 10, 0, 0).getTime();
  const relayCalls = [];
  let releaseFirstRelay = null;
  try {
    const ctrl = createAutoWarmupController({
      dataDir: dir,
      env: {},
      now: () => fakeNow,
      loadModelConfigs: async () => [
        { label: 'Gemini Carbon (Low)', modelId: 'gemini-4-carbon-low' },
        { label: 'Claude Sonnet 5.5 (Low)', modelId: 'claude-sonnet-5-5-low' },
      ],
      executeRelay: async args => {
        relayCalls.push(args);
        if (relayCalls.length === 1) {
          await new Promise(resolve => { releaseFirstRelay = resolve; });
        }
        return { ok: true, conversationId: args.conversationId || '11111111-2222-3333-4444-555555555555', reused: Boolean(args.conversationId) };
      },
    });

    // Enable for both pools via config patch with unique patchId
    const pub1 = ctrl.applyConfigPatch({ enabled: true, pool: 'both', cadence: 'weekdays', activeStart: '08:00', activeEnd: '22:00' }, 'winA-1');
    assert.equal(pub1.ackId, 'winA-1');
    assert.deepEqual(pub1.ackIds, ['winA-1']);
    assert.equal(pub1.config.enabled, true);

    // Second window patchId is also retained in ackIds
    const pub2 = ctrl.applyConfigPatch({ pool: 'both' }, 'winB-1');
    assert.equal(pub2.ackId, 'winB-1');
    assert.deepEqual(pub2.ackIds, ['winA-1', 'winB-1']);

    // Observe active Gemini 5h window resetting at 13:00, Claude unused at 100%
    const resetAt = new Date(2026, 11, 21, 13, 0, 0).getTime();
    await ctrl.onQuotaSnapshot({
      groups: [
        { title: 'Gemini', rawName: 'gemini models', buckets: [{ window: '5h', pctLeft: 70, resetTime: new Date(resetAt).toISOString() }] },
        { title: 'Claude & GPT', rawName: 'claude and gpt models', buckets: [{ window: '5h', pctLeft: 100, resetTime: null }] },
      ],
    });
    assert.equal(relayCalls.length, 0);
    assert.equal(ctrl.getPublicState().pools.gemini.armedResetMs, resetAt);
    assert.equal(ctrl.getPublicState().pools.claude.armedResetMs, 0);

    // Fast-forward to 13:02: onQuotaSnapshot returns immediately with inFlight=true (non-blocking)
    fakeNow = resetAt + RESET_BUFFER_MS + 10_000;
    await ctrl.onQuotaSnapshot({
      groups: [
        { title: 'Gemini', rawName: 'gemini models', buckets: [{ window: '5h', pctLeft: 100, resetTime: null }] },
        { title: 'Claude & GPT', rawName: 'claude and gpt models', buckets: [{ window: '5h', pctLeft: 100, resetTime: null }] },
      ],
    });
    assert.equal(ctrl.getPublicState().pools.gemini.inFlight, true);
    assert.equal(ctrl.getPublicState().pools.gemini.armedResetMs, 0);

    // Allow background relay to finish and await idle
    await new Promise(r => setTimeout(r, 10));
    releaseFirstRelay?.();
    await ctrl.waitForIdle();

    assert.equal(relayCalls.length, 1);
    assert.equal(relayCalls[0].poolKey, 'gemini');
    assert.equal(relayCalls[0].modelId, 'gemini-4-carbon-low');
    assert.equal(relayCalls[0].conversationId, '');
    assert.equal(ctrl.getPublicState().pools.gemini.inFlight, false);
    assert.equal(ctrl.getPublicState().pools.gemini.lastStatus, 'ok');
    assert.equal(ctrl.getPublicState().pools.gemini.lastAttemptMs, fakeNow);

    // Next cycle 5h later: re-arms and reuses the saved conversationId
    const nextResetAt = fakeNow + 5 * 3600_000;
    await ctrl.onQuotaSnapshot({
      groups: [
        { title: 'Gemini', rawName: 'gemini models', buckets: [{ window: '5h', pctLeft: 99, resetTime: new Date(nextResetAt).toISOString() }] },
      ],
    });
    fakeNow = nextResetAt + RESET_BUFFER_MS + 10_000;
    await ctrl.onQuotaSnapshot({
      groups: [
        { title: 'Gemini', rawName: 'gemini models', buckets: [{ window: '5h', pctLeft: 100, resetTime: null }] },
      ],
    });
    await ctrl.waitForIdle();
    assert.equal(relayCalls.length, 2);
    assert.equal(relayCalls[1].conversationId, '11111111-2222-3333-4444-555555555555');

    ctrl.stop();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('wakeTimer retries after transient fetchQuota error and records lastAttemptMs on failure', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-hud-warmup-retry-'));
  const baseMs = new Date(2026, 11, 21, 13, 0, 0).getTime();
  let fakeNow = baseMs;
  let fetchCalls = 0;
  let relayAttempts = 0;
  try {
    const ctrl = createAutoWarmupController({
      dataDir: dir,
      env: {},
      now: () => fakeNow,
      wakeRetryMs: 25,
      postTriggerRefreshMs: 50,
      fetchQuota: async () => {
        fetchCalls += 1;
        if (fetchCalls === 1) throw new Error('transient network error');
        return {
          groups: [
            { title: 'Gemini', rawName: 'gemini models', buckets: [{ window: '5h', pctLeft: 100, resetTime: null }] },
          ],
        };
      },
      loadModelConfigs: async () => [{ label: 'Gemini Carbon (Low)', modelId: 'gemini-4-carbon-low' }],
      executeRelay: async () => {
        relayAttempts += 1;
        throw new Error('simulated failure');
      },
    });

    ctrl.applyConfigPatch({ enabled: true, pool: 'gemini', cadence: 'weekdays', activeStart: '08:00', activeEnd: '22:00' }, 'p1');
    const resetAt = baseMs + 20;
    await ctrl.onQuotaSnapshot({
      groups: [
        { title: 'Gemini', rawName: 'gemini models', buckets: [{ window: '5h', pctLeft: 80, resetTime: new Date(resetAt).toISOString() }] },
      ],
    });
    // Move clock to 15ms before triggerAtMs so wake fires in ~25ms; first fetch throws, retry succeeds after advancing past buffer
    fakeNow = resetAt + RESET_BUFFER_MS - 15;
    ctrl.applyConfigPatch({ enabled: true }, 'p2');
    await new Promise(r => setTimeout(r, 15));
    fakeNow = resetAt + RESET_BUFFER_MS + 1000;
    await new Promise(r => setTimeout(r, 120));
    await ctrl.waitForIdle();

    assert.ok(fetchCalls >= 2, `expected wake retry after failure, got ${fetchCalls} fetch calls`);
    assert.equal(relayAttempts, 1);
    const pub = ctrl.getPublicState().pools.gemini;
    assert.equal(pub.lastStatus, 'error');
    assert.equal(pub.lastTriggeredMs, 0);
    assert.equal(pub.lastAttemptMs, fakeNow);
    ctrl.stop();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
