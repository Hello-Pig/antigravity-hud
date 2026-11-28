import test from 'node:test';
import assert from 'node:assert/strict';
import { computeContextState, parseGenRow, parsePbMap } from '../sidecars/hud/metrics_reader.mjs';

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
