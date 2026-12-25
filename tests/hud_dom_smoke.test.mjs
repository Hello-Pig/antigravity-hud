import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { buildBarBundle } from '../sidecars/hud/bar_injector.mjs';

const execFileAsync = promisify(execFile);

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ].filter(Boolean);
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  for (const cmd of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try {
      const resolved = execFileSync('which', [cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      if (resolved) return resolved;
    } catch {}
  }
  return null;
}

test('real-DOM smoke test: language auto-detect, theme matching, first-turn timeout, speed/cache popovers, /compact, and dispose', async t => {
  const chrome = findChromeBinary();
  if (!chrome) {
    t.skip('Chrome/Chromium binary not available');
    return;
  }

  const bundleEn = buildBarBundle(1);
  const bundleZh = buildBarBundle(2);
  const convPath = '/c/11111111-1111-1111-1111-111111111111';
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    :root { --foreground: #fafafa; --card: #18181b; }
    body { margin: 0; padding: 24px; width: 720px; background: #131313; color: #fafafa; }
    .surface-composer { width: 640px; padding: 12px; border: 1px solid #333; }
    .agy-composer-footer { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; }
    .right-group { display: flex; align-items: center; gap: 6px; }
  </style>
</head>
<body class="theme-standalone dark dark-theme">
  <div class="surface-composer" id="antigravity.agentSidePanelInputBox">
    <div contenteditable="true" role="textbox" id="editor"></div>
    <div class="agy-composer-footer">
      <div><button data-testid="model-selector-trigger">Claude Sonnet 5.5</button></div>
      <div class="right-group"><button id="send">Send</button></div>
    </div>
  </div>
  <pre id="smoke-result"></pre>
  <script>
    (async () => {
      const out = {};
      try {
        const baseQuota = {
          fetchedAtMs: Date.now(),
          groups: [{
            title: 'Claude & GPT',
            shortTitle: 'Claude',
            rawName: 'claude and gpt models',
            modelsInGroup: 'claude sonnet 5.5, claude opus 5.5',
            buckets: [
              { window: '5h', pctLeft: 76, exhausted: false, resetTime: new Date(Date.now() + 3600_000).toISOString() },
              { window: 'weekly', pctLeft: 62, exhausted: false, resetTime: new Date(Date.now() + 86400_000).toISOString() },
            ],
          }],
        };
        const firstTurnPayload = ts => ({
          turnsCount: 1,
          stepsCount: 1,
          requestCount: 0,
          lastStepEpochMs: ts,
          sessionTotal: { total: 0, input: 0, cached: 0, uncached: 0, cacheHitPct: 0, thinking: 0, output: 0, totalOutput: 0 },
          context: { used: 0, max: 200000, pct: 0, reliable: true, compactedPending: false, preCompactPct: null, cached: 0, uncached: 0, cacheHitPct: 0, turn0: 0, read: 0, think: 0, write: 0 },
          speed: null,
          quota: baseQuota,
        });

        // 0. Verify host i18n priority: chrome.i18n.getUILanguage() > <html lang> > navigator.language,
        // non-zh locales (e.g. ja-JP) fall back to English, and live host changes update in Auto mode.
        localStorage.clear();
        Object.defineProperty(navigator, 'language', { value: 'zh-CN', configurable: true });
        let mockUiLocale = 'ja-JP';
        globalThis.chrome = { i18n: { getUILanguage: () => mockUiLocale } };
        out.mountedEn = ${bundleEn.code};
        globalThis.__antigravityHud.apply(firstTurnPayload(Date.now()), location.pathname, 1);
        const hostEn = document.getElementById('antigravity-hud-host');
        out.enFirstTurnText = hostEn.shadowRoot.querySelector('[data-el="speedVal"]')?.textContent;
        out.enFirstTurnUnitHidden = hostEn.shadowRoot.querySelector('[data-el="speedUnit"]')?.hidden;
        out.enSingularTurns = hostEn.shadowRoot.querySelector('[data-el="turns"]')?.textContent;
        out.enCacheLbl = hostEn.shadowRoot.querySelector('[data-el="cacheLbl"]')?.textContent;
        hostEn.shadowRoot.querySelector('.mb-seg[data-key="speed"]').click();
        out.enFirstTurnPopText = hostEn.shadowRoot.querySelector('[data-el="pop"]').textContent.replace(/\\s+/g, ' ').trim();

        // Live switch of Antigravity host locale from ja-JP -> zh-TW triggers automatic Chinese switch in Auto mode
        mockUiLocale = 'zh-TW';
        document.documentElement.lang = 'zh-TW';
        await new Promise(r => setTimeout(r, 30));
        out.autoSwitchedToZhText = hostEn.shadowRoot.querySelector('[data-el="speedVal"]')?.textContent;

        // Switching back to en via chrome.i18n + html lang returns to English automatically
        mockUiLocale = 'en';
        document.documentElement.lang = 'en';
        await new Promise(r => setTimeout(r, 30));
        out.autoSwitchedToEnText = hostEn.shadowRoot.querySelector('[data-el="speedVal"]')?.textContent;
        delete globalThis.chrome;
        document.documentElement.removeAttribute('lang');
        globalThis.__antigravityHud.dispose();

        // 1. Verify navigator.language auto-detection for Chinese
        localStorage.clear();
        Object.defineProperty(navigator, 'language', { value: 'zh-CN', configurable: true });
        out.mountedZh = ${bundleZh.code};
        const host = document.getElementById('antigravity-hud-host');
        const ctxHost = document.getElementById('antigravity-hud-ctx');
        out.hasHosts = Boolean(host && ctxHost && host.shadowRoot && ctxHost.shadowRoot);
        out.initialTheme = host?.dataset?.theme;
        out.ctxInitialTheme = ctxHost?.dataset?.theme;

        // Verify live theme observer and hyphenated light class immunity (scrollbar-dark must NOT trigger dark)
        document.body.className = 'theme-standalone theme-light scrollbar-dark dark-border';
        await new Promise(r => setTimeout(r, 30));
        out.hyphenatedLightTheme = host?.dataset?.theme;
        document.body.className = 'theme-standalone dark dark-theme';
        await new Promise(r => setTimeout(r, 30));
        out.darkThemeAgain = host?.dataset?.theme;

        // Fresh first turn (zh)
        globalThis.__antigravityHud.apply(firstTurnPayload(Date.now()), location.pathname, 2);
        const speedVal = host.shadowRoot.querySelector('[data-el="speedVal"]');
        const speedSeg = host.shadowRoot.querySelector('.mb-seg[data-key="speed"]');
        const gauge = host.shadowRoot.querySelector('[data-el="gauge"]');
        const pop = host.shadowRoot.querySelector('[data-el="pop"]');
        out.zhFirstTurnText = speedVal?.textContent;
        out.zhFirstTurnStreaming = gauge?.dataset?.streaming;
        out.zhFirstTurnWaiting = gauge?.dataset?.waiting;

        // Stale/aborted first turn (>5 min ago) must fall back to '--' and turn off streaming/waiting indicator
        globalThis.__antigravityHud.apply(firstTurnPayload(Date.now() - 400_000), location.pathname, 2);
        out.staleFirstTurnText = speedVal?.textContent;
        out.staleFirstTurnStreaming = gauge?.dataset?.streaming;
        out.staleFirstTurnWaiting = gauge?.dataset?.waiting;

        // Verify fmtBarSpeed 99.96 rounds cleanly to '100' (not '100.0')
        globalThis.__antigravityHud.apply({
          turnsCount: 2,
          stepsCount: 6,
          requestCount: 2,
          lastStepEpochMs: Date.now() - 10_000,
          sessionTotal: { total: 20000, input: 19000, cached: 11400, uncached: 7600, cacheHitPct: 60, thinking: 500, output: 500, totalOutput: 1000 },
          context: { used: 19000, max: 200000, pct: 10, reliable: true, compactedPending: false, preCompactPct: null, cached: 11400, uncached: 7600, cacheHitPct: 60, turn0: 10000, read: 8000, think: 500, write: 500 },
          speed: { tps: 50.0, streamTps: 99.96, ttft: 1.0, streaming: 1.0, duration: 2.0, output: 100, thinking: 20, reply: 80 },
          quota: baseQuota,
        }, location.pathname, 2);
        out.boundarySpeedText = speedVal?.textContent;

        // Verify hover on quota -> idle pin button -> click pin -> pinned -> click unpin
        const quotaSegInit = host.shadowRoot.querySelector('.mb-seg[data-key="quota"]');
        quotaSegInit.dispatchEvent(new MouseEvent('mouseenter'));
        await new Promise(r => setTimeout(r, 140));
        const idlePinBtn = pop.querySelector('[data-action="pin"]');
        out.hasIdlePinBtn = Boolean(idlePinBtn);
        idlePinBtn?.click();
        out.afterIdlePinClick = {
          pinnedAttr: pop.dataset.pinned,
          hasUnpinBtn: Boolean(pop.querySelector('[data-action="unpin"]')),
        };
        pop.querySelector('[data-action="unpin"]')?.click();
        out.afterUnpinClick = pop.dataset.pinned;

        // 2. Normal decode + overall speed, cumulative vs latest cache, >=85% /compact
        globalThis.__antigravityHud.apply({
          turnsCount: 3,
          stepsCount: 10,
          requestCount: 4,
          lastStepEpochMs: Date.now() - 10_000,
          sessionTotal: { total: 52000, input: 50000, cached: 30000, uncached: 20000, cacheHitPct: 60, thinking: 1200, output: 800, totalOutput: 2000 },
          context: { used: 176000, max: 200000, pct: 88, reliable: true, compactedPending: false, preCompactPct: null, cached: 0, uncached: 176000, cacheHitPct: 0, turn0: 20000, read: 140000, think: 10000, write: 6000 },
          speed: { tps: 42.5, streamTps: 148.2, ttft: 4.5, streaming: 2.0, duration: 6.5, output: 296, thinking: 180, reply: 116 },
          quota: baseQuota,
        }, location.pathname, 2);

        // 2b. Hovering speed/total/ctx opens compact 1-line tooltip (mode="tip"); hovering quota opens full detail (mode="detail")
        host.shadowRoot.querySelector('[data-action="unpin"]')?.click();
        speedSeg.dispatchEvent(new MouseEvent('mouseenter'));
        await new Promise(r => setTimeout(r, 120));
        out.speedHoverMode = pop.dataset.mode;
        out.speedHoverRole = pop.getAttribute('role');
        out.speedHoverText = pop.textContent.replace(/\\s+/g, ' ').trim();
        out.speedHoverAriaExpanded = speedSeg.getAttribute('aria-expanded');

        const totalSeg = host.shadowRoot.querySelector('.mb-seg[data-key="total"]');
        totalSeg.dispatchEvent(new MouseEvent('mouseenter'));
        out.totalHoverMode = pop.dataset.mode;
        out.totalHoverText = pop.textContent.replace(/\\s+/g, ' ').trim();

        const ctxSeg = ctxHost.shadowRoot.querySelector('.mb-seg[data-key="ctx"]');
        ctxSeg.dispatchEvent(new MouseEvent('mouseenter'));
        out.ctxHoverMode = pop.dataset.mode;
        out.ctxHoverText = pop.textContent.replace(/\\s+/g, ' ').trim();

        const quotaSeg = host.shadowRoot.querySelector('.mb-seg[data-key="quota"]');
        quotaSeg.dispatchEvent(new MouseEvent('mouseenter'));
        out.quotaHoverMode = pop.dataset.mode;
        out.quotaHoverRole = pop.getAttribute('role');
        out.quotaHoverText = pop.textContent.replace(/\\s+/g, ' ').trim();

        // Clicking speed upgrades from compact tip to full detail popover
        speedSeg.click();
        out.speedClickMode = pop.dataset.mode;
        out.normalSpeedText = speedVal?.textContent;
        out.normalSpeedUnitHidden = host.shadowRoot.querySelector('[data-el="speedUnit"]')?.hidden;
        out.normalSpeedPop = pop.textContent.replace(/\\s+/g, ' ').trim();
        out.cacheBarText = host.shadowRoot.querySelector('[data-el="cacheTxt"]')?.textContent;
        out.speedAriaExpanded = speedSeg.getAttribute('aria-expanded');

        host.shadowRoot.querySelector('.mb-seg[data-key="total"]').click();
        out.totalPopText = pop.textContent.replace(/\\s+/g, ' ').trim();

        // 3. Short-stream fallback (streamTps === null) should not mislabel as Decode Speed
        globalThis.__antigravityHud.apply({
          turnsCount: 4,
          stepsCount: 12,
          requestCount: 5,
          lastStepEpochMs: Date.now() - 10_000,
          sessionTotal: { total: 55000, input: 52000, cached: 31200, uncached: 20800, cacheHitPct: 60, thinking: 1400, output: 1600, totalOutput: 3000 },
          context: { used: 176000, max: 200000, pct: 88, reliable: true, compactedPending: false, preCompactPct: null, cached: 0, uncached: 176000, cacheHitPct: 0, turn0: 20000, read: 140000, think: 10000, write: 6000 },
          speed: { tps: 18.4, streamTps: null, ttft: 9.5, streaming: 0.1, duration: 9.6, output: 176, thinking: 20, reply: 156 },
          quota: baseQuota,
        }, location.pathname, 2);
        speedSeg.click();
        out.shortStreamBarSpeed = speedVal?.textContent;
        out.shortStreamPop = pop.textContent.replace(/\\s+/g, ' ').trim();

        // 4. Inline /compact button prepends [/compact](slashCommand;compact) at composer start (empty, non-empty, dedupe)
        const compactBtn = ctxHost.shadowRoot.querySelector('[data-el="compact"]');
        const editorEl = document.getElementById('editor');
        out.compactShown = compactBtn?.dataset?.show;
        compactBtn.click();
        out.editorAfterCompactEmpty = editorEl.textContent.trim();

        // 4b. Non-empty composer with caret at end: /compact must prepend cleanly at the start
        await new Promise(r => setTimeout(r, 320));
        editorEl.innerHTML = '<p><span>continue task</span></p>';
        editorEl.focus();
        const endRange = document.createRange();
        endRange.selectNodeContents(editorEl);
        endRange.collapse(false);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(endRange);
        compactBtn.click();
        out.editorAfterCompactPrepend = editorEl.textContent.trim();

        // 4c. Clicking again when already at start does not duplicate
        await new Promise(r => setTimeout(r, 320));
        compactBtn.click();
        out.editorAfterCompactDedupe = editorEl.textContent.trim();

        // 4d. Existing Lexical /compact decorator pill with Material symbol icon & SVG <title> (lowercase SVG namespace)
        await new Promise(r => setTimeout(r, 320));
        editorEl.innerHTML = '<p><img data-lexical-decorator-boundary="true"><span data-lexical-decorator="true"><span data-beautiful-mention="@contextScopeItemMention"><svg><title>icon</title></svg><span data-symbol-name="code">code</span><span>compact</span></span></span><img data-lexical-decorator-boundary="true"> <span>continue task</span></p>';
        compactBtn.click();
        out.editorAfterCompactDecoratorDedupe = editorEl.textContent.replace(/\\s+/g, ' ').trim();

        // 4e. Negative case: file pill "compact.md" at start is NOT /compact and must still prepend /compact
        await new Promise(r => setTimeout(r, 320));
        editorEl.innerHTML = '<p><span data-lexical-decorator="true"><span data-beautiful-mention="@contextScopeItemMention"><span data-symbol-name="description">description</span><span>compact.md</span></span></span> <span>check</span></p>';
        compactBtn.click();
        out.editorAfterNonCompactFilePill = editorEl.textContent.replace(/\\s+/g, ' ').trim();

        // 5. Quota Auto Relay UI: toggle open, enable, change pool & window, emit unique warmupPatch id, ignore stale ackId, clear on matching ackId
        host.shadowRoot.querySelector('.mb-seg[data-key="quota"]').click();
        pop.querySelector('[data-action="toggle-relay"]')?.click();
        pop.querySelector('[data-action="toggle-relay-enabled"]')?.click();
        pop.querySelector('[data-action="set-relay-pool"][data-pool="gemini"]')?.click();
        pop.querySelector('[data-action="set-relay-window"][data-start="00:00"]')?.click();
        out.warmupPatch = globalThis.__antigravityHud.readState(2).warmupPatch;

        const nextTrig = Date.now() + 3600_000;
        const baseMetrics = {
          turnsCount: 4,
          stepsCount: 12,
          requestCount: 5,
          lastStepEpochMs: Date.now() - 10_000,
          sessionTotal: { total: 55000, input: 52000, cached: 31200, uncached: 20800, cacheHitPct: 60, thinking: 1400, output: 1600, totalOutput: 3000 },
          context: { used: 176000, max: 200000, pct: 88, reliable: true, compactedPending: false, preCompactPct: null, cached: 0, uncached: 176000, cacheHitPct: 0, turn0: 20000, read: 140000, think: 10000, write: 6000 },
          speed: { tps: 18.4, streamTps: null, ttft: 9.5, streaming: 0.1, duration: 9.6, output: 176, thinking: 20, reply: 156 },
          quota: baseQuota,
        };
        // Unrelated ackId from another window must NOT prematurely clear pendingWarmupPatch
        globalThis.__antigravityHud.apply({
          ...baseMetrics,
          autoWarmup: {
            ackId: 'other-window-99',
            ackIds: ['other-window-99'],
            envDisabled: false,
            config: { enabled: false, pool: 'both', cadence: 'weekdays', activeStart: '08:00', activeEnd: '22:00' },
            pools: {
              claude: { armedResetMs: 0, triggerAtMs: 0, lastTriggeredMs: 0, lastAttemptMs: 0, lastStatus: '', reason: 'idle-unarmed', inFlight: false },
              gemini: { armedResetMs: 0, triggerAtMs: 0, lastTriggeredMs: 0, lastAttemptMs: 0, lastStatus: '', reason: 'idle-unarmed', inFlight: false },
            },
          },
        }, location.pathname, 2);
        out.warmupPatchAfterStaleAck = globalThis.__antigravityHud.readState(2).warmupPatch;

        // Matching ackId in ackIds clears pendingWarmupPatch; also verify newer failed lastAttemptMs beats older success and inFlight summary renders
        const oldOkMs = Date.now() - 3600_000;
        const recentFailMs = Date.now() - 60_000;
        globalThis.__antigravityHud.apply({
          ...baseMetrics,
          autoWarmup: {
            ackId: 'later-window-1',
            ackIds: [out.warmupPatch.id, 'later-window-1'],
            envDisabled: false,
            config: out.warmupPatch.patch,
            pools: {
              claude: { armedResetMs: 0, triggerAtMs: 0, lastTriggeredMs: oldOkMs, lastAttemptMs: oldOkMs, lastStatus: 'ok', reason: 'idle-unarmed', inFlight: false },
              gemini: { armedResetMs: nextTrig - 90_000, triggerAtMs: nextTrig, lastTriggeredMs: 0, lastAttemptMs: recentFailMs, lastStatus: 'error', reason: 'window-active', inFlight: true },
            },
          },
        }, location.pathname, 2);
        out.warmupPatchAfterAck = globalThis.__antigravityHud.readState(2).warmupPatch;
        out.quotaRelayPopText = pop.textContent.replace(/\\s+/g, ' ').trim();

        // 5b. Update indicator dot, one-click update card, updateAction ack, and dismiss
        globalThis.__antigravityHud.apply({
          ...baseMetrics,
          update: {
            ackId: '',
            ackIds: [],
            envDisabled: false,
            currentVersion: '1.1.0',
            latestVersion: '1.2.0',
            latestTag: 'v1.2.0',
            releaseUrl: 'https://github.com/Hello-Pig/antigravity-hud/releases/tag/v1.2.0',
            hasUpdate: true,
            dismissed: false,
            installMode: 'git-clone',
            status: 'idle',
            error: '',
            lastCheckedMs: Date.now(),
          },
        }, location.pathname, 2);
        out.updDotHiddenWhenAvailable = host.shadowRoot.querySelector('[data-el="updDot"]')?.hidden;
        out.updBoxText = pop.querySelector('[data-el="updBox"]')?.textContent?.replace(/\\s+/g, ' ').trim();
        pop.querySelector('[data-action="run-update"]')?.click();
        out.updateAction = globalThis.__antigravityHud.readState(2).updateAction;
        out.updBoxWhileUpdating = pop.querySelector('[data-el="updBox"]')?.textContent?.replace(/\\s+/g, ' ').trim();

        // Acknowledge updateAction and transition to updated-reload
        globalThis.__antigravityHud.apply({
          ...baseMetrics,
          update: {
            ackId: out.updateAction.id,
            ackIds: [out.updateAction.id],
            envDisabled: false,
            currentVersion: '1.1.0',
            latestVersion: '1.2.0',
            latestTag: 'v1.2.0',
            releaseUrl: 'https://github.com/Hello-Pig/antigravity-hud/releases/tag/v1.2.0',
            hasUpdate: true,
            dismissed: false,
            installMode: 'symlink-releases',
            status: 'updated-reload',
            error: '',
            lastCheckedMs: Date.now(),
          },
        }, location.pathname, 2);
        out.updateActionAfterAck = globalThis.__antigravityHud.readState(2).updateAction;
        out.updDotHiddenAfterUpdate = host.shadowRoot.querySelector('[data-el="updDot"]')?.hidden;
        out.updBoxAfterReload = pop.querySelector('[data-el="updBox"]')?.textContent?.replace(/\\s+/g, ' ').trim();

        // 5c. Footer version button triggers manual check-now and shows "已是最新 ✓" when up to date
        globalThis.__antigravityHud.apply({
          ...baseMetrics,
          update: {
            ackId: '',
            ackIds: [],
            envDisabled: false,
            currentVersion: '1.2.0',
            latestVersion: '',
            latestTag: '',
            releaseUrl: '',
            hasUpdate: false,
            dismissed: false,
            installMode: 'git-clone',
            status: 'idle',
            error: '',
            checking: false,
            lastCheckResult: '',
            lastManualCheckMs: 0,
            lastCheckedMs: Date.now(),
          },
        }, location.pathname, 2);
        const verBtn = pop.querySelector('[data-action="check-update"]');
        out.verBtnInitial = verBtn?.textContent;
        verBtn?.click();
        out.checkAction = globalThis.__antigravityHud.readState(2).updateAction;
        out.verBtnChecking = pop.querySelector('[data-action="check-update"]')?.textContent;
        globalThis.__antigravityHud.apply({
          ...baseMetrics,
          update: {
            ackId: out.checkAction.id,
            ackIds: [out.checkAction.id],
            envDisabled: false,
            currentVersion: '1.2.0',
            latestVersion: '',
            latestTag: '',
            releaseUrl: '',
            hasUpdate: false,
            dismissed: false,
            installMode: 'git-clone',
            status: 'idle',
            error: '',
            checking: false,
            lastCheckResult: 'up-to-date',
            lastManualCheckMs: Date.now(),
            lastCheckedMs: Date.now(),
          },
        }, location.pathname, 2);
        out.verBtnUpToDate = pop.querySelector('[data-action="check-update"]')?.textContent;

        // 5d. On-demand quota refresh: fresh (<3m) skips emit; stale (>=3m) emits quotaRefresh and clears on ack;
        // manual refresh button (x分前 ↻) emits force=true and spins until ack
        globalThis.__antigravityHud.apply({
          ...baseMetrics,
          quota: { ...baseQuota, fetchedAtMs: Date.now() - 60_000 },
        }, location.pathname, 2);
        host.shadowRoot.querySelector('.mb-seg[data-key="quota"]').click();
        out.quotaRefreshWhenFresh = globalThis.__antigravityHud.readState(2).quotaRefresh;

        globalThis.__antigravityHud.apply({
          ...baseMetrics,
          quota: { ...baseQuota, fetchedAtMs: Date.now() - 200_000 },
        }, location.pathname, 2);
        host.shadowRoot.querySelector('.mb-seg[data-key="quota"]').dispatchEvent(new MouseEvent('mouseenter'));
        await new Promise(r => setTimeout(r, 120));
        out.quotaRefreshWhenStale = globalThis.__antigravityHud.readState(2).quotaRefresh;
        out.quotaAgeBtnText = pop.querySelector('[data-action="refresh-quota"]')?.textContent?.trim();
        globalThis.__antigravityHud.apply({
          ...baseMetrics,
          quota: { ...baseQuota, fetchedAtMs: Date.now(), refreshAckId: out.quotaRefreshWhenStale?.id || '' },
        }, location.pathname, 2);
        out.quotaRefreshAfterAck = globalThis.__antigravityHud.readState(2).quotaRefresh;

        // Manual click on "刚刚 ↻" emits force: true and clears cleanly via refreshAckIds even when another window's id is latest
        const manualBeforeMs = Date.now() - 10_000;
        pop.querySelector('[data-action="refresh-quota"]')?.click();
        out.quotaManualRefresh = globalThis.__antigravityHud.readState(2).quotaRefresh;
        out.quotaRefreshSpinAttr = pop.querySelector('.mb-qref-ico')?.dataset?.spin;
        globalThis.__antigravityHud.apply({
          ...baseMetrics,
          quota: {
            ...baseQuota,
            fetchedAtMs: manualBeforeMs,
            refreshAckId: 'other-window-id',
            refreshAckIds: [out.quotaManualRefresh?.id || '', 'other-window-id'],
          },
        }, location.pathname, 2);
        out.quotaManualRefreshAfterAck = globalThis.__antigravityHud.readState(2).quotaRefresh;
        out.quotaRefreshSpinAfterAck = pop.querySelector('.mb-qref-ico')?.dataset?.spin;

        // 6. Dispose cleans everything
        globalThis.__antigravityHud.dispose();
        out.afterDispose = {
          hasHost: Boolean(document.getElementById('antigravity-hud-host')),
          hasCtx: Boolean(document.getElementById('antigravity-hud-ctx')),
          hasGlobal: Boolean(globalThis.__antigravityHud),
        };
      } catch (err) {
        out.error = String(err?.stack || err);
      }
      document.getElementById('smoke-result').textContent = encodeURIComponent(JSON.stringify(out));
    })();
  </script>
</body>
</html>`;

  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });

  const profileDir = mkdtempSync(join(tmpdir(), 'agy-hud-smoke-'));
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const { stdout } = await execFileAsync(chrome, [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      `--user-data-dir=${profileDir}`,
      '--window-size=800,600',
      '--virtual-time-budget=3000',
      '--dump-dom',
      `http://127.0.0.1:${port}${convPath}`,
    ], { timeout: 20_000, maxBuffer: 4 * 1024 * 1024 });

    const match = stdout.match(/<pre id="smoke-result">([\s\S]*?)<\/pre>/);
    assert.ok(match, 'smoke-result element should be rendered');
    const res = JSON.parse(decodeURIComponent(match[1]));

    assert.equal(res.error, undefined, res.error);
    assert.equal(res.mountedEn, true);
    assert.equal(res.enFirstTurnText, 'Thinking…');
    assert.equal(res.enFirstTurnUnitHidden, true);
    assert.equal(res.enSingularTurns, '1 turn');
    assert.equal(res.enCacheLbl, 'Cache ');
    assert.ok(res.enFirstTurnPopText.includes('first reply completes'));
    assert.equal(res.autoSwitchedToZhText, '生成中…');
    assert.equal(res.autoSwitchedToEnText, 'Thinking…');

    assert.equal(res.mountedZh, true);
    assert.equal(res.hasHosts, true);
    assert.equal(res.initialTheme, 'dark');
    assert.equal(res.ctxInitialTheme, 'dark');
    assert.equal(res.hyphenatedLightTheme, 'light');
    assert.equal(res.darkThemeAgain, 'dark');

    assert.equal(res.zhFirstTurnText, '生成中…');
    assert.equal(res.zhFirstTurnStreaming, 'true');
    assert.equal(res.zhFirstTurnWaiting, 'true');
    assert.equal(res.staleFirstTurnText, '--');
    assert.equal(res.staleFirstTurnStreaming, 'false');
    assert.equal(res.staleFirstTurnWaiting, 'false');

    assert.equal(res.hasIdlePinBtn, true);
    assert.deepEqual(res.afterIdlePinClick, { pinnedAttr: 'true', hasUnpinBtn: true });
    assert.equal(res.afterUnpinClick, 'false');
    assert.equal(res.boundarySpeedText, '100');

    assert.equal(res.speedHoverMode, 'tip');
    assert.equal(res.speedHoverRole, 'tooltip');
    assert.equal(res.speedHoverAriaExpanded, 'false');
    assert.ok(res.speedHoverText.includes('148.2 tok/s') && res.speedHoverText.includes('4.50s'));
    assert.ok(!res.speedHoverText.includes('总耗时'), 'compact speed tip should not show full breakdown');
    assert.equal(res.totalHoverMode, 'tip');
    assert.ok(res.totalHoverText.includes('最近命中') && res.totalHoverText.includes('0%'));
    assert.equal(res.ctxHoverMode, 'tip');
    assert.ok(res.ctxHoverText.includes('176K') && res.ctxHoverText.includes('24K'));
    assert.equal(res.quotaHoverMode, 'detail');
    assert.equal(res.quotaHoverRole, 'dialog');
    assert.ok(res.quotaHoverText.includes('模型剩余额度'));
    assert.equal(res.speedClickMode, 'detail');

    assert.equal(res.normalSpeedText, '148');
    assert.equal(res.normalSpeedUnitHidden, false);
    assert.equal(res.speedAriaExpanded, 'true');
    assert.ok(res.normalSpeedPop.includes('148.2 tok/s'), 'normal speed popover should include exact decode speed');
    assert.ok(res.normalSpeedPop.includes('42.5 tok/s'), 'normal speed popover should include overall speed');
    assert.match(res.cacheBarText, /60%/);
    assert.ok(res.totalPopText.includes('60%'), 'cumulative popover should show cumulative 60%');
    assert.ok(res.totalPopText.includes('0%'), 'cumulative popover should show latest 0%');
    assert.ok(res.totalPopText.includes('累计回复'), 'zh cumulative popover should label reply tokens clearly');

    assert.equal(res.shortStreamBarSpeed, '18.4');
    assert.ok(res.shortStreamPop.includes('18.4 tok/s'), 'short stream popover should show overall speed');
    assert.ok(!res.shortStreamPop.includes('Decode Speed') && !res.shortStreamPop.includes('纯吐字速度'),
      'short stream popover should not mislabel overall speed as decode speed');

    assert.equal(res.compactShown, 'true');
    assert.equal(res.editorAfterCompactEmpty, '[/compact](slashCommand;compact)');
    assert.equal(res.editorAfterCompactPrepend, '[/compact](slashCommand;compact) continue task');
    assert.equal(res.editorAfterCompactDedupe, '[/compact](slashCommand;compact) continue task');
    assert.equal(res.editorAfterCompactDecoratorDedupe, 'iconcodecompact continue task');
    assert.equal(res.editorAfterNonCompactFilePill, '[/compact](slashCommand;compact) descriptioncompact.md check');

    assert.equal(typeof res.warmupPatch.id, 'string');
    assert.ok(res.warmupPatch.id.length > 0);
    assert.deepEqual(res.warmupPatch.patch, {
      enabled: true,
      pool: 'gemini',
      cadence: 'weekdays',
      activeStart: '00:00',
      activeEnd: '24:00',
    });
    assert.equal(res.warmupPatchAfterStaleAck?.id, res.warmupPatch.id, 'stale ackId must not clear newer pending patch');
    assert.equal(res.warmupPatchAfterAck, null);
    assert.ok(res.quotaRelayPopText.includes('接力中…'), 'quota popover should show inFlight relaying state');
    assert.ok(res.quotaRelayPopText.includes('Gemini 失败'), 'newer failed attempt should beat older success in latestRun');

    assert.equal(res.updDotHiddenWhenAvailable, false);
    assert.ok(res.updBoxText.includes('v1.1.0 → v1.2.0') && res.updBoxText.includes('立即更新'));
    assert.equal(typeof res.updateAction?.id, 'string');
    assert.deepEqual(res.updateAction?.action, { type: 'update-now' });
    assert.ok(res.updBoxWhileUpdating.includes('更新中…'));
    assert.equal(res.updateActionAfterAck, null);
    assert.equal(res.updDotHiddenAfterUpdate, true);
    assert.ok(res.updBoxAfterReload.includes('已切换至 v1.2.0'));

    assert.equal(res.verBtnInitial, 'v1.2.0');
    assert.deepEqual(res.checkAction?.action, { type: 'check-now' });
    assert.equal(res.verBtnChecking, '检查中…');
    assert.equal(res.verBtnUpToDate, '已是最新 ✓');

    assert.equal(res.quotaRefreshWhenFresh, null);
    assert.equal(typeof res.quotaRefreshWhenStale?.id, 'string');
    assert.equal(res.quotaRefreshWhenStale?.force, false);
    assert.ok(res.quotaAgeBtnText.includes('3分前') && res.quotaAgeBtnText.includes('↻'));
    assert.equal(res.quotaRefreshAfterAck, null);
    assert.equal(res.quotaManualRefresh?.force, true);
    assert.equal(res.quotaRefreshSpinAttr, 'true');
    assert.equal(res.quotaManualRefreshAfterAck, null);
    assert.equal(res.quotaRefreshSpinAfterAck, 'false');

    assert.deepEqual(res.afterDispose, { hasHost: false, hasCtx: false, hasGlobal: false });
  } finally {
    server.close();
    rmSync(profileDir, { recursive: true, force: true });
  }
});
