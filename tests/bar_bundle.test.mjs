import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { buildBarBundle } from '../sidecars/hud/bar_injector.mjs';

const { code, hash } = buildBarBundle(1);

test('in-page bundle compiles and has a stable 16-hex hash', () => {
  new vm.Script(code);
  assert.match(hash, /^[0-9a-f]{16}$/);
});

test('removed features stay removed', () => {
  for (const gone of ['mb-ring', 'ringArc', 'mb-q5-dot', 'mb-copy-btn', 'copy-summary', 'copiedUntil', 'mb-other-alert', 'set-speed', 'speedMode', 'e2eSpeed', 'buildWarmupPrompt', 'parseScheduleTimes', 'mb-sched-pre', 'copy-sched']) {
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

test('/compact button prepends [/compact](slashCommand;compact) at composer start with clipboard fallback', () => {
  for (const token of [
    'COMPACT_CMD',
    '[/compact](slashCommand;compact)',
    'findComposerEditor',
    'hasLeadingCompact',
    'findBlockStartNode',
    'tryPrependComposerCommand',
    "new Event('selectionchange')",
    'compactFeedback',
    '已填入 ✓',
    'pasteEvt.defaultPrevented',
    'compactLockUntil',
    'mb-ctx-wrap',
  ]) {
    assert.ok(code.includes(token), `missing ${token}`);
  }
  assert.ok(!code.includes("tryInsertComposerText(box, '/compact')"), 'should not insert plain /compact');
  assert.ok(!code.includes("writeText('/compact')"), 'should not copy plain /compact');
});

test('Quota popover provides collapsible reset-only Auto Relay controls synced via unique warmupPatch id', () => {
  for (const token of ['自动接力', 'Auto Relay', 'toggle-relay-enabled', 'set-relay-pool', 'set-relay-window', 'warmupPatch', 'ackId', 'ackIds', 'lastAttemptMs', 'role="switch"']) {
    assert.ok(code.includes(token), `missing ${token}`);
  }
});

test('HUD includes subtle update dot, footer version check button, and one-click update card synced via updateAction', () => {
  for (const token of ['updDot', 'mb-upd-box', 'run-update', 'dismiss-update', 'check-update', 'copy-update-cmd', 'updateAction', 'updateCopyTimer', 'updateCheckTimer', '立即更新', 'Update now', '已是最新 ✓']) {
    assert.ok(code.includes(token), `missing ${token}`);
  }
});

test('main bar and cumulative popover use session cumulative cache hit rate with separate latest-hit row', () => {
  for (const token of ['clampPct', 'resolveSessionCacheHitPct', 'latestCacheHit', '最近请求命中', 'Latest Hit', 'd.requestCount > 0 && d.context?.used > 0']) {
    assert.ok(code.includes(token), `missing ${token}`);
  }
  assert.ok(!code.includes('(${d.context?.cacheHitPct ?? 0}%)'), 'cumulative cached row should not show latest-only cacheHitPct');
});

test('defaults to auto host language detection following Antigravity i18n with English fallback', () => {
  for (const token of [
    'normalizeHudLang',
    'detectHostLang',
    'syncHostLang',
    'getUILanguage',
    'document.documentElement?.lang',
    'navigator?.language',
    '/^zh(?:$|-)/',
    "data-lang=\"auto\"",
    'languagechange',
  ]) {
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

test('HUD shows compact hover tips for speed/total/ctx and full hover popover for quota', () => {
  for (const token of ['buildTooltipHtml', '.mb-pop[data-mode="tip"]', "activeKey === 'quota' || state.pinnedKey === activeKey", "isDetail ? 'dialog' : 'tooltip'", 'mb-tip-line', 'QUOTA_VIEW_REFRESH_MS', 'hasElapsedQuotaReset', 'requestQuotaRefresh', 'refresh-quota', 'quotaRefresh', 'quotaRefreshTimer', 'refreshAckIds']) {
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
