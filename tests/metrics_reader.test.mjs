import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { computeContextState, parseGenRow, parsePbMap, readMetricsFromDb } from '../sidecars/hud/metrics_reader.mjs';

test('normal usage: percentage is rounded and reliable', () => {
  const r = computeContextState({ used: 50_000, max: 200_000 });
  assert.equal(r.pct, 25);
  assert.equal(r.reliable, true);
  assert.equal(r.compactedPending, false);
});

test('usage above capacity yields no percentage instead of >100%', () => {
  const r = computeContextState({ used: 250_000, max: 200_000 });
  assert.equal(r.pct, null);
  assert.equal(r.reliable, false);
});

test('unknown capacity yields no percentage', () => {
  const r = computeContextState({ used: 1000, max: 0 });
  assert.equal(r.pct, null);
});

test('checkpoint newer than latest generation estimates post-compact usage', () => {
  const r = computeContextState({ used: 150_000, max: 200_000, latestCheckpointIdx: 90, latestTurnStepIdx: 80 });
  assert.equal(r.compactedPending, true);
  assert.equal(r.preCompactPct, 75);
  assert.equal(r.used, 18_000 + 12_000);
  assert.equal(r.pct, 15);
});

test('checkpoint older than latest generation is ignored (already reflected)', () => {
  const r = computeContextState({ used: 150_000, max: 200_000, latestCheckpointIdx: 40, latestTurnStepIdx: 80 });
  assert.equal(r.compactedPending, false);
  assert.equal(r.pct, 75);
});

test('no checkpoints or unknown step index never flags a pending compaction', () => {
  assert.equal(computeContextState({ used: 10_000, max: 100_000, latestCheckpointIdx: -1, latestTurnStepIdx: 5 }).compactedPending, false);
  assert.equal(computeContextState({ used: 10_000, max: 100_000, latestCheckpointIdx: 9, latestTurnStepIdx: -1 }).compactedPending, false);
});

test('tiny contexts are not "compacted" when estimate is not smaller', () => {
  const r = computeContextState({ used: 100, max: 100_000, latestCheckpointIdx: 9, latestTurnStepIdx: 5 });
  assert.equal(r.compactedPending, false);
  assert.equal(r.used, 100);
});

test('parsePbMap decodes varint and length-delimited fields and survives truncation', () => {
  // field 1 varint 150 (0x96 0x01), field 2 bytes "hi"
  const m = parsePbMap(Buffer.from([0x08, 0x96, 0x01, 0x12, 0x02, 0x68, 0x69]));
  assert.equal(m.get(1)[0], 150);
  assert.equal(m.get(2)[0].toString(), 'hi');
  const truncated = parsePbMap(Buffer.from([0x08, 0x96, 0x01, 0x12, 0x09, 0x68]));
  assert.equal(truncated.get(1)[0], 150);
  assert.equal(truncated.has(2), false);
});

test('parseGenRow survives truncated packed varint in stepIndices', () => {
  // field 1: empty nested message (0x0a 0x00), field 2: packed varints [5, truncated 0x80]
  const row = parseGenRow(0, Buffer.from([0x0a, 0x00, 0x12, 0x02, 0x05, 0x80]));
  assert.ok(row);
  assert.deepEqual(row.stepIndices, [5]);
});

