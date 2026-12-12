import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';

const INTERVAL_MS = 1000;
const INSTANCE_TS = Date.now();

export function getPortFilePath(env = process.env) {
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort');
  }
  if (process.platform === 'win32') {
    return join(env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Antigravity', 'DevToolsActivePort');
  }
  return join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'Antigravity', 'DevToolsActivePort');
}

/**
 * Origins the Antigravity UI may be served from, taken from the daemon hub file of this language server.
 * The serving protocol/port is not a stable interface (https port on older builds, http port on LS 2.40+),
 * so protocol is not pinned: any loopback origin on the hub's declared httpPort/httpsPort is accepted.
 */
export function resolveVerifiedOrigins(productRoots = [], env = process.env) {
  const address = env.ANTIGRAVITY_LS_ADDRESS;
  const match = /^(127\.0\.0\.1|localhost):([1-9]\d{0,4})$/.exec(address || '');
  if (!match) return null;
  for (const root of productRoots) {
    try {
      const hub = JSON.parse(readFileSync(join(root, 'daemon', `hub_${match[2]}.json`), 'utf8'));
      if (hub?.httpPort === Number(match[2]) && Number.isInteger(hub.httpsPort) && hub.httpsPort > 0 && hub.httpsPort <= 65535) {
        return [...new Set([hub.httpsPort, hub.httpPort].flatMap(p => [
          new URL(`https://127.0.0.1:${p}`).origin,
          new URL(`http://127.0.0.1:${p}`).origin,
        ]))];
      }
    } catch {
      // Ignore missing hub file and check next root
    }
  }
  return null;
}

