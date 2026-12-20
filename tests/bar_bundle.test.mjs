import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { buildBarBundle, buildWarmupPrompt, parseScheduleTimes } from '../sidecars/hud/bar_injector.mjs';

const { code, hash } = buildBarBundle(1);

test('in-page bundle compiles and has a stable 16-hex hash', () => {
  new vm.Script(code);
  assert.match(hash, /^[0-9a-f]{16}$/);
});

test('removed features stay removed', () => {
  for (const gone of ['mb-ring', 'ringArc', 'mb-q5-dot', 'mb-copy-btn', 'copy-summary', 'copiedUntil', 'mb-other-alert', 'set-speed', 'speedMode', 'e2eSpeed']) {
    assert.ok(!code.includes(gone), `bundle still contains ${gone}`);
  }
  assert.ok(!code.includes('characterData: true'));
});

test('lifecycle guards exist (disposed flag and all timers cleared on dispose)', () => {
  for (const token of ['state.disposed', 'liveTimer', 'resetTimer', 'compactTimer', 'observerTimer']) {
    assert.ok(code.includes(token), `missing ${token}`);
  }
});

test('quota pill stays fixed on 5h window and weekly stays in secondary slot', () => {
  assert.ok(!code.includes('bw.pctLeft < b5.pctLeft'));
  assert.ok(code.includes('t.fiveHoursLeftPrefix'));
  assert.ok(code.includes('t.weeklyLeftPrefix'));
});

test('context handles unknown percentage, compaction estimate and cache window', () => {
  for (const token of ['Number.isFinite(d.context?.pct)', 'compactedPending', 'ctxUnreliable', 'cacheWindow']) {
    assert.ok(code.includes(token), `missing ${token}`);
  }
});

test('hidden windows are skipped by the injector', () => {
  assert.ok(code.includes("document.visibilityState === 'hidden'"));
});

test('speed gauge uses the 0-1600 range', () => {
  assert.ok(code.includes('tps / 1600'));
  assert.ok(!code.includes('tps / 1000'));
});

test('Scheme A mounts inline context slot inside composer footer and keeps quota in bottom bar', () => {
  for (const token of [
    'antigravity-hud-host',
    'antigravity-hud-ctx',
    '__antigravityHud',
    'antigravity_hud_lang',
    'mountInlineSlots',
    'ctxHost.remove()',
  ]) {
    assert.ok(code.includes(token), `missing ${token}`);
  }
  assert.ok(!code.includes('q5Shadow'), 'inline q5Shadow should be removed in Scheme A');
});

test('speedometer uses asymmetric spring physics with idle stop and reduced-motion bypass', () => {
  for (const token of ['gaugePhys', 'stepGauge', 'stopGaugeLoop', 'prefersReducedMotion', 'cancelAnimationFrame', 'visibilitychange']) {
    assert.ok(code.includes(token), `missing ${token}`);
  }
  assert.ok(!code.includes('@keyframes mbRev'));
  assert.ok(!code.includes('mb-needle-inner'));
});

test('parseScheduleTimes normalizes, deduplicates, sorts and filters invalid entries', () => {
  assert.deepEqual(parseScheduleTimes('13:45，8:30, 08:30, 25:00, abc, 18:05'), ['08:30', '13:45', '18:05']);
  assert.deepEqual(parseScheduleTimes(''), []);
});

test('buildWarmupPrompt generates segmented official /automation cron commands', () => {
  const split = buildWarmupPrompt({ pool: 'claude', cadence: 'weekdays', timesStr: '08:30, 13:45', tz: 'Asia/Shanghai', lang: 'zh' });
  assert.ok(split.startsWith('/automation '));
  assert.ok(split.includes('CRON_TZ=Asia/Shanghai 30 8 * * 1-5'));
  assert.ok(split.includes('CRON_TZ=Asia/Shanghai 45 13 * * 1-5'));
  assert.ok(split.includes('2 个定时任务'));

  const merged = buildWarmupPrompt({ pool: 'gemini', cadence: 'daily', timesStr: '08:30, 14:30', tz: 'Asia/Shanghai', lang: 'zh' });
  assert.ok(merged.includes('CRON_TZ=Asia/Shanghai 30 8,14 * * *'));
  assert.ok(merged.includes('1 个定时任务'));

  const bothEn = buildWarmupPrompt({ pool: 'both', cadence: 'weekdays', timesStr: '08:30', tz: 'America/New_York', lang: 'en' });
  assert.ok(bothEn.includes('[Claude] 08:30'));
  assert.ok(bothEn.includes('[Gemini] 08:30'));
  assert.ok(bothEn.includes('CRON_TZ=America/New_York 30 8 * * 1-5'));

  const fallbackTz = buildWarmupPrompt({ pool: 'claude', cadence: 'weekdays', timesStr: '08:30', tz: 'bad tz!', lang: 'en' });
  assert.ok(fallbackTz.includes('CRON_TZ=UTC 30 8 * * 1-5'));

  assert.equal(buildWarmupPrompt({ timesStr: 'invalid' }), '');
});