test('readMetricsFromDb separates cumulative session cacheHitPct from latest request cacheHitPct', () => {
  const encodeVarint = n => {
    const out = [];
    let v = n;
    while (v >= 0x80) {
      out.push((v & 0x7f) | 0x80);
      v = Math.floor(v / 128);
    }
    out.push(v);
    return Buffer.from(out);
  };
  const fieldVarint = (fn, val) => Buffer.concat([encodeVarint((fn << 3) | 0), encodeVarint(val)]);
  const fieldBytes = (fn, buf) => Buffer.concat([encodeVarint((fn << 3) | 2), encodeVarint(buf.length), buf]);
  const makeGenBlob = (uncachedIn, cachedIn) => {
    const usage = Buffer.concat([
      ...(uncachedIn > 0 ? [fieldVarint(2, uncachedIn)] : []),
      ...(cachedIn > 0 ? [fieldVarint(5, cachedIn)] : []),
    ]);
    const m1 = fieldBytes(4, usage);
    return fieldBytes(1, m1);
  };

  const dir = mkdtempSync(join(tmpdir(), 'agy-hud-db-'));
  const dbPath = join(dir, 'conv.db');
  try {
    const db = new DatabaseSync(dbPath);
    db.exec('CREATE TABLE steps (idx INTEGER, step_type INTEGER, metadata BLOB);');
    db.exec('CREATE TABLE gen_metadata (idx INTEGER, data BLOB);');
    db.prepare('INSERT INTO steps VALUES (?, ?, ?)').run(0, 14, Buffer.alloc(0));
    // Req 0: 1000 uncached + 9000 cached (90% hit)
    db.prepare('INSERT INTO gen_metadata VALUES (?, ?)').run(0, makeGenBlob(1000, 9000));
    // Req 1: cache expired -> 10000 uncached + 0 cached (0% latest hit)
    db.prepare('INSERT INTO gen_metadata VALUES (?, ?)').run(1, makeGenBlob(10000, 0));
    db.close();

    const m = readMetricsFromDb(dbPath);
    assert.equal(m.context.cacheHitPct, 0);
    assert.equal(m.sessionTotal.input, 20000);
    assert.equal(m.sessionTotal.cached, 9000);
    assert.equal(m.sessionTotal.cacheHitPct, 45);

    // Empty conversation DB: both cumulative and latest cache hit percentages stay 0
    const emptyPath = join(dir, 'empty.db');
    const emptyDb = new DatabaseSync(emptyPath);
    emptyDb.exec('CREATE TABLE steps (idx INTEGER, step_type INTEGER, metadata BLOB);');
    emptyDb.exec('CREATE TABLE gen_metadata (idx INTEGER, data BLOB);');
    emptyDb.close();
    const emptyMetrics = readMetricsFromDb(emptyPath);
    assert.equal(emptyMetrics.context.cacheHitPct, 0);
    assert.equal(emptyMetrics.sessionTotal.cacheHitPct, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('speed: standard decode speed (output / streaming, TTFT excluded); stream<0.5s reports none', () => {
  const enc = n => {
    const out = [];
    let v = n;
    while (v >= 0x80) { out.push((v & 0x7f) | 0x80); v = Math.floor(v / 128); }
    out.push(v);
    return Buffer.from(out);
  };
  const vf = (fn, val) => Buffer.concat([enc((fn << 3) | 0), enc(val)]);
  const bf = (fn, buf) => Buffer.concat([enc((fn << 3) | 2), enc(buf.length), buf]);
  const dur = sec => vf(1, sec);
  const blob = ({ think, out, ttft, streaming }) => {
    const usage = Buffer.concat([vf(2, 1000), vf(9, think), vf(10, out), vf(3, think + out)]);
    return bf(1, Buffer.concat([bf(4, usage), bf(11, dur(ttft)), bf(12, dur(streaming))]));
  };
  const speedOf = params => {
    const dir = mkdtempSync(join(tmpdir(), 'agy-hud-speed-'));
    const dbPath = join(dir, 'c.db');
    try {
      const db = new DatabaseSync(dbPath);
      db.exec('CREATE TABLE steps (idx INTEGER, step_type INTEGER, metadata BLOB);');
      db.exec('CREATE TABLE gen_metadata (idx INTEGER, data BLOB);');
      db.prepare('INSERT INTO gen_metadata VALUES (?, ?)').run(0, blob(params));
      db.close();
      return readMetricsFromDb(dbPath).speed;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  // plain: 900 tokens / 9s streaming = 100 tok/s (ttft excluded)
  assert.equal(Math.round(speedOf({ think: 0, out: 900, ttft: 2, streaming: 9 }).streamTps), 100);
  // thinking tokens count as output; standard decode speed = output / streaming (TTFT excluded)
  assert.equal(Math.round(speedOf({ think: 800, out: 400, ttft: 8, streaming: 4 }).streamTps), 300);
  // streaming ≈ 0: no decode speed reported (never 98083 tok/s)
  const s = speedOf({ think: 16, out: 158, ttft: 10, streaming: 0 });
  assert.equal(s.streamTps, null);
});
