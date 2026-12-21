import { execFile } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const DEFAULT_REPO_SLUG = 'Hello-Pig/antigravity-hud';
export const INITIAL_CHECK_DELAY_MS = 30_000;
export const CHECK_INTERVAL_MS = 12 * 60 * 60_000;
export const FAILED_CHECK_RETRY_MS = 60 * 60_000;
export const CHECK_TIMEOUT_MS = 4_000;
const UPDATE_GIT_TIMEOUT_MS = 60_000;
const RESTART_NOTIFY_DELAY_MS = 1_200;
const MAX_ACK_IDS = 16;

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
const SAFE_TAG_RE = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const SAFE_BRANCH_RE = /^[A-Za-z0-9._/-]+$/;

export function isUpdateCheckDisabledByEnv(env = process.env) {
  const raw = String(env?.ANTIGRAVITY_HUD_UPDATE_CHECK ?? '').trim().toLowerCase();
  return raw === '0' || raw === 'false' || raw === 'off' || raw === 'no';
}

export function parseSemver(raw) {
  const m = String(raw ?? '').trim().match(SEMVER_RE);
  if (!m) return null;
  const major = Number(m[1]);
  const minor = Number(m[2]);
  const patch = Number(m[3]);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    return null;
  }
  const pre = m[4] ? m[4].split('.') : [];
  return { major, minor, patch, pre, normalized: `${major}.${minor}.${patch}${m[4] ? `-${m[4]}` : ''}` };
}

export function compareSemver(aRaw, bRaw) {
  const a = typeof aRaw === 'object' && aRaw !== null ? aRaw : parseSemver(aRaw);
  const b = typeof bRaw === 'object' && bRaw !== null ? bRaw : parseSemver(bRaw);
  if (!a || !b) return null;
  for (const key of ['major', 'minor', 'patch']) {
    if (a[key] !== b[key]) return a[key] > b[key] ? 1 : -1;
  }
  if (a.pre.length === 0 && b.pre.length === 0) return 0;
  if (a.pre.length === 0) return 1;
  if (b.pre.length === 0) return -1;
  const len = Math.max(a.pre.length, b.pre.length);
  for (let i = 0; i < len; i++) {
    const ai = a.pre[i];
    const bi = b.pre[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    const aNum = /^\d+$/.test(ai);
    const bNum = /^\d+$/.test(bi);
    if (aNum && bNum) {
      const diff = Number(ai) - Number(bi);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    } else if (aNum !== bNum) {
      return aNum ? -1 : 1;
    } else if (ai !== bi) {
      return ai > bi ? 1 : -1;
    }
  }
  return 0;
}

export function isNewerVersion(latestRaw, currentRaw) {
  return compareSemver(latestRaw, currentRaw) === 1;
}

/**
 * Extract and strictly validate a release tag from GitHub's /releases/latest redirect URL.
 */
export function extractLatestTagFromUrl(urlStr, repoSlug = DEFAULT_REPO_SLUG) {
  if (!urlStr || typeof urlStr !== 'string') return null;
  let u;
  try {
    u = new URL(urlStr, 'https://github.com');
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.hostname.toLowerCase() !== 'github.com') return null;
  const escapedSlug = repoSlug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^/${escapedSlug}/releases/tag/(v?\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?)$`, 'i');
  const m = u.pathname.match(re);
  if (!m) return null;
  const rawTag = m[1];
  const parsed = parseSemver(rawTag);
  if (!parsed) return null;
  const tag = rawTag.startsWith('v') || rawTag.startsWith('V') ? `v${rawTag.slice(1)}` : `v${rawTag}`;
  if (!SAFE_TAG_RE.test(tag)) return null;
  return {
    tag,
    version: parsed.normalized,
    releaseUrl: `https://github.com/${repoSlug}/releases/tag/${tag}`,
  };
}

export function readInstalledVersion(pluginRoot) {
  for (const name of ['package.json', 'plugin.json']) {
    try {
      const parsed = JSON.parse(readFileSync(join(pluginRoot, name), 'utf8'));
      const sem = parseSemver(parsed?.version);
      if (sem) return sem.normalized;
    } catch {}
  }
  return '0.0.0';
}

