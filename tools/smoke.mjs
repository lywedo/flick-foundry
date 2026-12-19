/*
 * Flick Foundry headless smoke test + screenshot capture.
 *
 * Zero dependencies: serves the project with Node's http, drives headless
 * Chrome over the DevTools Protocol (global WebSocket), plays real runs by
 * clicking actual targets, saves real leaderboard entries, and captures
 * docs/screenshots/*.png. Fails (exit 1) on any console error, exception,
 * or failed assertion.
 *
 * Usage: node tools/smoke.mjs [--no-screenshots]
 * Chrome binary: $CHROME_BIN, else common install locations are probed.
 */
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, mkdtemp, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shotsDir = path.join(root, 'docs', 'screenshots');
const takeShots = !process.argv.includes('--no-screenshots');

const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.md': 'text/plain' };
const server = createServer(async (req, res) => {
  try {
    const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(root, urlPath === '/' ? 'index.html' : urlPath);
    if (!file.startsWith(root)) throw new Error('outside root');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404); res.end('not found');
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

async function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    '/opt/meta-chromium/chrome',
    '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'
  ].filter(Boolean);
  for (const c of candidates) {
    try { await access(c); return c; } catch { /* keep probing */ }
  }
  throw new Error('No Chrome/Chromium binary found. Set CHROME_BIN.');
}

const chromeBin = await findChrome();
const profileDir = await mkdtemp(path.join(tmpdir(), 'ff-smoke-'));
const chrome = spawn(chromeBin, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  '--window-size=1600,900', '--remote-debugging-port=0',
  `--user-data-dir=${profileDir}`, 'about:blank'
], { stdio: ['ignore', 'pipe', 'pipe'] });

let chromeLog = '';
chrome.stderr.on('data', (d) => { chromeLog += d; });

async function devToolsWsUrl() {
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  for (let i = 0; i < 100; i++) {
    try {
      const [port, wsPath] = (await readFile(portFile, 'utf8')).trim().split('\n');
      return `ws://127.0.0.1:${port}${wsPath}`;
    } catch {
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  throw new Error('Chrome DevTools port never appeared.\n' + chromeLog.slice(-2000));
}

/* Minimal CDP client (flatten sessions). */
const ws = new WebSocket(await devToolsWsUrl());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let msgId = 0;
const pending = new Map();
const consoleErrors = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push('exception: ' + (msg.params.exceptionDetails.text || 'unknown'));
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    consoleErrors.push('console.error: ' + msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    consoleErrors.push('log: ' + msg.params.entry.text);
  }
});
function send(method, params = {}, sessionId) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
}

async function openPage(url) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = {
    sessionId,
    send: (m, p) => send(m, p, sessionId),
    async eval(expression) {
      const r = await page.send('Runtime.evaluate', {
        expression, returnByValue: true, awaitPromise: true
      });
      if (r.exceptionDetails) throw new Error('eval failed: ' + expression + ' :: ' + r.exceptionDetails.text);
      return r.result.value;
    },
    async click(x, y) {
      await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    },
    async clickSelector(selector) {
      const rect = await page.eval(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return null;
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      if (!rect) throw new Error('selector not found: ' + selector);
      await page.click(rect.x, rect.y);
    },
    async waitFor(expression, timeoutMs = 20000, label = expression) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (await page.eval(`Boolean(${expression})`)) return;
        await new Promise((r) => setTimeout(r, 200));
      }
      throw new Error('waitFor timed out: ' + label);
    },
    async screenshot(name) {
      if (!takeShots) return;
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
      await mkdir(shotsDir, { recursive: true });
      await writeFile(path.join(shotsDir, name), Buffer.from(data, 'base64'));
      console.log('screenshot:', name);
    }
  };
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Log.enable');
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: 1600, height: 900, deviceScaleFactor: 1, mobile: false
  });
  await page.send('Page.navigate', { url });
  return page;
}

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) process.exitCode = 1;
}

