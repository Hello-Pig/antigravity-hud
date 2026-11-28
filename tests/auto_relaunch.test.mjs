import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSanitizedRelaunchEnv,
  evaluateAutoRelaunch,
  isAutoRelaunchDisabledByEnv,
  parseMacEtimeSeconds,
} from '../sidecars/hud/auto_relaunch.mjs';

test('parseMacEtimeSeconds handles SS, MM:SS, HH:MM:SS and D-HH:MM:SS', () => {
  assert.equal(parseMacEtimeSeconds('07'), 7);
  assert.equal(parseMacEtimeSeconds('01:05'), 65);
  assert.equal(parseMacEtimeSeconds('02:00:01'), 7201);
  assert.equal(parseMacEtimeSeconds('2-01:00:00'), 2 * 86400 + 3600);
});

test('parseMacEtimeSeconds fails safe (Infinity) on malformed input', () => {
  for (const bad of ['', '   ', 'abc', '1:2:3:4', '-5', '1-2-3', 'x-01:00', '01:xx']) {
    assert.equal(parseMacEtimeSeconds(bad), Infinity, `input ${JSON.stringify(bad)}`);
  }
  assert.equal(parseMacEtimeSeconds(undefined), Infinity);
});

const base = () => ({
  platform: 'darwin',
  cdpStatus: 'port-missing',
  mainProc: { found: true, pid: 100, uptimeSec: 10, hasDebugFlag: false },
  state: { autoRelaunch: true, lastAttemptMs: 0, lastAttemptPid: 0, recentAttempts: [] },
  nowMs: 1_000_000,
});

test('cold start without CDP triggers relaunch', () => {
  assert.deepEqual(evaluateAutoRelaunch(base()), { shouldRelaunch: true, reason: 'cold-start-missing-cdp' });
});

test('never relaunches when CDP ok, disabled, non-darwin, host missing or debug flag present', () => {
  assert.equal(evaluateAutoRelaunch({ ...base(), cdpStatus: 'ok' }).reason, 'cdp-ok');
  assert.equal(evaluateAutoRelaunch({ ...base(), state: { ...base().state, autoRelaunch: false } }).reason, 'disabled');
  assert.equal(evaluateAutoRelaunch({ ...base(), platform: 'linux' }).reason, 'non-darwin');
  assert.equal(evaluateAutoRelaunch({ ...base(), mainProc: { found: false } }).reason, 'host-not-found');
  assert.equal(
    evaluateAutoRelaunch({ ...base(), mainProc: { ...base().mainProc, hasDebugFlag: true } }).reason,
    'already-has-debug-flag',
  );
});

test('does not interrupt a long-running session', () => {
  const r = evaluateAutoRelaunch({ ...base(), mainProc: { ...base().mainProc, uptimeSec: 3600 } });
  assert.equal(r.reason, 'session-already-active');
});

test('circuit breaker: same pid, cooldown gap and per-window cap', () => {
  const s = base().state;
  assert.equal(evaluateAutoRelaunch({ ...base(), state: { ...s, lastAttemptPid: 100 } }).reason, 'same-pid-attempted');
  assert.equal(evaluateAutoRelaunch({ ...base(), state: { ...s, lastAttemptMs: 999_000 } }).reason, 'cooldown');
  const capped = { ...s, recentAttempts: [950_000, 960_000] };
  assert.equal(evaluateAutoRelaunch({ ...base(), state: capped }).reason, 'cooldown');
  const aged = { ...s, recentAttempts: [10_000, 20_000] };
  assert.equal(evaluateAutoRelaunch({ ...base(), state: aged }).shouldRelaunch, true);
});

test('sanitized relaunch env strips Electron/Node/Antigravity vars but keeps the rest', () => {
  const env = buildSanitizedRelaunchEnv({
    PATH: '/usr/bin',
    HOME: '/Users/x',
    ELECTRON_RUN_AS_NODE: '1',
    ELECTRON_FOO: 'x',
    NODE_OPTIONS: '--x',
    ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:1',
    JETSKI_X: '1',
    UNDEFINED_ONE: undefined,
  });
  assert.deepEqual(env, { PATH: '/usr/bin', HOME: '/Users/x' });
});

test('isAutoRelaunchDisabledByEnv honors explicit opt-out values only', () => {
  for (const val of ['0', 'false', 'FALSE', 'off', 'no', ' 0 ']) {
    assert.equal(isAutoRelaunchDisabledByEnv({ ANTIGRAVITY_HUD_AUTO_RELAUNCH: val }), true);
  }
  for (const val of [undefined, '', '1', 'true', 'on']) {
    assert.equal(isAutoRelaunchDisabledByEnv({ ANTIGRAVITY_HUD_AUTO_RELAUNCH: val }), false);
  }
});