/**
 * Classify the plugin installation layout so updates only touch safe, supported installs.
 */
export function detectInstallMode({ runtimeRoot, pluginLinkPath, platform = process.platform } = {}) {
  if (!runtimeRoot) return { mode: 'manual', runtimeRoot: '', pluginLinkPath: '', releasesDir: '' };
  let resolvedRuntime = runtimeRoot;
  try {
    resolvedRuntime = realpathSync(runtimeRoot);
  } catch {}

  if (pluginLinkPath && platform !== 'win32') {
    try {
      const st = lstatSync(pluginLinkPath);
      if (st.isSymbolicLink()) {
        const resolvedLink = realpathSync(pluginLinkPath);
        const parentDir = dirname(resolvedLink);
        const parentName = basename(parentDir);
        const leafName = basename(resolvedLink);
        if (resolvedLink === resolvedRuntime && parentName.endsWith('-releases') && SAFE_TAG_RE.test(leafName)) {
          return {
            mode: 'symlink-releases',
            runtimeRoot: resolvedRuntime,
            pluginLinkPath,
            releasesDir: parentDir,
          };
        }
      }
    } catch {}
  }

  if (existsSync(join(resolvedRuntime, '.git'))) {
    return {
      mode: 'git-clone',
      runtimeRoot: resolvedRuntime,
      pluginLinkPath: pluginLinkPath || '',
      releasesDir: '',
    };
  }

  return {
    mode: 'manual',
    runtimeRoot: resolvedRuntime,
    pluginLinkPath: pluginLinkPath || '',
    releasesDir: '',
  };
}

function resolveDefaultRuntimeRoot() {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
}

function resolveDefaultPluginLinkPath() {
  return join(homedir(), '.gemini', 'config', 'plugins', 'antigravity-hud');
}

function resolveStatePath(dataDir) {
  const baseDir = dataDir
    || process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR
    || join(homedir(), '.gemini', 'antigravity', 'sidecar_data', 'antigravity-hud', 'hud', 'data');
  return join(baseDir, 'update_check.json');
}

function readPersistedCheck(statePath) {
  const fallback = {
    lastCheckedMs: 0,
    latestVersion: '',
    latestTag: '',
    releaseUrl: '',
    dismissedVersion: '',
  };
  try {
    if (!existsSync(statePath)) return fallback;
    const raw = JSON.parse(readFileSync(statePath, 'utf8'));
    const sem = parseSemver(raw?.latestVersion);
    const tag = typeof raw?.latestTag === 'string' && SAFE_TAG_RE.test(raw.latestTag) ? raw.latestTag : '';
    const relUrl = typeof raw?.releaseUrl === 'string' && raw.releaseUrl.startsWith('https://github.com/')
      ? raw.releaseUrl
      : '';
    return {
      lastCheckedMs: Number(raw?.lastCheckedMs) || 0,
      latestVersion: sem ? sem.normalized : '',
      latestTag: tag,
      releaseUrl: relUrl,
      dismissedVersion: typeof raw?.dismissedVersion === 'string' ? raw.dismissedVersion.trim() : '',
    };
  } catch {
    return fallback;
  }
}

