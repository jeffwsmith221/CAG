// Match Simulator front-end. Loads clubs, lets the user pick a fixture,
// asks the server to build the lineups + run 20,000 Monte-Carlo sims, then
// animates one realization on a 0-90′ clock while the probability distribution
// is held back until the final whistle.

const homeSel = document.getElementById('homeSel');
const awaySel = document.getElementById('awaySel');
const homeStats = document.getElementById('homeStats');
const awayStats = document.getElementById('awayStats');
const runBtn = document.getElementById('runBtn');

let CLUBS = [];

async function loadClubs() {
  const r = await fetch('/api/sim/clubs');
  const j = await r.json();
  CLUBS = j.clubs;
  for (const sel of [homeSel, awaySel]) {
    sel.innerHTML = '';
    for (const c of CLUBS) {
      const o = document.createElement('option');
      o.value = c.id; o.textContent = c.label;
      sel.appendChild(o);
    }
  }
  homeSel.value = 'cagliari';
  awaySel.value = 'inter';
  renderStats();
}

function renderStats() {
  const h = CLUBS.find(c => c.id === homeSel.value) || {};
  const a = CLUBS.find(c => c.id === awaySel.value) || {};
  const tile = (v, l) => `<div><div class="v">${v ?? '–'}</div><div class="l">${l}</div></div>`;
  homeStats.innerHTML = tile(h.rating || '–', 'Rating') + tile(h.attack || '–', 'Attack') + tile(h.defense || '–', 'Defense');
  awayStats.innerHTML = tile(a.rating || '–', 'Rating') + tile(a.attack || '–', 'Attack') + tile(a.defense || '–', 'Defense');
}

homeSel.addEventListener('change', renderStats);
awaySel.addEventListener('change', renderStats);

runBtn.addEventListener('click', async () => {
  if (homeSel.value === awaySel.value) {
    alert('Pick two different teams.');
    return;
  }
  runBtn.disabled = true; runBtn.textContent = 'Simulating…';
  try {
    const r = await fetch('/api/sim/run', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ home: homeSel.value, away: awaySel.value }),
    });
    if (!r.ok) throw new Error('sim failed: ' + r.status);
    const data = await r.json();
    await runMatch(data);
  } catch (e) {
    alert(e.message);
  } finally {
    runBtn.disabled = false; runBtn.textContent = '▶  Run simulation';
  }
});

// ── Match animation ─────────────────────────────────────────────────────────
const SVG_NS = 'http://www.w3.org/2000/svg';
const initials = (name) => name.split(/\s+/).map(s => s[0]).filter(Boolean).slice(0, 3).join('').toUpperCase();

// How far (in SVG units) a player at each position roams from their base slot
// during the animation. Forwards range widest; the keeper barely moves.
function roamRadius(position) {
  const p = (position || '').toUpperCase();
  if (p === 'GK') return 4;
  if (/^(CB|RB|LB|RWB|LWB|DF|FB)$/.test(p)) return 12;
  if (/^(CM|DM|AM|MF|M)$/.test(p))           return 20;
  return 26;                                  // forwards & wide attackers
}

// Live references so animatePlayers / flashScorer can find each <g>.
const playerEls = { home: [], away: [] };
let animRunning = false;
let animStart = 0;

function buildPitch(home, away) {
  const svg = document.getElementById('pitch');
  svg.innerHTML = '';
  playerEls.home = []; playerEls.away = [];

  // Pitch background, lines, center circle, penalty boxes.
  svg.insertAdjacentHTML('beforeend', `
    <defs>
      <linearGradient id="grass" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0f4d2a"/><stop offset="100%" stop-color="#0a3a1f"/>
      </linearGradient>
      <pattern id="stripes" width="62" height="620" patternUnits="userSpaceOnUse">
        <rect width="31" height="620" fill="rgba(255,255,255,.02)"/>
      </pattern>
    </defs>
    <rect width="1000" height="620" fill="url(#grass)"/>
    <rect width="1000" height="620" fill="url(#stripes)"/>
    <g fill="none" stroke="rgba(255,255,255,.4)" stroke-width="2">
      <rect x="20" y="20" width="960" height="580"/>
      <line x1="500" y1="20" x2="500" y2="600"/>
      <circle cx="500" cy="310" r="70"/>
      <circle cx="500" cy="310" r="3" fill="rgba(255,255,255,.6)"/>
      <rect x="20" y="170" width="140" height="280"/>
      <rect x="840" y="170" width="140" height="280"/>
      <rect x="20" y="240" width="55" height="140"/>
      <rect x="925" y="240" width="55" height="140"/>
      <circle cx="115" cy="310" r="3" fill="rgba(255,255,255,.6)"/>
      <circle cx="885" cy="310" r="3" fill="rgba(255,255,255,.6)"/>
    </g>`);

  const drawXI = (xi, side) => {
    xi.forEach((p, i) => {
      if (!p.slot) return;
      const x = side === 'home' ? p.slot.x * 500 : 1000 - p.slot.x * 500;
      const y = 20 + p.slot.y * 580;
      const fill = side === 'home' ? '#c8102e' : '#f5c451';
      const stroke = side === 'home' ? '#fff' : '#222';
      const txt   = side === 'home' ? '#fff' : '#222';

      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', `player-dot ${side}`);
      g.setAttribute('transform', `translate(${x},${y})`);
      g.dataset.side = side;
      g.dataset.name = p.name;
      g.innerHTML = `
        <circle class="ring" r="18" fill="none" stroke="#22c55e" stroke-width="3" opacity="0"/>
        <circle class="body" r="18" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
        <text class="player-shirt" text-anchor="middle" dy="5" fill="${txt}">${p.shirt_number ?? '–'}</text>
        <text class="player-name" text-anchor="middle" y="34">${(p.name.split(' ').pop() || '').slice(0,12)}</text>`;
      // Persist movement metadata directly on the element.
      g._base = { x, y };
      g._radius = roamRadius(p.position);
      g._phaseX = Math.random() * Math.PI * 2;
      g._phaseY = Math.random() * Math.PI * 2;
      // Two slightly different freqs so the path traced is an open Lissajous
      // (looks like roaming, not a tight loop).
      g._freqX = 0.5 + Math.random() * 0.4;
      g._freqY = 0.6 + Math.random() * 0.4;
      svg.appendChild(g);
      playerEls[side].push(g);
    });
  };
  drawXI(home.xi, 'home');
  drawXI(away.xi, 'away');
}

