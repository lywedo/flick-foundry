/*
 * Flick Foundry — browser shell.
 *
 * Rendering (canvas, all art procedural), input, synthesized audio and the
 * attract -> play -> score -> reset loop live here. Scoring, difficulty,
 * statistics and leaderboard rules live in js/logic.js (unit tested).
 *
 * No network, no CDN, no external assets: opening index.html from disk or
 * any static host plays the full game offline.
 *
 * Booth URL parameters:
 *   ?board=1        second-monitor leaderboard view (live-updates)
 *   ?seconds=60     run length, clamped 10..180 (default 90)
 *   ?seed=1234      deterministic spawn sequence (demos / testing)
 */
(function () {
  'use strict';

  var L = window.FFLogic;
  var params = new URLSearchParams(window.location.search);
  var BOARD_MODE = params.get('board') === '1';
  var RUN_SECONDS = L.clampSeconds(params.get('seconds'));
  var SEED_PARAM = params.get('seed');
  var SCORE_IDLE_MS = 45000; // score screen returns to attract after this

  /* ---------------- storage (localStorage + in-memory fallback) ---------------- */
  var memoryStore = {};
  var store = {
    get: function (key) {
      try {
        var v = window.localStorage.getItem(key);
        return v === null ? (key in memoryStore ? memoryStore[key] : null) : v;
      } catch (e) {
        return key in memoryStore ? memoryStore[key] : null;
      }
    },
    set: function (key, value) {
      memoryStore[key] = value;
      try { window.localStorage.setItem(key, value); } catch (e) { /* booth private mode etc. */ }
    }
  };
  var BOARD_KEY = 'flick-foundry.leaderboard.v1';
  var MUTE_KEY = 'flick-foundry.muted';

  function loadBoard() {
    try {
      var raw = store.get(BOARD_KEY);
      return L.sortLeaderboard(raw ? JSON.parse(raw) : []);
    } catch (e) {
      return [];
    }
  }
  function saveBoard(list) {
    store.set(BOARD_KEY, JSON.stringify(list));
  }

  /* ---------------- DOM ---------------- */
  function $(id) { return document.getElementById(id); }
  var canvas = $('field');
  var ctx = canvas.getContext('2d');
  var hud = $('hud'), hudScore = $('hud-score'), hudTime = $('hud-time'),
      hudTimeFill = $('hud-timebar-fill'), hudCombo = $('hud-combo'), hudStreak = $('hud-streak');
  var screens = {
    attract: $('screen-attract'), pause: $('screen-pause'),
    score: $('screen-score'), board: $('screen-board')
  };
  var flashEl = $('flash');

  /* ---------------- audio (synthesized, gesture-started, mutable) ---------------- */
  var audio = {
    ctx: null,
    muted: store.get(MUTE_KEY) === '1',
    ensure: function () {
      if (!this.ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },
    tone: function (freq, dur, type, gain, slideTo, delay) {
      if (!this.ctx || this.muted) return;
      var t0 = this.ctx.currentTime + (delay || 0);
      var osc = this.ctx.createOscillator();
      var g = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
      g.gain.setValueAtTime(gain || 0.18, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    },
    hit: function (streak) {
      var base = 540 + Math.min(streak, 24) * 26;
      this.tone(base, 0.12, 'triangle', 0.22, base * 1.5);
      this.tone(base * 2, 0.07, 'sine', 0.08);
    },
    decoy: function () { this.tone(150, 0.22, 'sawtooth', 0.2, 65); },
    miss: function () { this.tone(190, 0.06, 'sine', 0.05, 140); },
    tick: function () { this.tone(880, 0.05, 'square', 0.06); },
    start: function () {
      var self = this;
      [440, 660, 880].forEach(function (f, i) { self.tone(f, 0.14, 'triangle', 0.16, null, i * 0.09); });
    },
    end: function () {
      var self = this;
      [523, 659, 784, 1047].forEach(function (f, i) { self.tone(f, 0.22, 'triangle', 0.18, null, i * 0.12); });
    },
    save: function () {
      this.tone(784, 0.16, 'sine', 0.16);
      this.tone(1175, 0.24, 'sine', 0.16, null, 0.1);
    }
  };

  /* ---------------- game state ---------------- */
  var state = BOARD_MODE ? 'board' : 'attract'; // attract | playing | paused | score | board
  var W = 0, H = 0, DPR = 1;
  var slots = [];          // anvil positions {x, y, phase, scale}
  var clouds = [];         // ambient drifting clouds
  var embers = [];         // ambient rising sparks
  var targets = [];        // {id, slot, kind, bornAt, lifetime, radius}
  var particles = [];
  var floaters = [];
  var ripples = [];
  var run = L.createRunState();
  var rng = L.createRng(1);
  var playMs = 0;
  var nextSpawnAt = 0;
  var spawnCount = 0;
  var nextTargetId = 1;
  var mouse = { x: -100, y: -100, downAt: 0 };
  var shake = 0;
  var lastTickSecond = -1;
  var scoreIdleDeadline = 0;
  var pendingEntry = null; // score waiting on initials
  var initials = '';
  var savedRank = -1;

  function totalMs() { return RUN_SECONDS * 1000; }

  /* ---------------- layout ---------------- */
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    layoutSlots();
  }

  function layoutSlots() {
    var cols = Math.max(3, Math.min(6, Math.round(W / 270)));
    var rows = 3;
    var marginX = W * 0.09;
    var top = H * 0.24, bottom = H * 0.9;
    slots = [];
    var jitter = L.createRng(4242); // stable layout across resizes
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var fx = cols === 1 ? 0.5 : c / (cols - 1);
        var fy = rows === 1 ? 0.5 : r / (rows - 1);
        slots.push({
          x: marginX + fx * (W - marginX * 2) + (jitter() - 0.5) * 36,
          y: top + fy * (bottom - top) + (jitter() - 0.5) * 22,
          phase: jitter() * Math.PI * 2,
          scale: 0.82 + fy * 0.38 // nearer rows read bigger
        });
      }
    }
  }

  function initAmbient() {
    var r = L.createRng(777);
    clouds = [];
    for (var i = 0; i < 14; i++) {
      clouds.push({
        x: r(), y: 0.08 + r() * 0.85, s: 0.5 + r() * 1.3,
        speed: 0.004 + r() * 0.01, alpha: 0.1 + r() * 0.22
      });
    }
    embers = [];
    for (var j = 0; j < 46; j++) {
      embers.push({ x: r(), y: r(), s: 1 + r() * 2.4, speed: 0.012 + r() * 0.03, drift: r() * Math.PI * 2 });
    }
  }

  function slotPos(slot, nowMs) {
    return { x: slot.x, y: slot.y + Math.sin(nowMs / 900 + slot.phase) * 6 };
  }

  function targetPos(t, nowMs) {
    var p = slotPos(slots[t.slot], nowMs);
    return { x: p.x, y: p.y - 34 * slots[t.slot].scale - t.radius * 0.55 };
  }

  /* ---------------- run lifecycle ---------------- */
  function showScreen(name) {
    Object.keys(screens).forEach(function (k) {
      screens[k].classList.toggle('hidden', k !== name);
    });
    hud.classList.toggle('hidden', !(name === null && (state === 'playing' || state === 'paused')));
    canvas.classList.toggle('playing', state === 'playing');
  }

  function toAttract() {
    state = 'attract';
    targets = []; particles = []; floaters = []; ripples = [];
    run = L.createRunState(); // clean slate for the next booth player
    playMs = 0; shake = 0;
    pendingEntry = null; initials = ''; savedRank = -1;
    updateHud(); updateTimerHud();
    renderMiniBoard($('attract-board'), loadBoard().slice(0, 5), -1, 'TOP FORGERS');
    showScreen('attract');
  }

  function startRun() {
    audio.ensure();
    rng = SEED_PARAM !== null && SEED_PARAM !== ''
      ? L.createRng(parseInt(SEED_PARAM, 10))
      : L.createRng((Date.now() % 2147483647) ^ Math.floor(Math.random() * 1e9));
    run = L.createRunState();
    targets = []; particles = []; floaters = []; ripples = [];
    playMs = 0; spawnCount = 0; nextSpawnAt = 0; lastTickSecond = -1; shake = 0;
    pendingEntry = null; initials = ''; savedRank = -1;
    state = 'playing';
    showScreen(null);
    updateHud();
    audio.start();
    spawnTarget(); // first orb is up instantly — no dead air at a booth
  }

  function finishRun() {
    state = 'score';
    targets = [];
    audio.end();
    var board = loadBoard();
    var qualifies = L.qualifiesForLeaderboard(board, run.score);
    pendingEntry = qualifies ? {
      score: run.score,
      accuracy: L.accuracy(run),
      bestStreak: run.bestStreak,
      at: Date.now()
    } : null;
    initials = ''; savedRank = -1;

    $('final-rank').textContent = '';
    $('final-score').textContent = run.score.toLocaleString('en-NZ');
    var avg = Math.round(L.avgReactionMs(run));
    $('final-stats').innerHTML =
      '<span>Hits <b>' + run.hits + '</b></span>' +
      '<span>Accuracy <b>' + Math.round(L.accuracy(run) * 100) + '%</b></span>' +
      '<span>Best combo <b>x' + L.comboMultiplier(run.bestStreak).toFixed(1) +
        ' (' + run.bestStreak + ' streak)</b></span>' +
      '<span>Avg reaction <b>' + (run.hits ? avg + ' ms' : '—') + '</b></span>' +
      '<span>Shards hit <b>' + run.decoysHit + '</b></span>' +
      '<span>Escaped <b>' + run.expired + '</b></span>';

    $('initials-entry').classList.toggle('hidden', !qualifies);
    renderInitials();
    // Board appears after saving (or immediately if the score missed the
    // cut) so the panel always fits one screen at booth resolutions.
    $('score-board').classList.toggle('hidden', qualifies);
    renderMiniBoard($('score-board'), board, -1, 'LEADERBOARD');
    showScreen('score');
    bumpScoreIdle();
  }

  function bumpScoreIdle() {
    scoreIdleDeadline = performance.now() + SCORE_IDLE_MS;
  }

  function pauseRun() {
    if (state !== 'playing') return;
    state = 'paused';
    showScreen('pause');
  }

  function resumeRun() {
    if (state !== 'paused') return;
    audio.ensure();
    state = 'playing';
    showScreen(null);
  }

  /* ---------------- spawning & clicking ---------------- */
  function spawnTarget() {
    var diff = L.difficultyAt(playMs / totalMs());
    if (targets.length >= diff.maxConcurrent) return;
    var occupied = {};
    targets.forEach(function (t) { occupied[t.slot] = true; });
    var free = [];
    slots.forEach(function (_, i) { if (!occupied[i]) free.push(i); });
    if (!free.length) return;

    var slotIndex = free[Math.floor(rng() * free.length)];
    var hasOrb = targets.some(function (t) { return t.kind === 'orb'; });
    // Grace rules: first two spawns are orbs, and there is always an orb up.
    var kind = 'orb';
    if (spawnCount >= 2 && hasOrb && rng() < diff.decoyChance) kind = 'shard';

    var baseRadius = Math.max(30, Math.min(52, Math.min(W, H) * 0.052));
    targets.push({
      id: nextTargetId++,
      slot: slotIndex,
      kind: kind,
      bornAt: playMs,
      lifetime: diff.lifetimeMs * (0.9 + rng() * 0.25),
      radius: baseRadius * diff.radiusScale * slots[slotIndex].scale
    });
    spawnCount += 1;
  }

  function burst(x, y, colors, count, speed) {
    for (var i = 0; i < count; i++) {
      var a = Math.random() * Math.PI * 2;
      var v = (0.3 + Math.random() * 0.7) * speed;
      particles.push({
        x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
        life: 0, ttl: 420 + Math.random() * 380,
        size: 2 + Math.random() * 3.5,
        color: colors[Math.floor(Math.random() * colors.length)]
      });
    }
  }

  function addFloater(x, y, text, color, size) {
    floaters.push({ x: x, y: y, text: text, color: color, size: size || 26, life: 0, ttl: 850 });
  }

  function handleClick(x, y) {
    if (state !== 'playing') return;
    mouse.downAt = performance.now();
    // Topmost (most recently spawned) target wins overlaps.
    for (var i = targets.length - 1; i >= 0; i--) {
      var t = targets[i];
      var p = targetPos(t, performance.now());
      var dx = x - p.x, dy = y - p.y;
      if (dx * dx + dy * dy <= Math.pow(t.radius * 1.18, 2)) {
        targets.splice(i, 1);
        if (t.kind === 'orb') {
          var reaction = playMs - t.bornAt;
          var scored = L.recordHit(run, { reactionMs: reaction, lifetimeMs: t.lifetime });
          burst(p.x, p.y, ['#ffd24d', '#ffb347', '#ff7847', '#fff3dd'], 22, 260);
          addFloater(p.x, p.y - t.radius - 8, '+' + scored.points, '#ffd9a0', 27);
          audio.hit(run.streak);
          if (run.streak > 0 && run.streak % 10 === 0) {
            addFloater(W / 2, H * 0.3, 'COMBO x' + L.comboMultiplier(run.streak).toFixed(1) + '!',
              '#ff7847', 44);
          }
        } else {
          L.recordDecoy(run);
          burst(p.x, p.y, ['#8fa3d9', '#5b6b9e', '#d7def5'], 18, 200);
          addFloater(p.x, p.y - t.radius - 8, '-' + L.DECOY_PENALTY, '#ff8a7a', 29);
          shake = 13;
          flashEl.style.transition = 'none';
          flashEl.style.opacity = '1';
          requestAnimationFrame(function () {
            flashEl.style.transition = 'opacity 420ms ease-out';
            flashEl.style.opacity = '0';
          });
          audio.decoy();
        }
        updateHud();
        return;
      }
    }
    L.recordMiss(run);
    ripples.push({ x: x, y: y, life: 0, ttl: 320 });
    audio.miss();
    updateHud();
  }

  /* ---------------- HUD ---------------- */
  function updateHud() {
    hudScore.textContent = run.score.toLocaleString('en-NZ');
    var mult = L.comboMultiplier(run.streak);
    hudCombo.textContent = 'x' + mult.toFixed(1);
    hudCombo.classList.toggle('hot', run.streak >= 10);
    hudStreak.textContent = 'streak ' + run.streak;
  }

  function updateTimerHud() {
    var remaining = Math.max(0, totalMs() - playMs);
    var secs = Math.ceil(remaining / 1000);
    hudTime.textContent = secs;
    hudTime.classList.toggle('urgent', secs <= 10 && state === 'playing');
    hudTimeFill.style.transform = 'scaleX(' + (remaining / totalMs()) + ')';
    if (state === 'playing' && secs <= 5 && secs > 0 && secs !== lastTickSecond) {
      lastTickSecond = secs;
      audio.tick();
    }
  }

  /* ---------------- leaderboard rendering ---------------- */
  function renderMiniBoard(el, list, highlightRank, heading) {
    if (!list.length) {
      el.innerHTML = '<h3>' + heading + '</h3><p class="board-none">No scores yet — be the first.</p>';
      return;
    }
    var rows = list.map(function (e, i) {
      return '<tr' + (i === highlightRank ? ' class="me"' : '') + '>' +
        '<td class="rank">#' + (i + 1) + '</td>' +
        '<td>' + e.initials + '</td>' +
        '<td class="pts">' + e.score.toLocaleString('en-NZ') + '</td></tr>';
    }).join('');
    el.innerHTML = '<h3>' + heading + '</h3><table>' + rows + '</table>';
  }

  var lastBoardSignature = '';
  function renderBoardView() {
    var list = loadBoard();
    var signature = JSON.stringify(list);
    var now = Date.now();
    var freshAt = list.length ? Math.max.apply(null, list.map(function (e) { return e.at; })) : 0;
    var freshActive = freshAt && (now - freshAt) < 90000;
    var sig = signature + '|' + (freshActive ? 'fresh' : 'stale');
    if (sig === lastBoardSignature) return;
    lastBoardSignature = sig;

    var ol = $('board-list');
    $('board-empty').classList.toggle('hidden', list.length > 0);
    ol.innerHTML = list.map(function (e, i) {
      var fresh = freshActive && e.at === freshAt;
      return '<li' + (fresh ? ' class="fresh"' : '') + '>' +
        '<span class="b-rank">#' + (i + 1) + '</span>' +
        '<span class="b-name">' + e.initials + '</span>' +
        '<span class="b-meta">' + Math.round(e.accuracy * 100) + '% acc · best streak ' + e.bestStreak + '</span>' +
        '<span class="b-score">' + e.score.toLocaleString('en-NZ') + '</span></li>';
    }).join('');
  }

  /* ---------------- initials entry ---------------- */
  function buildLetterPad() {
    var pad = $('letter-pad');
    var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    var html = '';
    for (var i = 0; i < letters.length; i++) {
      html += '<button type="button" data-letter="' + letters[i] + '">' + letters[i] + '</button>';
    }
    html += '<button type="button" data-letter="⌫" aria-label="Delete last letter">⌫</button>';
    pad.innerHTML = html;
    pad.addEventListener('click', function (ev) {
      var btn = ev.target.closest('button');
      if (!btn) return;
      bumpScoreIdle();
      typeInitial(btn.getAttribute('data-letter'));
    });
  }

  function typeInitial(ch) {
    if (ch === '⌫') initials = initials.slice(0, -1);
    else if (/^[A-Z0-9]$/.test(ch) && initials.length < 3) initials += ch;
    renderInitials();
  }

  function renderInitials() {
    var slotEls = document.querySelectorAll('#initials-slots .slot');
    slotEls.forEach(function (el, i) {
      el.textContent = initials[i] || '';
      el.classList.toggle('active', i === Math.min(initials.length, 2));
    });
    $('btn-save-score').disabled = initials.length === 0 || !pendingEntry;
  }

  function saveScore() {
    if (!pendingEntry || !initials.length) return;
    var entry = {
      initials: L.sanitizeInitials(initials),
      score: pendingEntry.score,
      accuracy: pendingEntry.accuracy,
      bestStreak: pendingEntry.bestStreak,
      at: pendingEntry.at
    };
    var result = L.addToLeaderboard(loadBoard(), entry);
    saveBoard(result.list);
    savedRank = result.rank;
    pendingEntry = null;
    $('initials-entry').classList.add('hidden');
    $('score-board').classList.remove('hidden');
    $('final-rank').textContent = savedRank >= 0 ? '— new #' + (savedRank + 1) + '!' : '';
    renderMiniBoard($('score-board'), result.list, savedRank, 'LEADERBOARD');
    audio.ensure();
    audio.save();
    bumpScoreIdle();
  }

  /* ---------------- drawing ---------------- */
  function drawSky(nowMs) {
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#191038');
    grad.addColorStop(0.45, '#35215e');
    grad.addColorStop(0.78, '#7a3358');
    grad.addColorStop(1, '#c25a33');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Distant forge towers (silhouette) + lit windows.
    ctx.fillStyle = 'rgba(16,10,38,0.85)';
    var towers = [[0.03, 0.34, 0.055], [0.11, 0.22, 0.04], [0.86, 0.28, 0.05], [0.94, 0.4, 0.045]];
    towers.forEach(function (t, ti) {
      var x = t[0] * W, w = t[2] * W, h = t[1] * H, y = H - h;
      ctx.fillRect(x, y, w, h);
      ctx.beginPath(); // chimney cap
      ctx.moveTo(x - w * 0.15, y); ctx.lineTo(x + w * 0.5, y - h * 0.12); ctx.lineTo(x + w * 1.15, y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,179,71,0.75)';
      for (var wy = 0; wy < 5; wy++) {
        for (var wx = 0; wx < 2; wx++) {
          if ((ti * 7 + wy * 3 + wx) % 3 !== 0) {
            ctx.fillRect(x + w * (0.22 + wx * 0.4), y + h * (0.14 + wy * 0.17), 4, 6);
          }
        }
      }
      ctx.fillStyle = 'rgba(16,10,38,0.85)';
    });

    // Drifting clouds.
    clouds.forEach(function (c) {
      var cx = (((c.x + nowMs / 1000 * c.speed) % 1.25) - 0.12) * W;
      var cy = c.y * H;
      var s = c.s * Math.min(W, H) * 0.09;
      ctx.fillStyle = 'rgba(255,214,190,' + c.alpha + ')';
      [[0, 0, 1], [-0.8, 0.18, 0.65], [0.8, 0.15, 0.72], [0.25, -0.28, 0.6]].forEach(function (p) {
        ctx.beginPath();
        ctx.ellipse(cx + p[0] * s, cy + p[1] * s, s * p[2], s * p[2] * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    });

    // Rising embers.
    embers.forEach(function (e) {
      var ey = (((e.y - nowMs / 1000 * e.speed) % 1) + 1) % 1;
      var ex = e.x + Math.sin(nowMs / 1400 + e.drift) * 0.012;
      ctx.fillStyle = 'rgba(255,170,80,0.55)';
      ctx.beginPath();
      ctx.arc(ex * W, ey * H, e.s, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function drawAnvil(x, y, scale) {
    var w = 92 * scale, h = 54 * scale;
    // Cloud puff the anvil floats on.
    ctx.fillStyle = 'rgba(255,224,200,0.34)';
    [[0, 8, 1], [-0.55, 14, 0.62], [0.55, 13, 0.68]].forEach(function (p) {
      ctx.beginPath();
      ctx.ellipse(x + p[0] * w * 0.7, y + p[1] * scale, w * 0.52 * p[2], h * 0.34 * p[2], 0, 0, Math.PI * 2);
      ctx.fill();
    });
    // Anvil body: horn, face, waist, base.
    var steel = ctx.createLinearGradient(x, y - h, x, y + h * 0.3);
    steel.addColorStop(0, '#4a4f78');
    steel.addColorStop(0.5, '#2c2f52');
    steel.addColorStop(1, '#1b1d38');
    ctx.fillStyle = steel;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.62, y - h * 0.62);            // horn tip
    ctx.quadraticCurveTo(x - w * 0.3, y - h * 0.78, x - w * 0.12, y - h * 0.8);
    ctx.lineTo(x + w * 0.5, y - h * 0.8);              // face
    ctx.lineTo(x + w * 0.5, y - h * 0.52);
    ctx.lineTo(x + w * 0.18, y - h * 0.34);            // waist in
    ctx.lineTo(x + w * 0.2, y - h * 0.08);
    ctx.lineTo(x + w * 0.42, y + h * 0.06);            // base flare
    ctx.lineTo(x + w * 0.42, y + h * 0.22);
    ctx.lineTo(x - w * 0.42, y + h * 0.22);
    ctx.lineTo(x - w * 0.42, y + h * 0.06);
    ctx.lineTo(x - w * 0.2, y - h * 0.08);
    ctx.lineTo(x - w * 0.18, y - h * 0.34);
    ctx.quadraticCurveTo(x - w * 0.42, y - h * 0.44, x - w * 0.62, y - h * 0.62);
    ctx.closePath();
    ctx.fill();
    // Ember rim light along the face.
    ctx.strokeStyle = 'rgba(255,150,70,0.85)';
    ctx.lineWidth = 2.4 * scale;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.12, y - h * 0.8);
    ctx.lineTo(x + w * 0.5, y - h * 0.8);
    ctx.stroke();
  }

  function easeOutBack(t) {
    var c = 1.70158;
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
  }

  function drawOrb(x, y, r, age01, nowMs) {
    var pop = easeOutBack(Math.min(1, age01 * 6));
    var fade = age01 > 0.88 ? 1 - (age01 - 0.88) / 0.12 : 1;
    var pulse = 1 + Math.sin(nowMs / 160) * 0.045;
    var rr = r * pop * pulse;
    ctx.save();
    ctx.globalAlpha = Math.max(0, fade);
    var glow = ctx.createRadialGradient(x, y, rr * 0.2, x, y, rr * 2.1);
    glow.addColorStop(0, 'rgba(255,180,80,0.55)');
    glow.addColorStop(1, 'rgba(255,120,50,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, rr * 2.1, 0, Math.PI * 2); ctx.fill();

    var core = ctx.createRadialGradient(x - rr * 0.3, y - rr * 0.35, rr * 0.1, x, y, rr);
    core.addColorStop(0, '#fff8e6');
    core.addColorStop(0.35, '#ffd24d');
    core.addColorStop(0.75, '#ff8a3d');
    core.addColorStop(1, '#e85d26');
    ctx.fillStyle = core;
    ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,243,221,0.9)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Rotating tick ring.
    ctx.strokeStyle = 'rgba(255,217,160,0.85)';
    ctx.lineWidth = 3;
    for (var i = 0; i < 6; i++) {
      var a = nowMs / 700 + (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * rr * 1.14, y + Math.sin(a) * rr * 1.14);
      ctx.lineTo(x + Math.cos(a) * rr * 1.3, y + Math.sin(a) * rr * 1.3);
      ctx.stroke();
    }
    // Lifetime arc: how long you have left to flick it.
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(x, y, rr * 1.42, -Math.PI / 2, -Math.PI / 2 + (1 - age01) * Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawShard(x, y, r, age01, nowMs) {
    var pop = easeOutBack(Math.min(1, age01 * 6));
    var fade = age01 > 0.88 ? 1 - (age01 - 0.88) / 0.12 : 1;
    var rr = r * pop;
    ctx.save();
    ctx.globalAlpha = Math.max(0, fade);
    ctx.translate(x, y);
    ctx.rotate(Math.sin(nowMs / 420) * 0.14);
    // Spiky diamond — shape, not just colour, marks the decoy.
    ctx.beginPath();
    var spikes = 8;
    for (var i = 0; i < spikes * 2; i++) {
      var a = (i * Math.PI) / spikes - Math.PI / 2;
      var rad = i % 2 === 0 ? rr * 1.18 : rr * 0.62;
      var px = Math.cos(a) * rad, py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    var body = ctx.createRadialGradient(0, -rr * 0.3, rr * 0.1, 0, 0, rr * 1.2);
    body.addColorStop(0, '#3d4a7a');
    body.addColorStop(1, '#171d38');
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = 'rgba(159,180,235,0.95)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Pale X.
    ctx.strokeStyle = '#d7def5';
    ctx.lineWidth = Math.max(3, rr * 0.14);
    ctx.lineCap = 'round';
    var d = rr * 0.42;
    ctx.beginPath();
    ctx.moveTo(-d, -d); ctx.lineTo(d, d);
    ctx.moveTo(d, -d); ctx.lineTo(-d, d);
    ctx.stroke();
    ctx.restore();
  }

  function drawCrosshair(nowMs) {
    if (state !== 'playing') return;
    var sinceDown = nowMs - mouse.downAt;
    var expand = sinceDown < 140 ? (1 - sinceDown / 140) * 7 : 0;
    var r = 15 + expand;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,243,221,0.95)';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(mouse.x, mouse.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(function (d) {
      ctx.moveTo(mouse.x + d[0] * (r + 3), mouse.y + d[1] * (r + 3));
      ctx.lineTo(mouse.x + d[0] * (r + 10), mouse.y + d[1] * (r + 10));
    });
    ctx.stroke();
    ctx.fillStyle = '#ffb347';
    ctx.beginPath(); ctx.arc(mouse.x, mouse.y, 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function draw(nowMs) {
    ctx.save();
    if (shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    }
    drawSky(nowMs);
    slots.forEach(function (slot) {
      var p = slotPos(slot, nowMs);
      drawAnvil(p.x, p.y, slot.scale);
    });
    targets.forEach(function (t) {
      var p = targetPos(t, nowMs);
      var age01 = Math.min(1, (playMs - t.bornAt) / t.lifetime);
      if (t.kind === 'orb') drawOrb(p.x, p.y, t.radius, age01, nowMs);
      else drawShard(p.x, p.y, t.radius, age01, nowMs);
    });
    ripples.forEach(function (r) {
      var t = r.life / r.ttl;
      ctx.strokeStyle = 'rgba(255,243,221,' + (0.55 * (1 - t)) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(r.x, r.y, 8 + t * 30, 0, Math.PI * 2); ctx.stroke();
    });
    particles.forEach(function (p) {
      ctx.globalAlpha = Math.max(0, 1 - p.life / p.ttl);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    floaters.forEach(function (f) {
      var t = f.life / f.ttl;
      ctx.globalAlpha = Math.max(0, 1 - t * t);
      ctx.font = '900 ' + f.size + 'px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(20,10,30,0.65)';
      var y = f.y - t * 54;
      ctx.strokeText(f.text, f.x, y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, y);
    });
    ctx.globalAlpha = 1;
    ctx.restore();
    drawCrosshair(nowMs);
  }

  /* ---------------- main loop ---------------- */
  var lastFrameAt = performance.now();
  function frame(nowMs) {
    requestAnimationFrame(frame);
    var dt = Math.min(100, nowMs - lastFrameAt);
    lastFrameAt = nowMs;

    if (state === 'playing') {
      playMs += dt;
      var diff = L.difficultyAt(playMs / totalMs());
      if (playMs >= nextSpawnAt) {
        spawnTarget();
        nextSpawnAt = playMs + diff.spawnIntervalMs * (0.72 + rng() * 0.55);
      }
      // Expire targets.
      for (var i = targets.length - 1; i >= 0; i--) {
        if (playMs - targets[i].bornAt >= targets[i].lifetime) {
          if (targets[i].kind === 'orb') L.recordExpired(run);
          targets.splice(i, 1);
        }
      }
      updateTimerHud();
      if (playMs >= totalMs()) finishRun();
    } else if (state === 'score' && nowMs > scoreIdleDeadline) {
      toAttract(); // clean reset for the next booth player
    }

    // Effects advance in every state so endings stay juicy.
    particles = particles.filter(function (p) {
      p.life += dt; p.x += (p.vx * dt) / 1000; p.y += (p.vy * dt) / 1000;
      p.vy += (520 * dt) / 1000;
      return p.life < p.ttl;
    });
    floaters = floaters.filter(function (f) { f.life += dt; return f.life < f.ttl; });
    ripples = ripples.filter(function (r) { r.life += dt; return r.life < r.ttl; });
    shake *= Math.pow(0.0015, dt / 1000); // fast decay
    if (shake < 0.2) shake = 0;

    if (!BOARD_MODE) draw(nowMs);
  }

  /* ---------------- input ---------------- */
  canvas.addEventListener('pointermove', function (ev) {
    mouse.x = ev.clientX; mouse.y = ev.clientY;
  });
  canvas.addEventListener('pointerdown', function (ev) {
    mouse.x = ev.clientX; mouse.y = ev.clientY;
    audio.ensure();
    handleClick(ev.clientX, ev.clientY);
  });
  canvas.style.touchAction = 'none';
  document.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });

  document.addEventListener('keydown', function (ev) {
    if (BOARD_MODE) return;
    var key = ev.key;
    if (state === 'score') bumpScoreIdle();
    if (key === ' ' || key === 'Enter') {
      if (state === 'attract') { ev.preventDefault(); startRun(); }
      else if (state === 'score') {
        ev.preventDefault();
        if (pendingEntry && initials.length && key === 'Enter') saveScore();
        else if (!pendingEntry) startRun();
      } else if (state === 'paused') { ev.preventDefault(); resumeRun(); }
      return;
    }
    if (key === 'Escape') {
      if (state === 'playing') pauseRun();
      else if (state === 'paused') resumeRun();
      else if (state === 'score') toAttract();
      return;
    }
    if (state === 'score' && pendingEntry) {
      if (key === 'Backspace') { ev.preventDefault(); typeInitial('⌫'); }
      else if (/^[a-zA-Z0-9]$/.test(key)) typeInitial(key.toUpperCase());
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) pauseRun();
  });
  window.addEventListener('blur', function () { pauseRun(); });
  window.addEventListener('resize', resize);

  /* ---------------- buttons ---------------- */
  $('btn-start').addEventListener('click', startRun);
  $('btn-again').addEventListener('click', function () {
    // Unsaved qualifying score is discarded on replay — booth pace wins.
    startRun();
  });
  $('btn-done').addEventListener('click', toAttract);
  $('btn-resume').addEventListener('click', resumeRun);
  $('btn-quit').addEventListener('click', function () {
    // Ending early still shows the score screen for the partial run.
    finishRun();
  });
  $('btn-save-score').addEventListener('click', saveScore);

  var muteBtn = $('btn-mute');
  function renderMute() { muteBtn.textContent = audio.muted ? '🔇' : '🔊'; }
  muteBtn.addEventListener('click', function () {
    audio.muted = !audio.muted;
    store.set(MUTE_KEY, audio.muted ? '1' : '0');
    renderMute();
    if (!audio.muted) audio.ensure();
  });
  $('btn-fullscreen').addEventListener('click', function () {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
  });

  /* ---------------- boot ---------------- */
  resize();
  initAmbient();
  buildLetterPad();
  renderMute();

  if (BOARD_MODE) {
    showScreen('board');
    renderBoardView();
    window.addEventListener('storage', function (ev) {
      if (ev.key === BOARD_KEY) renderBoardView();
    });
    setInterval(renderBoardView, 1000); // polling fallback (file://, same-tab, etc.)
  } else {
    toAttract();
    updateTimerHud();
  }
  requestAnimationFrame(frame);

  /* Debug / automation hooks (used by tools/smoke.mjs; harmless in play). */
  window.__FF = {
    state: function () {
      return {
        state: state, score: run.score, hits: run.hits, misses: run.misses,
        decoysHit: run.decoysHit, streak: run.streak, bestStreak: run.bestStreak,
        playMs: Math.round(playMs), runSeconds: RUN_SECONDS,
        pendingEntry: !!pendingEntry, savedRank: savedRank
      };
    },
    targets: function () {
      var now = performance.now();
      return targets.map(function (t) {
        var p = targetPos(t, now);
        return { kind: t.kind, x: Math.round(p.x), y: Math.round(p.y), radius: Math.round(t.radius) };
      });
    },
    board: loadBoard,
    start: startRun,
    endNow: function () { if (state === 'playing' || state === 'paused') finishRun(); },
    toAttract: toAttract
  };
})();
