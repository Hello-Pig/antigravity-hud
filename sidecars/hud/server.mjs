import { dirname } from 'node:path';
import { createMetricsReader, resolveConversationDirs } from './metrics_reader.mjs';
import { createQuotaClient } from './quota_client.mjs';
import { getPortFilePath, startBarInjector } from './bar_injector.mjs';
import { createAutoRelaunchController } from './auto_relaunch.mjs';
import { createAutoWarmupController } from './auto_warmup.mjs';
import { createAutoUpdaterController } from './auto_updater.mjs';

function installProcessGuards(onStop) {
  const isEpipe = err => err?.code === 'EPIPE';
  for (const stream of [process.stdout, process.stderr]) {
    stream?.on?.('error', err => { if (!isEpipe(err)) throw err; });
  }
  const handleFatal = err => {
    if (isEpipe(err)) return;
    try { console.error('[antigravity-hud] fatal:', err); } catch {}
    process.exit(1);
  };
  process.on('uncaughtException', handleFatal);
  process.on('unhandledRejection', handleFatal);
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.once(sig, () => void onStop(sig));
  }
}

const logStatus = msg => console.log(`[${new Date().toISOString()}] [antigravity-hud] ${msg}`);

const MAX_CONV_SIGS = 64;
const conversationDirs = resolveConversationDirs();
const readConversation = createMetricsReader(conversationDirs);
const fetchQuota = createQuotaClient(process.env, {
  onStatusChange: ({ status, prevStatus, detail }) => {
    if (status === 'ok' && !prevStatus) return;
    logStatus(`quota status=${status}${detail ? ` detail=${detail}` : ''}`);
  },
});
const autoWarmupCtrl = createAutoWarmupController({
  env: process.env,
  fetchQuota,
  onLog: logStatus,
});
const autoUpdaterCtrl = createAutoUpdaterController({
  env: process.env,
  onLog: logStatus,
  onUpdateReadyToRestart: () => {
    logStatus('restarting sidecar to load updated HUD version');
    void shutdown({ disposeHud: false });
  },
});
const lastStepSigByConv = new Map();

async function buildPayload(convId) {
  const metrics = convId ? readConversation(convId) : null;
  let forceQuota = false;
  if (convId && metrics) {
    const sig = `${metrics.stepsCount}:${metrics.lastStepEpochMs}`;
    if (lastStepSigByConv.get(convId) !== sig) {
      lastStepSigByConv.delete(convId);
      lastStepSigByConv.set(convId, sig);
      if (lastStepSigByConv.size > MAX_CONV_SIGS) {
        lastStepSigByConv.delete(lastStepSigByConv.keys().next().value);
      }
      forceQuota = true;
    } else {
      lastStepSigByConv.delete(convId);
      lastStepSigByConv.set(convId, sig);
    }
  }
  const quota = await fetchQuota({ force: forceQuota });
  await autoWarmupCtrl.onQuotaSnapshot(quota);
  const autoWarmup = autoWarmupCtrl.getPublicState();
  const update = autoUpdaterCtrl.getPublicState();
  if (!metrics) return { quota, autoWarmup, update };
  return { ...metrics, quota, autoWarmup, update };
}

let injector = null;
let relaunchCtrl = null;
let stopping = false;

async function shutdown({ disposeHud = true } = {}) {
  if (stopping) return;
  stopping = true;
  try {
    autoUpdaterCtrl?.stop();
    autoWarmupCtrl?.stop();
    relaunchCtrl?.stop();
    await injector?.stop({ disposeHud });
  } finally {
    process.exit(0);
  }
}

installProcessGuards(() => shutdown());

const productRoots = conversationDirs.map(dir => dirname(dir));
injector = startBarInjector(buildPayload, {
  productRoots,
  onWarmupConfig: (patch, patchId) => autoWarmupCtrl.applyConfigPatch(patch, patchId),
  onUpdateAction: (action, actionId) => autoUpdaterCtrl.handleAction(action, actionId),
  onSuperseded: () => void shutdown(),
});
autoUpdaterCtrl.start();

// Prime auto-warmup arming shortly after startup even if the window is hidden.
setTimeout(async () => {
  if (stopping) return;
  try {
    const quota = await fetchQuota();
    await autoWarmupCtrl.onQuotaSnapshot(quota);
  } catch {}
}, 5_000).unref();

relaunchCtrl = createAutoRelaunchController({
  getCdpStatus: () => injector.getStatus().status,
  portFilePath: getPortFilePath(),
});

// Surface injector problems in sidecar.log (only on change) so "HUD missing" is diagnosable.
let lastLoggedStatus = '';
setInterval(() => {
  const { status, error, pages, mounted } = injector.getStatus();
  const line = `${status}|${error}|${pages}|${mounted}`;
  if (line === lastLoggedStatus || status === 'starting') return;
  lastLoggedStatus = line;
  logStatus(`injector status=${status} pages=${pages} mounted=${mounted}${error ? ` detail=${error}` : ''}`);
}, 10_000).unref();