function startPlayerMotion() {
  animRunning = true;
  animStart = performance.now();
  const loop = (now) => {
    if (!animRunning) return;
    const t = (now - animStart) / 1000;
    for (const side of ['home', 'away']) {
      for (const el of playerEls[side]) {
        const dx = Math.sin(t * el._freqX + el._phaseX) * el._radius;
        const dy = Math.cos(t * el._freqY + el._phaseY) * el._radius;
        el.setAttribute('transform', `translate(${el._base.x + dx},${el._base.y + dy})`);
      }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
function stopPlayerMotion() { animRunning = false; }

// Goal celebration: flash an expanding green ring on the scorer, then keep
// their dot green for the rest of the match. Match by player name (data-name).
function flashScorer(side, scorerName) {
  const el = playerEls[side].find(d => d.dataset.name === scorerName);
  if (!el) return;
  const ring = el.querySelector('.ring');
  const body = el.querySelector('.body');
  // Expanding ring pulse.
  ring.setAttribute('opacity', '1');
  ring.setAttribute('r', '18');
  ring.animate(
    [
      { r: 18, opacity: 1 },
      { r: 56, opacity: 0 },
    ],
    { duration: 900, easing: 'ease-out', fill: 'forwards' }
  );
  // Persist green body so you can still spot the scorer at full-time.
  body.setAttribute('fill', '#22c55e');
  body.setAttribute('stroke', '#fff');
  // Briefly scale the whole dot for impact (transform-origin = circle center).
  el.animate(
    [
      { transform: el.getAttribute('transform') + ' scale(1)',   offset: 0 },
      { transform: el.getAttribute('transform') + ' scale(1.6)', offset: 0.4 },
      { transform: el.getAttribute('transform') + ' scale(1)',   offset: 1 },
    ],
    { duration: 700, easing: 'ease-out' }
  );
  el.classList.add('scored');
}

function fmtMin(m) { return m <= 90 ? `${m}′` : `90+${m-90}′`; }

// Run the full animation: pitch reveal → 0-90′ clock with goals firing in.
function runMatch(data) {
  return new Promise((resolve) => {
    const match = document.getElementById('match');
    const results = document.getElementById('results');
    match.classList.remove('hidden');
    results.classList.add('hidden');

    // Scoreboard chrome.
    document.getElementById('homeName').textContent = data.home.label;
    document.getElementById('awayName').textContent = data.away.label;
    document.getElementById('homeCrest').textContent = initials(data.home.label);
    document.getElementById('awayCrest').textContent = initials(data.away.label);
    document.getElementById('homeMeta').textContent =
      `xG ${data.home.strength.attack.toFixed(2)} · Def ${data.home.strength.defense.toFixed(2)} · ${data.home.strength.rating.toFixed(2)} rating`;
    document.getElementById('awayMeta').textContent =
      `xG ${data.away.strength.attack.toFixed(2)} · Def ${data.away.strength.defense.toFixed(2)} · ${data.away.strength.rating.toFixed(2)} rating`;
    document.getElementById('clock').textContent = '0′';
    const scoreEl = document.getElementById('score');
    scoreEl.textContent = '0 – 0';
    document.getElementById('status').textContent = 'Kick-off';
    const ticker = document.getElementById('ticker');
    ticker.innerHTML = '<h4>Match Events</h4>';

    buildPitch(data.home, data.away);
    stopPlayerMotion();   // in case a previous run is still ticking
    startPlayerMotion();

    const events = data.live.events.slice();
    const finalScore = data.live.score;
    let next = events.shift();
    const startedAt = performance.now();
    const REAL_MS = 14000; // 90′ over 14 seconds.

    function tick(now) {
      const elapsed = now - startedAt;
      const minute = Math.min(90, Math.floor(elapsed / REAL_MS * 90));
      document.getElementById('clock').textContent = `${minute}′`;

      // First/second half labels for flavor.
      const statusEl = document.getElementById('status');
      if (minute < 45) statusEl.textContent = 'First half';
      else if (minute < 46) statusEl.textContent = 'Half-time';
      else if (minute < 90) statusEl.textContent = 'Second half';

      // Fire any due events.
      while (next && next.minute <= minute) {
        scoreEl.textContent = `${next.score[0]} – ${next.score[1]}`;
        scoreEl.classList.remove('flash'); void scoreEl.offsetWidth; scoreEl.classList.add('flash');
        flashScorer(next.side, next.scorer);
        const teamLabel = next.side === 'home' ? data.home.label : data.away.label;
        const ev = document.createElement('div');
        ev.className = `event ${next.side}`;
        ev.innerHTML = `
          <span class="min">${fmtMin(next.minute)}</span>
          <span class="icon">⚽</span>
          <div class="body">
            <div class="who">${next.scorer} <span style="opacity:.5">#${next.shirt ?? '–'}</span></div>
            <div class="sub">${teamLabel} · ${next.score[0]}–${next.score[1]}</div>
          </div>`;
        ticker.appendChild(ev);
        ticker.scrollTop = ticker.scrollHeight;
        next = events.shift();
      }

      if (elapsed < REAL_MS) {
        requestAnimationFrame(tick);
      } else {
        document.getElementById('clock').textContent = '90′';
        scoreEl.textContent = `${finalScore[0]} – ${finalScore[1]}`;
        const winner =
          finalScore[0] > finalScore[1] ? `${data.home.label} wins` :
          finalScore[0] < finalScore[1] ? `${data.away.label} wins` : 'Full-time draw';
        document.getElementById('status').textContent = `Full-time · ${winner}`;
        if (events.length === 0 && finalScore[0] + finalScore[1] === 0) {
          const ev = document.createElement('div');
          ev.className = 'event';
          ev.innerHTML = `<span class="min">90′</span><span class="icon">🛡️</span>
            <div class="body"><div class="who">Goalless</div>
            <div class="sub">Both keepers had a quiet afternoon.</div></div>`;
          ticker.appendChild(ev);
        }
        stopPlayerMotion();
        showResults(data);
        resolve();
      }
    }
    requestAnimationFrame(tick);
  });
}

function showResults(data) {
  const r = document.getElementById('results');
  r.classList.remove('hidden');
  document.getElementById('probHome').textContent = data.probs.home + '%';
  document.getElementById('probDraw').textContent = data.probs.draw + '%';
  document.getElementById('probAway').textContent = data.probs.away + '%';
  document.getElementById('probHomeLbl').textContent = data.home.label + ' win';
  document.getElementById('probAwayLbl').textContent = data.away.label + ' win';
  // Bar segments — set flex-grow proportionally so the CSS transition can play.
  document.getElementById('segH').style.flex = data.probs.home;
  document.getElementById('segD').style.flex = data.probs.draw;
  document.getElementById('segA').style.flex = data.probs.away;

  const list = document.getElementById('scoreList');
  list.innerHTML = '';
  for (const s of data.topScores) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="s">${s.score}</span><span class="p">${s.pct}%</span>`;
    list.appendChild(li);
  }
  document.getElementById('narrative').innerHTML = buildNarrative(data);
}

// Plain-English "why" — picks the biggest gap (rating, attack, defense) between
// the two squads and frames the verdict around it.
function buildNarrative(d) {
  const h = d.home, a = d.away;
  const dRating = h.strength.rating - a.strength.rating;
  const dAttack = h.strength.attack - a.strength.attack;
  const dDefense = h.strength.defense - a.strength.defense;
  const fav = d.probs.home > d.probs.away ? h.label : (d.probs.away > d.probs.home ? a.label : 'a draw');
  const margin = Math.max(d.probs.home, d.probs.away, d.probs.draw);
  const confidence = margin > 60 ? 'a heavy favorite' : margin > 45 ? 'a clear favorite' : margin > 35 ? 'narrowly favored' : 'too close to call';

  const gaps = [
    { which: 'attacking output', val: dAttack, unit: 'xG+xA' },
    { which: 'squad rating',      val: dRating, unit: 'FotMob' },
    { which: 'defensive index',   val: dDefense, unit: '' },
  ].sort((x, y) => Math.abs(y.val) - Math.abs(x.val));
  const top = gaps[0];
  const dir = top.val > 0 ? h.label : a.label;
  const expDiff = Math.abs(d.expected.home - d.expected.away).toFixed(1);

  return `Model makes <strong>${fav}</strong> ${confidence} (${margin.toFixed(1)}%).
    Decisive factor: <strong>${dir}</strong> wins the ${top.which} battle by
    ${Math.abs(top.val).toFixed(2)} ${top.unit}.
    Expected goals: <strong>${d.expected.home} – ${d.expected.away}</strong>
    (${expDiff} goal swing). League-average home boost ×1.12 applied.
    Lineup picks took each side's highest-minute XI; bench and tactical changes
    are not modeled.`;
}

loadClubs();
