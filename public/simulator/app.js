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
const initials = (name) => name.split(/\s+/).map(s => s[0]).filter(Boolean).slice(0, 3).join('').toUpperCase();

function buildPitch(home, away) {
  const svg = document.getElementById('pitch');
  // Pitch background, lines, center circle, penalty boxes.
  let s = '';
  s += `<defs>
    <linearGradient id="grass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0f4d2a"/><stop offset="100%" stop-color="#0a3a1f"/>
    </linearGradient>
    <pattern id="stripes" width="62" height="620" patternUnits="userSpaceOnUse">
      <rect width="31" height="620" fill="rgba(255,255,255,.02)"/>
    </pattern>
  </defs>`;
  s += `<rect width="1000" height="620" fill="url(#grass)"/>`;
  s += `<rect width="1000" height="620" fill="url(#stripes)"/>`;
  // Outer + halfway + center circle.
  s += `<g fill="none" stroke="rgba(255,255,255,.4)" stroke-width="2">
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
  </g>`;

  // Home XI laid out on the left half (x 0–0.5), away XI mirrored to the right.
  const drawXI = (xi, side) => {
    for (const p of xi) {
      if (!p.slot) continue;
      const x = side === 'home' ? p.slot.x * 500 : 1000 - p.slot.x * 500;
      const y = 20 + p.slot.y * 580;
      const fill = side === 'home' ? '#c8102e' : '#f5c451';
      const stroke = side === 'home' ? '#fff' : '#222';
      const txt = side === 'home' ? '#fff' : '#222';
      s += `<g class="player-dot" transform="translate(${x},${y})">
        <circle r="18" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
        <text class="player-shirt" text-anchor="middle" dy="5" fill="${txt}">${p.shirt_number ?? '–'}</text>
        <text class="player-name" text-anchor="middle" y="34">${(p.name.split(' ').pop() || '').slice(0,12)}</text>
      </g>`;
    }
  };
  drawXI(home.xi, 'home');
  drawXI(away.xi, 'away');
  svg.innerHTML = s;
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
