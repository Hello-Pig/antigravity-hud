import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveVerifiedOrigins, startBarInjector } from '../sidecars/hud/bar_injector.mjs';

test('verified origins accept both https and http hub ports (UI moved to http in LS 2.40)', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-hud-hub-'));
  try {
    mkdirSync(join(root, 'daemon'));
    writeFileSync(join(root, 'daemon', 'hub_58640.json'), JSON.stringify({ httpPort: 58640, httpsPort: 58639 }));
    const env = { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:58640' };
    assert.deepEqual(resolveVerifiedOrigins([root], env), [
      'https://127.0.0.1:58639',
      'http://127.0.0.1:58639',
      'https://localhost:58639',
      'http://localhost:58639',
      'https://127.0.0.1:58640',
      'http://127.0.0.1:58640',
      'https://localhost:58640',
      'http://localhost:58640',
    ]);
    // other loopback ports / hosts are never accepted
    const origins = resolveVerifiedOrigins([root], env);
    assert.equal(origins.includes('http://127.0.0.1:9999'), false);
    assert.equal(origins.includes('http://evil.example:58640'), false);
    // http-only hub file (without httpsPort) still verifies loopback origins for httpPort
    writeFileSync(join(root, 'daemon', 'hub_59001.json'), JSON.stringify({ httpPort: 59001 }));
    assert.deepEqual(resolveVerifiedOrigins([root], { ANTIGRAVITY_LS_ADDRESS: 'localhost:59001' }), [
      'https://127.0.0.1:59001',
      'http://127.0.0.1:59001',
      'https://localhost:59001',
      'http://localhost:59001',
    ]);
    // no hub file, invalid port, or no LS address -> null (caller falls back to loopback-hostname check)
    assert.equal(resolveVerifiedOrigins([root], { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:1111' }), null);
    assert.equal(resolveVerifiedOrigins([root], { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:99999' }), null);
    assert.equal(resolveVerifiedOrigins([root], {}), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('startBarInjector clears pages, mounted count and errors on port-missing and port-invalid', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-hud-port-'));
  try {
    const missingPortFile = join(dir, 'missing_port');
    const inj1 = startBarInjector(async () => ({}), { portFile: missingPortFile });
    try {
      await inj1.tick();
      assert.deepEqual(inj1.getStatus(), { status: 'port-missing', error: '', pages: 0, mounted: 0 });
    } finally {
      await inj1.stop();
    }

    const badPortFile = join(dir, 'bad_port');
    writeFileSync(badPortFile, '99999\n');
    const inj2 = startBarInjector(async () => ({}), { portFile: badPortFile });
    try {
      await inj2.tick();
      assert.deepEqual(inj2.getStatus(), { status: 'port-invalid', error: '', pages: 0, mounted: 0 });
    } finally {
      await inj2.stop();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