export function parseScheduleTimes(raw) {
  const parts = String(raw || '').split(/[\s,，、;；]+/).filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const p of parts) {
    const m = p.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    if (!m) continue;
    const hh = String(Number(m[1])).padStart(2, '0');
    const mm = m[2];
    const norm = `${hh}:${mm}`;
    if (!seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  out.sort();
  return out.slice(0, 6);
}

export function buildWarmupPrompt({
  pool = 'claude',
  cadence = 'weekdays',
  timesStr = '08:30, 13:45',
  tz = 'UTC',
  lang = 'zh',
} = {}) {
  const times = parseScheduleTimes(timesStr);
  if (!times.length) return '';
  const safeTz = /^[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)*$/.test(String(tz || '')) ? String(tz) : 'UTC';
  const dow = cadence === 'daily' ? '*' : '1-5';

  // Group times sharing the same minute into a single standard 5-field cron expression
  const byMin = new Map();
  for (const tm of times) {
    const [hh, mm] = tm.split(':');
    let g = byMin.get(mm);
    if (!g) {
      g = { mm: Number(mm), hours: [], labels: [] };
      byMin.set(mm, g);
    }
    g.hours.push(Number(hh));
    g.labels.push(tm);
  }
  const cronGroups = [...byMin.values()].map(g => ({
    label: g.labels.join('/'),
    cron: `CRON_TZ=${safeTz} ${g.mm} ${g.hours.join(',')} * * ${dow}`,
  }));

  const targetPools = pool === 'both'
    ? ['Claude', 'Gemini']
    : [pool === 'gemini' ? 'Gemini' : 'Claude'];

  const segments = [];
  for (const pName of targetPools) {
    for (const cg of cronGroups) {
      segments.push({ pool: pName, label: cg.label, cron: cg.cron });
    }
  }

  if (lang === 'en') {
    const cadenceTxt = cadence === 'daily' ? 'Every day' : 'Weekdays (Mon-Fri)';
    const poolTxt = targetPools.join(' & ');
    const lines = segments.map((seg, i) =>
      `${i + 1}. [${seg.pool}] ${seg.label} -> \`${seg.cron}\` (Name: ${seg.pool} 5h Warmup ${seg.label})`);
    return [
      `/automation Create ${segments.length} official built-in scheduled automation${segments.length > 1 ? 's' : ''} (builtin: schedule) using the exact segments below. All details are provided—skip follow-up questions, write the config directly, and give me the Automations dashboard link to enable:`,
      '',
      `Timezone: ${safeTz}`,
      `Cadence: ${cadenceTxt}`,
      `Target pool: ${poolTxt} (use a lightweight available model from each pool)`,
      'Prompt for each run: Reply with only "Ready" and nothing else. Do not call any tools or read any files.',
      '',
      'Scheduled segments:',
      ...lines,
    ].join('\n');
  }

  const cadenceTxt = cadence === 'daily' ? '每天' : '工作日（周一至周五）';
  const poolTxt = targetPools.join(' + ');
  const lines = segments.map((seg, i) =>
    `${i + 1}. [${seg.pool}] ${seg.label} -> \`${seg.cron}\`（名称：${seg.pool} 5h 预热 ${seg.label}）`);
  return [
    `/automation 请使用官方内置定时任务（builtin: schedule），按以下分段配置创建 ${segments.length} 个定时任务（信息已齐全，无需再反问，请直接写入配置并给出 Automations 启用入口）：`,
    '',
    `时区：${safeTz}`,
    `重复：${cadenceTxt}`,
    `目标模型池：${poolTxt}（各池请选用可用的轻量模型）`,
    '单次任务内容：仅回复「已就绪」三个字即可，不要调用任何工具，不要读取任何文件。',
    '',
    '分段定时配置：',
    ...lines,
  ].join('\n');
}

/**
 * In-page runtime injected into the Antigravity renderer via CDP.
 * Scheme A (Clear Hierarchy & 4-Tier Tactile Quota) — completely self-contained.
 */
function mountHud(ownerTs, bundleHash, parseScheduleTimes, buildWarmupPrompt) {
  if (globalThis.__antigravityHud?.owner > ownerTs) return 'superseded';
  if (globalThis.__antigravityHud?.owner === ownerTs && globalThis.__antigravityHud?.hash === bundleHash) {
    return true;
  }
  globalThis.__antigravityHud?.dispose?.();
  globalThis.__agyMiniBar?.dispose?.();

  const I18N = {
    zh: {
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
      cumReply: '累计输出',
      reqCount: '请求次数',
      ctxTitle: '上下文窗口',
      turn0: '首轮输入',
      read: '读取上下文',
      think: '思考',
      write: '回复输出',
      remLabel: '剩余可用',
      compactHint: '上下文接近上限，建议执行 /compact 压缩',
      compactLabel: '/compact',
      compactTitle: '输入框为空时自动填入 /compact，否则复制到剪贴板',
      quotaTitle: '模型剩余额度',
      activePool: '当前',
      langLabel: '显示语言',
      copied: '已复制 ✓',
      inserted: '已填入 ✓',
      unpinTip: '已钉住，点击取消',
      pinnedLabel: '已钉住',
      schedToggle: '定时预热配置 (/automation)',
      schedPoolLabel: '模型池',
      schedPoolBoth: '双池',
      schedCadenceLabel: '周期',
      schedWeekdays: '工作日',
      schedDaily: '每天',
      schedTimesLabel: '时间',
      schedTimesPlaceholder: '如 08:30, 13:45',
      schedInvalid: '请输入有效时间（如 08:30, 13:45）',
      schedCopyBtn: '填入 /automation 指令',
      schedCopyTitle: '对话框为空时自动填入，非空时复制到剪贴板',
      schedCopiedBtn: '已复制 ✓ 对话框非空，可手动粘贴',
    },
    en: {
      turnUnit: ' turns',
      cachePrefix: 'Hit ',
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
      streamSpeed: 'Stream Speed',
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
      compactTitle: 'Insert /compact when input is empty, otherwise copy',
      quotaTitle: 'Remaining Model Quotas',
      activePool: 'Active',
      langLabel: 'Language',
      copied: 'Copied ✓',
      inserted: 'Inserted ✓',
      unpinTip: 'Pinned, click to unpin',
      pinnedLabel: 'Pinned',
      schedToggle: 'Warmup Schedule (/automation)',
      schedPoolLabel: 'Pool',
      schedPoolBoth: 'Both',
      schedCadenceLabel: 'Cadence',
      schedWeekdays: 'Weekdays',
      schedDaily: 'Daily',
      schedTimesLabel: 'Times',
      schedTimesPlaceholder: 'e.g. 08:30, 13:45',
      schedInvalid: 'Enter valid HH:MM times (e.g. 08:30, 13:45)',
      schedCopyBtn: 'Insert /automation command',
      schedCopyTitle: 'Auto-inserts when chat input is empty; copies to clipboard otherwise',
      schedCopiedBtn: 'Copied ✓ Paste manually',
    },
  };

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
    schedCopiedTimer: null,
    compactCopiedUntil: 0,
    compactLockUntil: 0,
    compactFeedback: 'copied',
    schedOpen: false,
    schedCopiedUntil: 0,
    schedLockUntil: 0,
    schedPool: (() => {
      try {
        const v = localStorage.getItem('antigravity_hud_sched_pool') ?? localStorage.getItem('agy_mini_bar_sched_pool');
        return v === 'gemini' || v === 'claude' || v === 'both' ? v : '';
      } catch {
        return '';
      }
    })(),
    schedCadence: (() => {
      try {
        const v = localStorage.getItem('antigravity_hud_sched_cadence') ?? localStorage.getItem('agy_mini_bar_sched_cadence');
        return v === 'daily' ? 'daily' : 'weekdays';
      } catch {
        return 'weekdays';
      }
    })(),
    schedTimes: (() => {
      try {
        return localStorage.getItem('antigravity_hud_sched_times')
          || localStorage.getItem('agy_mini_bar_sched_times')
          || '08:30, 13:45';
      } catch {
        return '08:30, 13:45';
      }
    })(),
    lastPopKey: null,
    lastPopHtml: '',
    lastModelName: '',
    lang: (() => {
      try {
        const v = localStorage.getItem('antigravity_hud_lang') ?? localStorage.getItem('agy_mini_bar_lang');
        return v === 'en' ? 'en' : 'zh';
      } catch {
        return 'zh';
      }
    })(),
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

  const quotaTier = pct => (pct <= 0 ? 'empty' : pct <= 10 ? 'crit' : pct <= 25 ? 'warn' : 'ok');
  const quotaBarColor = pct => (pct <= 10 ? '#ef4444' : pct <= 25 ? '#f59e0b' : '#10b981');
  const quotaTextColor = pct => (pct <= 10 ? '#dc2626' : pct <= 25 ? '#d97706' : '#059669');
  const ctxColor = (pct, variant = 'text') => (pct >= 90 ? '#ef4444' : pct >= 75 ? (variant === 'icon' ? '#f59e0b' : '#d97706') : 'currentColor');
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
      <span class="mb-q5-pct mb-mono" data-el="q5Pct">100%</span>
      <span class="mb-q5-reset mb-mono" data-el="q5Reset" hidden></span>
      <span class="mb-q5-track" aria-hidden="true"><span class="mb-q5-fill" data-el="q5Fill"></span></span>
    </span>
  `;

  const SHARED_INLINE_CSS = `
      * { box-sizing: border-box; }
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
        color: color-mix(in srgb, var(--foreground, #18181b) 88%, transparent);
        font-weight: 500;
      }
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
        color: #ef4444;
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
        box-shadow: inset 0 1px 0 color-mix(in srgb, #ffffff 18%, transparent);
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
        color: var(--foreground, #18181b);
      }
      .mb-q5-reset {
        font-size: 10px;
        font-weight: 500;
        color: color-mix(in srgb, #be123c 88%, var(--foreground, #71717a));
      }
      .mb-q5-reset[hidden] { display: none; }
      .mb-q5-pill[data-tier="warn"] {
        background: color-mix(in srgb, #f59e0b 11%, transparent);
        border-color: color-mix(in srgb, #f59e0b 30%, transparent);
      }
      .mb-q5-pill[data-tier="warn"] .mb-q5-lbl { color: color-mix(in srgb, #b45309 88%, var(--foreground, #18181b)); }
      .mb-q5-pill[data-tier="warn"] .mb-q5-pct { color: #d97706; font-weight: 650; }
      .mb-q5-pill[data-tier="crit"] {
        background: linear-gradient(180deg, color-mix(in srgb, #f43f5e 14%, transparent), color-mix(in srgb, #e11d48 9%, transparent));
        border-color: color-mix(in srgb, #f43f5e 38%, transparent);
        box-shadow: inset 0 1px 0 color-mix(in srgb, #ffffff 28%, transparent), 0 1px 3px rgba(225, 29, 72, 0.12);
      }
      .mb-q5-pill[data-tier="crit"] .mb-q5-lbl { color: color-mix(in srgb, #be123c 85%, var(--foreground, #18181b)); }
      .mb-q5-pill[data-tier="crit"] .mb-q5-pct { color: #dc2626; font-weight: 700; }
      .mb-q5-pill[data-tier="empty"] {
        background: linear-gradient(180deg, color-mix(in srgb, #ef4444 18%, transparent), color-mix(in srgb, #dc2626 12%, transparent));
        border-color: color-mix(in srgb, #ef4444 45%, transparent);
        box-shadow: inset 0 1px 0 color-mix(in srgb, #ffffff 26%, transparent), 0 1px 4px rgba(220, 38, 38, 0.16);
      }
      .mb-q5-pill[data-tier="empty"] .mb-q5-lbl { color: #dc2626; font-weight: 650; }
      .mb-q5-pill[data-tier="empty"] .mb-q5-pct { display: none; }
      @media (prefers-reduced-motion: reduce) {
        .mb-q5-fill { transition: none; }
      }
  `;

  ctxShadow.innerHTML = `
    <style>
      :host { all: initial; display: inline-flex; align-items: center; }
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
      <div class="mb-seg mb-seg-ctx-inline" data-key="ctx" tabindex="0" role="button">
        ${CTX_SVG_HTML}
        <span class="mb-val mb-mono" data-el="ctxPct">0%</span>
      </div>
      <button type="button" class="mb-compact" data-el="compact" title="/compact">/compact</button>
    </div>
  `;

  shadow.innerHTML = `
    <style>
      :host { all: initial; display: block; width: 100%; }
      * { box-sizing: border-box; }
      .mb-host-inner {
        container-type: inline-size;
        width: 100%;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif;
        font-variant-numeric: tabular-nums;
        user-select: none;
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
        height: 27px;
        padding: 2px 4px 0;
        font-size: 11px;
        line-height: 16px;
        color: color-mix(in srgb, var(--foreground, #71717a) 58%, transparent);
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
        color: color-mix(in srgb, var(--foreground, #18181b) 88%, transparent);
        font-weight: 500;
      }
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
        @container (max-width: 400px) {
          .mb-seg-total, .mb-div-total, .mb-qwk-sub { display: none; }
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
        box-shadow:
          0 0 0 0.5px color-mix(in srgb, var(--foreground, #71717a) 8%, transparent),
          0 10px 28px -6px rgba(0, 0, 0, 0.16),
          0 2px 6px -1px rgba(0, 0, 0, 0.06);
        color: var(--foreground, #18181b);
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
      .mb-badge { font-size: 10px; font-weight: 500; padding: 1px 6px; border-radius: 999px; background: color-mix(in srgb, #10b981 14%, transparent); color: #059669; }
      .mb-qrow { display: grid; grid-template-columns: 52px 1fr 118px; align-items: center; gap: 10px; font-size: 11px; margin: 4px 0; }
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
        color: #ef4444;
      }
      .mb-sched-box {
        margin-top: 8px;
        padding-top: 8px;
        border-top: 1px solid color-mix(in srgb, var(--foreground, #71717a) 10%, transparent);
      }
      .mb-sched-toggle {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        border: 1px solid color-mix(in srgb, var(--foreground, #71717a) 12%, transparent);
        border-radius: 7px;
        background: color-mix(in srgb, var(--foreground, #71717a) 4.5%, transparent);
        color: inherit;
        font: inherit;
        font-size: 11px;
        font-weight: 500;
        padding: 5px 8px;
        cursor: pointer;
        opacity: 0.92;
        transition: background-color 0.14s ease, border-color 0.14s ease, opacity 0.14s ease;
      }
      .mb-sched-toggle:hover {
        opacity: 1;
        background: color-mix(in srgb, var(--foreground, #71717a) 8%, transparent);
        border-color: color-mix(in srgb, var(--foreground, #71717a) 22%, transparent);
      }
      .mb-sched-panel {
        margin-top: 8px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .mb-sched-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 11px;
      }
      .mb-sched-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
      }
      .mb-sched-chip {
        border: 1px solid color-mix(in srgb, var(--foreground, #71717a) 14%, transparent);
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: 10px;
        padding: 2px 6px;
        border-radius: 5px;
        cursor: pointer;
        opacity: 0.8;
        transition: background-color 0.14s ease, border-color 0.14s ease, opacity 0.14s ease;
      }
      .mb-sched-chip:hover { opacity: 1; background: color-mix(in srgb, var(--foreground, #71717a) 7%, transparent); }
      .mb-sched-chip[data-active="true"] {
        opacity: 1;
        border-color: color-mix(in srgb, #10b981 48%, transparent);
        background: color-mix(in srgb, #10b981 12%, transparent);
        color: #059669;
        font-weight: 600;
      }
      .mb-sched-input {
        width: 100%;
        padding: 4px 7px;
        border-radius: 6px;
        border: 1px solid color-mix(in srgb, var(--foreground, #71717a) 18%, transparent);
        background: color-mix(in srgb, var(--foreground, #71717a) 4%, transparent);
        color: inherit;
        font-size: 11px;
        outline: none;
      }
      .mb-sched-input:focus {
        border-color: color-mix(in srgb, #10b981 60%, transparent);
      }
      .mb-sched-pre {
        margin: 0;
        padding: 6px 8px;
        border-radius: 6px;
        border: 1px solid color-mix(in srgb, var(--foreground, #71717a) 11%, transparent);
        background: color-mix(in srgb, var(--foreground, #71717a) 5%, transparent);
        font-size: 10px;
        line-height: 1.4;
        white-space: pre-wrap;
        word-break: break-word;
        max-height: 82px;
        overflow-y: auto;
        user-select: text;
      }
      .mb-sched-copy {
        width: 100%;
        padding: 5.5px 10px;
        border-radius: 7px;
        border: 1px solid color-mix(in srgb, #10b981 40%, transparent);
        background: color-mix(in srgb, #10b981 13%, transparent);
        color: #059669;
        font: inherit;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        transition: background-color 0.14s ease, opacity 0.14s ease;
      }
      .mb-sched-copy:hover:not(:disabled) { background: color-mix(in srgb, #10b981 20%, transparent); }
      .mb-sched-copy:disabled { opacity: 0.45; cursor: not-allowed; }
    </style>
    <div class="mb-host-inner">
      <div class="mb-wrap" data-el="wrap" data-solo="false">
        <div class="mb-group mb-group-left">
          <div class="mb-seg" data-key="speed" tabindex="0" role="button" hidden>
            <svg class="mb-gauge" data-el="gauge" data-streaming="false" viewBox="0 0 18 16" aria-hidden="true">
              <path d="M 3.87 13.11 A 6.7 6.7 0 1 1 14.13 13.11" fill="none" stroke="currentColor" stroke-opacity="0.22" stroke-width="1.7" stroke-linecap="round"/>
              <path class="mb-gauge-arc" data-el="gaugeArc" d="M 3.87 13.11 A 6.7 6.7 0 1 1 14.13 13.11" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-dasharray="${GAUGE_L.toFixed(2)}" stroke-dashoffset="${GAUGE_L.toFixed(2)}" stroke-opacity="0"/>
              <g class="mb-gauge-needle" data-el="gaugeNeedle" style="transform:rotate(-126deg)">
                <line x1="9" y1="8.8" x2="9" y2="3.3" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"/>
              </g>
              <circle class="mb-gauge-hub" data-el="gaugeHub" cx="9" cy="8.8" r="1.45" fill="currentColor"/>
            </svg>
            <span class="mb-val mb-mono" data-el="speedVal">--</span>
            <span class="mb-turns">· <span data-el="turns">--</span></span>
          </div>
          <span class="mb-div mb-div-total" data-el="divTotal" hidden></span>
          <div class="mb-seg mb-seg-total" data-key="total" tabindex="0" role="button" hidden>
            <span data-el="cacheTxt">缓存 0%</span>
            <span>·</span>
            <span class="mb-mono" data-el="totalVal">0</span>
          </div>
        </div>
        <div class="mb-group">
          <div class="mb-seg" data-key="ctx" tabindex="0" role="button" hidden>
            ${CTX_SVG_HTML}
            <span class="mb-ctx-lbl" data-el="ctxLbl">上下文</span>
            <span class="mb-val mb-mono" data-el="ctxPct">0%</span>
          </div>
          <button type="button" class="mb-compact" data-el="compact" title="/compact">/compact</button>
          <span class="mb-div" data-el="divQuota" hidden></span>
          <div class="mb-seg mb-seg-quota" data-key="quota" tabindex="0" role="button" hidden>
            ${Q5_PILL_HTML}
            <span class="mb-qwk-sub mb-mono" data-el="qWk"></span>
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
    state.schedOpen = false;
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

  const getUserTz = () => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
  };

  const buildCurrentSchedCmd = activePool => {
    const pool = state.schedPool || (activePool?.rawName?.includes('gemini') ? 'gemini' : 'claude');
    return buildWarmupPrompt({
      pool,
      cadence: state.schedCadence,
      timesStr: state.schedTimes,
      tz: getUserTz(),
      lang: state.lang,
    });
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

  function buildPopoverHtml(key) {
    const d = state.data;
    const t = I18N[state.lang];
    if (!d) return '';
    const isPinned = state.pinnedKey === key;
    const svgPin = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>';
    const pinHtml = isPinned
      ? `<button type="button" class="mb-pin-btn" data-action="unpin" title="${esc(t.unpinTip)}">${svgPin}<span>${t.pinnedLabel}</span></button>`
      : '';

    if (key === 'speed' && d.speed) {
      const sp = d.speed;
      const totDur = (sp.ttft || 0) + (sp.streaming || 0);
      const ttftPct = totDur > 0 ? Math.round((sp.ttft / totDur) * 100) : 0;
      const streamVal = sp.streamTps != null ? `${sp.streamTps.toFixed(1)} tok/s` : `${sp.tps.toFixed(1)} tok/s`;
      return `
        <div class="mb-pop-title"><span>${t.speedTitle}</span><span class="mb-pop-title-r"><span class="mb-pop-sub mb-mono">${streamVal}</span>${pinHtml}</span></div>
        <div class="mb-bar-track">
          <div class="mb-bar-seg" style="width:${ttftPct}%;background:#f59e0b"></div>
          <div class="mb-bar-seg" style="width:${100 - ttftPct}%;background:#10b981"></div>
        </div>
        <div class="mb-row"><span class="mb-k">${t.streamSpeed}</span><span class="mb-v mb-mono">${streamVal}</span></div>
        <div class="mb-row"><span class="mb-k"><i class="mb-swatch" style="background:#f59e0b"></i>${t.ttft}</span><span class="mb-v mb-mono">${fmtSec(sp.ttft)} (${ttftPct}%)</span></div>
        <div class="mb-row"><span class="mb-k"><i class="mb-swatch" style="background:#10b981"></i>${t.streaming}</span><span class="mb-v mb-mono">${fmtSec(sp.streaming)} (${100 - ttftPct}%)</span></div>
        <div class="mb-row"><span class="mb-k">${t.duration}</span><span class="mb-v mb-mono">${fmtSec(sp.duration)}</span></div>
        <div class="mb-row"><span class="mb-k">${t.thisOutput}</span><span class="mb-v mb-mono">${fmtTok(sp.output)} (${t.thinkLabel} ${fmtTok(sp.thinking)} / ${t.replyLabel} ${fmtTok(sp.reply)})</span></div>
      `;
    }

    if (key === 'total' && d.sessionTotal) {
      const st = d.sessionTotal;
      const cumCachePct = resolveSessionCacheHitPct(d);
      const latestCachePct = Number.isFinite(d.context?.cacheHitPct) ? clampPct(d.context.cacheHitPct) : 0;
      const latestHitRow = d.requestCount > 0 && d.context?.used > 0
        ? `<div class="mb-row"><span class="mb-k">${t.latestCacheHit}</span><span class="mb-v mb-mono"${latestCachePct === 0 ? ' style="opacity:0.6"' : ''}>${latestCachePct}%</span></div>`
        : '';
      let cacheRow = '';
      if (d.lastStepEpochMs && /gemini|claude/i.test(state.lastModelName || '')) {
        const leftMs = 300_000 - (Date.now() - d.lastStepEpochMs);
        const cacheTxt = leftMs > 0 ? t.cacheLeft.replace('{m}', String(Math.ceil(leftMs / 60_000))) : t.cacheExpired;
        cacheRow = `<div class="mb-row"><span class="mb-k">${t.cacheWindow}</span><span class="mb-v mb-mono"${leftMs > 0 ? '' : ' style="opacity:0.6"'}>${cacheTxt}</span></div>`;
      }
      return `
        <div class="mb-pop-title"><span>${t.totalTitle}</span><span class="mb-pop-title-r"><span class="mb-pop-sub mb-mono">${fmtTok(st.total)} tok</span>${pinHtml}</span></div>
        <div class="mb-row"><span class="mb-k">${t.cumInput}</span><span class="mb-v mb-mono">${fmtTok(st.input)}</span></div>
        <div class="mb-row"><span class="mb-k">${t.cumCached}</span><span class="mb-v mb-mono" style="color:#059669">${fmtTok(st.cached)} (${cumCachePct}%)</span></div>
        ${latestHitRow}
        ${cacheRow}
        <div class="mb-row"><span class="mb-k">${t.cumThinking}</span><span class="mb-v mb-mono">${fmtTok(st.thinking)}</span></div>
        <div class="mb-row"><span class="mb-k">${t.cumReply}</span><span class="mb-v mb-mono">${fmtTok(st.output)}</span></div>
        <div class="mb-row"><span class="mb-k">${t.reqCount}</span><span class="mb-v mb-mono">${d.requestCount}</span></div>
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
        <div class="mb-pop-title"><span>${t.ctxTitle}</span><span class="mb-pop-title-r"><span class="mb-pop-sub mb-mono">${pctTxt} · ${fmtTok(c.used)} / ${c.max > 0 ? fmtTok(c.max) : '--'}</span>${pinHtml}</span></div>
        <div class="mb-bar-track">
          <div class="mb-bar-seg" style="width:${w(c.turn0)};background:#6366f1"></div>
          <div class="mb-bar-seg" style="width:${w(c.read)};background:#38bdf8"></div>
          <div class="mb-bar-seg" style="width:${w(c.think)};background:#a855f7"></div>
          <div class="mb-bar-seg" style="width:${w(c.write)};background:#10b981"></div>
        </div>
        <div class="mb-row"><span class="mb-k"><i class="mb-swatch" style="background:#6366f1"></i>${t.turn0}</span><span class="mb-v mb-mono">${fmtTok(c.turn0)}</span></div>
        <div class="mb-row"><span class="mb-k"><i class="mb-swatch" style="background:#38bdf8"></i>${t.read}</span><span class="mb-v mb-mono">${fmtTok(c.read)}</span></div>
        <div class="mb-row"><span class="mb-k"><i class="mb-swatch" style="background:#a855f7"></i>${t.think}</span><span class="mb-v mb-mono">${fmtTok(c.think)}</span></div>
        <div class="mb-row"><span class="mb-k"><i class="mb-swatch" style="background:#10b981"></i>${t.write}</span><span class="mb-v mb-mono">${fmtTok(c.write)}</span></div>
        <div class="mb-row" style="border-top:1px solid color-mix(in srgb,currentColor 10%,transparent);margin-top:4px;padding-top:5px;">
          <span class="mb-k">${t.remLabel}</span><span class="mb-v mb-mono">${rem}</span>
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
              <span class="mb-qval mb-mono"><strong style="color:${txtCol}">${pctStr}</strong>${resetTxt ? ` <span style="opacity:0.6;font-size:10px">(${esc(resetTxt)})</span>` : ''}</span>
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
      const defaultPool = activePool?.rawName?.includes('gemini') ? 'gemini' : 'claude';
      const curSchedPool = state.schedPool || defaultPool;
      const schedCmd = buildCurrentSchedCmd(activePool);
      const schedCopied = Date.now() < state.schedCopiedUntil;
      const presets = ['08:30', '08:30, 13:45', '08:00, 13:15, 18:30'];
      const curNormTimes = parseScheduleTimes(state.schedTimes).join(', ');
      const schedBody = state.schedOpen ? `
        <div class="mb-sched-panel">
          <div class="mb-sched-row">
            <span class="mb-foot-lbl">${t.schedPoolLabel}</span>
            <div class="mb-seg-ctrl">
              <button type="button" class="mb-seg-opt" data-action="set-sched-pool" data-pool="claude" data-active="${curSchedPool === 'claude' ? 'true' : 'false'}">Claude</button>
              <button type="button" class="mb-seg-opt" data-action="set-sched-pool" data-pool="gemini" data-active="${curSchedPool === 'gemini' ? 'true' : 'false'}">Gemini</button>
              <button type="button" class="mb-seg-opt" data-action="set-sched-pool" data-pool="both" data-active="${curSchedPool === 'both' ? 'true' : 'false'}">${t.schedPoolBoth}</button>
            </div>
          </div>
          <div class="mb-sched-row">
            <span class="mb-foot-lbl">${t.schedCadenceLabel}</span>
            <div class="mb-seg-ctrl">
              <button type="button" class="mb-seg-opt" data-action="set-sched-cadence" data-cadence="weekdays" data-active="${state.schedCadence === 'weekdays' ? 'true' : 'false'}">${t.schedWeekdays}</button>
              <button type="button" class="mb-seg-opt" data-action="set-sched-cadence" data-cadence="daily" data-active="${state.schedCadence === 'daily' ? 'true' : 'false'}">${t.schedDaily}</button>
            </div>
          </div>
          <div class="mb-sched-chips">
            ${presets.map(p => `<button type="button" class="mb-sched-chip mb-mono" data-action="set-sched-preset" data-times="${p}" data-active="${curNormTimes === p ? 'true' : 'false'}">${p}</button>`).join('')}
          </div>
          <input type="text" class="mb-sched-input mb-mono" data-el="schedInput" value="${esc(state.schedTimes)}" placeholder="${esc(t.schedTimesPlaceholder)}" aria-label="${esc(t.schedTimesLabel)}" />
          <pre class="mb-sched-pre mb-mono" data-el="schedPre">${esc(schedCmd || t.schedInvalid)}</pre>
          <button type="button" class="mb-sched-copy" data-action="copy-sched" title="${esc(t.schedCopyTitle)}" ${schedCmd ? '' : 'disabled'}>${schedCopied ? t.schedCopiedBtn : t.schedCopyBtn}</button>
        </div>
      ` : '';
      return `
        <div class="mb-pop-title"><span>${t.quotaTitle}</span>${pinHtml ? `<span class="mb-pop-title-r">${pinHtml}</span>` : ''}</div>
        ${poolsHtml}
        <div class="mb-sched-box">
          <button type="button" class="mb-sched-toggle" data-action="toggle-sched" aria-expanded="${state.schedOpen ? 'true' : 'false'}">
            <span>${t.schedToggle}</span>
            <span>${state.schedOpen ? '▾' : '▸'}</span>
          </button>
          ${schedBody}
        </div>
        <div class="mb-pop-foot">
          <span class="mb-foot-lbl">${t.langLabel}</span>
          <div class="mb-seg-ctrl" role="group" aria-label="Language">
            <button type="button" class="mb-seg-opt" data-action="set-lang" data-lang="zh" data-active="${state.lang === 'zh' ? 'true' : 'false'}">中文</button>
            <button type="button" class="mb-seg-opt" data-action="set-lang" data-lang="en" data-active="${state.lang === 'en' ? 'true' : 'false'}">EN</button>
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
    for (const langOpt of popEl.querySelectorAll('[data-action="set-lang"]')) {
      langOpt.onclick = e => {
        e.stopPropagation();
        const nextLang = langOpt.dataset.lang === 'en' ? 'en' : 'zh';
        if (state.lang === nextLang) return;
        state.lang = nextLang;
        try { localStorage.setItem('antigravity_hud_lang', state.lang); } catch {}
        render();
      };
    }
    const schedToggle = popEl.querySelector('[data-action="toggle-sched"]');
    if (schedToggle) {
      schedToggle.onclick = e => {
        e.stopPropagation();
        state.schedOpen = !state.schedOpen;
        if (state.schedOpen) state.pinnedKey = 'quota';
        refreshPopover();
      };
    }
    for (const poolOpt of popEl.querySelectorAll('[data-action="set-sched-pool"]')) {
      poolOpt.onclick = e => {
        e.stopPropagation();
        const nextPool = poolOpt.dataset.pool;
        if (!['claude', 'gemini', 'both'].includes(nextPool)) return;
        state.schedPool = nextPool;
        try { localStorage.setItem('antigravity_hud_sched_pool', nextPool); } catch {}
        refreshPopover();
      };
    }
    for (const cadOpt of popEl.querySelectorAll('[data-action="set-sched-cadence"]')) {
      cadOpt.onclick = e => {
        e.stopPropagation();
        const nextCad = cadOpt.dataset.cadence === 'daily' ? 'daily' : 'weekdays';
        state.schedCadence = nextCad;
        try { localStorage.setItem('antigravity_hud_sched_cadence', nextCad); } catch {}
        refreshPopover();
      };
    }
    for (const chip of popEl.querySelectorAll('[data-action="set-sched-preset"]')) {
      chip.onclick = e => {
        e.stopPropagation();
        state.schedTimes = chip.dataset.times || '08:30, 13:45';
        try { localStorage.setItem('antigravity_hud_sched_times', state.schedTimes); } catch {}
        refreshPopover();
      };
    }
    const schedInput = popEl.querySelector('[data-el="schedInput"]');
    if (schedInput) {
      schedInput.onclick = e => e.stopPropagation();
      schedInput.onkeydown = e => { if (e.key !== 'Escape') e.stopPropagation(); };
      schedInput.oninput = () => {
        state.schedTimes = schedInput.value;
        try { localStorage.setItem('antigravity_hud_sched_times', state.schedTimes); } catch {}
        const activePool = matchActivePool(state.data?.quota?.groups || [], state.lastModelName);
        const cmd = buildCurrentSchedCmd(activePool);
        const pre = popEl.querySelector('[data-el="schedPre"]');
        if (pre) pre.textContent = cmd || I18N[state.lang].schedInvalid;
        const copyBtn = popEl.querySelector('[data-action="copy-sched"]');
        if (copyBtn) copyBtn.disabled = !cmd;
        const norm = parseScheduleTimes(state.schedTimes).join(', ');
        for (const chip of popEl.querySelectorAll('[data-action="set-sched-preset"]')) {
          chip.dataset.active = chip.dataset.times === norm ? 'true' : 'false';
        }
      };
    }
    const copySchedBtn = popEl.querySelector('[data-action="copy-sched"]');
    if (copySchedBtn) {
      copySchedBtn.onclick = e => {
        e.stopPropagation();
        const nowMs = Date.now();
        if (nowMs < state.schedLockUntil) return;
        state.schedLockUntil = nowMs + 300;
        const activePool = matchActivePool(state.data?.quota?.groups || [], state.lastModelName);
        const cmd = buildCurrentSchedCmd(activePool);
        if (!cmd) return;
        const box = findComposerBox();
        const inserted = tryInsertComposerText(box, cmd);
        if (inserted) {
          clearTimeout(state.schedCopiedTimer);
          state.schedCopiedTimer = null;
          state.schedCopiedUntil = 0;
          state.schedOpen = false;
          state.pinnedKey = null;
          state.hoverKey = null;
          refreshPopover();
          findComposerEditor(box)?.focus?.();
          return;
        }
        navigator.clipboard?.writeText(cmd).catch(() => {});
        state.schedCopiedUntil = nowMs + 2200;
        clearTimeout(state.schedCopiedTimer);
        copySchedBtn.textContent = I18N[state.lang].schedCopiedBtn;
        state.schedCopiedTimer = setTimeout(() => {
          state.schedCopiedTimer = null;
          if (!state.disposed && (state.pinnedKey === 'quota' || state.hoverKey === 'quota')) {
            const btn = popEl.querySelector('[data-action="copy-sched"]');
            if (btn) btn.textContent = I18N[state.lang].schedCopyBtn;
          }
        }, 2250);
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

  function refreshPopover() {
    const activeKey = state.pinnedKey || state.hoverKey;
    if (activeKey !== 'quota') state.schedOpen = false;
    for (const seg of allSegs()) {
      seg.dataset.active = seg.dataset.key === activeKey ? 'true' : 'false';
    }
    if (!activeKey) {
      void closePopover();
      return;
    }
    const html = buildPopoverHtml(activeKey);
    if (!html) {
      void closePopover();
      return;
    }
    const wasOpen = isPopOpen();
    const switchedKey = wasOpen && state.lastPopKey && state.lastPopKey !== activeKey;
    popEl.dataset.pinned = state.pinnedKey === activeKey ? 'true' : 'false';
    popEl.dataset.switching = switchedKey ? 'true' : 'false';

    const editingSched = wasOpen && activeKey === 'quota' && shadow.activeElement?.dataset?.el === 'schedInput';
    if (!editingSched && (html !== state.lastPopHtml || !wasOpen)) {
      popEl.innerHTML = html;
      state.lastPopHtml = html;
      state.lastPopKey = activeKey;
      bindPopoverHandlers();
    }
    openPopover();
    const targetSeg = resolveAnchor(activeKey);
    if (targetSeg) positionPopover(targetSeg);
    if ((activeKey === 'quota' || activeKey === 'total') && !state.resetTimer) {
      scheduleResetTick(true);
    }
  }

  function render() {
    if (state.disposed) return false;
    const box = findComposerBox();
    if (!box) return false;
    if (host.previousElementSibling !== box) {
      box.after(host);
    }

    const slots = mountInlineSlots(box);
    state.ctxInlineMounted = slots.ctxInline;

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
      el('speedVal').textContent = shownSpeed != null ? `${shownSpeed.toFixed(1)} tok/s` : '--';
      el('turns').textContent = `${d.turnsCount}${t.turnUnit}`;
      const elapsedLive = d.lastStepEpochMs ? (Date.now() - d.lastStepEpochMs) : Infinity;
      const isLive = Boolean(d.lastStepEpochMs && elapsedLive >= 0 && elapsedLive < 5000);
      if (isLive) {
        state.liveTimer = setTimeout(() => {
          state.liveTimer = null;
          if (!state.disposed) render();
        }, Math.max(200, 5050 - elapsedLive));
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

      el('cacheTxt').textContent = `${t.cachePrefix}${resolveSessionCacheHitPct(d)}%`;
      el('totalVal').textContent = fmtTok(d.sessionTotal?.total || 0);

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
              qWk.style.color = '#dc2626';
              qWk.style.opacity = '1';
            } else {
              qWk.textContent = `${t.weeklyLeftPrefix} ${bw.pctLeft}%`;
              qWk.style.color = bw.pctLeft <= 25 ? quotaTextColor(bw.pctLeft) : '';
              qWk.style.opacity = bw.pctLeft <= 25 ? '1' : '';
            }
          } else {
            qWk.textContent = '';
          }
        }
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

  const findComposerEditor = box => box?.querySelector?.('[contenteditable="true"][role="textbox"]')
    || box?.querySelector?.('[contenteditable="true"]')
    || box?.querySelector?.('textarea');

  const isEditorEmpty = editor => {
    if (!editor) return false;
    if (editor.tagName === 'TEXTAREA') return !String(editor.value || '').trim();
    if (editor.querySelector?.('[data-lexical-decorator="true"]')) return false;
    const raw = String(editor.innerText ?? editor.textContent ?? '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    return raw.length === 0;
  };

  const tryInsertComposerText = (box, text) => {
    const editor = findComposerEditor(box);
    if (!editor || editor.disabled || editor.getAttribute?.('aria-disabled') === 'true') return false;
    if (!isEditorEmpty(editor)) return false;

    try {
      editor.focus();
      if (editor.tagName === 'TEXTAREA') {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
        if (setter) setter.call(editor, text);
        else editor.value = text;
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        return String(editor.value || '').includes(text);
      }

      const sel = window.getSelection?.();
      if (sel && document.createRange) {
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      }

      // Lexical handles synthetic paste asynchronously via microtask and synchronously calls preventDefault().
      // Do NOT fall through to execCommand when paste was accepted, otherwise it double-inserts.
      if (typeof ClipboardEvent === 'function' && typeof DataTransfer === 'function') {
        const dt = new DataTransfer();
        dt.setData('text/plain', text);
        const pasteEvt = new ClipboardEvent('paste', {
          clipboardData: dt,
          bubbles: true,
          cancelable: true,
        });
        const notCancelled = editor.dispatchEvent(pasteEvt);
        if (!notCancelled || pasteEvt.defaultPrevented) {
          return true;
        }
        const afterPaste = String(editor.innerText ?? editor.textContent ?? '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
        if (afterPaste.includes(text)) return true;
      }

      if (typeof document.execCommand === 'function') {
        return Boolean(document.execCommand('insertText', false, text));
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
    const inserted = tryInsertComposerText(box, '/compact');
    if (!inserted) {
      navigator.clipboard?.writeText('/compact').catch(() => {});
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
      state.hideTimer = setTimeout(() => {
        state.hoverKey = null;
        if (!state.pinnedKey) refreshPopover();
      }, 160);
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
  document.addEventListener('click', onOutsideClick);
  document.addEventListener('keydown', onEscape);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('resize', onResize);

  const observer = new MutationObserver(() => {
    if (state.disposed || state.observerTimer) return;
    state.observerTimer = setTimeout(() => {
      state.observerTimer = null;
      if (state.disposed) return;
      const box = findComposerBox();
      if (!box) return;
      const boxW = box.getBoundingClientRect?.().width || 0;
      const expectInline = boxW === 0 || boxW >= 340;
      const hasFooter = Boolean(box.querySelector('.agy-composer-footer'));
      const missingInline = (state.ctxInlineMounted && !ctxHost.isConnected)
        || (!state.ctxInlineMounted && expectInline && hasFooter);
      if (!host.isConnected || missingInline || readActiveModelName(box) !== state.lastModelName) {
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
      };
    },
    apply(payload, path, expectedOwner) {
      if (state.owner > expectedOwner) return 'superseded';
      state.data = payload;
      state.path = path;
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
      clearTimeout(state.schedCopiedTimer);
      stopGaugeLoop();
      observer.disconnect();
      document.removeEventListener('click', onOutsideClick);
      document.removeEventListener('keydown', onEscape);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onResize);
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

export function buildBarBundle(owner = INSTANCE_TS) {
  const fnStr = mountHud.toString();
  const parseStr = parseScheduleTimes.toString();
  const promptStr = buildWarmupPrompt.toString();
  const hash = createHash('sha256').update(fnStr + parseStr + promptStr).digest('hex').slice(0, 16);
  const code = `(() => {\n${parseStr}\n${promptStr}\nreturn (${fnStr})(${Number(owner)}, ${JSON.stringify(hash)}, parseScheduleTimes, buildWarmupPrompt);\n})()`;
  return { code, hash };
}

/**
 * Start background CDP injector that mounts the minimal bar below the active composer.
 */
export function startBarInjector(getPayload, options = {}) {
  const owner = options.instanceTs ?? INSTANCE_TS;
  const bundle = buildBarBundle(owner);
  const sockets = new Map();
  let cachedPages = [];
  let lastListAt = 0;
  let stopped = false;
  let busy = false;
  let status = 'starting';
  let lastStatusError = '';

  const retire = (entry, id) => {
    if (entry.closed) return;
    entry.closed = true;
    for (const cb of entry.pending.values()) cb(undefined);
    entry.pending.clear();
    try { entry.ws.close(); } catch {}
    if (sockets.get(id) === entry) sockets.delete(id);
  };

  const command = (entry, method, params) => new Promise(resolve => {
    if (entry.ws.readyState !== 1) return resolve(undefined);
    const id = entry.nextId++;
    const timer = setTimeout(() => { entry.pending.delete(id); resolve(undefined); }, 3000);
    entry.pending.set(id, msg => { clearTimeout(timer); resolve(msg?.result); });
    try { entry.ws.send(JSON.stringify({ id, method, params })); }
    catch { clearTimeout(timer); entry.pending.delete(id); resolve(undefined); }
  });

  const evaluate = async (entry, context, expression) => {
    if (!context || context !== entry.context) return undefined;
    const res = await command(entry, 'Runtime.evaluate', {
      uniqueContextId: context,
      expression,
      returnByValue: true,
    });
    return res?.result?.value;
  };

  const connect = async target => {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    const entry = { ws, pending: new Map(), nextId: 1, lastJson: '', lastPath: '', lastModel: '', origin: new URL(target.url).origin };
    await new Promise((resolve, reject) => {
      const fail = msg => { clearTimeout(t); retire(entry, target.id); reject(new Error(msg)); };
      const t = setTimeout(() => fail('ws timeout'), 3000);
      ws.onopen = () => { clearTimeout(t); resolve(); };
      ws.onerror = () => fail('ws error');
    });
    if (stopped) { retire(entry, target.id); throw new Error('stopped'); }

    ws.onmessage = ev => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.method === 'Runtime.executionContextCreated') {
          const ctx = msg.params.context;
          if (ctx.auxData?.isDefault && ctx.auxData.frameId === entry.frameId) {
            entry.context = ctx.origin === entry.origin ? ctx.uniqueId : null;
            entry.lastJson = '';
          }
        } else if (
          msg.method === 'Runtime.executionContextsCleared' ||
          (msg.method === 'Runtime.executionContextDestroyed' && msg.params.executionContextUniqueId === entry.context)
        ) {
          entry.context = null;
        }
        const cb = entry.pending.get(msg.id);
        if (cb) { entry.pending.delete(msg.id); cb(msg); }
      } catch {}
    };
    ws.onerror = ws.onclose = () => retire(entry, target.id);
    sockets.set(target.id, entry);

    const tree = await command(entry, 'Page.getFrameTree', {});
    entry.frameId = tree?.frameTree?.frame?.id;
    if (!entry.frameId || !await command(entry, 'Runtime.enable', {})) {
      retire(entry, target.id);
      throw new Error('Runtime.enable failed');
    }
    return entry;
  };

  const listPages = async () => {
    const now = Date.now();
    if (lastListAt && now - lastListAt < 4000) return cachedPages;

    let port;
    try {
      port = readFileSync(options.portFile || getPortFilePath(), 'utf8').split(/\r?\n/)[0].trim();
    } catch {
      status = 'port-missing';
      return [];
    }
    if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
      status = 'port-invalid';
      return [];
    }

    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const targets = await res.json();
      const verifiedOrigins = resolveVerifiedOrigins(options.productRoots, options.env);
      const wsOrigin = new URL(`ws://127.0.0.1:${Number(port)}`).origin;

      cachedPages = targets.filter(t => {
        if (t?.type !== 'page' || typeof t.id !== 'string' || !t.id || !URL.canParse(t.url) || !URL.canParse(t.webSocketDebuggerUrl)) {
          return false;
        }
        const u = new URL(t.url);
        if (verifiedOrigins) {
          if (!verifiedOrigins.includes(u.origin)) return false;
        } else if (!['127.0.0.1', 'localhost'].includes(u.hostname)) {
          return false;
        }
        const wsUrl = new URL(t.webSocketDebuggerUrl);
        return wsUrl.origin === wsOrigin && wsUrl.pathname === `/devtools/page/${t.id}`;
      });

      lastListAt = now;
      status = cachedPages.length ? 'ok' : 'no-page';
      lastStatusError = cachedPages.length ? '' : `no matching page; accepted origins: ${
        verifiedOrigins ? verifiedOrigins.join(', ') : 'any loopback'}; seen: ${
        targets.filter(t => t?.type === 'page').map(t => URL.canParse(t.url) ? new URL(t.url).origin : 'n/a').join(', ') || 'none'}`;

      const validIds = new Set(cachedPages.map(t => t.id));
      for (const [id, entry] of sockets) {
        if (!validIds.has(id)) retire(entry, id);
      }
      return cachedPages;
    } catch (err) {
      status = 'cdp-unreachable';
      lastStatusError = err.message;
      return [];
    }
  };

  const tick = async () => {
    if (busy || stopped) return;
    busy = true;
    try {
      const pages = await listPages();
      for (const target of pages) {
        if (stopped) break;
        try {
          const entry = sockets.get(target.id) || await connect(target);
          if (!entry.context) continue;
          const run = expr => evaluate(entry, entry.context, expr);

          let pageState = await run(`globalThis.__antigravityHud?.readState(${owner})??null`);
          if (pageState === 'superseded') {
            await stop();
            options.onSuperseded?.();
            return;
          }
          if (pageState?.owner !== owner || pageState?.hash !== bundle.hash) {
            const mounted = await run(bundle.code);
            if (mounted === 'superseded') {
              await stop();
              options.onSuperseded?.();
              return;
            }
            if (!mounted) continue;
            entry.lastJson = '';
            pageState = await run(`globalThis.__antigravityHud?.readState(${owner})??null`);
          }
          if (!pageState?.hasBox) continue;
          // Hidden windows are not rendered: skip DB reads / quota fetch / payload push until visible.
          if (pageState.hidden) continue;

          const convMatch = String(pageState.path || '').match(/\/c\/([0-9a-f-]{36})/);
          const payload = await getPayload(convMatch ? convMatch[1] : '');
          const json = JSON.stringify(payload);
          const modelStr = String(pageState.model || '');
          if (entry.lastJson !== json || entry.lastPath !== pageState.path || entry.lastModel !== modelStr) {
            const ok = await run(`globalThis.__antigravityHud?.apply(${json},${JSON.stringify(pageState.path)},${owner})??false`);
            if (ok === true) {
              entry.lastJson = json;
              entry.lastPath = pageState.path;
              entry.lastModel = modelStr;
            }
          }
        } catch (err) {
          const entry = sockets.get(target.id);
          if (entry) retire(entry, target.id);
          lastStatusError = err.message;
        }
      }
    } finally {
      busy = false;
    }
  };

  const stop = async () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    await Promise.all([...sockets].map(async ([id, entry]) => {
      try {
        await evaluate(entry, entry.context, `globalThis.__antigravityHud?.owner===${owner}&&globalThis.__antigravityHud.dispose()`);
      } finally {
        retire(entry, id);
      }
    }));
  };

  const timer = setInterval(tick, INTERVAL_MS);
  void tick();

  return {
    tick,
    stop,
    getStatus: () => ({ status, error: lastStatusError, pages: cachedPages.length }),
  };
}
