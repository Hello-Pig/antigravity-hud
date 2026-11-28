import { dirname } from 'node:path';
import { createMetricsReader, resolveConversationDirs } from './metrics_reader.mjs';
import { createQuotaClient } from './quota_client.mjs';
import { getPortFilePath, startBarInjector } from './bar_injector.mjs';
import { createAutoRelaunchController } from './auto_relaunch.mjs';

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

const MAX_CONV_SIGS = 64;
const conversationDirs = resolveConversationDirs();
const readConversation = createMetricsReader(conversationDirs);
const fetchQuota = createQuotaClient();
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
  if (!metrics) return { quota };
  return { ...metrics, quota };
}

let injector = null;
let relaunchCtrl = null;
let stopping = false;

async function shutdown() {
  if (stopping) return;
  stopping = true;
  try {
    relaunchCtrl?.stop();
    await injector?.stop();
  } finally {
    process.exit(0);
  }
}

installProcessGuards(shutdown);

const productRoots = conversationDirs.map(dir => dirname(dir));
injector = startBarInjector(buildPayload, {
  productRoots,
  onSuperseded: () => void shutdown(),
});

relaunchCtrl = createAutoRelaunchController({
  getCdpStatus: () => injector.getStatus().status,
  portFilePath: getPortFilePath(),
});