function writeStateAtomic(statePath, nextState) {
  mkdirSync(dirname(statePath), { recursive: true });
  const tmp = `${statePath}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(nextState, null, 2) + '\n', 'utf8');
  renameSync(tmp, statePath);
}

/**
 * Fetch the latest GitHub release tag via lightweight 302 redirect (no API rate limit, no HTML body).
 */
export async function fetchLatestReleaseFromGitHub({
  repoSlug = DEFAULT_REPO_SLUG,
  timeoutMs = CHECK_TIMEOUT_MS,
  fetchImpl = fetch,
} = {}) {
  const latestUrl = `https://github.com/${repoSlug}/releases/latest`;
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetchImpl(latestUrl, {
        method,
        redirect: 'manual',
        headers: { 'User-Agent': 'antigravity-hud-updater' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const loc = res?.headers?.get?.('location') || '';
      const parsed = extractLatestTagFromUrl(loc, repoSlug);
      if (parsed) return parsed;
      // Some proxies/test mocks follow redirects automatically and populate res.url
      const fromUrl = extractLatestTagFromUrl(res?.url || '', repoSlug);
      if (fromUrl) return fromUrl;
      if (res?.status && res.status >= 400 && method === 'HEAD') continue;
      return null;
    } catch {
      if (method === 'HEAD') continue;
      return null;
    }
  }
  return null;
}

async function execGit(args, { cwd, timeout = UPDATE_GIT_TIMEOUT_MS } = {}) {
  const opts = { timeout, maxBuffer: 1024 * 1024 };
  if (cwd) opts.cwd = cwd;
  return execFileAsync('git', args, opts);
}

/**
 * Perform a safe git-based update according to the detected installation layout.
 */
export async function performPluginUpdate({
  installInfo,
  latestTag,
  repoUrl = `https://github.com/${DEFAULT_REPO_SLUG}.git`,
  runGit = execGit,
} = {}) {
  const targetSem = latestTag && SAFE_TAG_RE.test(latestTag) ? parseSemver(latestTag) : null;
  if (!targetSem) {
    return { ok: false, status: 'error', error: 'invalid release tag' };
  }

  if (installInfo?.mode === 'git-clone') {
    const dir = installInfo.runtimeRoot;
    const { stdout: statusOut } = await runGit(['status', '--porcelain', '--untracked-files=no'], { cwd: dir });
    if (String(statusOut || '').trim().length > 0) {
      return { ok: false, status: 'dirty-worktree', error: 'local tracked modifications detected' };
    }
    const { stdout: branchOut } = await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: dir });
    const branch = String(branchOut || '').trim();
    if (branch && branch !== 'HEAD' && SAFE_BRANCH_RE.test(branch)) {
      await runGit(['fetch', '--tags', 'origin'], { cwd: dir });
      await runGit(['pull', '--ff-only', 'origin', branch], { cwd: dir });
    } else {
      await runGit(['fetch', '--depth', '1', 'origin', 'tag', latestTag], { cwd: dir });
      await runGit(['checkout', '--detach', 'FETCH_HEAD'], { cwd: dir });
    }
    const afterVer = readInstalledVersion(dir);
    if (compareSemver(afterVer, targetSem) < 0) {
      return { ok: false, status: 'error', error: `remote did not reach ${latestTag} (still v${afterVer})` };
    }
    return { ok: true, status: 'updated-restart', error: '' };
  }

  if (installInfo?.mode === 'symlink-releases') {
    const { releasesDir, pluginLinkPath } = installInfo;
    const targetDir = join(releasesDir, latestTag);
    const hasMatchingTarget = existsSync(join(targetDir, 'plugin.json'))
      && compareSemver(readInstalledVersion(targetDir), targetSem) >= 0;
    if (!hasMatchingTarget) {
      const stageDir = join(releasesDir, `.tmp-${latestTag}-${process.pid}-${Date.now()}`);
      try {
        await runGit(['clone', '--branch', latestTag, '--depth', '1', repoUrl, stageDir]);
        if (!existsSync(join(stageDir, 'plugin.json'))) {
          throw new Error('cloned release missing plugin.json');
        }
        const stagedVer = readInstalledVersion(stageDir);
        if (compareSemver(stagedVer, targetSem) < 0) {
          throw new Error(`cloned release version mismatch (got v${stagedVer})`);
        }
        if (existsSync(targetDir)) rmSync(targetDir, { recursive: true, force: true });
        renameSync(stageDir, targetDir);
      } catch (err) {
        try { rmSync(stageDir, { recursive: true, force: true }); } catch {}
        throw err;
      }
    }
    const tmpLink = join(dirname(pluginLinkPath), `.antigravity-hud-link-${process.pid}-${Date.now()}`);
    try {
      symlinkSync(targetDir, tmpLink);
      renameSync(tmpLink, pluginLinkPath);
    } catch (err) {
      try { rmSync(tmpLink, { force: true }); } catch {}
      throw err;
    }
    return { ok: true, status: 'updated-reload', error: '' };
  }

  return { ok: false, status: 'error', error: 'manual installation requires manual update' };
}

