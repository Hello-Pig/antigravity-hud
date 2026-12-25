import test from 'node:test';
import assert from 'node:assert/strict';
import { QUOTA_VIEW_MIN_AGE_MS, createQuotaClient, hasElapsedResetSinceFetch, normalizeQuotaGroups } from '../sidecars/hud/quota_client.mjs';

const group = (displayName, buckets) => ({ displayName, description: '', buckets });

test('proto3-omitted remainingFraction with window+resetTime is treated as 0%', () => {
  const [g] = normalizeQuotaGroups([
    group('Gemini Models', [{ window: '5h', resetTime: '2026-11-27T18:00:00Z' }]),
  ]);
  assert.equal(g.buckets[0].pctLeft, 0);
  assert.equal(g.buckets[0].exhausted, true);
});

test('buckets without fraction and without resetTime are dropped', () => {
  const [g] = normalizeQuotaGroups([group('Gemini Models', [{ window: '5h' }])]);
  assert.equal(g.buckets.length, 0);
});

test('fractions are rounded and clamped to 0..100', () => {
  const [g] = normalizeQuotaGroups([
    group('Gemini Models', [
      { window: '5h', remainingFraction: 1.7 },
      { window: 'weekly', remainingFraction: -0.2 },
    ]),
  ]);
  assert.equal(g.buckets.find(b => b.window === '5h').pctLeft, 100);
  assert.equal(g.buckets.find(b => b.window === 'weekly').pctLeft, 0);
});

test('5h sorts before weekly and titles are shortened', () => {
  const groups = normalizeQuotaGroups([
    group('Claude and GPT Models', [
      { window: 'weekly', remainingFraction: 0.4 },
      { window: '5h', remainingFraction: 0.8 },
    ]),
    group('Gemini Models', [{ window: '5h', remainingFraction: 0.5 }]),
  ]);
  assert.deepEqual(groups[0].buckets.map(b => b.window), ['5h', 'weekly']);
  assert.equal(groups[0].title, 'Claude & GPT');
  assert.equal(groups[0].shortTitle, 'Claude');
  assert.equal(groups[1].title, 'Gemini');
});

test('non-array input yields empty list', () => {
  assert.deepEqual(normalizeQuotaGroups(null), []);
  assert.deepEqual(normalizeQuotaGroups(undefined), []);
});

