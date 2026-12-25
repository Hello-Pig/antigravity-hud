import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { buildBarBundle } from './hud_runtime.mjs';

export { buildBarBundle };

const INTERVAL_MS = 1000;
const INSTANCE_TS = Date.now();
const isValidPort = p => Number.isInteger(p) && p > 0 && p <= 65535;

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
  const expectedHttpPort = Number(match[2]);
  if (!isValidPort(expectedHttpPort)) return null;
  for (const root of productRoots) {
    try {
      const hub = JSON.parse(readFileSync(join(root, 'daemon', `hub_${match[2]}.json`), 'utf8'));
      if (hub?.httpPort === expectedHttpPort) {
        const ports = [...new Set([hub.httpsPort, hub.httpPort].filter(isValidPort))];
        if (ports.length > 0) {
          return [...new Set(ports.flatMap(p => [
            new URL(`https://127.0.0.1:${p}`).origin,
            new URL(`http://127.0.0.1:${p}`).origin,
            new URL(`https://localhost:${p}`).origin,
            new URL(`http://localhost:${p}`).origin,
          ]))];
        }
      }
    } catch {
      // Ignore missing hub file and check next root
    }
  }
  return null;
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
  let pageError = '';
  let tickError = '';
  let mountDiagnostic = '';
  let mountedPages = 0;

  const clearPages = (nextStatus, nextError = '') => {
    status = nextStatus;
    pageError = nextError;
    tickError = '';
    mountDiagnostic = '';
    mountedPages = 0;
    lastListAt = 0;
    cachedPages = [];
    for (const [id, entry] of [...sockets]) retire(entry, id);
  };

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
    const entry = {
      ws,
      pending: new Map(),
      nextId: 1,
      lastJson: '',
      lastPath: '',
      lastModel: '',
      lastWarmupId: '',
      lastUpdateActionId: '',
      lastQuotaRefreshId: '',
      origin: new URL(target.url).origin,
      ready: false,
      hasBox: false,
      hidden: false,
    };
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
            entry.lastWarmupId = '';
            entry.lastUpdateActionId = '';
            entry.lastQuotaRefreshId = '';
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
      clearPages('port-missing');
      return [];
    }
    if (!/^\d{1,5}$/.test(port) || !isValidPort(Number(port))) {
      clearPages('port-invalid');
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
      pageError = cachedPages.length ? '' : `no matching page; accepted origins: ${
        verifiedOrigins ? verifiedOrigins.join(', ') : 'any loopback'}; seen: ${
        targets.filter(t => t?.type === 'page').map(t => URL.canParse(t.url) ? new URL(t.url).origin : 'n/a').join(', ') || 'none'}`;

      const validIds = new Set(cachedPages.map(t => t.id));
      for (const [id, entry] of sockets) {
        if (!validIds.has(id)) retire(entry, id);
      }
      return cachedPages;
    } catch (err) {
      clearPages('cdp-unreachable', err.message);
      return [];
    }
  };

  const tick = async () => {
    if (busy || stopped) return;
    busy = true;
    try {
      const pages = await listPages();
      let roundError = '';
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
            entry.lastWarmupId = '';
            entry.lastUpdateActionId = '';
            entry.lastQuotaRefreshId = '';
            pageState = await run(`globalThis.__antigravityHud?.readState(${owner})??null`);
          }
          entry.ready = true;
          entry.hasBox = Boolean(pageState?.hasBox);
          entry.hidden = Boolean(pageState?.hidden);
          const wp = pageState?.warmupPatch;
          if (wp && typeof wp.id === 'string' && wp.id && wp.id !== entry.lastWarmupId && wp.patch && typeof wp.patch === 'object') {
            entry.lastWarmupId = wp.id;
            try {
              options.onWarmupConfig?.(wp.patch, wp.id);
            } catch {}
            for (const other of sockets.values()) other.lastJson = '';
          }
          const ua = pageState?.updateAction;
          if (ua && typeof ua.id === 'string' && ua.id && ua.id !== entry.lastUpdateActionId && ua.action && typeof ua.action === 'object') {
            entry.lastUpdateActionId = ua.id;
            try {
              options.onUpdateAction?.(ua.action, ua.id);
            } catch {}
            for (const other of sockets.values()) other.lastJson = '';
          }
          const qr = pageState?.quotaRefresh;
          if (qr && typeof qr.id === 'string' && qr.id && qr.id !== entry.lastQuotaRefreshId) {
            entry.lastQuotaRefreshId = qr.id;
            try {
              options.onQuotaRefresh?.(qr.id, { force: Boolean(qr.force) });
            } catch {}
            for (const other of sockets.values()) other.lastJson = '';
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
          roundError = err.message;
        }
      }
      tickError = roundError;
      let mounted = 0;
      let missingBox = 0;
      for (const target of pages) {
        const entry = sockets.get(target.id);
        if (!entry?.ready) continue;
        if (entry.hasBox) mounted += 1;
        else if (!entry.hidden) missingBox += 1;
      }
      mountedPages = mounted;
      mountDiagnostic = status === 'ok' && pages.length > 0 && mounted === 0 && missingBox > 0
        ? `composer box not found on ${missingBox}/${pages.length} visible page(s)`
        : '';
    } finally {
      busy = false;
    }
  };

  const stop = async ({ disposeHud = true } = {}) => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    await Promise.all([...sockets].map(async ([id, entry]) => {
      try {
        if (disposeHud) {
          await evaluate(entry, entry.context, `globalThis.__antigravityHud?.owner===${owner}&&globalThis.__antigravityHud.dispose()`);
        }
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
    getStatus: () => ({
      status,
      error: pageError || tickError || mountDiagnostic,
      pages: cachedPages.length,
      mounted: mountedPages,
    }),
  };
}
