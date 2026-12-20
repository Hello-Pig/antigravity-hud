import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveVerifiedOrigins } from '../sidecars/hud/bar_injector.mjs';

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
    // no hub file or no LS address -> null (caller falls back to loopback-hostname check)
    assert.equal(resolveVerifiedOrigins([root], { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:1111' }), null);
    assert.equal(resolveVerifiedOrigins([root], {}), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
