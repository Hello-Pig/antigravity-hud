import { createHash } from 'node:crypto';

const DEFAULT_OWNER_TS = Date.now();

/**
 * In-page runtime injected into the Antigravity renderer via CDP.
 * Scheme A (Clear Hierarchy & 4-Tier Tactile Quota) — completely self-contained.
 */
function mountHud(ownerTs, bundleHash) {
  if (globalThis.__antigravityHud?.owner > ownerTs) return 'superseded';
  if (globalThis.__antigravityHud?.owner === ownerTs && globalThis.__antigravityHud?.hash === bundleHash) {
    return true;
  }
  globalThis.__antigravityHud?.dispose?.();
  globalThis.__agyMiniBar?.dispose?.();

  const I18N = {
    zh: {
      turnUnitSingle: '轮',
      turnUnit: '轮',
      cachePrefix: '缓存 ',
      ctxLabel: '上下文',
      fiveHoursLeftPrefix: '5h 剩',
      fiveHoursCritPrefix: '5h 仅剩',
      fiveHoursExhausted: '5h 已用尽',
      weeklyLeftPrefix: '周剩',
      weeklyExhausted: '周已用尽',
      cacheWindow: '缓存窗口（估算）',
      cacheLeft: '约剩 {m} 分',
      cacheExpired: '已过期',
      compactedNote: '压缩后估算值，下次请求后校准',
      preCompactNote: '压缩前',
      ctxUnreliable: '占用超过窗口上限，百分比不可信',
      fiveHoursFull: '5h 剩余',
      weeklyFull: '本周剩余',
      exhaustedText: '已用尽',
      speedTitle: '最近请求速度',
      streamSpeed: '纯吐字速度',
      overallSpeed: '含首字总速度',
      firstTurnWaiting: '生成中…',
      firstTurnHint: '首轮生成完成后显示吐字速度与耗时拆分',
      ttft: '首字延迟',
      streaming: '流式生成',
      duration: '总耗时',
      thisOutput: '本次输出',
      thinkLabel: '思考',
      replyLabel: '回复',
      totalTitle: '本会话累计消耗',
      cumInput: '累计输入',
      cumCached: '缓存读取',
      latestCacheHit: '最近请求命中',
      cumThinking: '累计思考',
      cumReply: '累计回复',
      reqCount: '请求次数',
      ctxTitle: '上下文窗口',
      turn0: '首轮输入',
      read: '读取上下文',
      think: '思考',
      write: '回复输出',
      remLabel: '剩余可用',
      compactHint: '上下文接近上限，建议执行 /compact 压缩',
      compactLabel: '/compact',
      compactTitle: '在输入框开头插入 /compact 指令（无法填入时复制到剪贴板）',
      quotaTitle: '模型剩余额度',
      quotaJustNow: '刚刚',
      quotaMinAgo: '{m}分前',
      quotaHourAgo: '{h}时前',
      quotaRefreshTip: '点击刷新最新余额',
      activePool: '当前',
      langLabel: '显示语言',
      langAuto: '自动',
      copied: '已复制 ✓',
      inserted: '已填入 ✓',
      pinTip: '点击钉住浮层',
      unpinTip: '已钉住，点击取消',
      pinnedLabel: '已钉住',
      relayToggle: '自动接力',
      relayStandby: '待命',
      relayEnvDisabled: '已禁用',
      relayEnableLabel: '启用自动接力',
      relayNote: '5h 额度重置后自动续开，未用过的模型不触发',
      relayPoolLabel: '模型',
      relayPoolBoth: '双池',
      relayCadenceLabel: '周期',
      relayWeekdays: '工作日',
      relayDaily: '每天',
      relayWindowLabel: '时段',
      relayAllDay: '全天',
      relayNextAt: '{time} 自动续开',
      relayRunning: '接力中…',
      relayIdle: '未激活',
      relayLastPrefix: '上次：',
      relayFailed: '失败',
      updAvail: '发现新版本',
      updNow: '立即更新',
      updRetry: '重试更新',
      updUpdating: '更新中…',
      updRestarting: '已更新至 v{v}，正在重启生效…',
      updReload: '已切换至 v{v}，请在插件页关闭再开启生效',
      updDirty: '检测到本地改动，请手动更新',
      updManual: '非 Git 安装，请手动更新',
      updNotes: '更新日志',
      updCopyCmd: '复制命令',
      updDismiss: '忽略此版本',
      updCheckTip: '点击检查更新',
      updChecking: '检查中…',
      updUpToDate: '已是最新 ✓',
      updCheckFail: '检查失败',
      tipDecode: '纯吐字',
      tipOverall: '总速度',
      tipTtft: '首字',
      tipLatestHit: '最近命中',
      tipInput: '输入',
      tipReply: '回复',
      tipRem: '剩',
      tipUsed: '已用',
      tipOverLimit: '已超窗',
    },
    en: {
      turnUnitSingle: ' turn',
      turnUnit: ' turns',
      cachePrefix: 'Cache ',
      ctxLabel: 'Ctx',
      fiveHoursLeftPrefix: '5h',
      fiveHoursCritPrefix: '5h left',
      fiveHoursExhausted: '5h 0%',
      weeklyLeftPrefix: 'Wk',
      weeklyExhausted: 'Wk 0%',
      cacheWindow: 'Cache window (est.)',
      cacheLeft: '~{m} min left',
      cacheExpired: 'Expired',
      compactedNote: 'Post-compact estimate; recalibrates on next request',
      preCompactNote: 'Before compact',
      ctxUnreliable: 'Usage exceeds window limit; percentage unreliable',
      fiveHoursFull: '5h Left',
      weeklyFull: 'Weekly Left',
      exhaustedText: 'Exhausted',
      speedTitle: 'Latest Request Speed',
      streamSpeed: 'Decode Speed',
      overallSpeed: 'Overall (incl. TTFT)',
      firstTurnWaiting: 'Thinking…',
      firstTurnHint: 'Speed and timing breakdown appear once the first reply completes.',
      ttft: 'TTFT',
      streaming: 'Streaming',
      duration: 'Duration',
      thisOutput: 'Output',
      thinkLabel: 'Think',
      replyLabel: 'Reply',
      totalTitle: 'Session Cumulative Usage',
      cumInput: 'Total Input',
      cumCached: 'Cached Read',
      latestCacheHit: 'Latest Hit',
      cumThinking: 'Total Think',
      cumReply: 'Total Reply',
      reqCount: 'Requests',
      ctxTitle: 'Context Window',
      turn0: 'Initial',
      read: 'Read',
      think: 'Think',
      write: 'Write',
      remLabel: 'Remaining',
      compactHint: 'Context nearly full — consider /compact',
      compactLabel: '/compact',
      compactTitle: 'Insert /compact at the start of the composer (copies to clipboard on fallback)',
      quotaTitle: 'Remaining Model Quotas',
      quotaJustNow: 'Just now',
      quotaMinAgo: '{m}m ago',
      quotaHourAgo: '{h}h ago',
      quotaRefreshTip: 'Click to refresh quota',
      activePool: 'Active',
      langLabel: 'Language',
      langAuto: 'Auto',
      copied: 'Copied ✓',
      inserted: 'Inserted ✓',
      pinTip: 'Click to pin popover',
      unpinTip: 'Pinned, click to unpin',
      pinnedLabel: 'Pinned',
      relayToggle: 'Auto Relay',
      relayStandby: 'Standby',
      relayEnvDisabled: 'Disabled',
      relayEnableLabel: 'Enable auto relay',
      relayNote: 'Auto-restarts active pools after 5h reset.',
      relayPoolLabel: 'Pool',
      relayPoolBoth: 'Both',
      relayCadenceLabel: 'Days',
      relayWeekdays: 'Weekdays',
      relayDaily: 'Daily',
      relayWindowLabel: 'Hours',
      relayAllDay: '24h',
      relayNextAt: 'At {time}',
      relayRunning: 'Relaying…',
      relayIdle: 'Idle',
      relayLastPrefix: 'Last: ',
      relayFailed: 'failed',
      updAvail: 'Update available',
      updNow: 'Update now',
      updRetry: 'Retry',
      updUpdating: 'Updating…',
      updRestarting: 'Updated to v{v} — restarting…',
      updReload: 'Switched to v{v} — toggle plugin to reload',
      updDirty: 'Local changes detected — update manually',
      updManual: 'Manual install — update manually',
      updNotes: 'Release notes',
      updCopyCmd: 'Copy command',
      updDismiss: 'Dismiss',
      updCheckTip: 'Click to check for updates',
      updChecking: 'Checking…',
      updUpToDate: 'Up to date ✓',
      updCheckFail: 'Check failed',
      tipDecode: 'Decode',
      tipOverall: 'Overall',
      tipTtft: 'TTFT',
      tipLatestHit: 'Latest',
      tipInput: 'In',
      tipReply: 'Reply',
      tipRem: 'left',
      tipUsed: 'Used',
      tipOverLimit: 'over limit',
    },
  };

  const normalizeHudLang = raw => {
    const code = String(raw || '').trim().replace(/_/g, '-').toLowerCase();
    if (!code) return null;
    return /^zh(?:$|-)/.test(code) ? 'zh' : 'en';
  };

  const detectHostLang = () => {
    let uiLang = '';
    try {
      uiLang = globalThis.chrome?.i18n?.getUILanguage?.() || '';
    } catch {}
    const candidates = [
      uiLang,
      document.documentElement?.lang || '',
      navigator?.language || '',
      navigator?.languages?.[0] || '',
    ];
    for (const c of candidates) {
      const resolved = normalizeHudLang(c);
      if (resolved) return resolved;
    }
    return 'en';
  };

  const readSavedLangPref = () => {
    try {
      const v = localStorage.getItem('antigravity_hud_lang') ?? localStorage.getItem('agy_mini_bar_lang');
      if (v === 'auto' || v === 'en' || v === 'zh') return v;
    } catch {}
    return 'auto';
  };

  const initialLangPref = readSavedLangPref();

  const state = {
    owner: ownerTs,
    hash: bundleHash,
    data: null,
    path: location.pathname,
    pinnedKey: null,
    hoverKey: null,
    anchorEl: null,
    ctxInlineMounted: false,
    disposed: false,
    hoverTimer: null,
    hideTimer: null,
    liveTimer: null,
    resetTimer: null,
    compactTimer: null,
    observerTimer: null,
    compactCopiedUntil: 0,
    compactLockUntil: 0,
    compactFeedback: 'copied',
    relayOpen: false,
    warmupSeq: 0,
    pendingWarmupPatch: null,
    warmupOptimistic: null,
    updateSeq: 0,
    pendingUpdateAction: null,
    updateOptimistic: null,
    updateCopiedUntil: 0,
    updateCopyTimer: null,
    updateCheckTimer: null,
    quotaRefreshSeq: 0,
    pendingQuotaRefresh: null,
    lastQuotaRefreshEmitMs: 0,
    quotaRefreshing: false,
    quotaRefreshTimer: null,
    lastPopKey: null,
    lastPopHtml: '',
    lastModelName: '',
    langPref: initialLangPref,
    lang: initialLangPref === 'auto' ? detectHostLang() : initialLangPref,
  };

  const syncHostLang = () => {
    if (state.langPref !== 'auto') return false;
    const next = detectHostLang();
    if (next !== state.lang) {
      state.lang = next;
      return true;
    }
    return false;
  };

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  const fmtTok = n => {
    const v = Number(n || 0);
    if (!Number.isFinite(v) || v <= 0) return '0';
    if (v >= 1_000_000) return (v / 1_000_000).toFixed(v >= 10_000_000 ? 1 : 2).replace(/\.0+$/, '').replace(/(\.\d)0$/, '$1') + 'M';
    if (v >= 1_000) return (v / 1_000).toFixed(v >= 100_000 ? 0 : 1).replace(/\.0$/, '') + 'K';
    return String(Math.round(v));
  };

  const fmtSec = s => {
    if (!Number.isFinite(s) || s < 0) return '--';
    return s >= 10 ? `${s.toFixed(1)}s` : `${s.toFixed(2)}s`;
  };

  const fmtBarSpeed = tps => (Number(tps.toFixed(1)) >= 100 ? String(Math.round(tps)) : tps.toFixed(1));
  const fmtTurns = (n, t) => `${n}${Number(n) === 1 ? t.turnUnitSingle : t.turnUnit}`;

  const fmtReset = (iso, lang) => {
    if (!iso) return '';
    const ms = new Date(iso).getTime() - Date.now();
    if (!Number.isFinite(ms)) return '';
    if (ms <= 0) return lang === 'zh' ? '即将重置' : 'soon';
    const totalMin = Math.ceil(ms / 60_000);
    const d = Math.floor(totalMin / 1440);
    const h = Math.floor((totalMin % 1440) / 60);
    const m = totalMin % 60;
    if (lang === 'zh') {
      if (d > 0) return h > 0 ? `${d}天${h}时` : `${d}天`;
      if (h > 0) return m > 0 ? `${h}时${m}分` : `${h}时`;
      return `${m}分`;
    }
    if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`;
    if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
    return `${m}m`;
  };

  const detectDarkTheme = () => {
    const cls = `${document.documentElement?.className || ''} ${document.body?.className || ''}`;
    const tokens = new Set(cls.toLowerCase().split(/\s+/).filter(Boolean));
    if (tokens.has('dark') || tokens.has('theme-dark') || tokens.has('dark-theme')) return true;
    if (tokens.has('light') || tokens.has('theme-light') || tokens.has('light-theme')) return false;
    const scheme = String(document.documentElement?.dataset?.theme || document.body?.dataset?.theme || '').trim().toLowerCase();
    if (scheme === 'dark' || scheme === 'theme-dark') return true;
    if (scheme === 'light' || scheme === 'theme-light') return false;
    return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
  };

  const FIRST_TURN_WAIT_MS = 300_000;
  const isWaitingFirstTurn = d => {
    if (!d || d.speed || !(d.turnsCount > 0) || d.requestCount !== 0 || !d.lastStepEpochMs) return false;
    const elapsed = Date.now() - d.lastStepEpochMs;
    return elapsed >= 0 && elapsed < FIRST_TURN_WAIT_MS;
  };

  const quotaTier = pct => (pct <= 0 ? 'empty' : pct <= 10 ? 'crit' : pct <= 25 ? 'warn' : 'ok');
  const quotaBarColor = pct => (pct <= 10 ? '#ef4444' : pct <= 25 ? '#f59e0b' : '#10b981');
  const quotaTextColor = pct => (pct <= 10 ? 'var(--hud-crit-txt, #dc2626)' : pct <= 25 ? 'var(--hud-warn-txt, #d97706)' : 'var(--hud-ok-txt, #059669)');
  const ctxColor = (pct, variant = 'text') => (pct >= 90 ? (variant === 'icon' ? '#ef4444' : 'var(--hud-crit-txt, #dc2626)') : pct >= 75 ? (variant === 'icon' ? '#f59e0b' : 'var(--hud-warn-txt, #d97706)') : 'currentColor');
  const speedRatio = tps => (!Number.isFinite(tps) || tps <= 0 ? 0 : Math.max(0, Math.min(1, Math.pow(tps / 1600, 0.65))));
  const speedGaugeColor = tps => (tps >= 960 ? '#f59e0b' : tps >= 400 ? '#0ea5e9' : tps >= 80 ? '#10b981' : 'currentColor');

  const findComposerBox = () => {
    let best = null;
    let bestWidth = 0;
    for (const el of document.querySelectorAll('[id="antigravity.agentSidePanelInputBox"], .surface-composer')) {
      if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const r = el.getBoundingClientRect();
      if (r.height <= 0 || Math.min(r.bottom, window.innerHeight) <= Math.max(r.top, 0)) continue;
      const w = Math.min(r.right, window.innerWidth) - Math.max(r.left, 0);
      if (w > bestWidth) {
        best = el;
        bestWidth = w;
      }
    }
    return best;
  };

  const MODEL_TEXT_RE = /\b(claude|opus|sonnet|gpt|gemini|neon|carbon|argon|hydrogen|flash|orchestrator)\b/i;

  const readActiveModelName = box => {
    const scope = box || document;
    const primary = scope.querySelector('button[data-testid="model-selector-trigger"]')
      || document.querySelector('.agy-composer-footer button[data-testid="model-selector-trigger"]')
      || scope.querySelector('button[data-testid*="model"]');
    if (primary?.textContent?.trim()) return primary.textContent.trim();

    const containers = [scope, document.querySelector('.agy-composer-footer')].filter(Boolean);
    for (const c of containers) {
      for (const btn of c.querySelectorAll('button')) {
        const txt = (btn.textContent || '').trim();
        if (txt && txt.length <= 64 && MODEL_TEXT_RE.test(txt)) return txt;
      }
    }
    return '';
  };

  const matchActivePool = (groups = [], modelName = '') => {
    if (!groups.length) return null;
    const baseName = String(modelName || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim().toLowerCase();
    if (baseName) {
      const exactGroup = groups.find(g => g.modelsInGroup && g.modelsInGroup.includes(baseName));
      if (exactGroup) return exactGroup;

      const token = baseName.split(/[\s/]+/).find(part => part.length >= 4 && !['gemini', 'model', 'claude'].includes(part));
      if (token) {
        const byTok = groups.find(g => g.modelsInGroup?.includes(token) || g.rawName?.includes(token));
        if (byTok) return byTok;
      }
      if (/\b(claude|opus|sonnet|gpt)\b/i.test(baseName)) {
        const cg = groups.find(g => g.rawName?.includes('claude') || g.rawName?.includes('gpt'));
        if (cg) return cg;
      }
      if (/\b(gemini|orchestrator|neon|carbon|argon|hydrogen|flash)\b/i.test(baseName)) {
        const gm = groups.find(g => g.rawName?.includes('gemini'));
        if (gm) return gm;
      }
    }
    return groups[0];
  };

  const findModelTrigger = box => {
    const scope = box || document;
    return scope.querySelector('button[data-testid="model-selector-trigger"]')
      || scope.querySelector('button[data-testid*="model"]')
      || document.querySelector('.agy-composer-footer button[data-testid="model-selector-trigger"]');
  };

  // Clean up any leftover hosts from legacy agy-mini-bar builds during migration
  document.getElementById('agy-mini-bar-host')?.remove();
  document.getElementById('agy-mini-bar-ctx')?.remove();
  document.getElementById('agy-mini-bar-q5')?.remove();

  let host = document.getElementById('antigravity-hud-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'antigravity-hud-host';
    host.style.cssText = 'display:block;width:100%;position:relative;z-index:20;';
  }
  const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });

  let ctxHost = document.getElementById('antigravity-hud-ctx');
  if (!ctxHost) {
    ctxHost = document.createElement('div');
    ctxHost.id = 'antigravity-hud-ctx';
    ctxHost.style.cssText = 'display:none;align-items:center;flex-shrink:0;margin-right:4px;vertical-align:middle;';
  }
  const ctxShadow = ctxHost.shadowRoot || ctxHost.attachShadow({ mode: 'open' });

  const GAUGE_R = 6.7;
  const GAUGE_L = (260 / 360) * 2 * Math.PI * GAUGE_R;

  const CTX_SVG_HTML = `
    <svg class="mb-ctx-stack" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path class="mb-ctx-page" data-el="ctxPage" d="M3.2 1.25 H9.8 L13.1 4.55 V13.55 A1.2 1.2 0 0 1 11.9 14.75 H3.2 A1.2 1.2 0 0 1 2 13.55 V2.45 A1.2 1.2 0 0 1 3.2 1.25 Z" fill="currentColor" fill-opacity="0.05" stroke="currentColor" stroke-width="1.1" stroke-opacity="0.48" stroke-linejoin="round"/>
      <path class="mb-ctx-page" data-el="ctxFold" d="M9.8 1.25 V3.65 A0.9 0.9 0 0 0 10.7 4.55 H13.1" fill="none" stroke="currentColor" stroke-width="1.05" stroke-opacity="0.38" stroke-linejoin="round"/>
      <line x1="4.1" y1="4.2" x2="8.5" y2="4.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-opacity="0.14"/>
      <line x1="4.1" y1="6.7" x2="11.0" y2="6.7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-opacity="0.14"/>
      <line x1="4.1" y1="9.2" x2="11.0" y2="9.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-opacity="0.14"/>
      <line x1="4.1" y1="11.7" x2="9.7" y2="11.7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-opacity="0.14"/>
      <line class="mb-ctx-ink" data-ctx-line="0" data-len="4.4" x1="4.1" y1="4.2" x2="8.5" y2="4.2" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-dasharray="4.4" stroke-dashoffset="4.4" stroke-opacity="0"/>
      <line class="mb-ctx-ink" data-ctx-line="1" data-len="6.9" x1="4.1" y1="6.7" x2="11.0" y2="6.7" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-dasharray="6.9" stroke-dashoffset="6.9" stroke-opacity="0"/>
      <line class="mb-ctx-ink" data-ctx-line="2" data-len="6.9" x1="4.1" y1="9.2" x2="11.0" y2="9.2" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-dasharray="6.9" stroke-dashoffset="6.9" stroke-opacity="0"/>
      <line class="mb-ctx-ink" data-ctx-line="3" data-len="5.6" x1="4.1" y1="11.7" x2="9.7" y2="11.7" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-dasharray="5.6" stroke-dashoffset="5.6" stroke-opacity="0"/>
    </svg>
  `;

  const Q5_PILL_HTML = `
    <span class="mb-q5-pill" data-el="q5Pill" data-tier="ok">
      <span class="mb-q5-lbl" data-el="q5Lbl">5h 剩</span>
      <span class="mb-q5-pct mb-num" data-el="q5Pct">100%</span>
      <span class="mb-q5-reset mb-num" data-el="q5Reset" hidden></span>
      <span class="mb-q5-track" aria-hidden="true"><span class="mb-q5-fill" data-el="q5Fill"></span></span>
    </span>
  `;

  const THEME_VARS_CSS = `
      :host {
        --hud-fg: var(--foreground, #18181b);
        --hud-ok-txt: #059669;
        --hud-warn-txt: #d97706;
        --hud-crit-txt: #dc2626;
        --hud-warn-lbl: #b45309;
        --hud-crit-lbl: #be123c;
        --hud-muted: color-mix(in srgb, var(--foreground, #71717a) 58%, transparent);
        --hud-subval: color-mix(in srgb, var(--hud-fg) 78%, transparent);
        --hud-pill-hi: color-mix(in srgb, #ffffff 22%, transparent);
        --hud-pop-shadow:
          0 0 0 0.5px color-mix(in srgb, var(--foreground, #71717a) 8%, transparent),
          0 10px 28px -6px rgba(0, 0, 0, 0.16),
          0 2px 6px -1px rgba(0, 0, 0, 0.06);
      }
      :host([data-theme="dark"]) {
        --hud-fg: var(--foreground, #e4e4e7);
        --hud-ok-txt: #34d399;
        --hud-warn-txt: #fbbf24;
        --hud-crit-txt: #f87171;
        --hud-warn-lbl: #fcd34d;
        --hud-crit-lbl: #fda4af;
        --hud-muted: color-mix(in srgb, var(--hud-fg) 66%, transparent);
        --hud-subval: color-mix(in srgb, var(--hud-fg) 86%, transparent);
        --hud-pill-hi: rgba(255, 255, 255, 0.09);
        --hud-pop-shadow:
          inset 0 0.5px 0 rgba(255, 255, 255, 0.08),
          0 0 0 0.5px rgba(255, 255, 255, 0.07),
          0 16px 36px -8px rgba(0, 0, 0, 0.45),
          0 4px 10px -2px rgba(0, 0, 0, 0.28);
      }
  `;

  const SHARED_INLINE_CSS = `
      * { box-sizing: border-box; }
      .mb-num {
        font-variant-numeric: tabular-nums;
      }
      .mb-mono {
        font-family: ui-monospace, "SF Mono", Menlo, Monaco, Consolas, monospace;
        font-variant-numeric: tabular-nums;
      }
      .mb-seg {
        display: inline-flex;
        align-items: center;
        gap: 4.5px;
        border-radius: 6px;
        cursor: pointer;
        white-space: nowrap;
        outline: none;
        user-select: none;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif;
        font-variant-numeric: tabular-nums;
        color: color-mix(in srgb, var(--foreground, #71717a) 68%, transparent);
        transition: background-color 0.14s ease, color 0.14s ease, transform 0.1s ease;
      }
      .mb-seg:focus-visible {
        box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--foreground, #71717a) 35%, transparent);
      }
      @media (prefers-reduced-motion: no-preference) {
        .mb-seg:active,
        .mb-compact:active { transform: scale(0.98); }
      }
      .mb-val {
        color: color-mix(in srgb, var(--hud-fg) 90%, transparent);
        font-weight: 550;
      }
      .mb-subval {
        color: var(--hud-subval);
        font-weight: 500;
      }
      .mb-unit {
        font-size: 10px;
        opacity: 0.6;
        margin-left: -2px;
      }
      .mb-unit[hidden] { display: none; }
      .mb-sep { opacity: 0.55; }
  `;

  const SHARED_CTX_CSS = `
      .mb-ctx-stack {
        width: 15px;
        height: 15px;
        display: block;
        flex-shrink: 0;
      }
      .mb-ctx-page {
        transition: stroke 0.25s ease, stroke-opacity 0.25s ease;
      }
      .mb-ctx-ink {
        transition: stroke-dashoffset 0.35s cubic-bezier(0.22, 1, 0.36, 1), stroke-opacity 0.2s ease, stroke 0.25s ease;
      }
      .mb-compact {
        display: none;
        align-items: center;
        padding: 0 6px;
        height: 18px;
        border: 1px solid color-mix(in srgb, #ef4444 28%, transparent);
        border-radius: 5px;
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 10px;
        font-weight: 600;
        background: color-mix(in srgb, #ef4444 12%, transparent);
        color: var(--hud-crit-txt, #ef4444);
        cursor: pointer;
        white-space: nowrap;
        flex-shrink: 0;
        transition: background-color 0.14s ease, border-color 0.14s ease, transform 0.1s ease;
      }
      .mb-compact:hover {
        background: color-mix(in srgb, #ef4444 20%, transparent);
        border-color: color-mix(in srgb, #ef4444 45%, transparent);
      }
      .mb-compact[data-show="true"] { display: inline-flex; }
      @media (prefers-reduced-motion: reduce) {
        .mb-ctx-page, .mb-ctx-ink { transition: none; }
      }
  `;

  const SHARED_Q5_CSS = `
      .mb-q5-pill {
        position: relative;
        overflow: hidden;
        display: inline-flex;
        align-items: center;
        gap: 4.5px;
        height: 20px;
        padding: 0 6.5px;
        border-radius: 5px;
        border: 1px solid color-mix(in srgb, var(--foreground, #71717a) 12%, transparent);
        background: color-mix(in srgb, var(--foreground, #71717a) 5.5%, transparent);
        box-shadow: inset 0 1px 0 var(--hud-pill-hi);
        transition: background-color 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
      }
      .mb-q5-pill[hidden] { display: none; }
      .mb-q5-pill > * {
        position: relative;
        z-index: 1;
      }
      .mb-q5-track {
        position: absolute !important;
        left: 0;
        right: 0;
        bottom: 0;
        height: 2px;
        background: color-mix(in srgb, var(--foreground, #71717a) 10%, transparent);
        z-index: 0 !important;
        pointer-events: none;
      }
      .mb-q5-fill {
        display: block;
        height: 100%;
        width: 0%;
        transition: width 0.35s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.25s ease;
      }
      .mb-q5-lbl {
        font-size: 10.5px;
        font-weight: 500;
        color: color-mix(in srgb, var(--foreground, #71717a) 72%, transparent);
      }
      .mb-q5-lbl[hidden] { display: none; }
      .mb-q5-pct {
        font-size: 11px;
        font-weight: 600;
        color: var(--hud-fg);
      }
      .mb-q5-reset {
        font-size: 10px;
        font-weight: 500;
        color: color-mix(in srgb, var(--hud-crit-lbl, #be123c) 88%, var(--foreground, #71717a));
      }
      .mb-q5-reset[hidden] { display: none; }
      .mb-q5-pill[data-tier="warn"] {
        background: color-mix(in srgb, #f59e0b 11%, transparent);
        border-color: color-mix(in srgb, #f59e0b 30%, transparent);
      }
      .mb-q5-pill[data-tier="warn"] .mb-q5-lbl { color: color-mix(in srgb, var(--hud-warn-lbl, #b45309) 88%, var(--foreground, #18181b)); }
      .mb-q5-pill[data-tier="warn"] .mb-q5-pct { color: var(--hud-warn-txt, #d97706); font-weight: 650; }
      .mb-q5-pill[data-tier="crit"] {
        background: linear-gradient(180deg, color-mix(in srgb, #f43f5e 14%, transparent), color-mix(in srgb, #e11d48 9%, transparent));
        border-color: color-mix(in srgb, #f43f5e 38%, transparent);
        box-shadow: inset 0 1px 0 var(--hud-pill-hi), 0 1px 3px rgba(225, 29, 72, 0.12);
      }
      .mb-q5-pill[data-tier="crit"] .mb-q5-lbl { color: color-mix(in srgb, var(--hud-crit-lbl, #be123c) 85%, var(--foreground, #18181b)); }
      .mb-q5-pill[data-tier="crit"] .mb-q5-pct { color: var(--hud-crit-txt, #dc2626); font-weight: 700; }
      .mb-q5-pill[data-tier="empty"] {
        background: linear-gradient(180deg, color-mix(in srgb, #ef4444 18%, transparent), color-mix(in srgb, #dc2626 12%, transparent));
        border-color: color-mix(in srgb, #ef4444 45%, transparent);
        box-shadow: inset 0 1px 0 var(--hud-pill-hi), 0 1px 4px rgba(220, 38, 38, 0.16);
      }
      .mb-q5-pill[data-tier="empty"] .mb-q5-lbl { color: var(--hud-crit-txt, #dc2626); font-weight: 650; }
      .mb-q5-pill[data-tier="empty"] .mb-q5-pct { display: none; }
      @media (prefers-reduced-motion: reduce) {
        .mb-q5-fill { transition: none; }
      }
  `;

  ctxShadow.innerHTML = `
    <style>
      :host { all: initial; display: inline-flex; align-items: center; }
      ${THEME_VARS_CSS}
      ${SHARED_INLINE_CSS}
      ${SHARED_CTX_CSS}
      .mb-ctx-wrap {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .mb-seg-ctx-inline {
        height: 22px;
        padding: 0 5.5px;
        font-size: 11px;
        line-height: 16px;
      }
      .mb-seg-ctx-inline:hover,
      .mb-seg-ctx-inline[data-active="true"] {
        background: color-mix(in srgb, var(--foreground, #71717a) 8%, transparent);
        color: var(--foreground, #18181b);
      }
    </style>
    <div class="mb-ctx-wrap">
      <div class="mb-seg mb-seg-ctx-inline" data-key="ctx" tabindex="0" role="button" aria-haspopup="dialog" aria-expanded="false">
        ${CTX_SVG_HTML}
        <span class="mb-val mb-num" data-el="ctxPct">0%</span>
      </div>
      <button type="button" class="mb-compact" data-el="compact" title="/compact">/compact</button>
    </div>
  `;

  shadow.innerHTML = `
    <style>
      :host { all: initial; display: block; width: 100%; }
      ${THEME_VARS_CSS}
      * { box-sizing: border-box; }
      .mb-host-inner {
        container-type: inline-size;
        width: 100%;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif;
        font-variant-numeric: tabular-nums;
        user-select: none;
      }
      .mb-num {
        font-variant-numeric: tabular-nums;
      }
      .mb-mono {
        font-family: ui-monospace, "SF Mono", Menlo, Monaco, Consolas, monospace;
        font-variant-numeric: tabular-nums;
      }
      .mb-wrap {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: space-between;
        height: 28px;
        padding: 3px 12px 0;
        font-size: 11px;
        line-height: 16px;
        color: var(--hud-muted);
        overflow: hidden;
        white-space: nowrap;
      }
      .mb-wrap[hidden] {
        display: none;
      }
      .mb-wrap[data-solo="true"] {
        justify-content: center;
      }
      .mb-wrap[data-solo="true"] .mb-group-left {
        display: none;
      }
      .mb-group {
        display: flex;
        align-items: center;
        min-width: 0;
        gap: 2px;
      }
      .mb-seg {
        display: inline-flex;
        align-items: center;
        gap: 4.5px;
        padding: 2px 6px;
        border-radius: 6px;
        cursor: pointer;
        white-space: nowrap;
        outline: none;
        transition: background-color 0.14s ease, color 0.14s ease, transform 0.1s ease;
      }
      .mb-seg[hidden] { display: none; }
      .mb-seg:hover,
      .mb-seg[data-active="true"] {
        background: color-mix(in srgb, var(--foreground, #71717a) 8%, transparent);
        color: var(--foreground, #18181b);
      }
      .mb-seg:focus-visible {
        box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--foreground, #71717a) 35%, transparent);
      }
      @media (prefers-reduced-motion: no-preference) {
        .mb-seg:active,
        .mb-compact:active { transform: scale(0.98); }
      }
      .mb-val {
        color: color-mix(in srgb, var(--hud-fg) 90%, transparent);
        font-weight: 550;
      }
      .mb-subval {
        color: var(--hud-subval);
        font-weight: 500;
      }
      .mb-unit {
        font-size: 10px;
        opacity: 0.6;
        margin-left: -2px;
      }
      .mb-unit[hidden] { display: none; }
      .mb-sep { opacity: 0.55; }
      .mb-div {
        width: 1px;
        height: 11px;
        background: color-mix(in srgb, var(--foreground, #71717a) 13%, transparent);
        flex-shrink: 0;
      }
      .mb-div[hidden] { display: none; }
      .mb-gauge {
        width: 17px;
        height: 15px;
        display: block;
        flex-shrink: 0;
        overflow: visible;
      }
      .mb-gauge-arc {
        transition: stroke 0.3s ease;
      }
      .mb-gauge-needle {
        transform-origin: 9px 8.8px;
        will-change: transform;
      }
      .mb-gauge[data-streaming="true"] .mb-gauge-hub {
        fill: #10b981;
      }
      @keyframes mbHubPulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.35; }
      }
      @media (prefers-reduced-motion: no-preference) {
        .mb-gauge[data-waiting="true"] .mb-gauge-hub {
          animation: mbHubPulse 1.8s ease-in-out infinite;
        }
      }
      ${SHARED_CTX_CSS}

      /* Tactile 4-tier 5h Quota Pill — elevated half a step above quiet surrounding metrics */
      .mb-seg-quota {
        padding: 1.5px 4px;
        gap: 6px;
      }
      ${SHARED_Q5_CSS}
      .mb-q5-pill { height: 19px; }

      .mb-qwk-sub {
        font-size: 10.5px;
        opacity: 0.78;
      }

      /* Size-aware responsive collapsing (never wraps to 2 lines) */
      @media (max-width: 580px) {
        .mb-turns, .mb-ctx-lbl, .mb-seg-total, .mb-div-total { display: none; }
      }
      @supports (container-type: inline-size) {
        @media (max-width: 580px) {
          .mb-turns, .mb-ctx-lbl, .mb-seg-total, .mb-div-total { display: inline; }
        }
        @container (max-width: 580px) {
          .mb-turns, .mb-ctx-lbl { display: none; }
        }
        @container (max-width: 460px) {
          .mb-qwk-sub { display: none; }
        }
        @container (max-width: 400px) {
          .mb-seg-total, .mb-div-total { display: none; }
        }
      }

      /* Top-layer popover with smooth macOS spring entry, exit & switch glide */
      .mb-pop {
        position: fixed;
        inset: auto;
        margin: 0;
        z-index: 999999;
        width: min(312px, calc(100vw - 24px));
        padding: 12px 14px;
        border-radius: 12px;
        border: 1px solid color-mix(in srgb, var(--foreground, #71717a) 11%, transparent);
        background: color-mix(in srgb, var(--card, #ffffff) 94%, transparent);
        backdrop-filter: blur(20px);
        -webkit-backdrop-filter: blur(20px);
        box-shadow: var(--hud-pop-shadow);
        color: var(--hud-fg);
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
        font-size: 12px;
        line-height: 1.45;
        font-variant-numeric: tabular-nums;
        opacity: 0;
        transition-property: opacity, transform, display, overlay;
        transition-duration: 0.12s;
        transition-timing-function: ease-out;
        transition-behavior: allow-discrete;
      }
      .mb-pop[data-switching="true"] {
        transition-property: opacity, transform, left, top, display, overlay;
        transition-duration: 0.16s, 0.16s, 0.12s, 0.12s, 0.12s, 0.12s;
        transition-timing-function: cubic-bezier(0.2, 0, 0, 1);
      }
      .mb-pop[data-pinned="true"] {
        border-color: color-mix(in srgb, var(--foreground, #71717a) 22%, transparent);
      }
      .mb-pop[data-mode="tip"] {
        width: max-content;
        max-width: min(300px, calc(100vw - 24px));
        padding: 5px 10px;
        border-radius: 8px;
        font-size: 11px;
        line-height: 1.35;
        white-space: nowrap;
        pointer-events: none;
      }
      .mb-tip-line {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        white-space: nowrap;
      }
      .mb-tip-k { opacity: 0.68; }
      .mb-tip-v { font-weight: 600; }
      .mb-tip-sep { opacity: 0.35; }
      @media (prefers-reduced-motion: no-preference) {
        .mb-pop { transform: translateY(4px) scale(0.98); }
      }
      @media (prefers-reduced-motion: reduce) {
        .mb-pop,
        .mb-pop[data-switching="true"] {
          transition-property: opacity, display, overlay;
          transition-duration: 0.08s;
        }
      }
      .mb-pop[data-fallback="true"]:not([data-fallback-open="true"]) { display: none; }
      :is(.mb-pop:popover-open, .mb-pop[data-fallback-open="true"]):where(:not([data-closing])) {
        display: block;
        opacity: 1;
        transition-duration: 0.18s;
        transition-timing-function: cubic-bezier(0.16, 1, 0.3, 1);
        @starting-style { opacity: 0; }
        @media (prefers-reduced-motion: no-preference) {
          transform: translateY(0) scale(1);
          @starting-style { transform: translateY(4px) scale(0.98); }
        }
      }

      .mb-pop-title {
        font-weight: 600;
        font-size: 12px;
        margin-bottom: 8px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
      }
      .mb-pop-title > span:first-child {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .mb-pop-title-r { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; }
      .mb-pop-sub { font-weight: 400; font-size: 11px; opacity: 0.65; white-space: nowrap; }
      .mb-pin-btn {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        flex-shrink: 0;
        white-space: nowrap;
        border: none;
        padding: 1.5px 6px;
        border-radius: 999px;
        font: inherit;
        font-size: 10px;
        font-weight: 500;
        background: color-mix(in srgb, var(--foreground, #71717a) 10%, transparent);
        color: color-mix(in srgb, var(--foreground, #71717a) 78%, transparent);
        cursor: pointer;
        transition: background-color 0.14s ease, color 0.14s ease;
      }
      .mb-pin-btn:hover {
        background: color-mix(in srgb, var(--foreground, #71717a) 16%, transparent);
        color: var(--foreground, #18181b);
      }
      .mb-pin-btn svg { width: 10px; height: 10px; }
      .mb-pin-idle {
        padding: 2.5px 4px;
        background: transparent;
        opacity: 0.4;
      }
      .mb-pin-idle:hover {
        opacity: 0.95;
        background: color-mix(in srgb, var(--foreground, #71717a) 10%, transparent);
      }
      .mb-qref-btn {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        border: none;
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: 10px;
        font-weight: 400;
        padding: 1.5px 5px;
        border-radius: 999px;
        opacity: 0.48;
        cursor: pointer;
        white-space: nowrap;
        transition: opacity 0.14s ease, background-color 0.14s ease;
      }
      .mb-qref-btn:hover:not(:disabled) {
        opacity: 0.95;
        background: color-mix(in srgb, var(--foreground, #71717a) 10%, transparent);
      }
      .mb-qref-btn:disabled { cursor: default; opacity: 0.72; }
      .mb-qref-ico { display: inline-block; line-height: 1; }
      @keyframes mbSpin { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: no-preference) {
        .mb-qref-ico[data-spin="true"] { animation: mbSpin 0.8s linear infinite; }
      }
      .mb-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 2.5px 0;
        gap: 12px;
        font-size: 11.5px;
      }
      .mb-k { opacity: 0.72; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
      .mb-v { font-weight: 500; white-space: nowrap; }
      .mb-swatch { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
      .mb-bar-track {
        height: 5px;
        width: 100%;
        border-radius: 999px;
        background: color-mix(in srgb, var(--foreground, #71717a) 10%, transparent);
        overflow: hidden;
        display: flex;
        gap: 1.5px;
        margin: 4px 0 8px;
      }
      .mb-bar-seg {
        height: 100%;
        border-radius: 2px;
        transition: width 0.28s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .mb-pool { padding: 7px 0; border-top: 1px solid color-mix(in srgb, var(--foreground, #71717a) 9%, transparent); }
      .mb-pool:first-of-type { border-top: none; padding-top: 0; }
      .mb-pool-head { display: flex; justify-content: space-between; align-items: center; font-weight: 600; margin-bottom: 5px; font-size: 11.5px; }
      .mb-badge { font-size: 10px; font-weight: 500; padding: 1px 6px; border-radius: 999px; background: color-mix(in srgb, #10b981 14%, transparent); color: var(--hud-ok-txt, #059669); }
      .mb-qrow { display: grid; grid-template-columns: 64px 1fr minmax(108px, auto); align-items: center; gap: 10px; font-size: 11px; margin: 4px 0; }
      .mb-qlabel { opacity: 0.74; white-space: nowrap; }
      .mb-qbar { height: 4px; border-radius: 999px; background: color-mix(in srgb, var(--foreground, #71717a) 11%, transparent); overflow: hidden; }
      .mb-qfill { height: 100%; border-radius: 999px; transition: width 0.28s cubic-bezier(0.22, 1, 0.36, 1); }
      .mb-qval { text-align: right; white-space: nowrap; }
      .mb-pop-foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-top: 10px;
        padding-top: 9px;
        border-top: 1px solid color-mix(in srgb, var(--foreground, #71717a) 10%, transparent);
      }
      .mb-foot-lbl { font-size: 11px; opacity: 0.65; white-space: nowrap; }
      .mb-seg-ctrl {
        display: inline-flex;
        align-items: center;
        padding: 2px;
        border-radius: 7px;
        background: color-mix(in srgb, var(--foreground, #71717a) 8%, transparent);
      }
      .mb-seg-opt {
        border: 1px solid transparent;
        background: transparent;
        color: color-mix(in srgb, var(--foreground, #71717a) 68%, transparent);
        font: inherit;
        font-size: 11px;
        font-weight: 500;
        padding: 2.5px 9px;
        border-radius: 5px;
        cursor: pointer;
        white-space: nowrap;
        transition: background-color 0.14s ease, color 0.14s ease, box-shadow 0.14s ease, border-color 0.14s ease;
      }
      .mb-seg-opt:hover { color: var(--foreground, #18181b); }
      .mb-seg-opt[data-active="true"] {
        background: color-mix(in srgb, var(--foreground, #71717a) 10%, var(--card, #ffffff));
        border-color: color-mix(in srgb, var(--foreground, #71717a) 10%, transparent);
        color: var(--foreground, #18181b);
        font-weight: 600;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
      }
      .mb-warn-note {
        margin-top: 6px;
        padding: 4px 7px;
        border-radius: 6px;
        font-size: 11px;
        background: color-mix(in srgb, #ef4444 12%, transparent);
        color: var(--hud-crit-txt, #ef4444);
      }
      .mb-hint-note {
        font-size: 11px;
        opacity: 0.74;
        line-height: 1.45;
      }
      .mb-relay-box {
        margin-top: 8px;
        padding-top: 8px;
        border-top: 1px solid color-mix(in srgb, var(--foreground, #71717a) 10%, transparent);
      }
      .mb-relay-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 4px 8px;
        border-radius: 7px;
        border: 1px solid color-mix(in srgb, var(--foreground, #71717a) 12%, transparent);
        background: color-mix(in srgb, var(--foreground, #71717a) 4.5%, transparent);
        transition: background-color 0.14s ease, border-color 0.14s ease;
      }
      .mb-relay-head:hover {
        background: color-mix(in srgb, var(--foreground, #71717a) 8%, transparent);
        border-color: color-mix(in srgb, var(--foreground, #71717a) 22%, transparent);
      }
      .mb-relay-toggle {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        border: none;
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: 11px;
        font-weight: 500;
        padding: 1px 0;
        cursor: pointer;
        opacity: 0.92;
        text-align: left;
      }
      .mb-relay-toggle:hover { opacity: 1; }
      .mb-relay-toggle-r {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 10.5px;
        opacity: 0.72;
        white-space: nowrap;
      }
      .mb-relay-panel {
        margin-top: 7px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .mb-relay-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 11px;
      }
      .mb-switch {
        position: relative;
        width: 28px;
        height: 16px;
        border-radius: 999px;
        border: none;
        padding: 0;
        background: color-mix(in srgb, var(--foreground, #71717a) 22%, transparent);
        cursor: pointer;
        flex-shrink: 0;
        transition: background-color 0.16s ease;
      }
      .mb-switch[aria-checked="true"] { background: #10b981; }
      .mb-switch:disabled { opacity: 0.45; cursor: not-allowed; }
      .mb-switch-knob {
        position: absolute;
        top: 2px;
        left: 2px;
        width: 12px;
        height: 12px;
        border-radius: 50%;
        background: #ffffff;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.22);
        transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .mb-switch[aria-checked="true"] .mb-switch-knob { transform: translateX(12px); }
      .mb-relay-note {
        font-size: 10px;
        line-height: 1.4;
        opacity: 0.6;
        margin-top: -2px;
      }
      .mb-relay-chip {
        border: 1px solid color-mix(in srgb, var(--foreground, #71717a) 14%, transparent);
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: 10px;
        padding: 2px 6.5px;
        border-radius: 5px;
        cursor: pointer;
        opacity: 0.8;
        transition: background-color 0.14s ease, border-color 0.14s ease, opacity 0.14s ease;
      }
      .mb-relay-chip:hover { opacity: 1; background: color-mix(in srgb, var(--foreground, #71717a) 7%, transparent); }
      .mb-relay-chip[data-active="true"] {
        opacity: 1;
        border-color: color-mix(in srgb, #10b981 48%, transparent);
        background: color-mix(in srgb, #10b981 12%, transparent);
        color: var(--hud-ok-txt, #059669);
        font-weight: 600;
      }
      .mb-relay-range {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .mb-relay-input {
        width: 52px;
        padding: 2.5px 4px;
        border-radius: 5px;
        border: 1px solid color-mix(in srgb, var(--foreground, #71717a) 18%, transparent);
        background: color-mix(in srgb, var(--foreground, #71717a) 4%, transparent);
        color: inherit;
        font-size: 10.5px;
        text-align: center;
        outline: none;
      }
      .mb-relay-input:focus { border-color: color-mix(in srgb, #10b981 60%, transparent); }
      .mb-relay-status {
        padding: 6px 8px;
        border-radius: 7px;
        background: color-mix(in srgb, var(--foreground, #71717a) 4.5%, transparent);
        border: 1px solid color-mix(in srgb, var(--foreground, #71717a) 9%, transparent);
        display: flex;
        flex-direction: column;
        gap: 3px;
        font-size: 10.5px;
      }
      .mb-relay-srow {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .mb-relay-last {
        margin-top: 2px;
        padding-top: 4px;
        border-top: 1px solid color-mix(in srgb, var(--foreground, #71717a) 8%, transparent);
        font-size: 10px;
        opacity: 0.66;
      }
      .mb-upd-dot {
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: #0ea5e9;
        flex-shrink: 0;
        margin-left: 2px;
      }
      .mb-upd-box {
        margin-top: 8px;
        padding: 7px 9px;
        border-radius: 8px;
        border: 1px solid color-mix(in srgb, #0ea5e9 34%, transparent);
        background: color-mix(in srgb, #0ea5e9 8%, transparent);
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .mb-upd-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 11px;
      }
      .mb-upd-title {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-weight: 600;
        min-width: 0;
      }
      .mb-upd-ver {
        font-weight: 500;
        opacity: 0.72;
        font-size: 10.5px;
        white-space: nowrap;
      }
      .mb-upd-dismiss {
        border: none;
        background: transparent;
        color: inherit;
        opacity: 0.5;
        cursor: pointer;
        padding: 0 3px;
        font-size: 13px;
        line-height: 1;
        border-radius: 4px;
        transition: opacity 0.14s ease, background-color 0.14s ease;
      }
      .mb-upd-dismiss:hover {
        opacity: 0.95;
        background: color-mix(in srgb, var(--foreground, #71717a) 10%, transparent);
      }
      .mb-upd-actions {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
      }
      .mb-upd-btn {
        border: 1px solid color-mix(in srgb, #0ea5e9 52%, transparent);
        background: color-mix(in srgb, #0ea5e9 16%, transparent);
        color: inherit;
        font: inherit;
        font-size: 10.5px;
        font-weight: 600;
        padding: 2.5px 8px;
        border-radius: 6px;
        cursor: pointer;
        transition: background-color 0.14s ease, opacity 0.14s ease;
      }
      .mb-upd-btn:hover:not(:disabled) {
        background: color-mix(in srgb, #0ea5e9 26%, transparent);
      }
      .mb-upd-btn:disabled { opacity: 0.6; cursor: default; }
      .mb-upd-link {
        border: 1px solid color-mix(in srgb, var(--foreground, #71717a) 16%, transparent);
        background: transparent;
        color: inherit;
        text-decoration: none;
        font: inherit;
        font-size: 10.5px;
        padding: 2.5px 7px;
        border-radius: 6px;
        cursor: pointer;
        opacity: 0.8;
        transition: opacity 0.14s ease, background-color 0.14s ease;
      }
      .mb-upd-link:hover {
        opacity: 1;
        background: color-mix(in srgb, var(--foreground, #71717a) 8%, transparent);
      }
      .mb-upd-msg {
        font-size: 10.5px;
        line-height: 1.4;
      }
      .mb-upd-ok { color: var(--hud-ok-txt, #059669); font-weight: 500; }
      .mb-upd-err { color: var(--hud-warn-txt, #d97706); }
      .mb-foot-l {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .mb-ver-btn {
        border: none;
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: 10px;
        padding: 1.5px 5px;
        border-radius: 5px;
        opacity: 0.46;
        cursor: pointer;
        white-space: nowrap;
        transition: opacity 0.14s ease, background-color 0.14s ease, color 0.14s ease;
      }
      .mb-ver-btn:hover:not(:disabled) {
        opacity: 0.92;
        background: color-mix(in srgb, var(--foreground, #71717a) 9%, transparent);
      }
      .mb-ver-btn:disabled { cursor: default; opacity: 0.65; }
      .mb-ver-btn[data-state="ok"] { opacity: 0.95; color: var(--hud-ok-txt, #059669); font-weight: 500; }
      .mb-ver-btn[data-state="err"] { opacity: 0.95; color: var(--hud-warn-txt, #d97706); }
      .mb-ver-static { font-size: 10px; opacity: 0.42; white-space: nowrap; }
    </style>
    <div class="mb-host-inner">
      <div class="mb-wrap" data-el="wrap" data-solo="false">
        <div class="mb-group mb-group-left">
          <div class="mb-seg" data-key="speed" tabindex="0" role="button" aria-haspopup="dialog" aria-expanded="false" hidden>
            <svg class="mb-gauge" data-el="gauge" data-streaming="false" data-waiting="false" viewBox="0 0 18 16" aria-hidden="true">
              <path d="M 3.87 13.11 A 6.7 6.7 0 1 1 14.13 13.11" fill="none" stroke="currentColor" stroke-opacity="0.22" stroke-width="1.7" stroke-linecap="round"/>
              <path class="mb-gauge-arc" data-el="gaugeArc" d="M 3.87 13.11 A 6.7 6.7 0 1 1 14.13 13.11" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-dasharray="${GAUGE_L.toFixed(2)}" stroke-dashoffset="${GAUGE_L.toFixed(2)}" stroke-opacity="0"/>
              <g class="mb-gauge-needle" data-el="gaugeNeedle" style="transform:rotate(-126deg)">
                <line x1="9" y1="8.8" x2="9" y2="3.3" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"/>
              </g>
              <circle class="mb-gauge-hub" data-el="gaugeHub" cx="9" cy="8.8" r="1.45" fill="currentColor"/>
            </svg>
            <span class="mb-val mb-num" data-el="speedVal">--</span>
            <span class="mb-unit" data-el="speedUnit" hidden>tok/s</span>
            <span class="mb-turns"><span class="mb-sep">·</span> <span data-el="turns">--</span></span>
          </div>
          <span class="mb-div mb-div-total" data-el="divTotal" hidden></span>
          <div class="mb-seg mb-seg-total" data-key="total" tabindex="0" role="button" aria-haspopup="dialog" aria-expanded="false" hidden>
            <span data-el="cacheTxt"><span data-el="cacheLbl">缓存 </span><span class="mb-num mb-subval" data-el="cachePct">0%</span></span>
            <span class="mb-sep">·</span>
            <span class="mb-num mb-subval" data-el="totalVal">0</span>
          </div>
        </div>
        <div class="mb-group">
          <div class="mb-seg" data-key="ctx" tabindex="0" role="button" aria-haspopup="dialog" aria-expanded="false" hidden>
            ${CTX_SVG_HTML}
            <span class="mb-ctx-lbl" data-el="ctxLbl">上下文</span>
            <span class="mb-val mb-num" data-el="ctxPct">0%</span>
          </div>
          <button type="button" class="mb-compact" data-el="compact" title="/compact">/compact</button>
          <span class="mb-div" data-el="divQuota" hidden></span>
          <div class="mb-seg mb-seg-quota" data-key="quota" tabindex="0" role="button" aria-haspopup="dialog" aria-expanded="false" hidden>
            ${Q5_PILL_HTML}
            <span class="mb-qwk-sub mb-num" data-el="qWk"></span>
            <span class="mb-upd-dot" data-el="updDot" hidden></span>
          </div>
        </div>
      </div>
    </div>
    <div class="mb-pop" data-el="pop" popover="manual" role="dialog"></div>
  `;

  const el = name => shadow.querySelector(`[data-el="${name}"]`);
  const segEl = key => shadow.querySelector(`.mb-seg[data-key="${key}"]`);
  const popEl = el('pop');
  const hasNativePopover = typeof popEl.showPopover === 'function';
  if (!hasNativePopover) popEl.setAttribute('data-fallback', 'true');

  let supportsDisplayTransition;
  const canTransitionDisplay = () => {
    if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
    if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
      return false;
    }
    const probe = document.createElement('div');
    probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
    document.body.appendChild(probe);
    getComputedStyle(probe).display;
    probe.style.display = 'none';
    supportsDisplayTransition = getComputedStyle(probe).display === 'block';
    probe.remove();
    return supportsDisplayTransition;
  };
  const supportsTopLayerExit = () => Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
  const isPopOpen = () => (hasNativePopover ? popEl.matches(':popover-open') : popEl.getAttribute('data-fallback-open') === 'true');

  const closePopover = async () => {
    state.relayOpen = false;
    popEl.dataset.pinned = 'false';
    if (!isPopOpen()) return;
    popEl.dataset.switching = 'false';
    if (!supportsTopLayerExit()) {
      popEl.setAttribute('data-closing', '');
      const anims = popEl.getAnimations({ subtree: true });
      if (anims.length > 0) {
        await Promise.race([
          Promise.allSettled(anims.map(a => a.finished)),
          new Promise(r => setTimeout(r, 250)),
        ]);
      }
      if (!popEl.hasAttribute('data-closing')) return;
      popEl.removeAttribute('data-closing');
    }
    if (hasNativePopover) {
      try { popEl.hidePopover(); } catch {}
    } else {
      popEl.removeAttribute('data-fallback-open');
    }
    state.lastPopKey = null;
    state.lastPopHtml = '';
  };

  const openPopover = () => {
    popEl.removeAttribute('data-closing');
    if (hasNativePopover) {
      if (!popEl.matches(':popover-open')) {
        try { popEl.showPopover(); } catch {}
      }
    } else {
      popEl.setAttribute('data-fallback-open', 'true');
    }
  };

  const fmtLocalClock = ms => {
    if (!Number.isFinite(ms) || ms <= 0) return '';
    const dt = new Date(ms);
    if (!Number.isFinite(dt.getTime())) return '';
    return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  };

  const getEffectiveWarmupCfg = d => ({
    enabled: false,
    pool: 'both',
    cadence: 'weekdays',
    activeStart: '08:00',
    activeEnd: '22:00',
    ...(d?.autoWarmup?.config || {}),
    ...(state.warmupOptimistic || {}),
  });

  const emitWarmupPatch = partial => {
    const next = { ...getEffectiveWarmupCfg(state.data), ...partial };
    state.warmupSeq += 1;
    const id = `${Date.now()}-${state.warmupSeq}-${Math.random().toString(36).slice(2, 6)}`;
    state.warmupOptimistic = next;
    state.pendingWarmupPatch = { id, patch: next };
    refreshPopover();
  };

  const getEffectiveUpdate = d => {
    const base = d?.update || {};
    const opt = state.updateOptimistic || {};
    const status = opt.status || base.status || 'idle';
    const checking = Boolean(opt.checking || base.checking);
    const dismissed = Boolean(
      base.dismissed || (opt.dismissedVersion && base.latestVersion && opt.dismissedVersion === base.latestVersion),
    );
    return {
      ...base,
      status,
      checking,
      dismissed,
      hasUpdate: Boolean(base.hasUpdate && !dismissed),
    };
  };

  const emitUpdateAction = (action, optimistic = null) => {
    state.updateSeq += 1;
    const id = `${Date.now()}-${state.updateSeq}-${Math.random().toString(36).slice(2, 6)}`;
    state.updateOptimistic = optimistic;
    state.pendingUpdateAction = { id, action };
    render();
  };

  const isClockStr = (s, allow24 = false) => {
    const m = String(s || '').trim().match(/^([01]?\d|2[0-4]):([0-5]\d)$/);
    if (!m) return false;
    const hh = Number(m[1]);
    return hh < 24 || (allow24 && hh === 24 && m[2] === '00');
  };

  const clampPct = v => Math.max(0, Math.min(100, Math.round(v)));
  const resolveSessionCacheHitPct = d => {
    if (Number.isFinite(d?.sessionTotal?.cacheHitPct)) return clampPct(d.sessionTotal.cacheHitPct);
    if (d?.sessionTotal) {
      const inp = Number(d.sessionTotal.input || 0);
      const cached = Number(d.sessionTotal.cached || 0);
      return inp > 0 ? clampPct((cached / inp) * 100) : 0;
    }
    return Number.isFinite(d?.context?.cacheHitPct) ? clampPct(d.context.cacheHitPct) : 0;
  };

  function buildTooltipHtml(key) {
    const d = state.data;
    const t = I18N[state.lang];
    if (!d) return '';

    if (key === 'speed') {
      if (d.speed) {
        const sp = d.speed;
        if (sp.streamTps != null) {
          return `<span class="mb-tip-line mb-num"><span class="mb-tip-k">${t.tipDecode}</span><span class="mb-tip-v">${sp.streamTps.toFixed(1)} tok/s</span><span class="mb-tip-sep">·</span><span class="mb-tip-k">${t.tipTtft}</span><span class="mb-tip-v">${fmtSec(sp.ttft)}</span></span>`;
        }
        return `<span class="mb-tip-line mb-num"><span class="mb-tip-k">${t.tipOverall}</span><span class="mb-tip-v">${sp.tps.toFixed(1)} tok/s</span><span class="mb-tip-sep">·</span><span class="mb-tip-v">${fmtSec(sp.duration)}</span></span>`;
      }
      if (isWaitingFirstTurn(d)) {
        return `<span class="mb-tip-line"><span class="mb-tip-k">${t.firstTurnWaiting}</span></span>`;
      }
      return '';
    }

    if (key === 'total' && d.sessionTotal) {
      const st = d.sessionTotal;
      const parts = [];
      if (d.requestCount > 0 && d.context?.used > 0) {
        const latestCachePct = Number.isFinite(d.context?.cacheHitPct) ? clampPct(d.context.cacheHitPct) : 0;
        parts.push(`<span class="mb-tip-k">${t.tipLatestHit}</span><span class="mb-tip-v">${latestCachePct}%</span>`);
      }
      if (d.lastStepEpochMs && /gemini|claude/i.test(state.lastModelName || '')) {
        const leftMs = 300_000 - (Date.now() - d.lastStepEpochMs);
        const cacheTxt = leftMs > 0 ? t.cacheLeft.replace('{m}', String(Math.ceil(leftMs / 60_000))) : t.cacheExpired;
        parts.push(`<span class="${leftMs > 0 ? 'mb-tip-v' : 'mb-tip-k'}">${esc(cacheTxt)}</span>`);
      }
      if (!parts.length) {
        parts.push(`<span class="mb-tip-k">${t.tipInput}</span><span class="mb-tip-v">${fmtTok(st.input)}</span>`);
        parts.push(`<span class="mb-tip-k">${t.tipReply}</span><span class="mb-tip-v">${fmtTok(st.output)}</span>`);
      }
      return `<span class="mb-tip-line mb-num">${parts.join('<span class="mb-tip-sep">·</span>')}</span>`;
    }

    if (key === 'ctx' && d.context) {
      const c = d.context;
      const usedPrefix = c.compactedPending ? '≈' : '';
      if (c.max > 0) {
        if (!c.reliable) {
          return `<span class="mb-tip-line mb-num"><span class="mb-tip-v">${fmtTok(c.used)}</span><span class="mb-tip-k">/ ${fmtTok(c.max)}</span><span class="mb-tip-sep">·</span><span class="mb-tip-k">${t.tipOverLimit}</span></span>`;
        }
        const remTok = fmtTok(Math.max(0, c.max - c.used));
        const remHtml = state.lang === 'zh'
          ? `<span class="mb-tip-k">${t.tipRem}</span><span class="mb-tip-v">${remTok}</span>`
          : `<span class="mb-tip-v">${remTok}</span><span class="mb-tip-k">${t.tipRem}</span>`;
        return `<span class="mb-tip-line mb-num"><span class="mb-tip-v">${usedPrefix}${fmtTok(c.used)}</span><span class="mb-tip-k">/ ${fmtTok(c.max)}</span><span class="mb-tip-sep">·</span>${remHtml}</span>`;
      }
      return `<span class="mb-tip-line mb-num"><span class="mb-tip-k">${t.tipUsed}</span><span class="mb-tip-v">${usedPrefix}${fmtTok(c.used)}</span></span>`;
    }

    return '';
  }

  function buildPopoverHtml(key) {
    const d = state.data;
    const t = I18N[state.lang];
    if (!d) return '';
    const isPinned = state.pinnedKey === key;
    const svgPin = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>';
    const pinHtml = isPinned
      ? `<button type="button" class="mb-pin-btn" data-action="unpin" title="${esc(t.unpinTip)}">${svgPin}<span>${t.pinnedLabel}</span></button>`
      : `<button type="button" class="mb-pin-btn mb-pin-idle" data-action="pin" data-key="${esc(key)}" title="${esc(t.pinTip)}" aria-label="${esc(t.pinTip)}">${svgPin}</button>`;

    if (key === 'speed' && d.speed) {
      const sp = d.speed;
      const totDur = (sp.ttft || 0) + (sp.streaming || 0);
      const ttftPct = totDur > 0 ? Math.round((sp.ttft / totDur) * 100) : 0;
      const hasDecode = sp.streamTps != null;
      const headlineVal = hasDecode ? `${sp.streamTps.toFixed(1)} tok/s` : `${sp.tps.toFixed(1)} tok/s`;
      const overallVal = `${sp.tps.toFixed(1)} tok/s`;
      const speedRows = hasDecode
        ? `<div class="mb-row"><span class="mb-k">${t.streamSpeed}</span><span class="mb-v mb-num">${headlineVal}</span></div>
           <div class="mb-row"><span class="mb-k">${t.overallSpeed}</span><span class="mb-v mb-num">${overallVal}</span></div>`
        : `<div class="mb-row"><span class="mb-k">${t.overallSpeed}</span><span class="mb-v mb-num">${overallVal}</span></div>`;
      return `
        <div class="mb-pop-title"><span>${t.speedTitle}</span><span class="mb-pop-title-r"><span class="mb-pop-sub mb-num">${headlineVal}</span>${pinHtml}</span></div>
        <div class="mb-bar-track">
          <div class="mb-bar-seg" style="width:${ttftPct}%;background:#f59e0b"></div>
          <div class="mb-bar-seg" style="width:${100 - ttftPct}%;background:#10b981"></div>
        </div>
        ${speedRows}
        <div class="mb-row"><span class="mb-k"><i class="mb-swatch" style="background:#f59e0b"></i>${t.ttft}</span><span class="mb-v mb-num">${fmtSec(sp.ttft)} (${ttftPct}%)</span></div>
        <div class="mb-row"><span class="mb-k"><i class="mb-swatch" style="background:#10b981"></i>${t.streaming}</span><span class="mb-v mb-num">${fmtSec(sp.streaming)} (${100 - ttftPct}%)</span></div>
        <div class="mb-row"><span class="mb-k">${t.duration}</span><span class="mb-v mb-num">${fmtSec(sp.duration)}</span></div>
        <div class="mb-row"><span class="mb-k">${t.thisOutput}</span><span class="mb-v mb-num">${fmtTok(sp.output)} (${t.thinkLabel} ${fmtTok(sp.thinking)} / ${t.replyLabel} ${fmtTok(sp.reply)})</span></div>
      `;
    }

    if (key === 'speed' && isWaitingFirstTurn(d)) {
      return `
        <div class="mb-pop-title"><span>${t.speedTitle}</span><span class="mb-pop-title-r">${pinHtml}</span></div>
        <div class="mb-hint-note">${t.firstTurnHint}</div>
      `;
    }

    if (key === 'total' && d.sessionTotal) {
      const st = d.sessionTotal;
      const cumCachePct = resolveSessionCacheHitPct(d);
      const latestCachePct = Number.isFinite(d.context?.cacheHitPct) ? clampPct(d.context.cacheHitPct) : 0;
      const latestHitRow = d.requestCount > 0 && d.context?.used > 0
        ? `<div class="mb-row"><span class="mb-k">${t.latestCacheHit}</span><span class="mb-v mb-num"${latestCachePct === 0 ? ' style="opacity:0.6"' : ''}>${latestCachePct}%</span></div>`
        : '';
      let cacheRow = '';
      if (d.lastStepEpochMs && /gemini|claude/i.test(state.lastModelName || '')) {
        const leftMs = 300_000 - (Date.now() - d.lastStepEpochMs);
        const cacheTxt = leftMs > 0 ? t.cacheLeft.replace('{m}', String(Math.ceil(leftMs / 60_000))) : t.cacheExpired;
        cacheRow = `<div class="mb-row"><span class="mb-k">${t.cacheWindow}</span><span class="mb-v mb-num"${leftMs > 0 ? '' : ' style="opacity:0.6"'}>${cacheTxt}</span></div>`;
      }
      return `
        <div class="mb-pop-title"><span>${t.totalTitle}</span><span class="mb-pop-title-r"><span class="mb-pop-sub mb-num">${fmtTok(st.total)} tok</span>${pinHtml}</span></div>
        <div class="mb-row"><span class="mb-k">${t.cumInput}</span><span class="mb-v mb-num">${fmtTok(st.input)}</span></div>
        <div class="mb-row"><span class="mb-k">${t.cumCached}</span><span class="mb-v mb-num" style="color:var(--hud-ok-txt, #059669)">${fmtTok(st.cached)} (${cumCachePct}%)</span></div>
        ${latestHitRow}
        ${cacheRow}
        <div class="mb-row"><span class="mb-k">${t.cumThinking}</span><span class="mb-v mb-num">${fmtTok(st.thinking)}</span></div>
        <div class="mb-row"><span class="mb-k">${t.cumReply}</span><span class="mb-v mb-num">${fmtTok(st.output)}</span></div>
        <div class="mb-row"><span class="mb-k">${t.reqCount}</span><span class="mb-v mb-num">${d.requestCount}</span></div>
      `;
    }

    if (key === 'ctx' && d.context) {
      const c = d.context;
      const trusted = c.max > 0 && c.used <= c.max;
      const denom = trusted ? c.max : Math.max(c.used, 1);
      const w = val => ((val / denom) * 100).toFixed(2) + '%';
      const rem = trusted ? fmtTok(Math.max(0, c.max - c.used)) : '--';
      const pctTxt = Number.isFinite(c.pct) ? `${c.compactedPending ? '≈' : ''}${c.pct}%` : '--';
      const ctxNote = c.compactedPending
        ? `<div class="mb-warn-note" style="background:color-mix(in srgb,currentColor 8%,transparent);color:inherit">${t.compactedNote}${Number.isFinite(c.preCompactPct) ? ` (${t.preCompactNote} ${c.preCompactPct}%)` : ''}</div>`
        : (!trusted && c.used > 0 ? `<div class="mb-warn-note">${t.ctxUnreliable}</div>` : '');
      return `
        <div class="mb-pop-title"><span>${t.ctxTitle}</span><span class="mb-pop-title-r"><span class="mb-pop-sub mb-num">${pctTxt} · ${fmtTok(c.used)} / ${c.max > 0 ? fmtTok(c.max) : '--'}</span>${pinHtml}</span></div>
        <div class="mb-bar-track">
          <div class="mb-bar-seg" style="width:${w(c.turn0)};background:#6366f1"></div>
          <div class="mb-bar-seg" style="width:${w(c.read)};background:#38bdf8"></div>
          <div class="mb-bar-seg" style="width:${w(c.think)};background:#a855f7"></div>
          <div class="mb-bar-seg" style="width:${w(c.write)};background:#10b981"></div>
        </div>
        <div class="mb-row"><span class="mb-k"><i class="mb-swatch" style="background:#6366f1"></i>${t.turn0}</span><span class="mb-v mb-num">${fmtTok(c.turn0)}</span></div>
        <div class="mb-row"><span class="mb-k"><i class="mb-swatch" style="background:#38bdf8"></i>${t.read}</span><span class="mb-v mb-num">${fmtTok(c.read)}</span></div>
        <div class="mb-row"><span class="mb-k"><i class="mb-swatch" style="background:#a855f7"></i>${t.think}</span><span class="mb-v mb-num">${fmtTok(c.think)}</span></div>
        <div class="mb-row"><span class="mb-k"><i class="mb-swatch" style="background:#10b981"></i>${t.write}</span><span class="mb-v mb-num">${fmtTok(c.write)}</span></div>
        <div class="mb-row" style="border-top:1px solid color-mix(in srgb,currentColor 10%,transparent);margin-top:4px;padding-top:5px;">
          <span class="mb-k">${t.remLabel}</span><span class="mb-v mb-num">${rem}</span>
        </div>
        ${ctxNote}
        ${Number.isFinite(c.pct) && c.pct >= 85 ? `<div class="mb-warn-note">${t.compactHint}</div>` : ''}
      `;
    }

    if (key === 'quota' && d.quota?.groups?.length) {
      const activePool = matchActivePool(d.quota.groups, state.lastModelName);
      const poolsHtml = d.quota.groups.map(g => {
        const isCurrent = activePool && g.rawName === activePool.rawName;
        const rows = g.buckets.map(b => {
          const label = b.window === '5h' ? t.fiveHoursFull : b.window === 'weekly' ? t.weeklyFull : esc(b.window);
          const reset = fmtReset(b.resetTime, state.lang);
          const resetTxt = reset ? (state.lang === 'zh' ? reset : `${reset} left`) : '';
          const fillCol = quotaBarColor(b.pctLeft);
          const txtCol = quotaTextColor(b.pctLeft);
          const pctStr = b.pctLeft === 0 ? `${t.exhaustedText} 0%` : `${b.pctLeft}%`;
          return `
            <div class="mb-qrow">
              <span class="mb-qlabel">${label}</span>
              <div class="mb-qbar"><div class="mb-qfill" style="width:${b.pctLeft}%;background:${fillCol}"></div></div>
              <span class="mb-qval mb-num"><strong style="color:${txtCol}">${pctStr}</strong>${resetTxt ? ` <span style="opacity:0.6;font-size:10px">(${esc(resetTxt)})</span>` : ''}</span>
            </div>
          `;
        }).join('');
        return `
          <div class="mb-pool">
            <div class="mb-pool-head"><span>${esc(g.title)}</span>${isCurrent ? `<span class="mb-badge">${t.activePool}</span>` : ''}</div>
            ${rows}
          </div>
        `;
      }).join('');
      const aw = d.autoWarmup || {};
      const awCfg = getEffectiveWarmupCfg(d);
      const envOff = Boolean(aw.envDisabled);
      const relayActive = Boolean(awCfg.enabled && !envOff);
      const targetPools = awCfg.pool === 'both' ? ['claude', 'gemini'] : [awCfg.pool];
      const poolMap = aw.pools || {};

      const anyInFlight = targetPools.some(k => Boolean(poolMap[k]?.inFlight));
      const nextTriggerMs = targetPools
        .map(k => Number(poolMap[k]?.triggerAtMs) || 0)
        .filter(ms => ms > Date.now())
        .sort((a, b) => a - b)[0] || 0;

      const summaryTxt = envOff
        ? t.relayEnvDisabled
        : (!awCfg.enabled
          ? ''
          : (anyInFlight
            ? t.relayRunning
            : (nextTriggerMs ? fmtLocalClock(nextTriggerMs) : t.relayStandby)));

      const isAllDay = awCfg.activeStart === '00:00' && awCfg.activeEnd === '24:00';

      const poolStatusRows = targetPools.map(k => {
        const ps = poolMap[k] || {};
        const name = k === 'gemini' ? 'Gemini' : 'Claude';
        let txt = t.relayIdle;
        let colorStyle = 'opacity:0.62';
        if (ps.inFlight) {
          txt = t.relayRunning;
          colorStyle = 'color:var(--hud-ok-txt, #059669)';
        } else if (ps.triggerAtMs && ps.triggerAtMs > Date.now()) {
          txt = t.relayNextAt.replace('{time}', fmtLocalClock(ps.triggerAtMs));
          colorStyle = relayActive ? 'color:var(--hud-ok-txt, #059669);font-weight:500' : 'opacity:0.72';
        }
        return `<div class="mb-relay-srow"><span style="opacity:0.78">${name}</span><span class="mb-num" style="${colorStyle}">${esc(txt)}</span></div>`;
      }).join('');

      const latestRun = ['claude', 'gemini']
        .map(k => {
          const ps = poolMap[k] || {};
          return { key: k, ...ps, attemptAt: Number(ps.lastAttemptMs) || Number(ps.lastTriggeredMs) || 0 };
        })
        .filter(p => p.attemptAt > 0 || p.lastStatus === 'error' || p.lastStatus === 'no-model')
        .sort((a, b) => b.attemptAt - a.attemptAt)[0];
      const lastRunHtml = latestRun
        ? `<div class="mb-relay-last mb-num">${t.relayLastPrefix}${latestRun.attemptAt ? `${fmtLocalClock(latestRun.attemptAt)} ` : ''}${latestRun.key === 'gemini' ? 'Gemini' : 'Claude'} ${latestRun.lastStatus === 'ok' ? '✓' : esc(t.relayFailed)}</div>`
        : '';

      const relayBody = state.relayOpen ? `
        <div class="mb-relay-panel">
          <div class="mb-relay-note">${t.relayNote}</div>
          <div class="mb-relay-row">
            <span class="mb-foot-lbl">${t.relayPoolLabel}</span>
            <div class="mb-seg-ctrl">
              <button type="button" class="mb-seg-opt" data-action="set-relay-pool" data-pool="claude" data-active="${awCfg.pool === 'claude' ? 'true' : 'false'}">Claude</button>
              <button type="button" class="mb-seg-opt" data-action="set-relay-pool" data-pool="gemini" data-active="${awCfg.pool === 'gemini' ? 'true' : 'false'}">Gemini</button>
              <button type="button" class="mb-seg-opt" data-action="set-relay-pool" data-pool="both" data-active="${awCfg.pool === 'both' ? 'true' : 'false'}">${t.relayPoolBoth}</button>
            </div>
          </div>
          <div class="mb-relay-row">
            <span class="mb-foot-lbl">${t.relayCadenceLabel}</span>
            <div class="mb-seg-ctrl">
              <button type="button" class="mb-seg-opt" data-action="set-relay-cadence" data-cadence="weekdays" data-active="${awCfg.cadence === 'weekdays' ? 'true' : 'false'}">${t.relayWeekdays}</button>
              <button type="button" class="mb-seg-opt" data-action="set-relay-cadence" data-cadence="daily" data-active="${awCfg.cadence === 'daily' ? 'true' : 'false'}">${t.relayDaily}</button>
            </div>
          </div>
          <div class="mb-relay-row">
            <span class="mb-foot-lbl">${t.relayWindowLabel}</span>
            <div class="mb-relay-range">
              <input type="text" class="mb-relay-input mb-mono" data-el="relayStart" value="${esc(awCfg.activeStart)}" aria-label="${esc(t.relayWindowLabel)} start" />
              <span class="mb-sep">–</span>
              <input type="text" class="mb-relay-input mb-mono" data-el="relayEnd" value="${esc(awCfg.activeEnd)}" aria-label="${esc(t.relayWindowLabel)} end" />
              <button type="button" class="mb-relay-chip" data-action="set-relay-window" data-start="${isAllDay ? '08:00' : '00:00'}" data-end="${isAllDay ? '22:00' : '24:00'}" data-active="${isAllDay ? 'true' : 'false'}">${esc(t.relayAllDay)}</button>
            </div>
          </div>
          <div class="mb-relay-status">
            ${poolStatusRows}
            ${lastRunHtml}
          </div>
        </div>
      ` : '';
      const upd = getEffectiveUpdate(d);
      const showUpdCard = Boolean(
        upd.latestVersion && (upd.hasUpdate || ['updating', 'updated-restart', 'updated-reload', 'dirty-worktree', 'error'].includes(upd.status)),
      );
      let updateCardHtml = '';
      if (showUpdCard) {
        const canAutoUpdate = upd.installMode === 'git-clone' || upd.installMode === 'symlink-releases';
        const safeRelUrl = typeof upd.releaseUrl === 'string' && upd.releaseUrl.startsWith('https://github.com/')
          ? upd.releaseUrl
          : '';
        const notesHtml = safeRelUrl
          ? `<a class="mb-upd-link" href="${esc(safeRelUrl)}" target="_blank" rel="noopener noreferrer">${t.updNotes} ↗</a>`
          : '';
        const copiedActive = Date.now() < state.updateCopiedUntil;
        const copyCmdBtn = `<button type="button" class="mb-upd-link" data-action="copy-update-cmd">${copiedActive ? t.copied : t.updCopyCmd}</button>`;
        const showDismiss = upd.status === 'idle' || upd.status === 'dirty-worktree' || upd.status === 'error';
        const dismissHtml = showDismiss
          ? `<button type="button" class="mb-upd-dismiss" data-action="dismiss-update" title="${esc(t.updDismiss)}" aria-label="${esc(t.updDismiss)}">×</button>`
          : '';

        let bodyHtml = '';
        if (upd.status === 'updating') {
          bodyHtml = `<div class="mb-upd-actions"><button type="button" class="mb-upd-btn" disabled>${t.updUpdating}</button>${notesHtml}</div>`;
        } else if (upd.status === 'updated-restart') {
          bodyHtml = `<div class="mb-upd-msg mb-upd-ok">${esc(t.updRestarting.replace('{v}', upd.latestVersion))}</div>`;
        } else if (upd.status === 'updated-reload') {
          bodyHtml = `<div class="mb-upd-msg mb-upd-ok">${esc(t.updReload.replace('{v}', upd.latestVersion))}</div>`;
        } else if (upd.status === 'dirty-worktree' || !canAutoUpdate) {
          const hint = upd.status === 'dirty-worktree' ? t.updDirty : t.updManual;
          bodyHtml = `<div class="mb-upd-msg mb-upd-err">${esc(hint)}</div><div class="mb-upd-actions">${copyCmdBtn}${notesHtml}</div>`;
        } else if (upd.status === 'error') {
          bodyHtml = `${upd.error ? `<div class="mb-upd-msg mb-upd-err">${esc(upd.error)}</div>` : ''}<div class="mb-upd-actions"><button type="button" class="mb-upd-btn" data-action="run-update">${t.updRetry}</button>${copyCmdBtn}${notesHtml}</div>`;
        } else {
          bodyHtml = `<div class="mb-upd-actions"><button type="button" class="mb-upd-btn" data-action="run-update">${t.updNow}</button>${notesHtml}</div>`;
        }

        const verPair = upd.currentVersion
          ? `v${upd.currentVersion} → v${upd.latestVersion}`
          : `v${upd.latestVersion}`;
        updateCardHtml = `
          <div class="mb-upd-box" data-el="updBox">
            <div class="mb-upd-head">
              <span class="mb-upd-title"><i class="mb-upd-dot" style="margin-left:0"></i><span>${t.updAvail}</span><span class="mb-upd-ver mb-num">${esc(verPair)}</span></span>
              ${dismissHtml}
            </div>
            ${bodyHtml}
          </div>
        `;
      }
      let verFootHtml = '';
      if (upd.currentVersion) {
        const manualAge = upd.lastManualCheckMs ? (Date.now() - upd.lastManualCheckMs) : Infinity;
        const showRecentManual = !upd.hasUpdate && !upd.checking && manualAge >= 0 && manualAge < 3500;
        let verTxt = `v${upd.currentVersion}`;
        let verState = 'idle';
        if (upd.checking) {
          verTxt = t.updChecking;
          verState = 'checking';
        } else if (showRecentManual && upd.lastCheckResult === 'up-to-date') {
          verTxt = t.updUpToDate;
          verState = 'ok';
        } else if (showRecentManual && upd.lastCheckResult === 'error') {
          verTxt = t.updCheckFail;
          verState = 'err';
        }
        verFootHtml = upd.envDisabled
          ? `<span class="mb-ver-static mb-num">v${esc(upd.currentVersion)}</span>`
          : `<button type="button" class="mb-ver-btn mb-num" data-action="check-update" data-state="${verState}" title="${esc(t.updCheckTip)}" ${upd.checking ? 'disabled' : ''}>${esc(verTxt)}</button>`;
      }
      const fetchedAtMs = Number(d.quota?.fetchedAtMs) || 0;
      let qRefHtml = '';
      if (fetchedAtMs > 0) {
        const ageSec = Math.max(0, Math.floor((Date.now() - fetchedAtMs) / 1000));
        const ageTxt = ageSec < 60
          ? t.quotaJustNow
          : (ageSec < 3600
            ? t.quotaMinAgo.replace('{m}', String(Math.floor(ageSec / 60)))
            : t.quotaHourAgo.replace('{h}', String(Math.floor(ageSec / 3600))));
        qRefHtml = `<button type="button" class="mb-qref-btn mb-num" data-action="refresh-quota" title="${esc(t.quotaRefreshTip)}" aria-label="${esc(t.quotaRefreshTip)}" ${state.quotaRefreshing ? 'disabled' : ''}><span>${esc(ageTxt)}</span><span class="mb-qref-ico" data-spin="${state.quotaRefreshing ? 'true' : 'false'}">↻</span></button>`;
      }
      return `
        <div class="mb-pop-title"><span>${t.quotaTitle}</span><span class="mb-pop-title-r">${qRefHtml}${pinHtml}</span></div>
        ${poolsHtml}
        <div class="mb-relay-box">
          <div class="mb-relay-head">
            <button type="button" class="mb-relay-toggle" data-action="toggle-relay" aria-expanded="${state.relayOpen ? 'true' : 'false'}">
              <span>${t.relayToggle}</span>
              <span class="mb-relay-toggle-r">${summaryTxt ? `<span class="mb-num">${esc(summaryTxt)}</span>` : ''}<span>${state.relayOpen ? '▾' : '▸'}</span></span>
            </button>
            <button type="button" class="mb-switch" role="switch" data-action="toggle-relay-enabled" aria-checked="${relayActive ? 'true' : 'false'}" aria-label="${esc(t.relayEnableLabel)}" ${envOff ? 'disabled' : ''}>
              <span class="mb-switch-knob"></span>
            </button>
          </div>
          ${relayBody}
        </div>
        ${updateCardHtml}
        <div class="mb-pop-foot">
          <span class="mb-foot-l">
            <span class="mb-foot-lbl">${t.langLabel}</span>
            ${verFootHtml}
          </span>
          <div class="mb-seg-ctrl" role="group" aria-label="Language">
            <button type="button" class="mb-seg-opt" data-action="set-lang" data-lang="auto" data-active="${state.langPref === 'auto' ? 'true' : 'false'}">${t.langAuto}</button>
            <button type="button" class="mb-seg-opt" data-action="set-lang" data-lang="zh" data-active="${state.langPref === 'zh' ? 'true' : 'false'}">中文</button>
            <button type="button" class="mb-seg-opt" data-action="set-lang" data-lang="en" data-active="${state.langPref === 'en' ? 'true' : 'false'}">EN</button>
          </div>
        </div>
      `;
    }
    return '';
  }

  function positionPopover(targetSeg) {
    const rect = targetSeg.getBoundingClientRect();
    const popRect = popEl.getBoundingClientRect();
    const left = Math.max(12, Math.min(window.innerWidth - popRect.width - 12, rect.left + rect.width / 2 - popRect.width / 2));
    const spaceAbove = rect.top - 12;
    const top = spaceAbove >= popRect.height + 8
      ? rect.top - popRect.height - 8
      : Math.min(window.innerHeight - popRect.height - 12, rect.bottom + 8);
    popEl.style.left = `${Math.round(left)}px`;
    popEl.style.top = `${Math.round(top)}px`;
  }

  function bindPopoverHandlers() {
    const unpinBtn = popEl.querySelector('[data-action="unpin"]');
    if (unpinBtn) {
      unpinBtn.onclick = e => {
        e.stopPropagation();
        state.pinnedKey = null;
        state.hoverKey = null;
        refreshPopover();
      };
    }
    const pinBtn = popEl.querySelector('[data-action="pin"]');
    if (pinBtn) {
      pinBtn.onclick = e => {
        e.stopPropagation();
        clearTimeout(state.hoverTimer);
        clearTimeout(state.hideTimer);
        const nextKey = pinBtn.dataset.key;
        if (!nextKey) return;
        state.pinnedKey = nextKey;
        refreshPopover();
      };
    }
    for (const langOpt of popEl.querySelectorAll('[data-action="set-lang"]')) {
      langOpt.onclick = e => {
        e.stopPropagation();
        const rawPref = langOpt.dataset.lang;
        const nextPref = rawPref === 'en' || rawPref === 'zh' ? rawPref : 'auto';
        const nextLang = nextPref === 'auto' ? detectHostLang() : nextPref;
        if (state.langPref === nextPref && state.lang === nextLang) return;
        state.langPref = nextPref;
        state.lang = nextLang;
        try { localStorage.setItem('antigravity_hud_lang', nextPref); } catch {}
        render();
      };
    }
    const refreshQuotaBtn = popEl.querySelector('[data-action="refresh-quota"]');
    if (refreshQuotaBtn) {
      refreshQuotaBtn.onclick = e => {
        e.stopPropagation();
        state.pinnedKey = 'quota';
        requestQuotaRefresh({ force: true });
      };
    }
    const relayToggle = popEl.querySelector('[data-action="toggle-relay"]');
    if (relayToggle) {
      relayToggle.onclick = e => {
        e.stopPropagation();
        state.relayOpen = !state.relayOpen;
        if (state.relayOpen) state.pinnedKey = 'quota';
        refreshPopover();
      };
    }
    const relayEnableBtn = popEl.querySelector('[data-action="toggle-relay-enabled"]');
    if (relayEnableBtn) {
      relayEnableBtn.onclick = e => {
        e.stopPropagation();
        if (state.data?.autoWarmup?.envDisabled) return;
        state.pinnedKey = 'quota';
        const cur = getEffectiveWarmupCfg(state.data);
        emitWarmupPatch({ enabled: !cur.enabled });
      };
    }
    for (const poolOpt of popEl.querySelectorAll('[data-action="set-relay-pool"]')) {
      poolOpt.onclick = e => {
        e.stopPropagation();
        const nextPool = poolOpt.dataset.pool;
        if (!['claude', 'gemini', 'both'].includes(nextPool)) return;
        emitWarmupPatch({ pool: nextPool });
      };
    }
    for (const cadOpt of popEl.querySelectorAll('[data-action="set-relay-cadence"]')) {
      cadOpt.onclick = e => {
        e.stopPropagation();
        emitWarmupPatch({ cadence: cadOpt.dataset.cadence === 'daily' ? 'daily' : 'weekdays' });
      };
    }
    for (const chip of popEl.querySelectorAll('[data-action="set-relay-window"]')) {
      chip.onclick = e => {
        e.stopPropagation();
        const activeStart = chip.dataset.start || '08:00';
        const activeEnd = chip.dataset.end || '22:00';
        emitWarmupPatch({ activeStart, activeEnd });
      };
    }
    const relayStartInput = popEl.querySelector('[data-el="relayStart"]');
    const relayEndInput = popEl.querySelector('[data-el="relayEnd"]');
    const bindClockInput = (inputEl, key, allow24) => {
      if (!inputEl) return;
      inputEl.onclick = e => e.stopPropagation();
      inputEl.onkeydown = e => { if (e.key !== 'Escape') e.stopPropagation(); };
      inputEl.onchange = () => {
        const val = inputEl.value.trim();
        if (!isClockStr(val, allow24)) {
          inputEl.value = getEffectiveWarmupCfg(state.data)[key];
          return;
        }
        const [hh, mm] = val.split(':');
        emitWarmupPatch({ [key]: `${String(Number(hh)).padStart(2, '0')}:${mm}` });
      };
    };
    bindClockInput(relayStartInput, 'activeStart', false);
    bindClockInput(relayEndInput, 'activeEnd', true);

    const runUpdBtn = popEl.querySelector('[data-action="run-update"]');
    if (runUpdBtn) {
      runUpdBtn.onclick = e => {
        e.stopPropagation();
        state.pinnedKey = 'quota';
        emitUpdateAction({ type: 'update-now' }, { status: 'updating' });
      };
    }
    const dismissUpdBtn = popEl.querySelector('[data-action="dismiss-update"]');
    if (dismissUpdBtn) {
      dismissUpdBtn.onclick = e => {
        e.stopPropagation();
        const ver = state.data?.update?.latestVersion || '';
        emitUpdateAction({ type: 'dismiss', version: ver }, { dismissedVersion: ver, status: 'idle' });
      };
    }
    const checkUpdBtn = popEl.querySelector('[data-action="check-update"]');
    if (checkUpdBtn) {
      checkUpdBtn.onclick = e => {
        e.stopPropagation();
        if (state.data?.update?.envDisabled) return;
        state.pinnedKey = 'quota';
        emitUpdateAction({ type: 'check-now' }, { checking: true });
      };
    }
    const copyUpdBtn = popEl.querySelector('[data-action="copy-update-cmd"]');
    if (copyUpdBtn) {
      copyUpdBtn.onclick = e => {
        e.stopPropagation();
        const isWin = /Win/i.test(navigator?.userAgent || '');
        const cmd = isWin
          ? 'git -C "$env:USERPROFILE\\.gemini\\config\\plugins\\antigravity-hud" pull --ff-only'
          : 'git -C ~/.gemini/config/plugins/antigravity-hud pull --ff-only';
        navigator.clipboard?.writeText(cmd).catch(() => {});
        state.updateCopiedUntil = Date.now() + 1200;
        refreshPopover();
        clearTimeout(state.updateCopyTimer);
        state.updateCopyTimer = setTimeout(() => {
          state.updateCopyTimer = null;
          if (!state.disposed) refreshPopover();
        }, 1250);
      };
    }
  }

  function scheduleResetTick(needed) {
    clearTimeout(state.resetTimer);
    state.resetTimer = null;
    if (!needed || state.disposed) return;
    state.resetTimer = setTimeout(() => {
      state.resetTimer = null;
      if (!state.disposed) render();
    }, 30_000);
  }

  const allSegs = () => [
    ...shadow.querySelectorAll('.mb-seg'),
    ...ctxShadow.querySelectorAll('.mb-seg'),
  ];

  const resolveAnchor = key => {
    if (state.anchorEl && state.anchorEl.isConnected && state.anchorEl.dataset.key === key) {
      const r = state.anchorEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return state.anchorEl;
    }
    for (const root of [ctxShadow, shadow]) {
      const cand = root.querySelector(`.mb-seg[data-key="${key}"]`);
      if (cand) {
        const r = cand.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return cand;
      }
    }
    return segEl(key);
  };

  const mountInlineSlots = box => {
    const boxW = box?.getBoundingClientRect?.().width || 0;
    if (!box || (boxW > 0 && boxW < 340)) {
      if (ctxHost.isConnected) ctxHost.remove();
      return { ctxInline: false };
    }
    const modelBtn = findModelTrigger(box);
    const footer = box.querySelector('.agy-composer-footer') || modelBtn?.closest?.('.agy-composer-footer');
    let ctxInline = false;

    if (footer) {
      const nativeKids = [...footer.children].filter(c => c !== ctxHost);
      const rightGroup = nativeKids.length >= 2 ? nativeKids[nativeKids.length - 1] : null;
      if (rightGroup && (!modelBtn || !rightGroup.contains(modelBtn))) {
        if (getComputedStyle(rightGroup).display.includes('flex')) {
          if (rightGroup.firstElementChild !== ctxHost) rightGroup.prepend(ctxHost);
        } else if (rightGroup.previousElementSibling !== ctxHost) {
          rightGroup.before(ctxHost);
        }
        ctxInline = true;
      }
    }
    if (!ctxInline && ctxHost.isConnected) ctxHost.remove();

    return { ctxInline };
  };

  const updateCtxDom = (root, { ctxKnown, ctxPct, compactedPending, t }) => {
    const seg = root.querySelector('.mb-seg[data-key="ctx"]');
    const cCol = ctxColor(ctxPct, 'text');
    if (seg) {
      seg.style.color = ctxPct >= 75 ? cCol : '';
      seg.setAttribute('aria-label', `${t.ctxLabel} ${ctxKnown ? `${ctxPct}%` : '--'}`);
    }
    const s = Math.max(0, Math.min(100, Math.round(ctxPct / 5) * 5));
    const lineCol = ctxColor(ctxPct, 'icon');
    const ctxPage = root.querySelector('[data-el="ctxPage"]');
    const ctxFold = root.querySelector('[data-el="ctxFold"]');
    if (ctxPage) {
      ctxPage.setAttribute('stroke', lineCol);
      ctxPage.setAttribute('stroke-opacity', ctxPct >= 75 ? '0.62' : '0.48');
    }
    if (ctxFold) {
      ctxFold.setAttribute('stroke', lineCol);
      ctxFold.setAttribute('stroke-opacity', ctxPct >= 75 ? '0.45' : '0.38');
    }
    for (const ln of root.querySelectorAll('[data-ctx-line]')) {
      const idx = Number(ln.dataset.ctxLine);
      const len = Number(ln.dataset.len);
      const filled = Math.max(0, Math.min(1, (s - idx * 25) / 25));
      if (filled > 0) {
        ln.setAttribute('stroke', lineCol);
        ln.setAttribute('stroke-dashoffset', (len * (1 - filled)).toFixed(2));
        ln.setAttribute('stroke-opacity', '0.95');
      } else {
        ln.setAttribute('stroke-dashoffset', len.toFixed(2));
        ln.setAttribute('stroke-opacity', '0');
      }
    }
    const ctxLbl = root.querySelector('[data-el="ctxLbl"]');
    if (ctxLbl) ctxLbl.textContent = t.ctxLabel;
    const ctxPctEl = root.querySelector('[data-el="ctxPct"]');
    if (ctxPctEl) ctxPctEl.textContent = ctxKnown ? `${compactedPending ? '≈' : ''}${ctxPct}%` : '--';

    const compactBtn = root.querySelector('[data-el="compact"]');
    if (compactBtn) {
      compactBtn.dataset.show = ctxKnown && ctxPct >= 85 ? 'true' : 'false';
      compactBtn.textContent = Date.now() < state.compactCopiedUntil
        ? (state.compactFeedback === 'inserted' ? t.inserted : t.copied)
        : t.compactLabel;
      compactBtn.title = t.compactTitle;
    }
  };

  const updateQ5Dom = (root, { b5, poolPrefix, compact, t, lang }) => {
    const q5Pill = root.querySelector('[data-el="q5Pill"]');
    const q5Lbl = root.querySelector('[data-el="q5Lbl"]');
    const q5Pct = root.querySelector('[data-el="q5Pct"]');
    const q5Reset = root.querySelector('[data-el="q5Reset"]');
    const q5Fill = root.querySelector('[data-el="q5Fill"]');
    if (!q5Pill) return false;

    const lead = poolPrefix ? `${poolPrefix} · ` : '';
    if (b5) {
      const pct5 = Math.max(0, Math.min(100, Math.round(b5.pctLeft)));
      q5Fill.style.width = `${pct5}%`;
      q5Fill.style.background = quotaBarColor(pct5);
      const tier = quotaTier(b5.pctLeft);
      q5Pill.dataset.tier = tier;
      if (tier === 'empty') {
        q5Lbl.hidden = false;
        q5Lbl.textContent = `${lead}${t.fiveHoursExhausted}`;
        q5Pct.textContent = '0%';
        const resetStr = fmtReset(b5.resetTime, lang);
        q5Reset.textContent = resetStr || '';
        q5Reset.hidden = !resetStr;
        return Boolean(resetStr);
      }
      if (tier === 'crit') {
        q5Lbl.hidden = false;
        q5Lbl.textContent = `${lead}${t.fiveHoursCritPrefix}`;
        q5Pct.textContent = `${b5.pctLeft}%`;
        q5Reset.hidden = true;
        return false;
      }
      q5Lbl.hidden = Boolean(compact && !poolPrefix);
      q5Lbl.textContent = `${lead}${t.fiveHoursLeftPrefix}`;
      q5Pct.textContent = `${b5.pctLeft}%`;
      q5Reset.hidden = true;
      return false;
    }
    q5Fill.style.width = '0%';
    q5Pill.dataset.tier = 'ok';
    q5Lbl.hidden = false;
    q5Lbl.textContent = poolPrefix || '';
    q5Pct.textContent = '';
    q5Reset.hidden = true;
    return false;
  };

  const prefersReducedMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

  const gaugePhys = {
    cur: 0,
    vel: 0,
    target: 0,
    live: false,
    raf: 0,
    lastTs: 0,
    lastReqCount: -1,
    lastConvPath: '',
  };

  const paintGauge = (ratio, gCol) => {
    const clampedArc = Math.max(0, Math.min(1, ratio));
    const visualRatio = Math.max(-0.02, Math.min(1.04, ratio));
    const deg = -126 + visualRatio * 252;
    el('gaugeNeedle').style.transform = `rotate(${deg.toFixed(2)}deg)`;
    const gArc = el('gaugeArc');
    gArc.setAttribute('stroke-dashoffset', (GAUGE_L * (1 - clampedArc)).toFixed(2));
    gArc.setAttribute('stroke-opacity', clampedArc > 0.002 ? '1' : '0');
    if (gCol) gArc.setAttribute('stroke', gCol);
  };

  const stopGaugeLoop = () => {
    if (gaugePhys.raf) {
      cancelAnimationFrame(gaugePhys.raf);
      gaugePhys.raf = 0;
    }
    gaugePhys.lastTs = 0;
  };

  const stepGauge = ts => {
    gaugePhys.raf = 0;
    if (state.disposed || document.visibilityState === 'hidden') {
      gaugePhys.lastTs = 0;
      return;
    }
    const dt = gaugePhys.lastTs ? Math.min(0.05, Math.max(0.004, (ts - gaugePhys.lastTs) / 1000)) : 0.016;
    gaugePhys.lastTs = ts;

    const delta = gaugePhys.target - gaugePhys.cur;
    // Asymmetric spring: snappy throttle pull on rise (k=190, c=17.5 -> crisp mechanical overshoot),
    // slower weighty rebound on fall (k=68, c=13.2 -> smooth coast-down).
    const rising = delta > 0;
    const k = rising ? 190 : 68;
    const c = rising ? 17.5 : 13.2;
    const accel = k * delta - c * gaugePhys.vel;
    gaugePhys.vel += accel * dt;
    gaugePhys.cur += gaugePhys.vel * dt;

    const flutter = gaugePhys.live && gaugePhys.target > 0.02
      ? (Math.sin(ts * 0.011) * 0.014 + Math.sin(ts * 0.027) * 0.008) * Math.min(1, 0.35 + gaugePhys.target)
      : 0;

    const settled = Math.abs(gaugePhys.target - gaugePhys.cur) < 0.0015 && Math.abs(gaugePhys.vel) < 0.01;
    if (settled && !gaugePhys.live) {
      gaugePhys.cur = gaugePhys.target;
      gaugePhys.vel = 0;
      paintGauge(gaugePhys.cur);
      gaugePhys.lastTs = 0;
      return;
    }

    paintGauge(gaugePhys.cur + flutter);
    gaugePhys.raf = requestAnimationFrame(stepGauge);
  };

  const setGaugeTarget = ({ ratio, gCol, isLive, reqCount, convPath }) => {
    el('gauge').dataset.streaming = isLive ? 'true' : 'false';
    el('gaugeArc').setAttribute('stroke', gCol);

    if (prefersReducedMotion()) {
      stopGaugeLoop();
      gaugePhys.cur = ratio;
      gaugePhys.vel = 0;
      gaugePhys.target = ratio;
      gaugePhys.live = isLive;
      gaugePhys.lastReqCount = reqCount;
      gaugePhys.lastConvPath = convPath;
      paintGauge(ratio, gCol);
      return;
    }

    const convChanged = convPath !== gaugePhys.lastConvPath;
    const reqChanged = reqCount !== gaugePhys.lastReqCount && gaugePhys.lastReqCount >= 0;
    const prevTarget = gaugePhys.target;

    gaugePhys.target = ratio;
    gaugePhys.live = isLive;
    gaugePhys.lastReqCount = reqCount;
    gaugePhys.lastConvPath = convPath;

    if (convChanged) {
      gaugePhys.cur = 0;
      gaugePhys.vel = 0;
    } else if (reqChanged) {
      const jump = ratio - prevTarget;
      if (Math.abs(jump) > 0.04) {
        gaugePhys.vel += Math.sign(jump) * Math.min(1.4, Math.abs(jump) * 2.2);
      } else if (ratio > 0.04) {
        gaugePhys.vel += 0.65;
      }
    }

    if (!gaugePhys.raf && (isLive || Math.abs(gaugePhys.target - gaugePhys.cur) >= 0.0015 || Math.abs(gaugePhys.vel) >= 0.01)) {
      gaugePhys.lastTs = 0;
      gaugePhys.raf = requestAnimationFrame(stepGauge);
    } else if (!gaugePhys.raf) {
      paintGauge(gaugePhys.cur, gCol);
    }
  };

  const QUOTA_VIEW_REFRESH_MS = 180_000;
  const hasElapsedQuotaReset = (quota, nowMs) => {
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
  };
  const requestQuotaRefresh = ({ force = false } = {}) => {
    const nowMs = Date.now();
    if (!force && nowMs - state.lastQuotaRefreshEmitMs < 10_000) return false;
    if (force && state.quotaRefreshing && nowMs - state.lastQuotaRefreshEmitMs < 5_000) return false;
    const fetchedAt = Number(state.data?.quota?.fetchedAtMs) || 0;
    if (!force && fetchedAt > 0 && (nowMs - fetchedAt) < QUOTA_VIEW_REFRESH_MS && !hasElapsedQuotaReset(state.data?.quota, nowMs)) {
      return false;
    }
    state.quotaRefreshSeq += 1;
    state.lastQuotaRefreshEmitMs = nowMs;
    if (force) {
      state.quotaRefreshing = true;
      clearTimeout(state.quotaRefreshTimer);
      state.quotaRefreshTimer = setTimeout(() => {
        state.quotaRefreshTimer = null;
        if (!state.disposed && state.quotaRefreshing) {
          state.quotaRefreshing = false;
          state.pendingQuotaRefresh = null;
          refreshPopover();
        }
      }, 8_000);
    }
    state.pendingQuotaRefresh = {
      id: `${nowMs}-${state.quotaRefreshSeq}-${Math.random().toString(36).slice(2, 6)}`,
      atMs: nowMs,
      force: Boolean(force),
    };
    if (force) refreshPopover();
    return true;
  };

  function refreshPopover() {
    const activeKey = state.pinnedKey || state.hoverKey;
    const isDetail = Boolean(activeKey && (activeKey === 'quota' || state.pinnedKey === activeKey));
    const popMode = isDetail ? 'detail' : 'tip';
    if (activeKey === 'quota') requestQuotaRefresh({ force: false });
    if (activeKey !== 'quota') state.relayOpen = false;
    for (const seg of allSegs()) {
      const isActive = seg.dataset.key === activeKey;
      seg.dataset.active = isActive ? 'true' : 'false';
      seg.setAttribute('aria-expanded', isActive && isDetail ? 'true' : 'false');
    }
    if (!activeKey) {
      void closePopover();
      return;
    }
    const html = isDetail ? buildPopoverHtml(activeKey) : buildTooltipHtml(activeKey);
    if (!html) {
      void closePopover();
      return;
    }
    const wasOpen = isPopOpen();
    const switchedKey = wasOpen && state.lastPopKey && state.lastPopKey !== activeKey;
    popEl.dataset.mode = popMode;
    popEl.setAttribute('role', isDetail ? 'dialog' : 'tooltip');
    popEl.dataset.pinned = state.pinnedKey === activeKey ? 'true' : 'false';
    popEl.dataset.switching = switchedKey ? 'true' : 'false';

    const activeElTag = shadow.activeElement?.dataset?.el;
    const editingRelay = wasOpen && isDetail && activeKey === 'quota' && (activeElTag === 'relayStart' || activeElTag === 'relayEnd');
    if (!editingRelay && (html !== state.lastPopHtml || !wasOpen)) {
      popEl.innerHTML = html;
      state.lastPopHtml = html;
      state.lastPopKey = activeKey;
      if (isDetail) bindPopoverHandlers();
    }
    openPopover();
    const targetSeg = resolveAnchor(activeKey);
    if (targetSeg) positionPopover(targetSeg);
    if ((activeKey === 'quota' || activeKey === 'total') && !state.resetTimer) {
      scheduleResetTick(true);
    }
  }

  const syncThemeAttr = () => {
    const themeMode = detectDarkTheme() ? 'dark' : 'light';
    if (host.dataset.theme !== themeMode) host.dataset.theme = themeMode;
    if (ctxHost.dataset.theme !== themeMode) ctxHost.dataset.theme = themeMode;
  };

  function render() {
    if (state.disposed) return false;
    const box = findComposerBox();
    if (!box) return false;
    if (host.previousElementSibling !== box) {
      box.after(host);
    }

    const slots = mountInlineSlots(box);
    state.ctxInlineMounted = slots.ctxInline;
    syncThemeAttr();
    syncHostLang();

    state.lastModelName = readActiveModelName(box);
    const d = state.data;
    const t = I18N[state.lang];
    const isConv = /\/c\/[0-9a-f-]{36}/.test(location.pathname);

    const showConv = Boolean(isConv && d);
    const sSpeed = segEl('speed');
    const sTotal = segEl('total');
    const sCtx = segEl('ctx');
    const sQuota = segEl('quota');

    sSpeed.hidden = !showConv;
    el('divTotal').hidden = !showConv;
    sTotal.hidden = !showConv;
    sCtx.hidden = !showConv || slots.ctxInline;
    ctxHost.style.display = (showConv && slots.ctxInline) ? 'inline-flex' : 'none';

    clearTimeout(state.liveTimer);
    state.liveTimer = null;

    if (showConv) {
      const sp = d.speed;
      const shownSpeed = sp ? (sp.streamTps ?? sp.tps) : null;
      const elapsedLive = d.lastStepEpochMs ? (Date.now() - d.lastStepEpochMs) : Infinity;
      const waitingFirstTurn = isWaitingFirstTurn(d);
      const speedValEl = el('speedVal');
      const speedUnitEl = el('speedUnit');
      if (shownSpeed != null) {
        speedValEl.textContent = fmtBarSpeed(shownSpeed);
        speedUnitEl.hidden = false;
      } else {
        speedValEl.textContent = waitingFirstTurn ? t.firstTurnWaiting : '--';
        speedUnitEl.hidden = true;
      }
      speedValEl.style.opacity = waitingFirstTurn ? '0.72' : '';
      el('turns').textContent = fmtTurns(d.turnsCount, t);
      sSpeed.setAttribute('aria-label', shownSpeed != null
        ? `${t.speedTitle} ${fmtBarSpeed(shownSpeed)} tok/s, ${fmtTurns(d.turnsCount, t)}`
        : `${t.speedTitle} ${waitingFirstTurn ? t.firstTurnWaiting : '--'}`);
      const isLive = Boolean(d.lastStepEpochMs && elapsedLive >= 0 && elapsedLive < 5000);
      if (isLive) {
        state.liveTimer = setTimeout(() => {
          state.liveTimer = null;
          if (!state.disposed) render();
        }, Math.max(200, 5050 - elapsedLive));
      } else if (waitingFirstTurn) {
        state.liveTimer = setTimeout(() => {
          state.liveTimer = null;
          if (!state.disposed) render();
        }, Math.max(1000, FIRST_TURN_WAIT_MS + 50 - elapsedLive));
      }
      const ratio = speedRatio(shownSpeed);
      const gCol = shownSpeed != null ? speedGaugeColor(shownSpeed) : 'currentColor';
      setGaugeTarget({
        ratio,
        gCol,
        isLive,
        reqCount: d.requestCount ?? -1,
        convPath: location.pathname,
      });
      el('gauge').dataset.waiting = waitingFirstTurn ? 'true' : 'false';
      if (waitingFirstTurn) el('gauge').dataset.streaming = 'true';

      const cachePctVal = resolveSessionCacheHitPct(d);
      const totalTokStr = fmtTok(d.sessionTotal?.total || 0);
      el('cacheLbl').textContent = t.cachePrefix;
      el('cachePct').textContent = `${cachePctVal}%`;
      el('totalVal').textContent = totalTokStr;
      sTotal.setAttribute('aria-label', `${t.totalTitle} ${t.cachePrefix}${cachePctVal}%, ${totalTokStr}`);

      const ctxKnown = Number.isFinite(d.context?.pct);
      const ctxPct = ctxKnown ? d.context.pct : 0;
      el('compact').dataset.show = 'false';
      ctxShadow.querySelector('[data-el="compact"]').dataset.show = 'false';
      updateCtxDom(slots.ctxInline ? ctxShadow : shadow, {
        ctxKnown,
        ctxPct,
        compactedPending: Boolean(d.context?.compactedPending),
        t,
      });
    } else {
      el('compact').dataset.show = 'false';
      ctxShadow.querySelector('[data-el="compact"]').dataset.show = 'false';
      el('gauge').dataset.waiting = 'false';
      el('gauge').dataset.streaming = 'false';
      stopGaugeLoop();
    }

    const groups = d?.quota?.groups || [];
    let hasQuota = false;
    let hasInlineReset = false;
    if (groups.length > 0) {
      const activePool = matchActivePool(groups, state.lastModelName);
      if (activePool?.buckets?.length) {
        const b5 = activePool.buckets.find(b => b.window === '5h');
        const bw = activePool.buckets.find(b => b.window === 'weekly');
        if (b5 || bw) {
          hasQuota = true;
          const qWk = el('qWk');
          const poolPrefix = activePool.shortTitle || activePool.title;

          el('q5Pill').hidden = false;
          hasInlineReset = updateQ5Dom(shadow, {
            b5,
            poolPrefix,
            compact: false,
            t,
            lang: state.lang,
          });

          if (bw) {
            if (bw.pctLeft === 0) {
              qWk.textContent = t.weeklyExhausted;
              qWk.style.color = 'var(--hud-crit-txt, #dc2626)';
              qWk.style.opacity = '1';
            } else {
              qWk.textContent = `${t.weeklyLeftPrefix} ${bw.pctLeft}%`;
              qWk.style.color = bw.pctLeft <= 25 ? quotaTextColor(bw.pctLeft) : '';
              qWk.style.opacity = bw.pctLeft <= 25 ? '1' : '';
            }
          } else {
            qWk.textContent = '';
          }
          sQuota.setAttribute('aria-label', `${t.quotaTitle} ${poolPrefix}${b5 ? ` 5h ${b5.pctLeft}%` : ''}${bw ? ` ${t.weeklyLeftPrefix} ${bw.pctLeft}%` : ''}`);
        }
      }
    }
    const updEff = getEffectiveUpdate(d);
    const updDotEl = el('updDot');
    if (updDotEl) {
      updDotEl.hidden = !(hasQuota && updEff.hasUpdate && updEff.status === 'idle');
    }
    clearTimeout(state.updateCheckTimer);
    state.updateCheckTimer = null;
    if (updEff.lastManualCheckMs && !updEff.checking && !updEff.hasUpdate) {
      const leftMs = 3550 - (Date.now() - updEff.lastManualCheckMs);
      if (leftMs > 0) {
        state.updateCheckTimer = setTimeout(() => {
          state.updateCheckTimer = null;
          if (!state.disposed) refreshPopover();
        }, leftMs);
      }
    }
    sQuota.hidden = !hasQuota;
    el('divQuota').hidden = !(showConv && !slots.ctxInline && hasQuota);
    el('wrap').hidden = !showConv && !hasQuota;
    el('wrap').dataset.solo = (!showConv && hasQuota) ? 'true' : 'false';

    const popKey = state.pinnedKey || state.hoverKey;
    scheduleResetTick(hasInlineReset || (hasQuota && popKey === 'quota') || popKey === 'total');
    refreshPopover();
    return true;
  }

  const COMPACT_CMD = '[/compact](slashCommand;compact)';
  const BLOCK_TAGS = new Set(['P', 'DIV', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'SECTION', 'ARTICLE']);

  const normalizeEditorText = str => String(str || '').replace(/[\u200B-\u200D\uFEFF]/g, '');

  const findComposerEditor = box => box?.querySelector?.('[contenteditable="true"][data-lexical-editor="true"]')
    || box?.querySelector?.('[contenteditable="true"][role="textbox"]')
    || box?.querySelector?.('[contenteditable="true"]')
    || box?.querySelector?.('textarea');

  const isEditorEmpty = editor => {
    if (!editor) return false;
    if (editor.tagName === 'TEXTAREA') return !normalizeEditorText(editor.value).trim();
    if (editor.querySelector?.('[data-lexical-decorator="true"], [data-beautiful-mention]')) return false;
    const raw = normalizeEditorText(editor.innerText ?? editor.textContent ?? '').trim();
    return raw.length === 0;
  };

  const extractDecoratorLabel = el => {
    if (!el || typeof document.createTreeWalker !== 'function' || typeof NodeFilter === 'undefined') {
      return normalizeEditorText(el?.innerText ?? el?.textContent ?? '').trim();
    }
    const parts = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        let cur = node.parentElement;
        while (cur && cur !== el) {
          if (
            cur.namespaceURI === 'http://www.w3.org/2000/svg'
            || String(cur.tagName || '').toLowerCase() === 'svg'
            || cur.getAttribute?.('aria-hidden') === 'true'
            || cur.hasAttribute?.('data-symbol-name')
            || /\b(material-symbols|material-icons|lucide)\b/i.test(String(cur.className || ''))
          ) {
            return NodeFilter.FILTER_REJECT;
          }
          cur = cur.parentElement;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const txt = normalizeEditorText(n.nodeValue).trim();
      if (txt) parts.push(txt);
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  };

  const isCompactDecorator = el => {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    const mentionEl = el.hasAttribute?.('data-beautiful-mention')
      ? el
      : el.querySelector?.('[data-beautiful-mention]');
    const mentionVal = normalizeEditorText(mentionEl?.getAttribute?.('data-beautiful-mention') || '').trim().toLowerCase();
    if (mentionVal === '/compact') return true;
    const label = extractDecoratorLabel(el).toLowerCase();
    return label === '/compact' || label === 'compact';
  };

  const hasLeadingCompact = editor => {
    if (!editor) return false;
    if (editor.tagName === 'TEXTAREA') {
      return normalizeEditorText(editor.value).trimStart().startsWith(COMPACT_CMD);
    }
    const raw = normalizeEditorText(editor.innerText ?? editor.textContent ?? '').trimStart();
    if (raw.startsWith(COMPACT_CMD)) return true;
    if (typeof document.createTreeWalker !== 'function' || typeof NodeFilter === 'undefined') return false;
    const walker = document.createTreeWalker(
      editor,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            return (node.getAttribute?.('data-lexical-decorator') === 'true' || node.hasAttribute?.('data-beautiful-mention'))
              ? NodeFilter.FILTER_ACCEPT
              : NodeFilter.FILTER_SKIP;
          }
          if (node.parentElement?.closest?.('[data-lexical-decorator="true"], [data-beautiful-mention]')) {
            return NodeFilter.FILTER_REJECT;
          }
          return normalizeEditorText(node.nodeValue).trim().length > 0
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_SKIP;
        },
      },
    );
    const first = walker.nextNode();
    if (first?.nodeType === Node.ELEMENT_NODE && isCompactDecorator(first)) {
      return true;
    }
    return false;
  };

  const findBlockStartNode = editor => {
    let node = editor;
    while (node?.firstElementChild) {
      const firstEl = node.firstElementChild;
      if (firstEl.getAttribute?.('data-lexical-decorator') === 'true') break;
      if (!BLOCK_TAGS.has(firstEl.tagName)) break;
      let hasTextBefore = false;
      for (let sib = node.firstChild; sib && sib !== firstEl; sib = sib.nextSibling) {
        if (sib.nodeType === Node.TEXT_NODE && normalizeEditorText(sib.nodeValue).trim().length > 0) {
          hasTextBefore = true;
          break;
        }
      }
      if (hasTextBefore) break;
      node = firstEl;
    }
    return node;
  };

  const tryPrependComposerCommand = (box, cmd) => {
    const editor = findComposerEditor(box);
    if (!editor || editor.disabled || editor.getAttribute?.('aria-disabled') === 'true') return false;

    try {
      if (hasLeadingCompact(editor)) {
        editor.focus();
        return true;
      }

      const empty = isEditorEmpty(editor);
      editor.focus();

      if (editor.tagName === 'TEXTAREA') {
        const cur = String(editor.value || '');
        const sep = !empty && !/^\s/.test(cur) ? ' ' : '';
        const payload = `${cmd}${sep}`;
        const next = `${payload}${cur}`;
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
        if (setter) setter.call(editor, next);
        else editor.value = next;
        try { editor.setSelectionRange(payload.length, payload.length); } catch {}
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        return String(editor.value || '').startsWith(cmd);
      }

      const rawBefore = normalizeEditorText(editor.innerText ?? editor.textContent ?? '');
      const sep = !empty && !/^\s/.test(rawBefore) ? ' ' : '';
      const payload = `${cmd}${sep}`;

      const sel = window.getSelection?.();
      if (sel && document.createRange) {
        const startNode = findBlockStartNode(editor);
        const range = document.createRange();
        range.setStart(startNode, 0);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        // Sync Lexical's internal selection synchronously before dispatching synthetic paste.
        document.dispatchEvent(new Event('selectionchange'));
      }

      // Lexical handles synthetic paste asynchronously via microtask and synchronously calls preventDefault().
      // Do NOT fall through to execCommand when paste was accepted, otherwise it double-inserts.
      if (typeof ClipboardEvent === 'function' && typeof DataTransfer === 'function') {
        const dt = new DataTransfer();
        dt.setData('text/plain', payload);
        const pasteEvt = new ClipboardEvent('paste', {
          clipboardData: dt,
          bubbles: true,
          cancelable: true,
        });
        const notCancelled = editor.dispatchEvent(pasteEvt);
        if (!notCancelled || pasteEvt.defaultPrevented) {
          return true;
        }
        const afterPaste = normalizeEditorText(editor.innerText ?? editor.textContent ?? '').trimStart();
        if (afterPaste.startsWith(cmd)) return true;
      }

      if (typeof document.execCommand === 'function') {
        return Boolean(document.execCommand('insertText', false, payload));
      }
      return false;
    } catch {
      return false;
    }
  };

  const onCompactClick = e => {
    e.stopPropagation();
    const nowMs = Date.now();
    if (nowMs < state.compactLockUntil) return;
    state.compactLockUntil = nowMs + 300;
    state.pinnedKey = null;
    state.hoverKey = null;
    const box = findComposerBox();
    const inserted = tryPrependComposerCommand(box, COMPACT_CMD);
    if (!inserted) {
      navigator.clipboard?.writeText(COMPACT_CMD).catch(() => {});
    }
    state.compactFeedback = inserted ? 'inserted' : 'copied';
    state.compactCopiedUntil = nowMs + 1200;
    render();
    clearTimeout(state.compactTimer);
    state.compactTimer = setTimeout(() => {
      state.compactTimer = null;
      if (!state.disposed && Date.now() >= state.compactCopiedUntil) render();
    }, 1250);
  };
  el('compact').onclick = onCompactClick;
  ctxShadow.querySelector('[data-el="compact"]').onclick = onCompactClick;

  for (const seg of allSegs()) {
    seg.onmouseenter = () => {
      clearTimeout(state.hideTimer);
      clearTimeout(state.hoverTimer);
      const key = seg.dataset.key;
      state.anchorEl = seg;
      if (isPopOpen() || state.pinnedKey) {
        state.hoverKey = key;
        if (!state.pinnedKey) refreshPopover();
        return;
      }
      state.hoverTimer = setTimeout(() => {
        state.hoverKey = key;
        state.anchorEl = seg;
        refreshPopover();
      }, 100);
    };
    seg.onmouseleave = () => {
      clearTimeout(state.hoverTimer);
      clearTimeout(state.hideTimer);
      const delay = seg.dataset.key === 'quota' ? 160 : 70;
      state.hideTimer = setTimeout(() => {
        state.hoverKey = null;
        if (!state.pinnedKey) refreshPopover();
      }, delay);
    };
    seg.onclick = e => {
      e.stopPropagation();
      clearTimeout(state.hoverTimer);
      state.anchorEl = seg;
      state.pinnedKey = state.pinnedKey === seg.dataset.key ? null : seg.dataset.key;
      refreshPopover();
    };
    seg.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        clearTimeout(state.hoverTimer);
        state.anchorEl = seg;
        state.pinnedKey = state.pinnedKey === seg.dataset.key ? null : seg.dataset.key;
        refreshPopover();
      }
    };
  }

  popEl.onmouseenter = () => clearTimeout(state.hideTimer);
  popEl.onmouseleave = () => {
    clearTimeout(state.hideTimer);
    state.hideTimer = setTimeout(() => {
      state.hoverKey = null;
      if (!state.pinnedKey) refreshPopover();
    }, 160);
  };

  const onOutsideClick = e => {
    if (!state.pinnedKey) return;
    const path = e.composedPath?.() || [];
    if (path.includes(host) || path.includes(ctxHost)) return;
    state.pinnedKey = null;
    refreshPopover();
  };
  const onEscape = e => {
    if (e.key === 'Escape' && (state.pinnedKey || state.hoverKey)) {
      state.pinnedKey = null;
      state.hoverKey = null;
      refreshPopover();
    }
  };
  const onResize = () => {
    if (state.disposed || state.observerTimer) return;
    state.observerTimer = setTimeout(() => {
      state.observerTimer = null;
      if (!state.disposed) render();
    }, 150);
  };
  const onVisibilityChange = () => {
    if (state.disposed || document.visibilityState !== 'visible') return;
    render();
  };
  const onLangChange = () => {
    if (!state.disposed && syncHostLang()) render();
  };
  document.addEventListener('click', onOutsideClick);
  document.addEventListener('keydown', onEscape);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('resize', onResize);
  window.addEventListener('languagechange', onLangChange);

  const themeObserver = new MutationObserver(() => {
    if (state.disposed) return;
    syncThemeAttr();
    if (syncHostLang()) render();
  });
  for (const node of [document.documentElement, document.body]) {
    if (node) themeObserver.observe(node, { attributes: true, attributeFilter: ['class', 'data-theme', 'lang'] });
  }
  const colorSchemeMql = window.matchMedia?.('(prefers-color-scheme: dark)') || null;
  const onColorSchemeChange = () => { if (!state.disposed) syncThemeAttr(); };
  colorSchemeMql?.addEventListener?.('change', onColorSchemeChange);

  const observer = new MutationObserver(() => {
    if (state.disposed || state.observerTimer) return;
    state.observerTimer = setTimeout(() => {
      state.observerTimer = null;
      if (state.disposed) return;
      const langChanged = syncHostLang();
      const box = findComposerBox();
      if (!box) return;
      const boxW = box.getBoundingClientRect?.().width || 0;
      const expectInline = boxW === 0 || boxW >= 340;
      const hasFooter = Boolean(box.querySelector('.agy-composer-footer'));
      const missingInline = (state.ctxInlineMounted && !ctxHost.isConnected)
        || (!state.ctxInlineMounted && expectInline && hasFooter);
      if (langChanged || !host.isConnected || missingInline || readActiveModelName(box) !== state.lastModelName) {
        render();
      }
    }, 150);
  });
  observer.observe(document.body, { childList: true, subtree: true });

  globalThis.__antigravityHud = {
    owner: ownerTs,
    hash: bundleHash,
    readState(expectedOwner) {
      if (state.owner > expectedOwner) return 'superseded';
      const box = findComposerBox();
      return {
        owner: state.owner,
        hash: state.hash,
        path: location.pathname,
        hasBox: Boolean(box),
        hidden: document.visibilityState === 'hidden',
        model: readActiveModelName(box),
        warmupPatch: state.pendingWarmupPatch,
        updateAction: state.pendingUpdateAction,
        quotaRefresh: state.pendingQuotaRefresh,
      };
    },
    apply(payload, path, expectedOwner) {
      if (state.owner > expectedOwner) return 'superseded';
      state.data = payload;
      state.path = path;
      if (state.pendingWarmupPatch) {
        const aw = payload?.autoWarmup;
        const acked = aw?.ackId === state.pendingWarmupPatch.id
          || (Array.isArray(aw?.ackIds) && aw.ackIds.includes(state.pendingWarmupPatch.id));
        if (acked) {
          state.pendingWarmupPatch = null;
          state.warmupOptimistic = null;
        }
      }
      if (state.pendingUpdateAction) {
        const upd = payload?.update;
        const acked = upd?.ackId === state.pendingUpdateAction.id
          || (Array.isArray(upd?.ackIds) && upd.ackIds.includes(state.pendingUpdateAction.id));
        if (acked) {
          state.pendingUpdateAction = null;
          state.updateOptimistic = null;
        }
      }
      if (state.pendingQuotaRefresh) {
        const q = payload?.quota;
        const acked = q?.refreshAckId === state.pendingQuotaRefresh.id
          || (Array.isArray(q?.refreshAckIds) && q.refreshAckIds.includes(state.pendingQuotaRefresh.id))
          || (Number(q?.fetchedAtMs) || 0) >= state.pendingQuotaRefresh.atMs;
        if (acked) {
          clearTimeout(state.quotaRefreshTimer);
          state.quotaRefreshTimer = null;
          state.pendingQuotaRefresh = null;
          state.quotaRefreshing = false;
        }
      }
      return render();
    },
    dispose() {
      state.disposed = true;
      clearTimeout(state.hoverTimer);
      clearTimeout(state.hideTimer);
      clearTimeout(state.liveTimer);
      clearTimeout(state.resetTimer);
      clearTimeout(state.compactTimer);
      clearTimeout(state.observerTimer);
      clearTimeout(state.updateCopyTimer);
      clearTimeout(state.updateCheckTimer);
      clearTimeout(state.quotaRefreshTimer);
      stopGaugeLoop();
      observer.disconnect();
      themeObserver.disconnect();
      colorSchemeMql?.removeEventListener?.('change', onColorSchemeChange);
      document.removeEventListener('click', onOutsideClick);
      document.removeEventListener('keydown', onEscape);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('languagechange', onLangChange);
      host.remove();
      ctxHost.remove();
      if (globalThis.__antigravityHud?.owner === ownerTs) {
        delete globalThis.__antigravityHud;
      }
    },
  };

  render();
  return true;
}

export function buildBarBundle(owner = DEFAULT_OWNER_TS) {
  const fnStr = mountHud.toString();
  const hash = createHash('sha256').update(fnStr).digest('hex').slice(0, 16);
  const code = `(() => {\nreturn (${fnStr})(${Number(owner)}, ${JSON.stringify(hash)});\n})()`;
  return { code, hash };
}
