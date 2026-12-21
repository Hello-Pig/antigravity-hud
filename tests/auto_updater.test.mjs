import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CHECK_INTERVAL_MS,
  compareSemver,
  createAutoUpdaterController,
  detectInstallMode,
  extractLatestTagFromUrl,
  isNewerVersion,
  isUpdateCheckDisabledByEnv,
  parseSemver,
  performPluginUpdate,
} from '../sidecars/hud/auto_updater.mjs';

function gitSync(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  }).trim();
}

function createLocalReleaseRepo(rootDir) {
  const bareDir = join(rootDir, 'origin.git');
  const workDir = join(rootDir, 'work');
  mkdirSync(bareDir, { recursive: true });
  gitSync(['init', '--bare', '--initial-branch=main'], bareDir);
  gitSync(['clone', bareDir, workDir], rootDir);
  gitSync(['checkout', '-b', 'main'], workDir);

  writeFileSync(join(workDir, 'package.json'), JSON.stringify({ name: 'antigravity-hud', version: '1.1.0' }) + '\n');
  writeFileSync(join(workDir, 'plugin.json'), JSON.stringify({ name: 'antigravity-hud', version: '1.1.0' }) + '\n');
  gitSync(['add', '.'], workDir);
  gitSync(['commit', '-m', 'v1.1.0'], workDir);
  gitSync(['tag', '-a', 'v1.1.0', '-m', 'v1.1.0'], workDir);
  gitSync(['push', 'origin', 'main', 'v1.1.0'], workDir);

  return {
    bareDir,
    workDir,
    publishNext(version) {
      writeFileSync(join(workDir, 'package.json'), JSON.stringify({ name: 'antigravity-hud', version }) + '\n');
      writeFileSync(join(workDir, 'plugin.json'), JSON.stringify({ name: 'antigravity-hud', version }) + '\n');
      gitSync(['add', '.'], workDir);
      gitSync(['commit', '-m', `v${version}`], workDir);
      gitSync(['tag', '-a', `v${version}`, '-m', `v${version}`], workDir);
      gitSync(['push', 'origin', 'main', `v${version}`], workDir);
    },
  };
}

test('semver parser and comparator handle stable, prerelease, and malformed versions', () => {
  assert.equal(parseSemver('v1.2.3')?.normalized, '1.2.3');
  assert.equal(parseSemver('1.2.0-beta.1')?.normalized, '1.2.0-beta.1');
  assert.equal(parseSemver('not-a-version'), null);

  assert.equal(compareSemver('1.2.0', '1.1.9'), 1);
  assert.equal(compareSemver('1.1.0', '1.1.0'), 0);
  assert.equal(compareSemver('1.1.0', '1.2.0'), -1);
  assert.equal(compareSemver('1.2.0', '1.2.0-beta.1'), 1);
  assert.equal(compareSemver('1.2.0-beta.2', '1.2.0-beta.1'), 1);
  assert.equal(isNewerVersion('1.1.1', '1.1.0'), true);
  assert.equal(isNewerVersion('1.1.0', '1.1.0'), false);
  assert.equal(isNewerVersion('bad', '1.1.0'), false);
});

test('extractLatestTagFromUrl strictly validates GitHub host, repo slug, and tag syntax', () => {
  assert.deepEqual(
    extractLatestTagFromUrl('https://github.com/Hello-Pig/antigravity-hud/releases/tag/v1.2.0'),
    {
      tag: 'v1.2.0',
      version: '1.2.0',
      releaseUrl: 'https://github.com/Hello-Pig/antigravity-hud/releases/tag/v1.2.0',
    },
  );
  assert.equal(extractLatestTagFromUrl('http://github.com/Hello-Pig/antigravity-hud/releases/tag/v1.2.0'), null);
  assert.equal(extractLatestTagFromUrl('https://evil.example/Hello-Pig/antigravity-hud/releases/tag/v1.2.0'), null);
  assert.equal(extractLatestTagFromUrl('https://github.com/Other/repo/releases/tag/v1.2.0'), null);
  assert.equal(extractLatestTagFromUrl('https://github.com/Hello-Pig/antigravity-hud/releases/tag/v1.2.0;rm'), null);
});

test('isUpdateCheckDisabledByEnv honors explicit opt-out values only', () => {
  for (const val of ['0', 'false', 'OFF', 'no', ' False ']) {
    assert.equal(isUpdateCheckDisabledByEnv({ ANTIGRAVITY_HUD_UPDATE_CHECK: val }), true);
  }
  for (const val of [undefined, '', '1', 'true', 'yes']) {
    assert.equal(isUpdateCheckDisabledByEnv({ ANTIGRAVITY_HUD_UPDATE_CHECK: val }), false);
  }
});

