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

test('real-DOM smoke test: mounts HUD, updates theme/speed/cache/context, inserts /compact, and disposes cleanly', async t => {
  const chrome = findChromeBinary();
  if (!chrome) {
    t.skip('Chrome/Chromium binary not available');
    return;
  }

  const { code } = buildBarBundle(1);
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
        localStorage.clear();
        const mounted = ${code};
        out.mounted = mounted;
        const host = document.getElementById('antigravity-hud-host');
        const ctxHost = document.getElementById('antigravity-hud-ctx');
        out.hasHosts = Boolean(host && ctxHost && host.shadowRoot && ctxHost.shadowRoot);
        out.initialTheme = host?.dataset?.theme;
        out.ctxInitialTheme = ctxHost?.dataset?.theme;

        // Verify live theme attribute observer
        document.body.className = 'theme-standalone light';
        await new Promise(r => setTimeout(r, 30));
        out.lightTheme = host?.dataset?.theme;
        document.body.className = 'theme-standalone dark dark-theme';
        await new Promise(r => setTimeout(r, 30));
        out.darkThemeAgain = host?.dataset?.theme;

        const baseQuota = {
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

        // 1. First-turn waiting state
        globalThis.__antigravityHud.apply({
          turnsCount: 1,
          stepsCount: 1,
          requestCount: 0,
          lastStepEpochMs: Date.now(),
          sessionTotal: { total: 0, input: 0, cached: 0, uncached: 0, cacheHitPct: 0, thinking: 0, output: 0, totalOutput: 0 },
          context: { used: 0, max: 200000, pct: 0, reliable: true, compactedPending: false, preCompactPct: null, cached: 0, uncached: 0, cacheHitPct: 0, turn0: 0, read: 0, think: 0, write: 0 },
          speed: null,
          quota: baseQuota,
        }, location.pathname, 1);

        const speedVal = host.shadowRoot.querySelector('[data-el="speedVal"]');
        const speedSeg = host.shadowRoot.querySelector('.mb-seg[data-key="speed"]');
        const pop = host.shadowRoot.querySelector('[data-el="pop"]');
        out.firstTurnText = speedVal?.textContent;
        speedSeg.click();
        out.firstTurnPopText = pop.textContent.replace(/\\s+/g, ' ').trim();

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
        }, location.pathname, 1);

        out.normalSpeedText = speedVal?.textContent;
        out.normalSpeedPop = pop.textContent.replace(/\\s+/g, ' ').trim();
        out.cacheBarText = host.shadowRoot.querySelector('[data-el="cacheTxt"]')?.textContent;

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
        }, location.pathname, 1);
        speedSeg.click();
        out.shortStreamPop = pop.textContent.replace(/\\s+/g, ' ').trim();

        // 4. Inline /compact button auto-inserts into empty composer
        const compactBtn = ctxHost.shadowRoot.querySelector('[data-el="compact"]');
        out.compactShown = compactBtn?.dataset?.show;
        compactBtn.click();
        out.editorAfterCompact = document.getElementById('editor').textContent.trim();

        // 5. Dispose cleans everything
        globalThis.__antigravityHud.dispose();
        out.afterDispose = {
          hasHost: Boolean(document.getElementById('antigravity-hud-host')),
          hasCtx: Boolean(document.getElementById('antigravity-hud-ctx')),
          hasGlobal: Boolean(globalThis.__antigravityHud),
        };
      } catch (err) {
        out.error = String(err?.stack || err);
      }
      document.getElementById('smoke-result').textContent = JSON.stringify(out);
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
      '--virtual-time-budget=1500',
      '--dump-dom',
      `http://127.0.0.1:${port}${convPath}`,
    ], { timeout: 20_000, maxBuffer: 4 * 1024 * 1024 });

    const match = stdout.match(/<pre id="smoke-result">([\s\S]*?)<\/pre>/);
    assert.ok(match, 'smoke-result element should be rendered');
    const jsonText = match[1]
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');
    const res = JSON.parse(jsonText);

    assert.equal(res.error, undefined, res.error);
    assert.equal(res.mounted, true);
    assert.equal(res.hasHosts, true);
    assert.equal(res.initialTheme, 'dark');
    assert.equal(res.ctxInitialTheme, 'dark');
    assert.equal(res.lightTheme, 'light');
    assert.equal(res.darkThemeAgain, 'dark');

    assert.match(res.firstTurnText, /^(Thinking…|生成中…)$/);
    assert.match(res.firstTurnPopText, /first reply completes|首轮生成完成后/);

    assert.equal(res.normalSpeedText, '148.2 tok/s');
    assert.ok(res.normalSpeedPop.includes('148.2 tok/s'), 'normal speed popover should include decode speed');
    assert.ok(res.normalSpeedPop.includes('42.5 tok/s'), 'normal speed popover should include overall speed');
    assert.match(res.cacheBarText, /60%/);
    assert.ok(res.totalPopText.includes('60%'), 'cumulative popover should show cumulative 60%');
    assert.ok(res.totalPopText.includes('0%'), 'cumulative popover should show latest 0%');

    assert.ok(res.shortStreamPop.includes('18.4 tok/s'), 'short stream popover should show overall speed');
    assert.ok(!res.shortStreamPop.includes('Decode Speed') && !res.shortStreamPop.includes('纯吐字速度'),
      'short stream popover should not mislabel overall speed as decode speed');

    assert.equal(res.compactShown, 'true');
    assert.equal(res.editorAfterCompact, '/compact');

    assert.deepEqual(res.afterDispose, { hasHost: false, hasCtx: false, hasGlobal: false });
  } finally {
    server.close();
    rmSync(profileDir, { recursive: true, force: true });
  }
});