test('serialized bundle closures resolve parseScheduleTimes inside buildWarmupPrompt in isolated VM', () => {
  const isolated = vm.runInNewContext(`(() => {
    ${parseScheduleTimes.toString()}
    ${buildWarmupPrompt.toString()}
    return buildWarmupPrompt({ pool: 'claude', cadence: 'weekdays', timesStr: '08:30, 13:45', tz: 'Asia/Shanghai', lang: 'zh' });
  })()`, {});
  assert.ok(isolated.startsWith('/automation '));
  assert.ok(isolated.includes('CRON_TZ=Asia/Shanghai 30 8 * * 1-5'));
  assert.ok(code.startsWith('(() => {\nexport function parseScheduleTimes') === false);
  assert.ok(code.includes('return (function mountHud'));
});

test('/compact button supports auto-inserting into empty composer with clipboard fallback', () => {
  for (const token of ['findComposerEditor', 'isEditorEmpty', 'tryInsertComposerText', 'compactFeedback', '已填入 ✓', 'pasteEvt.defaultPrevented', 'compactLockUntil', 'mb-ctx-wrap']) {
    assert.ok(code.includes(token), `missing ${token}`);
  }
});

test('warmup schedule button auto-inserts /automation into empty composer and collapses popover', () => {
  for (const token of ['schedLockUntil', 'schedCopyTitle', '填入 /automation 指令', 'Insert /automation command', 'tryInsertComposerText(box, cmd)']) {
    assert.ok(code.includes(token), `missing ${token}`);
  }
});

test('main bar and cumulative popover use session cumulative cache hit rate with separate latest-hit row', () => {
  for (const token of ['clampPct', 'resolveSessionCacheHitPct', 'latestCacheHit', '最近请求命中', 'Latest Hit', 'd.requestCount > 0 && d.context?.used > 0']) {
    assert.ok(code.includes(token), `missing ${token}`);
  }
  assert.ok(!code.includes('(${d.context?.cacheHitPct ?? 0}%)'), 'cumulative cached row should not show latest-only cacheHitPct');
});

test('defaults language from navigator.language when no saved preference exists', () => {
  for (const token of ['navigator?.language', "sysLang.startsWith('zh') ? 'zh' : 'en'"]) {
    assert.ok(code.includes(token), `missing ${token}`);
  }
});

test('speed popover shows decode + overall speed, relabels short streams, and shows first-turn waiting hint', () => {
  for (const token of [
    'overallSpeed',
    '含首字总速度',
    'Overall (incl. TTFT)',
    'firstTurnWaiting',
    '生成中…',
    'Thinking…',
    'firstTurnHint',
    'FIRST_TURN_WAIT_MS',
    'isWaitingFirstTurn',
    'waitingFirstTurn',
  ]) {
    assert.ok(code.includes(token), `missing ${token}`);
  }
});

test('dark theme contrast tokens and theme observer are wired and cleaned up on dispose', () => {
  for (const token of [
    ':host([data-theme="dark"])',
    '--hud-ok-txt',
    '--hud-warn-txt',
    '--hud-crit-txt',
    'detectDarkTheme',
    'syncThemeAttr',
    "tokens.has('theme-dark')",
    'themeObserver.disconnect()',
    'colorSchemeMql?.removeEventListener',
  ]) {
    assert.ok(code.includes(token), `missing ${token}`);
  }
  assert.ok(!code.includes('/\\b(dark|theme-dark|dark-theme)\\b/'), 'should use exact class token matching instead of hyphen-vulnerable regex');
});