test('force=true during an in-flight normal fetch triggers a fresh request', async () => {
  const origFetch = globalThis.fetch;
  let calls = 0;
  let releaseFirst;
  const gate = new Promise(r => { releaseFirst = r; });
  globalThis.fetch = async () => {
    const n = ++calls;
    if (n === 1) await gate;
    return {
      ok: true,
      json: async () => ({ groups: [group('Gemini Models', [{ window: '5h', remainingFraction: n === 1 ? 0.5 : 0.25 }])] }),
    };
  };
  try {
    const fetchQuota = createQuotaClient({ ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:1', ANTIGRAVITY_CSRF_TOKEN: 't' });
    const p1 = fetchQuota();
    const p2 = fetchQuota({ force: true });
    releaseFirst();
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(calls, 2);
    assert.equal(r1.groups[0].buckets[0].pctLeft, 50);
    assert.equal(r2.groups[0].buckets[0].pctLeft, 25);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('idle polls honor 5-minute TTL and rapid force calls coalesce with 10s trailing cooldown', async () => {
  const origFetch = globalThis.fetch;
  let calls = 0;
  let fakeNow = 100_000;
  const values = [0.9, 0.7, 0.4];
  globalThis.fetch = async () => {
    const v = values[Math.min(calls, values.length - 1)];
    calls += 1;
    return {
      ok: true,
      json: async () => ({ groups: [group('Gemini Models', [{ window: '5h', remainingFraction: v }])] }),
    };
  };
  try {
    const fetchQuota = createQuotaClient(
      { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:1', ANTIGRAVITY_CSRF_TOKEN: 't' },
      { now: () => fakeNow },
    );

    // 1. Initial load
    const r0 = await fetchQuota();
    assert.equal(calls, 1);
    assert.equal(r0.groups[0].buckets[0].pctLeft, 90);

    // 2. Idle polls within 5 minutes do not hit LS
    fakeNow += 60_000;
    await fetchQuota();
    fakeNow += 200_000; // total 260s < 300s
    await fetchQuota();
    assert.equal(calls, 1);

    // 3. Turn completes after idle: force=true runs immediately
    const r1 = await fetchQuota({ force: true });
    assert.equal(calls, 2);
    assert.equal(r1.groups[0].buckets[0].pctLeft, 70);

    // 4. Rapid tool step 3s later: throttled into pendingForce (still 2 calls)
    fakeNow += 3_000;
    const rThrottled = await fetchQuota({ force: true });
    assert.equal(calls, 2);
    assert.equal(rThrottled.groups[0].buckets[0].pctLeft, 70);

    // 5. Once 10s cooldown elapses, regular tick flushes pendingForce once
    fakeNow += 7_000;
    const rFlushed = await fetchQuota();
    assert.equal(calls, 3);
    assert.equal(rFlushed.groups[0].buckets[0].pctLeft, 40);

    // 6. Quiet again until next 5-minute TTL
    fakeNow += 120_000;
    await fetchQuota();
    assert.equal(calls, 3);
    fakeNow += 180_000; // 300s since last fetch
    await fetchQuota();
    assert.equal(calls, 4);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('onStatusChange reports failures and recovery without spamming duplicate states', async () => {
  const origFetch = globalThis.fetch;
  let fakeNow = 50_000;
  let mode = 'http500';
  const events = [];
  globalThis.fetch = async () => {
    if (mode === 'http500') return { ok: false, status: 500 };
    if (mode === 'badjson') return { ok: true, json: async () => ({ unexpected: true }) };
    if (mode === 'neterr') throw new Error('ECONNREFUSED');
    return {
      ok: true,
      json: async () => ({ groups: [group('Gemini Models', [{ window: '5h', remainingFraction: 0.8 }])] }),
    };
  };
  try {
    const missingEnvEvents = [];
    const noEnvClient = createQuotaClient({}, { now: () => fakeNow, onStatusChange: ev => missingEnvEvents.push(ev.status) });
    await noEnvClient();
    fakeNow += 15_000;
    await noEnvClient();
    assert.deepEqual(missingEnvEvents, ['missing-env']);

    const client = createQuotaClient(
      { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:1', ANTIGRAVITY_CSRF_TOKEN: 't' },
      { now: () => fakeNow, onStatusChange: ev => events.push(ev.status) },
    );
    await client();
    fakeNow += 15_000;
    await client(); // same http-500 should not re-emit
    mode = 'badjson';
    fakeNow += 15_000;
    await client();
    mode = 'neterr';
    fakeNow += 15_000;
    await client();
    mode = 'ok';
    fakeNow += 15_000;
    await client();
    assert.deepEqual(events, ['http-500', 'invalid-payload', 'network-error', 'ok']);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('maxAgeMs triggers on-demand refresh after 3 minutes while skipping within 3 minutes', async () => {
  const origFetch = globalThis.fetch;
  let calls = 0;
  let fakeNow = 200_000;
  const values = [0.85, 0.65, 0.5];
  globalThis.fetch = async () => {
    const v = values[Math.min(calls, values.length - 1)];
    calls += 1;
    return {
      ok: true,
      json: async () => ({ groups: [group('Gemini Models', [{ window: '5h', remainingFraction: v }])] }),
    };
  };
  try {
    const fetchQuota = createQuotaClient(
      { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:1', ANTIGRAVITY_CSRF_TOKEN: 't' },
      { now: () => fakeNow },
    );

    const r0 = await fetchQuota();
    assert.equal(calls, 1);
    assert.equal(r0.fetchedAtMs, fakeNow);
    assert.equal(r0.groups[0].buckets[0].pctLeft, 85);

    // 2 minutes later (< 3 min): on-demand view check does NOT hit LS
    fakeNow += 120_000;
    const r1 = await fetchQuota({ maxAgeMs: QUOTA_VIEW_MIN_AGE_MS });
    assert.equal(calls, 1);
    assert.equal(r1.groups[0].buckets[0].pctLeft, 85);

    // 1 minute later (total 3 min >= 180s): on-demand view check refreshes immediately
    fakeNow += 60_000;
    const r2 = await fetchQuota({ maxAgeMs: QUOTA_VIEW_MIN_AGE_MS });
    assert.equal(calls, 2);
    assert.equal(r2.fetchedAtMs, fakeNow);
    assert.equal(r2.groups[0].buckets[0].pctLeft, 65);

    // Immediately hovering again (5s later < 3 min): stays cached
    fakeNow += 5_000;
    await fetchQuota({ maxAgeMs: QUOTA_VIEW_MIN_AGE_MS });
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('elapsed resetTime bypasses 3-minute cooldown once without infinite refresh loops', async () => {
  const origFetch = globalThis.fetch;
  let calls = 0;
  let fakeNow = 500_000;
  const resetIso = new Date(fakeNow + 90_000).toISOString(); // resets in 1.5 min
  let serverResetDone = false;
  globalThis.fetch = async () => {
    calls += 1;
    return {
      ok: true,
      json: async () => ({
        groups: [group('Gemini Models', [{
          window: '5h',
          remainingFraction: serverResetDone ? 1.0 : 0.6,
          resetTime: serverResetDone ? null : resetIso,
        }])],
      }),
    };
  };
  try {
    const fetchQuota = createQuotaClient(
      { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:1', ANTIGRAVITY_CSRF_TOKEN: 't' },
      { now: () => fakeNow },
    );

    const r0 = await fetchQuota();
    assert.equal(calls, 1);
    assert.equal(hasElapsedResetSinceFetch(r0, fakeNow + 60_000), false);

    // 2 minutes later (< 3 min and < 5 min idle TTL), resetTime (1.5 min) has passed -> regular idle poll also refreshes once
    fakeNow += 120_000;
    assert.equal(hasElapsedResetSinceFetch(r0, fakeNow), true);
    const r1 = await fetchQuota();
    assert.equal(calls, 2);
    // Even if LS still returned the old resetTime, fetchedAtMs >= resetMs prevents loop on subsequent polls/hovers
    assert.equal(hasElapsedResetSinceFetch(r1, fakeNow + 20_000), false);
    fakeNow += 20_000;
    await fetchQuota({ maxAgeMs: QUOTA_VIEW_MIN_AGE_MS });
    assert.equal(calls, 2);

    // Explicit force=true after 10s safety floor still fetches fresh post-reset 100%
    serverResetDone = true;
    const r2 = await fetchQuota({ force: true });
    assert.equal(calls, 3);
    assert.equal(r2.groups[0].buckets[0].pctLeft, 100);
  } finally {
    globalThis.fetch = origFetch;
  }
});