/**
 * Manage periodic GitHub Release checks and user-triggered one-click updates.
 */
export function createAutoUpdaterController({
  env = process.env,
  dataDir,
  runtimeRoot = resolveDefaultRuntimeRoot(),
  pluginLinkPath = resolveDefaultPluginLinkPath(),
  repoSlug = DEFAULT_REPO_SLUG,
  repoUrl = `https://github.com/${repoSlug}.git`,
  currentVersion,
  fetchLatest = () => fetchLatestReleaseFromGitHub({ repoSlug }),
  executeUpdate = performPluginUpdate,
  onUpdateReadyToRestart = () => {},
  now = () => Date.now(),
  onLog = () => {},
  initialDelayMs = INITIAL_CHECK_DELAY_MS,
  checkIntervalMs = CHECK_INTERVAL_MS,
  retryIntervalMs = FAILED_CHECK_RETRY_MS,
  restartDelayMs = RESTART_NOTIFY_DELAY_MS,
} = {}) {
  const statePath = resolveStatePath(dataDir);
  const envDisabled = isUpdateCheckDisabledByEnv(env);
  const installedVersion = currentVersion ? (parseSemver(currentVersion)?.normalized || '0.0.0') : readInstalledVersion(runtimeRoot);
  const installInfo = detectInstallMode({ runtimeRoot, pluginLinkPath });

  let persisted = readPersistedCheck(statePath);
  let ackId = '';
  const ackIds = [];
  let status = 'idle';
  let lastError = '';
  let lastCheckResult = '';
  let lastManualCheckMs = 0;
  let manualCheckPending = false;
  let stopped = false;
  let checkTimer = null;
  let restartTimer = null;
  let checkPromise = null;
  let updatePromise = null;

  const persist = () => {
    try {
      writeStateAtomic(statePath, persisted);
    } catch (err) {
      onLog(`auto-updater persist failed: ${err?.message || err}`);
    }
  };

  const recordAck = id => {
    const norm = id != null ? String(id).trim() : '';
    if (!norm) return;
    ackId = norm;
    const idx = ackIds.indexOf(norm);
    if (idx >= 0) ackIds.splice(idx, 1);
    ackIds.push(norm);
    while (ackIds.length > MAX_ACK_IDS) ackIds.shift();
  };

  const clearCheckTimer = () => {
    if (checkTimer) {
      clearTimeout(checkTimer);
      checkTimer = null;
    }
  };

  const scheduleCheck = delayMs => {
    clearCheckTimer();
    if (stopped || envDisabled) return;
    checkTimer = setTimeout(async () => {
      checkTimer = null;
      if (stopped) return;
      const prevChecked = persisted.lastCheckedMs;
      await checkNow({ force: true });
      const succeeded = persisted.lastCheckedMs > prevChecked;
      if (!stopped) scheduleCheck(succeeded ? checkIntervalMs : retryIntervalMs);
    }, Math.max(10, delayMs));
    checkTimer.unref?.();
  };

  async function checkNow({ force = false, manual = false } = {}) {
    if (stopped || envDisabled) return getPublicState();
    const ts = now();
    if (!force && !manual && persisted.lastCheckedMs && (ts - persisted.lastCheckedMs) < checkIntervalMs) {
      return getPublicState();
    }
    if (manual) manualCheckPending = true;
    if (checkPromise) return checkPromise;
    checkPromise = (async () => {
      try {
        const latest = await fetchLatest();
        if (latest?.version && latest?.tag) {
          const prevLatest = persisted.latestVersion;
          const finishMs = now();
          persisted.lastCheckedMs = finishMs;
          persisted.latestVersion = latest.version;
          persisted.latestTag = latest.tag;
          persisted.releaseUrl = latest.releaseUrl || `https://github.com/${repoSlug}/releases/tag/${latest.tag}`;
          const newer = isNewerVersion(latest.version, installedVersion);
          lastCheckResult = newer ? 'available' : 'up-to-date';
          if (manualCheckPending) {
            lastManualCheckMs = finishMs;
            if (newer && persisted.dismissedVersion === latest.version) {
              persisted.dismissedVersion = '';
            }
          }
          if (newer && latest.version !== prevLatest) {
            onLog(`update available current=${installedVersion} latest=${latest.version} mode=${installInfo.mode}`);
          }
          persist();
        } else {
          lastCheckResult = 'error';
          if (manualCheckPending) lastManualCheckMs = now();
        }
      } catch {
        // Silent failure when offline or GitHub is unreachable; do not poison 12h cache
        lastCheckResult = 'error';
        if (manualCheckPending) lastManualCheckMs = now();
      } finally {
        manualCheckPending = false;
        checkPromise = null;
      }
      return getPublicState();
    })();
    return checkPromise;
  }

  function startUpdate() {
    if (stopped || updatePromise) return;
    if (!isNewerVersion(persisted.latestVersion, installedVersion) || !persisted.latestTag) return;
    if (installInfo.mode === 'manual') return;

    status = 'updating';
    lastError = '';
    const targetTag = persisted.latestTag;

    updatePromise = (async () => {
      try {
        const res = await executeUpdate({ installInfo, latestTag: targetTag, repoUrl });
        if (stopped) return;
        status = res?.status || (res?.ok ? 'updated-reload' : 'error');
        lastError = res?.error || '';
        onLog(`update result tag=${targetTag} status=${status}${lastError ? ` detail=${lastError}` : ''}`);
        if (status === 'updated-restart' && !stopped) {
          restartTimer = setTimeout(() => {
            restartTimer = null;
            if (!stopped) onUpdateReadyToRestart();
          }, restartDelayMs);
          restartTimer.unref?.();
        }
      } catch (err) {
        if (stopped) return;
        status = 'error';
        lastError = String(err?.stderr || err?.message || 'update failed').trim().split(/\r?\n/)[0].slice(0, 140);
        onLog(`update error tag=${targetTag} detail=${lastError}`);
      } finally {
        updatePromise = null;
      }
    })();
  }

  function handleAction(action, actionId = '') {
    recordAck(actionId);
    if (!action || typeof action !== 'object') return getPublicState();
    if (action.type === 'dismiss') {
      const targetVer = parseSemver(action.version)?.normalized || persisted.latestVersion;
      if (targetVer) {
        persisted.dismissedVersion = targetVer;
        if (status === 'error' || status === 'dirty-worktree') {
          status = 'idle';
          lastError = '';
        }
        persist();
      }
    } else if (action.type === 'update-now') {
      startUpdate();
    } else if (action.type === 'check-now') {
      void checkNow({ force: true, manual: true });
    }
    return getPublicState();
  }

  function start() {
    if (stopped || envDisabled) return;
    const elapsed = persisted.lastCheckedMs ? (now() - persisted.lastCheckedMs) : Infinity;
    const delay = elapsed >= checkIntervalMs
      ? initialDelayMs
      : Math.max(initialDelayMs, checkIntervalMs - elapsed);
    scheduleCheck(delay);
  }

  function getPublicState() {
    const newer = isNewerVersion(persisted.latestVersion, installedVersion);
    const dismissed = Boolean(newer && persisted.dismissedVersion && persisted.dismissedVersion === persisted.latestVersion);
    return {
      ackId,
      ackIds: [...ackIds],
      envDisabled,
      currentVersion: installedVersion,
      latestVersion: newer ? persisted.latestVersion : '',
      latestTag: newer ? persisted.latestTag : '',
      releaseUrl: newer ? persisted.releaseUrl : '',
      hasUpdate: Boolean(newer && !dismissed),
      dismissed,
      installMode: installInfo.mode,
      status,
      error: lastError,
      checking: Boolean(checkPromise),
      lastCheckResult,
      lastManualCheckMs,
      lastCheckedMs: persisted.lastCheckedMs || 0,
    };
  }

  async function waitForIdle() {
    while (checkPromise || updatePromise) {
      await Promise.all([checkPromise, updatePromise].filter(Boolean));
    }
  }

  function stop() {
    stopped = true;
    clearCheckTimer();
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
  }

  return {
    start,
    checkNow,
    handleAction,
    getPublicState,
    waitForIdle,
    stop,
  };
}
