/*
 * Flick Foundry logic tests — Node's built-in test runner, zero deps.
 * Run: node --test tests/
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const L = require('../js/logic.js');

test('rng is deterministic per seed and stays in [0,1)', () => {
  const a = L.createRng(1234);
  const b = L.createRng(1234);
  const seqA = Array.from({ length: 100 }, () => a());
  const seqB = Array.from({ length: 100 }, () => b());
  assert.deepEqual(seqA, seqB);
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
  const c = L.createRng(999);
  assert.notDeepEqual(seqA.slice(0, 5), Array.from({ length: 5 }, () => c()));
});

test('difficulty ramps: faster spawns, shorter life, more decoys, smaller orbs', () => {
  const start = L.difficultyAt(0);
  const mid = L.difficultyAt(0.5);
  const end = L.difficultyAt(1);
  assert.ok(start.spawnIntervalMs > mid.spawnIntervalMs);
  assert.ok(mid.spawnIntervalMs > end.spawnIntervalMs);
  assert.ok(start.lifetimeMs > end.lifetimeMs);
  assert.ok(start.maxConcurrent < end.maxConcurrent);
  assert.ok(start.decoyChance < end.decoyChance);
  assert.ok(start.radiusScale > end.radiusScale);
  // Out-of-range progress clamps instead of exploding.
  assert.deepEqual(L.difficultyAt(-3), start);
  assert.deepEqual(L.difficultyAt(7), end);
  assert.deepEqual(L.difficultyAt(NaN), start);
});

test('combo multiplier: x1.0 base, +0.1 per streak, caps at x3.0', () => {
  assert.equal(L.comboMultiplier(0), 1);
  assert.equal(L.comboMultiplier(5), 1.5);
  assert.equal(L.comboMultiplier(20), 3);
  assert.equal(L.comboMultiplier(500), 3);
  assert.equal(L.comboMultiplier(-2), 1);
});

test('scoreHit: reaction bonus rewards fast flicks, multiplier applies', () => {
  const instant = L.scoreHit({ streak: 0, reactionMs: 0, lifetimeMs: 1000 });
  assert.equal(instant.reactionBonus, 100);
  assert.equal(instant.points, 200);
  const lastMoment = L.scoreHit({ streak: 0, reactionMs: 1000, lifetimeMs: 1000 });
  assert.equal(lastMoment.reactionBonus, 0);
  assert.equal(lastMoment.points, 100);
  const combo = L.scoreHit({ streak: 10, reactionMs: 500, lifetimeMs: 1000 });
  assert.equal(combo.multiplier, 2);
  assert.equal(combo.points, 300); // (100 + 50) * 2
  // Reaction slower than lifetime never goes negative.
  assert.equal(L.scoreHit({ streak: 0, reactionMs: 99999, lifetimeMs: 1000 }).points, 100);
});

test('run state: hits build streak and score, miss and decoy reset it', () => {
  const run = L.createRunState();
  const first = L.recordHit(run, { reactionMs: 200, lifetimeMs: 1000 });
  assert.equal(first.multiplier, 1); // first hit always x1.0
  L.recordHit(run, { reactionMs: 200, lifetimeMs: 1000 });
  assert.equal(run.streak, 2);
  assert.equal(run.bestStreak, 2);
  assert.ok(run.score > 0);

  L.recordMiss(run);
  assert.equal(run.streak, 0);
  assert.equal(run.misses, 1);

  L.recordHit(run, { reactionMs: 100, lifetimeMs: 1000 });
  const beforeDecoy = run.score;
  L.recordDecoy(run);
  assert.equal(run.streak, 0);
  assert.equal(run.decoysHit, 1);
  assert.equal(run.score, Math.max(0, beforeDecoy - L.DECOY_PENALTY));
});

test('decoy penalty floors score at zero', () => {
  assert.equal(L.applyDecoyPenalty(1000), 1000 - L.DECOY_PENALTY);
  assert.equal(L.applyDecoyPenalty(50), 0);
  assert.equal(L.applyDecoyPenalty(0), 0);
});

test('expired targets do not break the streak', () => {
  const run = L.createRunState();
  L.recordHit(run, { reactionMs: 100, lifetimeMs: 1000 });
  L.recordHit(run, { reactionMs: 100, lifetimeMs: 1000 });
  L.recordExpired(run);
  assert.equal(run.streak, 2);
  assert.equal(run.expired, 1);
});

test('accuracy and average reaction handle empty runs', () => {
  const run = L.createRunState();
  assert.equal(L.accuracy(run), 0);
  assert.equal(L.avgReactionMs(run), 0);
  L.recordHit(run, { reactionMs: 300, lifetimeMs: 1000 });
  L.recordHit(run, { reactionMs: 500, lifetimeMs: 1000 });
  L.recordMiss(run);
  L.recordDecoy(run);
  assert.equal(L.accuracy(run), 0.5); // 2 hits / 4 clicks (decoy counts against)
  assert.equal(L.avgReactionMs(run), 400);
});

test('initials sanitising: uppercase, alphanumerics only, max 3', () => {
  assert.equal(L.sanitizeInitials('ab!cdef'), 'ABC');
  assert.equal(L.sanitizeInitials(' x9 '), 'X9');
  assert.equal(L.sanitizeInitials(''), '');
  assert.equal(L.sanitizeInitials(null), '');
  assert.equal(L.sanitizeInitials('💥💥'), '');
});

test('leaderboard sorts desc, ties keep earlier entry first, caps at 10', () => {
  const entries = Array.from({ length: 14 }, (_, i) => ({
    initials: 'P' + i, score: i * 100, accuracy: 0.5, bestStreak: 1, at: 1000 + i
  }));
  const sorted = L.sortLeaderboard(entries);
  assert.equal(sorted.length, 10);
  assert.equal(sorted[0].score, 1300);
  assert.equal(sorted[9].score, 400);

  const tied = L.sortLeaderboard([
    { initials: 'NEW', score: 500, at: 2000 },
    { initials: 'OLD', score: 500, at: 1000 }
  ]);
  assert.equal(tied[0].initials, 'OLD');
});

test('leaderboard rejects junk entries', () => {
  const sorted = L.sortLeaderboard([
    null, 'nope', { score: 'lots' }, { initials: 'OK', score: 10, at: 1 },
    { initials: 'NEG', score: -5, at: 2 }
  ]);
  assert.deepEqual(sorted.map((e) => e.initials), ['OK']);
  assert.deepEqual(L.sortLeaderboard('not an array'), []);
  assert.deepEqual(L.sortLeaderboard(undefined), []);
});

test('addToLeaderboard reports rank and drops entries below the cap', () => {
  let board = [];
  for (let i = 0; i < 10; i++) {
    board = L.addToLeaderboard(board, { initials: 'TOP', score: 1000 - i * 10, at: i }).list;
  }
  const champion = L.addToLeaderboard(board, { initials: 'ACE', score: 5000, at: 99 });
  assert.equal(champion.rank, 0);
  assert.equal(champion.list.length, 10);
  assert.equal(champion.list[0].initials, 'ACE');

  const tooLow = L.addToLeaderboard(champion.list, { initials: 'LOW', score: 1, at: 100 });
  assert.equal(tooLow.rank, -1);
  assert.equal(tooLow.list.length, 10);
  assert.ok(!tooLow.list.some((e) => e.initials === 'LOW'));
});

test('qualifiesForLeaderboard: needs a positive score that beats the cut', () => {
  assert.equal(L.qualifiesForLeaderboard([], 0), false);
  assert.equal(L.qualifiesForLeaderboard([], 1), true);
  const full = Array.from({ length: 10 }, (_, i) => ({ initials: 'AAA', score: 100 + i, at: i }));
  assert.equal(L.qualifiesForLeaderboard(full, 100), false); // tie with #10 is not enough
  assert.equal(L.qualifiesForLeaderboard(full, 101), true);
});

test('clampSeconds: default 90, booth range 10..180', () => {
  assert.equal(L.clampSeconds(null), 90);
  assert.equal(L.clampSeconds('banana'), 90);
  assert.equal(L.clampSeconds('60'), 60);
  assert.equal(L.clampSeconds('5'), 10);
  assert.equal(L.clampSeconds('9999'), 180);
});

test('reset: a fresh run state is fully zeroed and independent', () => {
  const a = L.createRunState();
  L.recordHit(a, { reactionMs: 100, lifetimeMs: 1000 });
  const b = L.createRunState();
  assert.deepEqual(b, {
    score: 0, hits: 0, misses: 0, decoysHit: 0, expired: 0,
    streak: 0, bestStreak: 0, reactionTotalMs: 0, clicks: 0
  });
  assert.notEqual(a.score, b.score);
});