async function playClickingOrbs(page, seconds, { screenshotAtMs = null, screenshotName = null, hitShardOnce = false } = {}) {
  const started = Date.now();
  let shotTaken = false;
  let shardHit = false;
  while (Date.now() - started < seconds * 1000) {
    const st = await page.eval('window.__FF.state()');
    if (st.state !== 'playing') break;
    const targets = await page.eval('window.__FF.targets()');
    const orb = targets.find((t) => t.kind === 'orb');
    const shard = targets.find((t) => t.kind === 'shard');
    if (hitShardOnce && !shardHit && st.hits >= 5) {
      // Shards only spawn while an orb is up (fairness rule), so stop
      // clearing orbs and wait for a shard to appear, then click it.
      if (shard) {
        await page.click(shard.x, shard.y);
        const after = await page.eval('window.__FF.state()');
        shardHit = after.decoysHit > 0; // retry on later shards if the click missed
      }
    } else if (orb) {
      await page.click(orb.x, orb.y);
    }
    if (screenshotAtMs !== null && !shotTaken && Date.now() - started >= screenshotAtMs) {
      // Wait for a moment with targets on screen so the shot shows gameplay.
      await page.waitFor('window.__FF.targets().length >= 2', 4000, 'targets visible for screenshot')
        .catch(() => {});
      await page.screenshot(screenshotName);
      shotTaken = true;
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return { shardHit };
}

async function enterInitialsAndSave(page, initials) {
  await page.waitFor('window.__FF.state().pendingEntry', 5000, 'initials entry pending');
  for (const ch of initials) {
    await page.clickSelector(`#letter-pad button[data-letter="${ch}"]`);
    await new Promise((r) => setTimeout(r, 120));
  }
  await page.clickSelector('#btn-save-score');
  await page.waitFor('!window.__FF.state().pendingEntry', 5000, 'score saved');
}

try {
  /* --- main run: 14 s so the full loop completes in the smoke test --- */
  const page = await openPage(`${base}/?seconds=14&seed=7`);
  await page.waitFor('window.__FF && window.__FF.state().state === "attract"', 10000, 'attract screen');
  check('attract screen loads', true);
  await page.screenshot('01-start.png');

  await page.clickSelector('#btn-start');
  await page.waitFor('window.__FF.state().state === "playing"', 5000, 'run starts');
  check('one click starts a run', true);

  const { shardHit } = await playClickingOrbs(page, 15, { hitShardOnce: true });
  await page.waitFor('window.__FF.state().state === "score"', 20000, 'score screen');
  const final = await page.eval('window.__FF.state()');
  check('run ends on score screen', true, JSON.stringify(final));
  check('orbs were hit and scored', final.hits > 0 && final.score > 0,
    `hits=${final.hits} score=${final.score}`);
  check('decoy shard was clickable (penalty path exercised)', shardHit,
    `decoysHit=${final.decoysHit}`);
  await page.screenshot('03-score.png');

  await enterInitialsAndSave(page, 'LIN');
  const board1 = await page.eval('window.__FF.board()');
  check('initials entry saves to local leaderboard',
    board1.length === 1 && board1[0].initials === 'LIN', JSON.stringify(board1));
  await page.screenshot('04-score-saved.png');

  /* --- two short real runs so the board screenshot has real entries --- */
  for (const initials of ['ACE', 'MAX']) {
    await page.clickSelector('#btn-again');
    await page.waitFor('window.__FF.state().state === "playing"', 5000, 'replay starts');
    await playClickingOrbs(page, 2.2);
    await page.eval('window.__FF.endNow()');
    await page.waitFor('window.__FF.state().state === "score"', 5000, 'short run score');
    await enterInitialsAndSave(page, initials);
  }
  const board3 = await page.eval('window.__FF.board()');
  check('instant restart + repeat saves build the board', board3.length === 3,
    board3.map((e) => `${e.initials}:${e.score}`).join(' '));

  /* --- reset to attract --- */
  await page.clickSelector('#btn-done');
  await page.waitFor('window.__FF.state().state === "attract"', 5000, 'back to attract');
  const resetState = await page.eval('window.__FF.state()');
  check('reset returns to attract with a clean slate',
    resetState.state === 'attract' && resetState.score === 0);
  await page.screenshot('01-start.png'); // re-shoot with a populated board

  /* --- presentation run at full 90 s for the gameplay screenshot --- */
  await page.send('Page.navigate', { url: `${base}/?seconds=90&seed=11` });
  await page.waitFor('window.__FF && window.__FF.state().state === "attract"', 10000, 'attract (90s)');
  await page.clickSelector('#btn-start');
  await page.waitFor('window.__FF.state().state === "playing"', 5000, '90s run starts');
  await playClickingOrbs(page, 3.5); // build score/combo first
  const shotDeadline = Date.now() + 16000;
  let gameplayShot = false;
  while (Date.now() < shotDeadline && !gameplayShot) {
    // Stop clicking briefly so targets accumulate on screen for the shot.
    const targets = await page.eval('window.__FF.targets()');
    if (targets.some((t) => t.kind === 'shard') && targets.length >= 2) {
      await page.screenshot('02-gameplay.png');
      gameplayShot = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!gameplayShot) await page.screenshot('02-gameplay.png');
  check('gameplay screenshot captured mid-run (90 s clock)', gameplayShot);
  await page.eval('window.__FF.endNow()');
  await page.waitFor('window.__FF.state().state === "score"', 5000, 'presentation run ends');
  await page.clickSelector('#btn-done'); // discard unsaved score
  await page.waitFor('window.__FF.state().state === "attract"', 5000, 'discard returns to attract');
  const boardAfterDiscard = await page.eval('window.__FF.board()');
  check('discarding an unsaved score leaves the board untouched',
    boardAfterDiscard.length === 3);

  /* --- second-monitor board view (same browser profile = same storage) --- */
  const boardPage = await openPage(`${base}/?board=1`);
  await boardPage.waitFor(
    'document.querySelectorAll("#board-list li").length === 3', 10000, 'board lists 3 entries');
  const boardText = await boardPage.eval('document.getElementById("board-list").innerText');
  check('?board=1 shows the live leaderboard', /LIN/.test(boardText) && /ACE/.test(boardText));
  await boardPage.screenshot('05-board.png');

  /* --- offline file:// load (no server, no network) --- */
  await page.send('Page.navigate', { url: 'file://' + path.join(root, 'index.html') });
  await page.waitFor('window.__FF && window.__FF.state().state === "attract"', 10000, 'file:// attract');
  check('index.html plays straight from disk (file://)', true);

  check('no console errors or exceptions', consoleErrors.length === 0,
    consoleErrors.join(' | '));
} catch (err) {
  check('smoke flow completed', false, err.message);
  if (consoleErrors.length) console.log('console errors:', consoleErrors);
} finally {
  const passed = results.filter((r) => r.ok).length;
  console.log(`\nSMOKE: ${passed}/${results.length} checks passed`);
  try { await send('Browser.close'); } catch { chrome.kill(); }
  server.close();
}