test('performPluginUpdate fast-forwards clean git-clone and rejects dirty worktree', async () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-hud-upd-git-'));
  try {
    const repo = createLocalReleaseRepo(root);
    const cloneDir = join(root, 'installed');
    gitSync(['clone', repo.bareDir, cloneDir], root);
    repo.publishNext('1.2.0');

    const info = detectInstallMode({ runtimeRoot: cloneDir });
    assert.equal(info.mode, 'git-clone');

    // Dirty tracked file must refuse update cleanly
    writeFileSync(join(cloneDir, 'plugin.json'), JSON.stringify({ name: 'antigravity-hud', version: '1.1.0', dirty: true }) + '\n');
    const dirtyRes = await performPluginUpdate({ installInfo: info, latestTag: 'v1.2.0', repoUrl: repo.bareDir });
    assert.equal(dirtyRes.ok, false);
    assert.equal(dirtyRes.status, 'dirty-worktree');

    // Restore clean tree -> if remote hasn't reached target tag, report error instead of false restart
    gitSync(['checkout', '--', 'plugin.json'], cloneDir);
    const staleRes = await performPluginUpdate({ installInfo: info, latestTag: 'v9.9.9', repoUrl: repo.bareDir });
    assert.equal(staleRes.ok, false);
    assert.equal(staleRes.status, 'error');
    assert.match(staleRes.error, /did not reach v9\.9\.9/);

    // Fast-forwards cleanly to real v1.2.0
    const okRes = await performPluginUpdate({ installInfo: info, latestTag: 'v1.2.0', repoUrl: repo.bareDir });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.status, 'updated-restart');
    const pkg = JSON.parse(readFileSync(join(cloneDir, 'package.json'), 'utf8'));
    assert.equal(pkg.version, '1.2.0');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('performPluginUpdate clones new tag and atomically repoints symlink-releases install', async () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-hud-upd-sym-'));
  try {
    const repo = createLocalReleaseRepo(root);
    const releasesDir = join(root, 'antigravity-hud-releases');
    const pluginsDir = join(root, 'plugins');
    mkdirSync(releasesDir, { recursive: true });
    mkdirSync(pluginsDir, { recursive: true });

    const v110Dir = join(releasesDir, 'v1.1.0');
    gitSync(['clone', '--branch', 'v1.1.0', '--depth', '1', repo.bareDir, v110Dir], root);
    const linkPath = join(pluginsDir, 'antigravity-hud');
    symlinkSync(v110Dir, linkPath);

    repo.publishNext('1.2.0');

    const info = detectInstallMode({ runtimeRoot: v110Dir, pluginLinkPath: linkPath, platform: 'darwin' });
    assert.equal(info.mode, 'symlink-releases');
    // Windows must not use POSIX symlink-releases mode
    assert.equal(detectInstallMode({ runtimeRoot: v110Dir, pluginLinkPath: linkPath, platform: 'win32' }).mode, 'git-clone');

    // Pre-existing v1.2.0 folder with stale version must be replaced rather than blindly reused
    const staleTarget = join(releasesDir, 'v1.2.0');
    mkdirSync(staleTarget, { recursive: true });
    writeFileSync(join(staleTarget, 'plugin.json'), JSON.stringify({ name: 'antigravity-hud', version: '1.0.0' }) + '\n');

    const res = await performPluginUpdate({ installInfo: info, latestTag: 'v1.2.0', repoUrl: repo.bareDir });
    assert.equal(res.ok, true);
    assert.equal(res.status, 'updated-reload');
    assert.equal(realpathSync(linkPath), realpathSync(join(releasesDir, 'v1.2.0')));
    const pkg = JSON.parse(readFileSync(join(linkPath, 'package.json'), 'utf8'));
    assert.equal(pkg.version, '1.2.0');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('createAutoUpdaterController caches checks, respects dismiss, and runs non-blocking update with restart callback', async () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-hud-upd-ctrl-'));
  const dataDir = join(root, 'data');
  const fakePluginDir = join(root, 'plugin');
  mkdirSync(join(fakePluginDir, '.git'), { recursive: true });
  writeFileSync(join(fakePluginDir, 'package.json'), JSON.stringify({ version: '1.1.0' }));

  let fakeNow = 1_700_000_000_000;
  let fetchCount = 0;
  let releaseUpdate = null;
  let restartCalled = 0;
  let remoteTag = { tag: 'v1.2.0', version: '1.2.0', releaseUrl: 'https://github.com/Hello-Pig/antigravity-hud/releases/tag/v1.2.0' };

  try {
    const ctrl = createAutoUpdaterController({
      env: {},
      dataDir,
      runtimeRoot: fakePluginDir,
      pluginLinkPath: join(root, 'unused-link'),
      now: () => fakeNow,
      restartDelayMs: 20,
      fetchLatest: async () => {
        fetchCount += 1;
        return remoteTag;
      },
      executeUpdate: async () => {
        await new Promise(resolve => { releaseUpdate = resolve; });
        return { ok: true, status: 'updated-restart', error: '' };
      },
      onUpdateReadyToRestart: () => { restartCalled += 1; },
    });

    // First check discovers 1.2.0
    const s1 = await ctrl.checkNow();
    assert.equal(fetchCount, 1);
    assert.equal(s1.hasUpdate, true);
    assert.equal(s1.latestVersion, '1.2.0');
    assert.equal(s1.installMode, 'git-clone');

    // Within 12h cache window -> skipped without extra network fetch
    fakeNow += 60_000;
    await ctrl.checkNow();
    assert.equal(fetchCount, 1);

    // Dismiss v1.2.0 -> hasUpdate becomes false, ackId recorded
    const s2 = ctrl.handleAction({ type: 'dismiss', version: '1.2.0' }, 'act-1');
    assert.equal(s2.hasUpdate, false);
    assert.equal(s2.ackId, 'act-1');

    // Newer v1.3.0 after 12h clears dismissal automatically
    fakeNow += CHECK_INTERVAL_MS + 1000;
    remoteTag = { tag: 'v1.3.0', version: '1.3.0', releaseUrl: 'https://github.com/Hello-Pig/antigravity-hud/releases/tag/v1.3.0' };
    const s3 = await ctrl.checkNow();
    assert.equal(fetchCount, 2);
    assert.equal(s3.hasUpdate, true);
    assert.equal(s3.latestVersion, '1.3.0');

    // Trigger non-blocking update-now -> immediately reports status=updating
    const s4 = ctrl.handleAction({ type: 'update-now' }, 'act-2');
    assert.equal(s4.status, 'updating');
    assert.deepEqual(s4.ackIds, ['act-1', 'act-2']);

    await new Promise(r => setTimeout(r, 10));
    releaseUpdate?.();
    await ctrl.waitForIdle();
    assert.equal(ctrl.getPublicState().status, 'updated-restart');

    await new Promise(r => setTimeout(r, 40));
    assert.equal(restartCalled, 1);
    ctrl.stop();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('failed or offline checkNow does not poison the 12h cache', async () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-hud-upd-offline-'));
  const dataDir = join(root, 'data');
  const fakePluginDir = join(root, 'plugin');
  mkdirSync(fakePluginDir, { recursive: true });
  writeFileSync(join(fakePluginDir, 'package.json'), JSON.stringify({ version: '1.1.0' }));

  let fakeNow = 1_700_000_000_000;
  let calls = 0;
  try {
    const ctrl = createAutoUpdaterController({
      env: {},
      dataDir,
      runtimeRoot: fakePluginDir,
      pluginLinkPath: join(root, 'unused-link'),
      now: () => fakeNow,
      fetchLatest: async () => {
        calls += 1;
        if (calls === 1) return null; // offline timeout
        return { tag: 'v1.2.0', version: '1.2.0', releaseUrl: 'https://github.com/Hello-Pig/antigravity-hud/releases/tag/v1.2.0' };
      },
    });

    const first = await ctrl.checkNow();
    assert.equal(calls, 1);
    assert.equal(first.lastCheckedMs, 0);
    assert.equal(first.hasUpdate, false);

    // 1 minute later (still well under 12h) -> retries because previous check failed
    fakeNow += 60_000;
    const second = await ctrl.checkNow();
    assert.equal(calls, 2);
    assert.equal(second.lastCheckedMs, fakeNow);
    assert.equal(second.hasUpdate, true);
    assert.equal(second.latestVersion, '1.2.0');

    // Dismiss v1.2.0, then manual check-now un-dismisses so user sees available update again
    ctrl.handleAction({ type: 'dismiss', version: '1.2.0' }, 'd1');
    assert.equal(ctrl.getPublicState().hasUpdate, false);
    fakeNow += 5_000;
    ctrl.handleAction({ type: 'check-now' }, 'c1');
    assert.equal(ctrl.getPublicState().checking, true);
    await ctrl.waitForIdle();
    assert.equal(ctrl.getPublicState().checking, false);
    assert.equal(ctrl.getPublicState().hasUpdate, true);
    assert.equal(ctrl.getPublicState().lastCheckResult, 'available');
    assert.equal(ctrl.getPublicState().lastManualCheckMs, fakeNow);

    ctrl.stop();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
