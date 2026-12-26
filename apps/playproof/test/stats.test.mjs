import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameStats, percentile } from '../src/stats.mjs';

test('nearest-rank percentiles', () => {
  const v = [5, 1, 4, 2, 3];
  assert.equal(percentile(v, 50), 3);
  assert.equal(percentile(v, 95), 5);
  assert.equal(percentile(v, 0), 1);
  assert.equal(percentile([], 50), null);
});

test('frame statistics', () => {
  const s = frameStats([10, 10, 10, 40]);
  assert.equal(s.frames, 4);
  assert.equal(s.avg_ms, 17.5);
  assert.equal(s.p50_ms, 10);
  assert.equal(s.p95_ms, 40);
  assert.equal(s.worst_ms, 40);
  assert.equal(s.over_33ms, 1);
  assert.equal(s.fps_avg, 57.14);
  assert.equal(frameStats([]), null);
});
