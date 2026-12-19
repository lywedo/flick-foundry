/*
 * Flick Foundry — pure game logic.
 *
 * No DOM, no canvas, no timers: everything here is deterministic and unit
 * tested under Node (tests/logic.test.mjs). The browser shell in js/game.js
 * owns rendering, input and audio, and calls into this module for scoring,
 * difficulty ramping, run statistics and the local leaderboard.
 *
 * Loaded as a classic script in the browser (window.FFLogic) and via
 * require() in Node tests, so the game needs no build step and works
 * offline straight from index.html.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.FFLogic = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULT_SECONDS = 90;
  var MIN_SECONDS = 10;
  var MAX_SECONDS = 180;
  var LEADERBOARD_CAP = 10;
  var DECOY_PENALTY = 150;
  var BASE_POINTS = 100;
  var MAX_REACTION_BONUS = 100;
  var MAX_STREAK_FOR_MULTIPLIER = 20; // multiplier caps at x3.0

  /* Deterministic RNG (mulberry32) so runs can be seeded for booth demos
   * and tests via ?seed=. Returns a function producing floats in [0, 1). */
  function createRng(seed) {
    var a = (typeof seed === 'number' && isFinite(seed) ? Math.floor(seed) : 1) >>> 0;
    if (a === 0) a = 0x9e3779b9;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function lerp(from, to, t) {
    return from + (to - from) * t;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /* Difficulty at a point in the run. progress01 is elapsed/total, clamped.
   * Early: big, slow, sparse targets a first-time booth player can hit.
   * Late: faster spawns, shorter lifetimes, more concurrent targets,
   * more decoys, slightly smaller orbs. */
  function difficultyAt(progress01) {
    var t = clamp(typeof progress01 === 'number' && isFinite(progress01) ? progress01 : 0, 0, 1);
    // Ease the ramp so the first third stays welcoming.
    var e = t * t * (3 - 2 * t);
    return {
      spawnIntervalMs: Math.round(lerp(950, 430, e)),
      lifetimeMs: Math.round(lerp(1700, 950, e)),
      maxConcurrent: Math.round(lerp(2, 5, e)),
      decoyChance: lerp(0.1, 0.22, e),
      radiusScale: lerp(1.15, 0.82, e)
    };
  }

  /* Streak multiplier: x1.0 at streak 0, +0.1 per consecutive hit, cap x3.0. */
  function comboMultiplier(streak) {
    var s = clamp(Math.floor(streak) || 0, 0, MAX_STREAK_FOR_MULTIPLIER);
    return 1 + s * 0.1;
  }

  /* Points for one hit. Reaction bonus scales with how much of the target's
   * lifetime was left when it was clicked: instant flick = full bonus. */
  function scoreHit(opts) {
    var streak = Math.max(0, Math.floor(opts.streak) || 0);
    var reactionMs = Math.max(0, opts.reactionMs || 0);
    var lifetimeMs = Math.max(1, opts.lifetimeMs || 1);
    var freshness = clamp(1 - reactionMs / lifetimeMs, 0, 1);
    var reactionBonus = Math.round(MAX_REACTION_BONUS * freshness);
    var multiplier = comboMultiplier(streak);
    var points = Math.round((BASE_POINTS + reactionBonus) * multiplier);
    return { points: points, reactionBonus: reactionBonus, multiplier: multiplier };
  }

  /* Decoy ("ash shard") penalty. Score never drops below zero — booth
   * players should be punished, not buried. */
  function applyDecoyPenalty(score) {
    return Math.max(0, (Math.floor(score) || 0) - DECOY_PENALTY);
  }

  function createRunState() {
    return {
      score: 0,
      hits: 0,
      misses: 0,      // clicks that hit nothing
      decoysHit: 0,
      expired: 0,     // targets that faded unclicked
      streak: 0,
      bestStreak: 0,
      reactionTotalMs: 0,
      clicks: 0
    };
  }

  function recordHit(state, hit) {
    // hit: {reactionMs, lifetimeMs}; streak used for scoring is the streak
    // BEFORE this hit, so the first hit of a run is always x1.0.
    var scored = scoreHit({
      streak: state.streak,
      reactionMs: hit.reactionMs,
      lifetimeMs: hit.lifetimeMs
    });
    state.score += scored.points;
    state.hits += 1;
    state.clicks += 1;
    state.streak += 1;
    if (state.streak > state.bestStreak) state.bestStreak = state.streak;
    state.reactionTotalMs += Math.max(0, hit.reactionMs || 0);
    return scored;
  }

  function recordMiss(state) {
    state.misses += 1;
    state.clicks += 1;
    state.streak = 0;
  }

  function recordDecoy(state) {
    state.decoysHit += 1;
    state.clicks += 1;
    state.streak = 0;
    state.score = applyDecoyPenalty(state.score);
    return DECOY_PENALTY;
  }

  /* An expired target does not break the streak: with several targets up at
   * once, punishing the one you didn't choose feels unfair at a booth.
   * Spray-clicking is punished via misses/decoys instead. */
  function recordExpired(state) {
    state.expired += 1;
  }

  /* Accuracy over clicks that were aimed at something or nothing.
   * Decoy clicks count as inaccurate. 0 clicks -> 0. */
  function accuracy(state) {
    if (!state.clicks) return 0;
    return state.hits / state.clicks;
  }

  function avgReactionMs(state) {
    if (!state.hits) return 0;
    return state.reactionTotalMs / state.hits;
  }

  /* ---- Leaderboard (pure list ops; storage lives in game.js) ---- */

  function sanitizeInitials(raw) {
    var cleaned = String(raw == null ? '' : raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
    return cleaned.slice(0, 3);
  }

  function sanitizeEntry(entry) {
    if (!entry || typeof entry !== 'object') return null;
    var score = Math.floor(entry.score);
    if (!isFinite(score) || score < 0) return null;
    return {
      initials: sanitizeInitials(entry.initials) || '???',
      score: score,
      accuracy: clamp(typeof entry.accuracy === 'number' ? entry.accuracy : 0, 0, 1),
      bestStreak: Math.max(0, Math.floor(entry.bestStreak) || 0),
      at: typeof entry.at === 'number' && isFinite(entry.at) ? entry.at : 0
    };
  }

  /* Sort by score desc; ties keep the earlier entry first (first to set
   * the score owns the rank). Returns a new array, capped. */
  function sortLeaderboard(list, cap) {
    var limit = typeof cap === 'number' ? cap : LEADERBOARD_CAP;
    return (Array.isArray(list) ? list : [])
      .map(sanitizeEntry)
      .filter(Boolean)
      .sort(function (a, b) {
        if (b.score !== a.score) return b.score - a.score;
        return a.at - b.at;
      })
      .slice(0, limit);
  }

  /* Add an entry; returns {list, rank} where rank is 0-based index in the
   * capped list, or -1 if the entry did not make the board. */
  function addToLeaderboard(list, entry, cap) {
    var clean = sanitizeEntry(entry);
    var current = sortLeaderboard(list, cap);
    if (!clean) return { list: current, rank: -1 };
    var withNew = sortLeaderboard(current.concat([clean]), cap);
    var rank = withNew.indexOf(
      withNew.filter(function (e) {
        return e.initials === clean.initials && e.score === clean.score && e.at === clean.at;
      })[0]
    );
    // indexOf on the found object: if an identical twin existed earlier the
    // filter returns the first; that only matters for highlighting, and the
    // earlier twin legitimately owns the better rank on a tie.
    return { list: withNew, rank: rank };
  }

  function qualifiesForLeaderboard(list, score, cap) {
    var limit = typeof cap === 'number' ? cap : LEADERBOARD_CAP;
    if (!(score > 0)) return false;
    var sorted = sortLeaderboard(list, limit);
    if (sorted.length < limit) return true;
    return score > sorted[sorted.length - 1].score;
  }

  /* Booth tuning via URL: ?seconds=60|90|120 etc. Anything unusable falls
   * back to the 90-second default; values clamp to a sane booth range. */
  function clampSeconds(raw) {
    var n = typeof raw === 'string' ? parseInt(raw, 10) : raw;
    if (typeof n !== 'number' || !isFinite(n)) return DEFAULT_SECONDS;
    return clamp(Math.round(n), MIN_SECONDS, MAX_SECONDS);
  }

  return {
    DEFAULT_SECONDS: DEFAULT_SECONDS,
    MIN_SECONDS: MIN_SECONDS,
    MAX_SECONDS: MAX_SECONDS,
    LEADERBOARD_CAP: LEADERBOARD_CAP,
    DECOY_PENALTY: DECOY_PENALTY,
    BASE_POINTS: BASE_POINTS,
    MAX_REACTION_BONUS: MAX_REACTION_BONUS,
    createRng: createRng,
    difficultyAt: difficultyAt,
    comboMultiplier: comboMultiplier,
    scoreHit: scoreHit,
    applyDecoyPenalty: applyDecoyPenalty,
    createRunState: createRunState,
    recordHit: recordHit,
    recordMiss: recordMiss,
    recordDecoy: recordDecoy,
    recordExpired: recordExpired,
    accuracy: accuracy,
    avgReactionMs: avgReactionMs,
    sanitizeInitials: sanitizeInitials,
    sanitizeEntry: sanitizeEntry,
    sortLeaderboard: sortLeaderboard,
    addToLeaderboard: addToLeaderboard,
    qualifiesForLeaderboard: qualifiesForLeaderboard,
    clampSeconds: clampSeconds
  };
});
