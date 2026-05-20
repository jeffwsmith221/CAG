// Player Console SPA — hash-routed.
//   #/                    → squad overview (Cagliari)
//   #/club/:id            → squad overview for any Serie A club
//   #/player/:id          → player detail (tabs)
//   #/watchlist           → watchlist
//   #/scouting            → Phase 2 preview
const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
const fmtEUR = v => v == null ? '—' : v >= 1e6 ? `€${(v/1e6).toFixed(1)}M` : v >= 1e3 ? `€${Math.round(v/1e3)}K` : `€${v}`;
const fmtNum = v => v == null ? '—' : (typeof v === 'number' ? (Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : (+v.toFixed(2))) : v);
const fmtDate = d => d ? new Date(d).toLocaleDateString('en-GB',{day:'2-digit',month:'short'}) : '—';
const escapeHtml = s => String(s||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// ── State ──
const state = { route: '', clubs: [], view: 'cards', filters: { position: '', age: '', contract: '', status: '', nationality: '', search: '' }, sort: 'name' };
let csrfToken = null;

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (csrfToken && opts.method && opts.method !== 'GET') headers['X-CSRF-Token'] = csrfToken;
  const r = await fetch(path, { credentials: 'include', ...opts, headers });
  if (!r.ok) {
    if (r.status === 401) {/* not logged in — write endpoints will fail silently */}
    throw new Error(`${r.status} ${r.statusText}`);
  }
  return r.json();
}
async function getCsrf() {
  try {
    const r = await fetch('/api/admin/auth/me', { credentials: 'include' });
    if (r.ok) { const j = await r.json(); csrfToken = j.csrf || j.csrf_token || null; }
    else if (r.status === 401) { location.href = '/admin'; }
  } catch {}
}

// ── Router ──
window.addEventListener('hashchange', route);
window.addEventListener('DOMContentLoaded', async () => {
  await getCsrf();
  try { const meta = await api('/api/admin/players/last-ingest'); if (meta.last_ingest) $('#last-sync').textContent = 'Data updated ' + new Date(meta.last_ingest).toLocaleString(); else $('#last-sync').textContent = 'Not synced yet — login as admin to refresh'; } catch { $('#last-sync').textContent = ''; }
  try { const c = await api('/api/players/clubs'); state.clubs = c.data; } catch { state.clubs = []; }
  route();
});

function route() {
  const h = (location.hash || '#/').replace(/^#/, '');
  state.route = h;
  if (h === '/' || h === '') return renderSquad('cagliari');
  const mClub = h.match(/^\/club\/([^/]+)/);
  if (mClub) return renderSquad(mClub[1]);
  const mPlayer = h.match(/^\/player\/(.+)/);
  if (mPlayer) return renderPlayer(decodeURIComponent(mPlayer[1]));
  if (h === '/watchlist') return renderWatchlist();
  if (h === '/scouting') return renderScouting();
  renderSquad('cagliari');
}

// ── SQUAD OVERVIEW ──
async function renderSquad(clubId) {
  app.innerHTML = `<div class="loader">Loading squad…</div>`;
  let data;
  try { data = await api(`/api/players?club=${encodeURIComponent(clubId)}`); }
  catch (e) { app.innerHTML = `<div class="empty">Couldn't load squad: ${escapeHtml(e.message)}<br><br>Have you run the ingest yet? Sign in to <a href="/admin" style="color:var(--pu)">/admin</a> and POST /api/admin/players/refresh.</div>`; return; }
  const players = data.data || [];
  const club = state.clubs.find(c => c.id === clubId) || { id: clubId, name: clubId };
  const isCagliari = clubId === 'cagliari';

  const clubOptions = state.clubs.map(c => `<option value="${c.id}" ${c.id===clubId?'selected':''}>${escapeHtml(c.name)} (${c.players||0})</option>`).join('');

  app.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
      <div>
        <h2 style="margin:0;font-size:20px">${escapeHtml(club.name)} squad</h2>
        <div style="font-size:11px;color:var(--t3);margin-top:3px">${players.length} players · ${players.filter(p=>p.status==='fit').length} fit · ${players.filter(p=>p.status==='injured').length} injured</div>
      </div>
      <select id="club-switch" style="background:var(--panel);border:1px solid var(--line);color:var(--t1);padding:7px 10px;border-radius:6px;font-size:12px">${clubOptions}</select>
    </div>
    ${!isCagliari ? '<div class="preview-banner">🔭 Scouting view — Phase 2 preview. Cagliari squad lives at <a href="#/" style="color:var(--pu)">/</a>.</div>' : ''}
    <div class="filters">
      <input id="f-search" type="text" placeholder="Search name…" value="${escapeHtml(state.filters.search)}" />
      <select id="f-position"><option value="">All positions</option>${['GK','CB','FB','DM','CM','AM','W','ST'].map(p=>`<option value="${p}" ${state.filters.position===p?'selected':''}>${p}</option>`).join('')}</select>
      <select id="f-age"><option value="">All ages</option><option value="u21">U-21</option><option value="22-26">22–26</option><option value="27-30">27–30</option><option value="31+">31+</option></select>
      <select id="f-contract"><option value="">Contract: any</option><option value="le12">≤ 12 mo</option><option value="le24">≤ 24 mo</option><option value="gt24">&gt; 24 mo</option></select>
      <select id="f-status"><option value="">Status: all</option><option value="fit">Fit</option><option value="injured">Injured</option><option value="doubtful">Doubtful</option><option value="suspended">Suspended</option></select>
      <select id="f-nationality"><option value="">Nationality: all</option>${
        Array.from(new Set(players.map(p => p.nationality_code).filter(Boolean))).sort().map(n =>
          `<option value="${escapeHtml(n)}" ${state.filters.nationality===n?'selected':''}>${escapeHtml(n)}</option>`).join('')
      }</select>
      <select id="f-sort">
        <option value="name">Sort: name</option>
        <option value="age">Sort: age</option>
        <option value="mv">Sort: market value</option>
        <option value="form">Sort: form</option>
        <option value="minutes">Sort: minutes</option>
        <option value="matches">Sort: matches</option>
        <option value="goals">Sort: goals</option>
        <option value="assists">Sort: assists</option>
        <option value="np_xg">Sort: npxG p90</option>
        <option value="xa">Sort: xA p90</option>
        <option value="xt_p90">Sort: xT p90</option>
        <option value="pass_pct">Sort: pass %</option>
        <option value="prog_passes">Sort: prog. passes</option>
        <option value="prog_carries">Sort: prog. carries</option>
        <option value="padj_tackles">Sort: PAdj tackles</option>
        <option value="padj_interceptions">Sort: PAdj interceptions</option>
        <option value="aerial_win_pct">Sort: aerial win %</option>
      </select>
      <div class="toggle">
        <button data-view="cards" class="${state.view==='cards'?'active':''}">Cards</button>
        <button data-view="table" class="${state.view==='table'?'active':''}">Table</button>
      </div>
    </div>
    <div id="squad-out"></div>
  `;

  $('#club-switch').onchange = e => location.hash = `#/club/${e.target.value}`;
  ['search','position','age','contract','status','nationality'].forEach(k => {
    const el = $('#f-'+k); el.oninput = () => { state.filters[k] = el.value; redraw(); };
    el.onchange = () => { state.filters[k] = el.value; redraw(); };
  });
  $('#f-sort').onchange = e => { state.sort = e.target.value; redraw(); };
  $('.toggle').onclick = e => { if (e.target.dataset.view) { state.view = e.target.dataset.view; redraw(); }};
  $('#f-sort').value = state.sort;

  function redraw() {
    document.querySelectorAll('.toggle button').forEach(b => b.classList.toggle('active', b.dataset.view === state.view));
    const f = state.filters;
    let rows = players.filter(p => {
      if (f.search && !(p.name||'').toLowerCase().includes(f.search.toLowerCase())) return false;
      if (f.position && p.position !== f.position) return false;
      if (f.status && p.status !== f.status) return false;
      if (f.nationality && p.nationality_code !== f.nationality) return false;
      if (f.age === 'u21' && p.age >= 22) return false;
      if (f.age === '22-26' && (p.age < 22 || p.age > 26)) return false;
      if (f.age === '27-30' && (p.age < 27 || p.age > 30)) return false;
      if (f.age === '31+' && p.age < 31) return false;
      if (f.contract) {
        // Rows without a known contract_end are excluded from any contract
        // filter so the result set is unambiguous (the operator opted in
        // to a time-window — undated rows can't satisfy it).
        if (!p.contract_end) return false;
        const months = (new Date(p.contract_end) - Date.now()) / (1000 * 86400 * 30);
        if (f.contract === 'le12' && months > 12) return false;
        if (f.contract === 'le24' && months > 24) return false;
        if (f.contract === 'gt24' && months <= 24) return false;
      }
      return true;
    });
    // Sort: every numeric metric column on the squad page can be ordered.
    // Add new keys here to extend.
    const numericMetrics = ['form','mv','minutes','matches','goals','assists',
      'np_xg','xa','xt_p90','pass_pct','prog_passes','prog_carries',
      'padj_tackles','padj_interceptions','aerial_win_pct'];
    const metricMap = { form: 'form_index', mv: 'market_value_eur' };
    let cmp;
    if (state.sort === 'name') cmp = (a,b) => a.name.localeCompare(b.name);
    else if (state.sort === 'age') cmp = (a,b) => (a.age||99) - (b.age||99);
    else if (numericMetrics.includes(state.sort)) {
      const k = metricMap[state.sort] || state.sort;
      cmp = (a,b) => (b[k]||0) - (a[k]||0);
    } else cmp = () => 0;
    rows.sort(cmp);
    $('#squad-out').innerHTML = state.view === 'cards' ? renderCards(rows) : renderTable(rows);
  }
  redraw();
}

function renderCards(players) {
  if (!players.length) return `<div class="empty">No players match the filters.</div>`;
  return `<div class="grid">${players.map(p => {
    const spark = (p.spark || []).map(v => `<div class="b" style="height:${Math.max(2, (v||0))}%"></div>`).join('');
    const initials = p.name.split(' ').map(s=>s[0]).slice(0,2).join('').toUpperCase();
    const avatar = p.photo_url ? `<img class="pavatar" src="${escapeHtml(p.photo_url)}" alt="">` : `<div class="pavatar">${escapeHtml(initials)}</div>`;
    return `<div class="pcard" onclick="location.hash='#/player/${encodeURIComponent(p.id)}'">
      <div class="badge ${p.status||'fit'}">${p.status||'fit'}</div>
      <div class="row1">${avatar}
        <div>
          <div class="pname">${escapeHtml(p.name)}</div>
          <div class="pmeta">${p.position||'—'} · #${p.shirt_number||'?'} · ${p.age||'?'}y · ${escapeHtml(p.nationality_code||'')}</div>
        </div>
      </div>
      <div class="pstats">
        <div class="s"><div class="v">${fmtNum(p.form_index||0)}</div><div class="l">Form</div></div>
        <div class="s"><div class="v">${fmtNum(p.minutes||0)}</div><div class="l">Mins</div></div>
        <div class="s"><div class="v">${fmtEUR(p.market_value_eur)}</div><div class="l">Value</div></div>
      </div>
      <div style="margin-top:8px;font-size:10px;color:var(--t3)">Contract → <span style="color:var(--t2)">${fmtDate(p.contract_end)}</span></div>
      <div class="form" style="height:14px">${spark}</div>
    </div>`;
  }).join('')}</div>`;
}

function renderTable(players) {
  const head = ['Name','Pos','Age','Mins','npxG p90','xA p90','PAdj tkl','xT p90','Pass%','Form','Value','Contract','Status'];
  return `<div class="table-wrap"><table class="tbl"><thead><tr>${head.map((h,i)=>`<th class="${i>2?'num':''}">${h}</th>`).join('')}</tr></thead><tbody>
    ${players.map(p => `<tr onclick="location.hash='#/player/${encodeURIComponent(p.id)}'">
      <td>${escapeHtml(p.name)}</td>
      <td>${p.position||'—'}</td>
      <td class="num">${p.age||'—'}</td>
      <td class="num">${fmtNum(p.minutes||0)}</td>
      <td class="num">${fmtNum(p.np_xg||0)}</td>
      <td class="num">${fmtNum(p.xa||0)}</td>
      <td class="num">${fmtNum(p.padj_tackles||0)}</td>
      <td class="num">${fmtNum(p.xt_p90||0)}</td>
      <td class="num">${fmtNum(p.pass_pct||0)}%</td>
      <td class="num">${fmtNum(p.form_index||0)}</td>
      <td class="num">${fmtEUR(p.market_value_eur)}</td>
      <td>${fmtDate(p.contract_end)}</td>
      <td><span class="flag ${p.status||'fit'}">${p.status||'fit'}</span></td>
    </tr>`).join('')}
  </tbody></table></div>`;
}

// ── PLAYER DETAIL ──
// heatmap.compare modes:
//   null          → single player, single window
//   { mode:'window', from, to }    → same player, two date windows
//   { mode:'player', player_id, player_name } → two players, same window
const detailState = { tab: 'overview', heatmap: { layer: 'touches', from: null, to: null, compare: null } };

async function renderPlayer(id) {
  app.innerHTML = `<div class="loader">Loading player…</div>`;
  let d;
  try { d = await api(`/api/players/detail/${encodeURIComponent(id)}`); }
  catch (e) { app.innerHTML = `<div class="empty">Couldn't load player: ${escapeHtml(e.message)}</div>`; return; }
  const p = d.player; const s = d.season || {};
  const initials = p.name.split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase();
  const avatar = p.photo_url ? `<img class="lavatar" src="${escapeHtml(p.photo_url)}" alt="">` : `<div class="lavatar">${escapeHtml(initials)}</div>`;
  const ageC = d.age_curve;
  const role = d.role || {};
  app.innerHTML = `
    <div class="back" onclick="history.length>1?history.back():location.hash='#/'">← Back to squad</div>
    <div class="hero">
      ${avatar}
      <div class="htext">
        <h2>${escapeHtml(p.name)} <span style="font-size:13px;color:var(--t3);font-weight:500">#${p.shirt_number||'?'}</span></h2>
        <div class="hmeta">${escapeHtml(p.club_name)} · ${p.position} ${p.position_detail?'· '+escapeHtml(p.position_detail):''} · ${p.age||'?'}y · ${escapeHtml(p.nationality_name||p.nationality_code||'')}</div>
        <div class="hmeta" style="margin-top:6px">Role: <strong style="color:var(--t1)">${escapeHtml(role.role_label||'—')}</strong> · Age curve: <span class="flag ${ageC.side}">${ageC.side} (peak ${ageC.peak_age})</span> · Form <strong style="color:var(--t1)">${fmtNum(d.form_index||0)}</strong></div>
      </div>
      <div class="kpis">
        <div class="k"><div class="v">${fmtEUR(p.market_value_eur)}</div><div class="l">Market value</div></div>
        <div class="k"><div class="v">${fmtDate(p.contract_end)}</div><div class="l">Contract ends</div></div>
      </div>
      <div class="heroBtns">
        <button id="watch-btn" class="${d.on_watchlist?'active':''}">${d.on_watchlist?'★ Watching':'☆ Watch'}</button>
      </div>
    </div>
    <div class="tabs">
      <div class="t ${detailState.tab==='overview'?'active':''}" data-tab="overview">Overview</div>
      <div class="t ${detailState.tab==='performance'?'active':''}" data-tab="performance">Performance</div>
      <div class="t ${detailState.tab==='heatmap'?'active':''}" data-tab="heatmap">Pitch Heatmap</div>
      <div class="t ${detailState.tab==='projections'?'active':''}" data-tab="projections">Projections</div>
      <div class="t ${detailState.tab==='notes'?'active':''}" data-tab="notes">Decision Notes</div>
    </div>
    <div id="tab-body"></div>
  `;
  $('.tabs').onclick = e => { const t = e.target.closest('.t'); if (t) { detailState.tab = t.dataset.tab; renderPlayer(id); }};
  $('#watch-btn').onclick = async () => {
    try {
      if (d.on_watchlist) await api('/api/admin/players/watchlist/'+encodeURIComponent(p.id), { method:'DELETE' });
      else await api('/api/admin/players/watchlist', { method:'POST', body: JSON.stringify({ player_id: p.id }) });
      renderPlayer(id);
    } catch (e) { alert('Login as admin to use watchlist.'); }
  };
  const body = $('#tab-body');
  if (detailState.tab === 'overview') body.innerHTML = renderOverview(d);
  else if (detailState.tab === 'performance') { body.innerHTML = renderPerformance(d); drawRadar(d); drawTrend(d); }
  else if (detailState.tab === 'heatmap') renderHeatmapTab(body, d);
  else if (detailState.tab === 'projections') body.innerHTML = renderProjections(d);
  else if (detailState.tab === 'notes') renderNotesTab(body, d);
}

function renderOverview(d) {
  const p = d.player, s = d.season || {};
  const fit = d.fit_score || { score: 50, factors: [] };
  const role = d.role || {};
  return `<div class="cards">
    <div class="card">
      <h4>Headline KPIs</h4>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div><div class="kpi">${fmtNum(s.goals||0)}</div><div style="font-size:10px;color:var(--t3)">Goals (npg ${fmtNum(s.npg||0)})</div></div>
        <div><div class="kpi">${fmtNum(s.assists||0)}</div><div style="font-size:10px;color:var(--t3)">Assists (xA p90 ${fmtNum(s.xa||0)})</div></div>
        <div><div class="kpi sm">${fmtNum(s.np_xg||0)}</div><div style="font-size:10px;color:var(--t3)">npxG per 90</div></div>
        <div><div class="kpi sm">${fmtNum(s.minutes||0)}</div><div style="font-size:10px;color:var(--t3)">Minutes</div></div>
        <div><div class="kpi sm">${fmtNum(s.padj_tackles||0)}</div><div style="font-size:10px;color:var(--t3)">PAdj tackles p90</div></div>
        <div><div class="kpi sm">${fmtNum(s.pressures||0)}</div><div style="font-size:10px;color:var(--t3)">Pressures p90</div></div>
      </div>
    </div>
    <div class="card">
      <h4>Role classification</h4>
      <div style="font-size:18px;font-weight:700">${escapeHtml(role.role_label||'—')}</div>
      <div style="font-size:11px;color:var(--t3);margin-top:4px">Confidence ${Math.round((role.confidence||0)*100)}%</div>
      <div class="why"><span class="l">Why:</span> ${escapeHtml(role.reasoning||'No reasoning.')}</div>
    </div>
    <div class="card">
      <h4>Age curve placement</h4>
      ${ageCurveSVG(d.age_curve, p.position)}
      <div style="font-size:11px;color:var(--t3);margin-top:6px">Player is <strong style="color:var(--t1)">${d.age_curve.side}</strong> the position peak (${d.age_curve.peak_age}). ${d.age_curve.distance_yrs>0?'+':''}${d.age_curve.distance_yrs} years from peak.</div>
    </div>
    <div class="card">
      <h4>Fit with Cagliari system</h4>
      <div class="kpi">${fit.score}<span style="font-size:13px;color:var(--t3);font-weight:500"> / 100</span></div>
      <div class="why">${(fit.factors||[]).map(f => `<div><span class="l">${escapeHtml(f.k)}:</span> ${f.delta>=0?'+':''}${f.delta} — ${escapeHtml(f.note)}</div>`).join('') || 'Team style data not available yet.'}</div>
    </div>
    <div class="card">
      <h4>Contract & wage context</h4>
      <div><strong>Contract ends:</strong> ${fmtDate(p.contract_end)}</div>
      <div><strong>Market value:</strong> ${fmtEUR(p.market_value_eur)}</div>
      <div><strong>Nationality:</strong> ${escapeHtml(p.nationality_name||p.nationality_code||'—')}</div>
      <div><strong>Foot:</strong> ${escapeHtml(p.foot||'—')}</div>
      <div><strong>Height:</strong> ${p.height_cm?p.height_cm+' cm':'—'}</div>
    </div>
    <div class="card">
      <h4>Status</h4>
      <div><span class="flag ${p.status||'fit'}">${p.status||'fit'}</span> ${p.injury_note?escapeHtml(p.injury_note):''}</div>
      <div style="margin-top:8px;font-size:11px;color:var(--t3)">Recent injuries: ${d.injuries.length}</div>
      ${d.injuries.slice(0,3).map(i => `<div style="font-size:11px;margin-top:4px"><span class="l">${escapeHtml(i.injury||'')}:</span> ${fmtDate(i.started_on)} → ${fmtDate(i.ended_on)} (${i.days_out||0}d, ${i.matches_missed||0} matches)</div>`).join('')}
    </div>
  </div>`;
}

function ageCurveSVG(curve, position) {
  const peak = curve.peak_age, age = curve.age;
  const w = 240, h = 80, pad = 10;
  const ages = [];
  for (let a = 17; a <= 38; a++) ages.push(a);
  const yFor = a => Math.exp(-((a-peak)*(a-peak)) / (2*3.5*3.5));
  const pts = ages.map(a => {
    const x = pad + (a - 17) / 21 * (w - 2*pad);
    const y = h - pad - yFor(a) * (h - 2*pad);
    return `${x},${y}`;
  }).join(' ');
  const myX = pad + (age - 17) / 21 * (w - 2*pad);
  const myY = h - pad - yFor(age) * (h - 2*pad);
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <polyline points="${pts}" fill="none" stroke="var(--blue)" stroke-width="1.5" opacity="0.6"/>
    <circle cx="${myX}" cy="${myY}" r="5" fill="var(--red)"/>
    <text x="${myX+8}" y="${myY+4}" style="fill:var(--t1);font-size:10px">${age}</text>
    <text x="${pad}" y="${h-2}" style="fill:var(--t3);font-size:9px">17</text>
    <text x="${w-pad-12}" y="${h-2}" style="fill:var(--t3);font-size:9px">38</text>
  </svg>`;
}

// ── PERFORMANCE TAB ──
// Trend chart metrics — keys come from player_match_stats columns.
// `agg` controls how multi-match rolling values are summed/averaged.
const TREND_METRICS = [
  { key:'rating',         label:'Match rating',       agg:'avg' },
  { key:'perf_index',     label:'Performance index',  agg:'avg' },
  { key:'minutes',        label:'Minutes',            agg:'sum' },
  { key:'goals',          label:'Goals',              agg:'sum' },
  { key:'assists',        label:'Assists',            agg:'sum' },
  { key:'np_xg',          label:'npxG',               agg:'sum' },
  { key:'xa',             label:'xA',                 agg:'sum' },
  { key:'shots',          label:'Shots',              agg:'sum' },
  { key:'key_passes',     label:'Key passes',         agg:'sum' },
  { key:'prog_passes',    label:'Prog. passes',       agg:'sum' },
  { key:'prog_carries',   label:'Prog. carries',      agg:'sum' },
  { key:'tackles',        label:'Tackles',            agg:'sum' },
  { key:'interceptions',  label:'Interceptions',      agg:'sum' },
  { key:'pressures',      label:'Pressures',          agg:'sum' },
  { key:'recoveries',     label:'Recoveries',         agg:'sum' },
  { key:'pass_pct',       label:'Pass %',             agg:'avg' },
];

function renderPerformance(d) {
  const s = d.season || {};
  const matches = d.matches || [];
  const last5 = matches.slice(-5);
  return `<div class="cards">
    <div class="card" style="grid-column:span 2">
      <h4>Percentile radar vs ${d.player.position} peers (Serie A, ≥3 starts)</h4>
      <svg id="radar" class="radar" viewBox="-180 -180 360 360"></svg>
    </div>
    <div class="card" style="grid-column:span 3">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
        <h4 style="margin:0">Match-by-match trend</h4>
        <div style="display:flex;gap:6px;align-items:center">
          <label style="font-size:11px;color:var(--t3)">Metric</label>
          <select id="trend-metric" style="background:var(--panel);border:1px solid var(--line);color:var(--t1);padding:5px 8px;border-radius:5px;font-size:12px">
            ${TREND_METRICS.map(t => `<option value="${t.key}">${t.label}</option>`).join('')}
          </select>
          <label style="font-size:11px;color:var(--t3);margin-left:6px">Window</label>
          <select id="trend-window" style="background:var(--panel);border:1px solid var(--line);color:var(--t1);padding:5px 8px;border-radius:5px;font-size:12px">
            <option value="1">Per match</option>
            <option value="3">3-match rolling</option>
            <option value="5" selected>5-match rolling</option>
            <option value="10">10-match rolling</option>
          </select>
        </div>
      </div>
      <svg id="trend-chart" viewBox="0 0 720 220" style="width:100%;height:220px;background:var(--panel-2,#F0F2F5);border-radius:6px;border:1px solid var(--line,#E2E5EA)"></svg>
      <div id="trend-summary" style="font-size:11px;color:var(--t3);margin-top:6px"></div>
    </div>
    <div class="card">
      <h4>Rolling 5-match form</h4>
      ${last5.map(m => `<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed var(--line);font-size:12px">
        <span>${fmtDate(m.match_date)} ${m.home_away||''} vs ${escapeHtml(m.opponent||'')}</span>
        <span><strong>${m.goals}G ${m.assists}A</strong> · ${fmtNum(m.rating)}</span>
      </div>`).join('')}
    </div>
    <div class="card" style="grid-column:span 2">
      <h4>Match log (last ${matches.length})</h4>
      <div class="table-wrap" style="border:0">
        <table class="tbl"><thead><tr><th>Date</th><th>Opp</th><th class="num">Min</th><th class="num">G</th><th class="num">A</th><th class="num">npxG</th><th class="num">xA</th><th class="num">Shots</th><th class="num">PrgP</th><th class="num">PrgC</th><th class="num">Tkl</th><th class="num">Int</th><th class="num">Rating</th></tr></thead><tbody>
        ${matches.slice().reverse().map(m => `<tr>
          <td>${fmtDate(m.match_date)}</td>
          <td>${m.home_away||''} ${escapeHtml(m.opponent||'')}</td>
          <td class="num">${m.minutes}</td>
          <td class="num">${m.goals}</td><td class="num">${m.assists}</td>
          <td class="num">${fmtNum(m.np_xg)}</td><td class="num">${fmtNum(m.xa)}</td>
          <td class="num">${m.shots}</td>
          <td class="num">${m.prog_passes}</td>
          <td class="num">${m.prog_carries}</td>
          <td class="num">${m.tackles}</td>
          <td class="num">${m.interceptions}</td>
          <td class="num">${fmtNum(m.rating)}</td>
        </tr>`).join('')}
        </tbody></table>
      </div>
    </div>
  </div>`;
}

function drawTrend(d) {
  const matches = (d.matches || []).slice();
  const sel = document.getElementById('trend-metric');
  const winSel = document.getElementById('trend-window');
  if (!sel || !winSel) return;
  const render = () => {
    const key = sel.value;
    const win = parseInt(winSel.value, 10) || 1;
    const meta = TREND_METRICS.find(t => t.key === key) || { agg: 'avg', label: key };
    const svg = document.getElementById('trend-chart');
    if (!svg) return;
    const W = 720, H = 220, PAD_L = 40, PAD_R = 12, PAD_T = 12, PAD_B = 28;
    if (matches.length === 0) { svg.innerHTML = `<text x="${W/2}" y="${H/2}" text-anchor="middle" fill="var(--t3)" font-size="12">No match data</text>`; return; }
    // Rolling-window values
    const vals = matches.map((_, i) => {
      const start = Math.max(0, i - win + 1);
      const slice = matches.slice(start, i + 1).map(m => Number(m[key] ?? 0));
      if (!slice.length) return 0;
      return meta.agg === 'avg' ? (slice.reduce((a,b)=>a+b,0)/slice.length) : slice.reduce((a,b)=>a+b,0);
    });
    const maxV = Math.max(...vals, 1e-6);
    const minV = Math.min(...vals, 0);
    const span = (maxV - minV) || 1;
    const xAt = i => PAD_L + (i / Math.max(1, matches.length - 1)) * (W - PAD_L - PAD_R);
    const yAt = v => H - PAD_B - ((v - minV) / span) * (H - PAD_T - PAD_B);
    // Axis ticks
    let ticks = '';
    for (let i = 0; i <= 4; i++) {
      const v = minV + (span * i / 4);
      const y = yAt(v);
      ticks += `<line x1="${PAD_L}" y1="${y}" x2="${W-PAD_R}" y2="${y}" stroke="var(--line)" stroke-width="0.5" stroke-dasharray="2,3"/>
                <text x="${PAD_L-6}" y="${y+4}" text-anchor="end" fill="var(--t3)" font-size="10">${(+v.toFixed(2))}</text>`;
    }
    // Path
    const path = vals.map((v,i) => `${i===0?'M':'L'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');
    // Area fill below the path for visual weight
    const area = `M${xAt(0)},${H-PAD_B} ` + vals.map((v,i)=>`L${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ') + ` L${xAt(vals.length-1)},${H-PAD_B} Z`;
    // X labels — first, mid, last
    const xLabel = (i, anchor) => `<text x="${xAt(i)}" y="${H-8}" text-anchor="${anchor}" fill="var(--t3)" font-size="10">${fmtDate(matches[i].match_date)}</text>`;
    const midI = Math.floor(matches.length/2);
    // Dots
    const dots = vals.map((v,i) => `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(v).toFixed(1)}" r="2.5" fill="var(--kred,#c8102e)"><title>${fmtDate(matches[i].match_date)} vs ${(matches[i].opponent||'').replace(/[<>"&]/g,'')}: ${(+v.toFixed(2))}</title></circle>`).join('');
    svg.innerHTML = `${ticks}
      <path d="${area}" fill="var(--kred,#c8102e)" opacity="0.12"/>
      <path d="${path}" fill="none" stroke="var(--kred,#c8102e)" stroke-width="2"/>
      ${dots}
      ${xLabel(0,'start')}
      ${matches.length>2?xLabel(midI,'middle'):''}
      ${xLabel(matches.length-1,'end')}`;
    const summary = document.getElementById('trend-summary');
    if (summary) summary.textContent = `${meta.label} · ${win===1?'per match':`${win}-match rolling ${meta.agg}`} · last value ${fmtNum(vals[vals.length-1]||0)} · max ${fmtNum(maxV)} · min ${fmtNum(minV)}`;
  };
  sel.onchange = render;
  winSel.onchange = render;
  render();
}

function drawRadar(d) {
  const el = document.getElementById('radar'); if (!el) return;
  const RADAR_METRICS = ['np_xg','xa','sca','prog_passes','prog_carries','padj_tackles','padj_interceptions','pressures'];
  const labels = { np_xg:'npxG p90', xa:'xA p90', sca:'SCA p90', prog_passes:'PrgP p90', prog_carries:'PrgC p90', padj_tackles:'PAdj tkl', padj_interceptions:'PAdj int', pressures:'Pressures' };
  const map = {}; (d.percentiles||[]).forEach(p => { map[p.metric_key] = p.pct; });
  const n = RADAR_METRICS.length;
  const r = 140;
  let svg = '';
  // grid rings
  for (const ring of [25,50,75,100]) {
    const ringR = r * ring / 100;
    let pts = '';
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      pts += `${Math.cos(a)*ringR},${Math.sin(a)*ringR} `;
    }
    svg += `<polygon points="${pts.trim()}" fill="none" stroke="var(--line)" stroke-width="${ring===100?1.5:0.8}"/>`;
  }
  // value polygon
  let valPts = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const v = map[RADAR_METRICS[i]] || 0;
    valPts += `${Math.cos(a)*v/100*r},${Math.sin(a)*v/100*r} `;
  }
  svg += `<polygon points="${valPts.trim()}" fill="rgba(200,16,46,0.25)" stroke="var(--kred)" stroke-width="2"/>`;
  // axes + labels
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a)*r, y = Math.sin(a)*r;
    svg += `<line x1="0" y1="0" x2="${x}" y2="${y}" stroke="var(--line)" stroke-width="0.5"/>`;
    const lx = Math.cos(a)*(r+22), ly = Math.sin(a)*(r+22);
    const v = Math.round(map[RADAR_METRICS[i]] || 0);
    svg += `<text x="${lx}" y="${ly}" text-anchor="middle" alignment-baseline="middle">${labels[RADAR_METRICS[i]]} <tspan fill="var(--kred)" font-weight="700">${v}</tspan></text>`;
  }
  el.innerHTML = svg;
}

// ── PITCH HEATMAP TAB ──
function renderHeatmapTab(body, d) {
  const matches = d.matches || [];
  if (!matches.length) { body.innerHTML = `<div class="empty">No match data for this player.</div>`; return; }
  const minD = matches[0].match_date, maxD = matches[matches.length-1].match_date;
  if (!detailState.heatmap.from) { detailState.heatmap.from = minD; detailState.heatmap.to = maxD; }
  body.innerHTML = `
    <div class="pitch-wrap">
      <div class="ptools">
        <strong style="font-size:11px;color:var(--t2)">Layer:</strong>
        ${['touches','defensive','prog_pass','shots','pressures'].map(l => `<button class="lay ${detailState.heatmap.layer===l?'active':''}" data-layer="${l}">${l.replace('_',' ')}</button>`).join('')}
        <div style="margin-left:auto;display:flex;gap:6px;align-items:center">
          ${detailState.heatmap.compare
            ? `<button id="compare-toggle" class="lay">✕ Exit compare (${detailState.heatmap.compare.mode==='player'?'vs '+escapeHtml(detailState.heatmap.compare.player_name||''):'two windows'})</button>`
            : `<button id="cmp-window" class="lay">⇆ Compare windows</button>
               <button id="cmp-player" class="lay">👥 Compare vs player…</button>`}
        </div>
      </div>
      <div id="pitch-canvas"></div>
      <div class="timeline">
        <div class="tl-controls">
          <span>From</span>
          <input type="date" id="tl-from" min="${minD}" max="${maxD}" value="${detailState.heatmap.from}">
          <span>To</span>
          <input type="date" id="tl-to" min="${minD}" max="${maxD}" value="${detailState.heatmap.to}">
          <button id="tl-all">All season</button>
          <button id="tl-play">▶ Animate</button>
        </div>
        <div class="tl-bars" id="tl-bars">
          ${matches.map((m,i) => `<div class="b" data-i="${i}" data-date="${m.match_date}" title="${fmtDate(m.match_date)} vs ${escapeHtml(m.opponent||'')}: perf ${fmtNum(m.perf_index)}" style="height:${Math.max(5,(m.perf_index||0)*0.55)}px;background:${(m.perf_index||0)>60?'var(--gn)':(m.perf_index||0)>40?'var(--or)':'var(--red)'}"></div>`).join('')}
        </div>
        <div class="tl-axis"><span>${fmtDate(minD)}</span><span>${fmtDate(maxD)}</span></div>
      </div>
      <div style="margin-top:10px;font-size:10px;color:var(--t3)">Data fidelity: ${escapeHtml('zone-aggregated 16×10 grid')}. Higher-fidelity coordinates can be swapped in via lib/players/data-sources.js — see PLAYERS.md.</div>
    </div>
  `;
  body.querySelectorAll('.lay[data-layer]').forEach(b => b.onclick = () => { detailState.heatmap.layer = b.dataset.layer; renderHeatmapTab(body, d); });
  $('#tl-from').onchange = e => { detailState.heatmap.from = e.target.value; updateHeatmap(d); refreshBars(); };
  $('#tl-to').onchange = e => { detailState.heatmap.to = e.target.value; updateHeatmap(d); refreshBars(); };
  $('#tl-all').onclick = () => { detailState.heatmap.from = minD; detailState.heatmap.to = maxD; $('#tl-from').value = minD; $('#tl-to').value = maxD; updateHeatmap(d); refreshBars(); };
  $('#tl-play').onclick = () => animateTimeline(d, matches);
  const cmpToggle = document.getElementById('compare-toggle');
  if (cmpToggle) cmpToggle.onclick = () => { detailState.heatmap.compare = null; renderHeatmapTab(body, d); };
  const cmpW = document.getElementById('cmp-window');
  if (cmpW) cmpW.onclick = () => { detailState.heatmap.compare = { mode:'window', from: minD, to: middleDate(minD,maxD) }; renderHeatmapTab(body, d); };
  const cmpP = document.getElementById('cmp-player');
  if (cmpP) cmpP.onclick = async () => {
    const q = prompt('Compare against which player? (start typing a name)');
    if (!q || q.trim().length < 2) return;
    let hits = [];
    try { const r = await api('/api/players/search?q=' + encodeURIComponent(q.trim())); hits = r.data || []; } catch {}
    if (!hits.length) { alert('No matches.'); return; }
    // Filter out the current player and let the user pick by index.
    hits = hits.filter(x => x.id !== d.player.id);
    if (!hits.length) { alert('Only matched the current player.'); return; }
    const listed = hits.slice(0, 10).map((h,i) => `${i+1}. ${h.name} — ${h.club_name} (${h.position||'?'})`).join('\n');
    const pick = prompt(`Pick #1–${Math.min(10,hits.length)}:\n${listed}`);
    const idx = parseInt(pick, 10) - 1;
    if (isNaN(idx) || idx < 0 || idx >= hits.length) return;
    const sel = hits[idx];
    detailState.heatmap.compare = { mode:'player', player_id: sel.id, player_name: sel.name };
    renderHeatmapTab(body, d);
  };
  refreshBars();
  updateHeatmap(d);

  function refreshBars() {
    const from = detailState.heatmap.from, to = detailState.heatmap.to;
    body.querySelectorAll('.tl-bars .b').forEach(b => {
      const dt = b.dataset.date;
      const inR = dt >= from && dt <= to;
      b.classList.toggle('in-range', inR);
      b.classList.toggle('out', !inR);
    });
  }
}

function middleDate(a,b){const t=(new Date(a).getTime()+new Date(b).getTime())/2;return new Date(t).toISOString().slice(0,10);}

let _heatmapDetail = null;        // stashed so compare-edit can re-render without inline JSON
async function updateHeatmap(d) {
  if (d) _heatmapDetail = d;
  d = d || _heatmapDetail;
  if (!d) return;
  const layer = detailState.heatmap.layer;
  const playerId = d.player.id;
  const { from, to } = detailState.heatmap;
  const h = await api(`/api/players/detail/${encodeURIComponent(playerId)}/heatmap?layer=${layer}&from=${from}&to=${to}`);
  const wrap = $('#pitch-canvas');
  const c = detailState.heatmap.compare;
  if (!c) { wrap.innerHTML = pitchSVG(h, `${h.matches} match${h.matches!==1?'es':''} · ${h.total_actions} actions`); return; }

  if (c.mode === 'player') {
    // Two-player compare: same window, second player_id.
    const h2 = await api(`/api/players/detail/${encodeURIComponent(c.player_id)}/heatmap?layer=${layer}&from=${from}&to=${to}`);
    wrap.innerHTML = `<div class="compare">
      <div><div style="font-size:11px;color:var(--t2);margin-bottom:4px">${escapeHtml(d.player.name)} · ${fmtDate(from)} → ${fmtDate(to)}</div>${pitchSVG(h, `${h.matches}M · ${h.total_actions} actions`)}</div>
      <div><div style="font-size:11px;color:var(--t2);margin-bottom:4px">${escapeHtml(c.player_name||'')} · ${fmtDate(from)} → ${fmtDate(to)}</div>${pitchSVG(h2, `${h2.matches}M · ${h2.total_actions} actions`)}</div>
    </div>`;
    return;
  }

  // Default: two date windows for the same player.
  const h2 = await api(`/api/players/detail/${encodeURIComponent(playerId)}/heatmap?layer=${layer}&from=${c.from}&to=${c.to}`);
  wrap.innerHTML = `<div class="compare">
    <div><div style="font-size:11px;color:var(--t2);margin-bottom:4px">Window A: ${fmtDate(from)} → ${fmtDate(to)}</div>${pitchSVG(h, `${h.matches}M · ${h.total_actions} actions`)}</div>
    <div><div style="font-size:11px;color:var(--t2);margin-bottom:4px">Window B: ${fmtDate(c.from)} → ${fmtDate(c.to)} <span id="cmp-edit" class="pill-link">edit</span></div>${pitchSVG(h2, `${h2.matches}M · ${h2.total_actions} actions`)}</div>
  </div>`;
  const editBtn = document.getElementById('cmp-edit');
  if (editBtn) editBtn.onclick = () => {
    const cur = detailState.heatmap.compare; if (!cur || cur.mode === 'player') return;
    const f = prompt('Window B start (YYYY-MM-DD)', cur.from);
    if (f) cur.from = f;
    const t = prompt('Window B end (YYYY-MM-DD)', cur.to);
    if (t) cur.to = t;
    updateHeatmap();
  };
}

function pitchSVG(h, caption) {
  // Pitch dimensions in SVG coords: 1000 x 640 — attacking left→right.
  const W = 1000, H = 640;
  const cellW = W / 16, cellH = H / 10;
  // Find max for color scaling
  let max = 0; for (let x = 0; x < 16; x++) for (let y = 0; y < 10; y++) max = Math.max(max, h.grid[x][y]||0);
  if (!max) max = 1;
  let cells = '';
  for (let x = 0; x < 16; x++) for (let y = 0; y < 10; y++) {
    const v = h.grid[x][y] || 0;
    if (!v) continue;
    const intensity = Math.min(1, v / max);
    const opacity = 0.15 + intensity * 0.75;
    // Heat color: yellow → red
    const r = 255;
    const g = Math.round(220 - intensity * 200);
    const b = Math.round(60 - intensity * 60);
    cells += `<rect x="${x*cellW}" y="${y*cellH}" width="${cellW}" height="${cellH}" fill="rgb(${r},${g},${b})" opacity="${opacity}"/>`;
  }
  // Pitch markings
  const lines = `
    <rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="var(--pitch-line)" stroke-width="3"/>
    <line x1="${W/2}" y1="0" x2="${W/2}" y2="${H}" stroke="var(--pitch-line)" stroke-width="2"/>
    <circle cx="${W/2}" cy="${H/2}" r="60" fill="none" stroke="var(--pitch-line)" stroke-width="2"/>
    <rect x="0" y="${H/2-110}" width="120" height="220" fill="none" stroke="var(--pitch-line)" stroke-width="2"/>
    <rect x="${W-120}" y="${H/2-110}" width="120" height="220" fill="none" stroke="var(--pitch-line)" stroke-width="2"/>
    <rect x="0" y="${H/2-50}" width="50" height="100" fill="none" stroke="var(--pitch-line)" stroke-width="2"/>
    <rect x="${W-50}" y="${H/2-50}" width="50" height="100" fill="none" stroke="var(--pitch-line)" stroke-width="2"/>
  `;
  return `<svg class="pitch" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${cells}${lines}<text x="${W-20}" y="${H-12}" text-anchor="end" fill="rgba(255,255,255,0.85)" font-size="14">${escapeHtml(caption||'')}</text></svg>`;
}

let _animTimer = null;
function animateTimeline(d, matches) {
  if (_animTimer) { clearInterval(_animTimer); _animTimer = null; $('#tl-play').textContent = '▶ Animate'; return; }
  $('#tl-play').textContent = '⏸ Pause';
  const minD = matches[0].match_date, maxD = matches[matches.length-1].match_date;
  detailState.heatmap.from = minD; detailState.heatmap.to = matches[0].match_date;
  let i = 0;
  _animTimer = setInterval(() => {
    i++;
    if (i >= matches.length) { detailState.heatmap.to = maxD; updateHeatmap(d); clearInterval(_animTimer); _animTimer=null; $('#tl-play').textContent='▶ Animate'; return; }
    detailState.heatmap.to = matches[i].match_date;
    $('#tl-to').value = detailState.heatmap.to;
    updateHeatmap(d);
    document.querySelectorAll('.tl-bars .b').forEach(b => { const inR = b.dataset.date >= detailState.heatmap.from && b.dataset.date <= detailState.heatmap.to; b.classList.toggle('in-range', inR); b.classList.toggle('out', !inR); });
  }, 800);
}

// ── PROJECTIONS TAB ──
function renderProjections(d) {
  const pr = d.projections || {};
  const next = pr.next_match || {}, season = pr.season_end || {}, reg = pr.regression || {}, risk = pr.injury_risk || {}, mv = pr.market_value || {};
  return `<div class="cards">
    <div class="card">
      <h4>Next-match expected contribution</h4>
      <div class="kpi">${fmtNum(next.xg||0)}<span style="font-size:13px;color:var(--t3);font-weight:500"> xG</span></div>
      <div class="kpi sm" style="margin-top:6px">${fmtNum(next.xa||0)} xA · ${fmtNum(next.defensive_actions||0)} def. actions</div>
      <div class="why"><span class="l">Inputs:</span> rolling xG p90 ${fmtNum(next.inputs?.rolling_xg_p90)}, rolling xA p90 ${fmtNum(next.inputs?.rolling_xa_p90)}, opp. strength ${next.inputs?.opponent_strength}, fixture adjustment ×${next.inputs?.fixture_adjustment}</div>
    </div>
    <div class="card">
      <h4>Season-end projection</h4>
      <div class="kpi">${season.final_goals||0}<span style="font-size:13px;color:var(--t3);font-weight:500"> G</span> · ${season.final_assists||0}<span style="font-size:13px;color:var(--t3);font-weight:500"> A</span></div>
      <div class="kpi sm" style="margin-top:6px">${fmtNum(season.final_minutes||0)} mins · ${fmtNum(season.final_xg_plus_xa||0)} xG+xA</div>
      <div class="why"><span class="l">Inputs:</span> ${season.inputs?.matches_played} played, ${season.inputs?.matches_remaining} remaining, avg ${season.inputs?.avg_minutes_per_match} min/match, availability ${Math.round((season.inputs?.availability_factor||0)*100)}%</div>
    </div>
    <div class="card">
      <h4>Regression to mean</h4>
      <span class="flag ${reg.flag}">${reg.flag||'—'}</span> <span style="font-size:11px;color:var(--t3)">z=${fmtNum(reg.z||0)}</span>
      <div style="font-size:13px;margin-top:6px">Goals ${reg.actual_goals||0} vs xG ${fmtNum(reg.expected_goals||0)} (${reg.diff>=0?'+':''}${fmtNum(reg.diff||0)})</div>
      <div class="why"><span class="l">Inputs:</span> last ${reg.inputs?.window_matches} matches, z-threshold ±${reg.inputs?.z_threshold}</div>
    </div>
    <div class="card">
      <h4>Injury / fatigue risk</h4>
      <span class="flag ${risk.band}">${risk.band||'—'} (${risk.score||0}/100)</span>
      <div class="why"><span class="l">Inputs:</span> age ${risk.inputs?.age} → +${risk.inputs?.age_risk}, last 14d ${risk.inputs?.minutes_last_14d} mins, last 28d ${risk.inputs?.minutes_last_28d} mins, load risk +${risk.inputs?.load_risk}, recent injuries ${risk.inputs?.injuries_recent}</div>
    </div>
    <div class="card">
      <h4>Market value trajectory</h4>
      <span class="flag ${mv.trend}">${mv.trend||'—'}</span>
      <div class="kpi sm" style="margin-top:6px">3-mo Δ ${mv.three_month_delta>=0?'+':''}${fmtEUR(mv.three_month_delta||0)} → proj. 6-mo ${fmtEUR(mv.projected_6mo||0)}</div>
      <div class="why"><span class="l">Inputs:</span> ${mv.inputs?.samples} samples · linear ${fmtEUR(mv.inputs?.linear_slope_per_month)}/mo · recent ${fmtEUR(mv.inputs?.recent_slope_per_month)}/mo · blended ${fmtEUR(mv.inputs?.blended)}/mo</div>
    </div>
    <div class="card">
      <h4>Fit-with-system score</h4>
      <div class="kpi">${d.fit_score?.score||50}<span style="font-size:13px;color:var(--t3);font-weight:500"> / 100</span></div>
      <div class="why">${(d.fit_score?.factors||[]).map(f=>`<div>${escapeHtml(f.note)} (${f.delta>=0?'+':''}${f.delta})</div>`).join('') || 'Team style metrics not available.'}</div>
    </div>
  </div>`;
}

// ── DECISION NOTES TAB ──
function renderNotesTab(body, d) {
  const tags = d.tags || [], notes = d.notes || [];
  body.innerHTML = `<div class="cards">
    <div class="card">
      <h4>Tag this player</h4>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
        ${['sell','keep','monitor','extend','loan_out'].map(t => `<button class="tag-pill ${t}" data-tag="${t}" style="cursor:pointer;border:1px solid var(--line)">${t.replace('_',' ')}</button>`).join('')}
      </div>
      <input class="txt" id="tag-note" placeholder="Optional tag note…">
      <div style="font-size:10px;color:var(--t3);margin-top:6px">Sign in as admin/editor to tag.</div>
    </div>
    <div class="card" style="grid-column:span 2">
      <h4>Tag history</h4>
      ${tags.length === 0 ? '<div style="font-size:11px;color:var(--t3)">No tags yet.</div>' : tags.map(t => `<div class="note">
        <div class="a">${fmtDate(t.created_at)} · ${escapeHtml(t.author_name||'')}</div>
        <span class="tag-pill ${t.tag}">${t.tag.replace('_',' ')}</span> ${escapeHtml(t.note||'')}
      </div>`).join('')}
    </div>
    <div class="card" style="grid-column:span 3">
      <h4>Notes</h4>
      <textarea id="new-note" rows="3" placeholder="Add a private decision note…"></textarea>
      <div style="margin-top:6px;display:flex;justify-content:flex-end"><button id="add-note" style="background:var(--red);color:#fff;border:0;padding:7px 14px;border-radius:6px">Save note</button></div>
      <div style="margin-top:14px">
      ${notes.length === 0 ? '<div style="font-size:11px;color:var(--t3)">No notes yet.</div>' : notes.map(n => `<div class="note">
        <div class="a">${fmtDate(n.created_at)} · ${escapeHtml(n.author_name||'')}</div>
        ${escapeHtml(n.body)}
      </div>`).join('')}
      </div>
    </div>
  </div>`;
  body.querySelectorAll('button.tag-pill').forEach(b => b.onclick = async () => {
    try {
      await api('/api/admin/players/tags', { method:'POST', body: JSON.stringify({ player_id: d.player.id, tag: b.dataset.tag, note: $('#tag-note').value || null }) });
      renderPlayer(d.player.id);
    } catch (e) { alert('Sign in as editor/admin to tag.'); }
  });
  $('#add-note').onclick = async () => {
    const v = $('#new-note').value.trim();
    if (!v) return;
    try { await api('/api/admin/players/notes', { method:'POST', body: JSON.stringify({ player_id: d.player.id, body: v }) }); renderPlayer(d.player.id); }
    catch (e) { alert('Sign in as editor/admin to save notes.'); }
  };
}

// ── WATCHLIST ──
async function renderWatchlist() {
  app.innerHTML = `<h2 style="margin:0 0 14px">Watchlist</h2><div class="loader">Loading…</div>`;
  try {
    const d = await api('/api/players/watchlist');
    if (!d.data.length) { app.innerHTML = `<h2 style="margin:0 0 14px">Watchlist</h2><div class="empty">No watched players yet. Open any player and tap ☆ Watch.</div>`; return; }
    app.innerHTML = `<h2 style="margin:0 0 14px">Watchlist (${d.data.length})</h2><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Player</th><th>Club</th><th>Pos</th><th class="num">Value</th><th class="num">Form</th><th class="num">npxG p90</th><th>Note</th></tr></thead><tbody>
      ${d.data.map(p => `<tr onclick="location.hash='#/player/${encodeURIComponent(p.player_id)}'">
        <td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.club_name)}</td><td>${p.position||''}</td>
        <td class="num">${fmtEUR(p.market_value_eur)}</td><td class="num">${fmtNum(p.form_index||0)}</td>
        <td class="num">${fmtNum(p.np_xg||0)}</td><td>${escapeHtml(p.note||'')}</td>
      </tr>`).join('')}
    </tbody></table></div>`;
  } catch (e) { app.innerHTML = `<div class="empty">Couldn't load: ${escapeHtml(e.message)}</div>`; }
}

// ── SCOUTING (PHASE 2 PREVIEW) ──
async function renderScouting() {
  app.innerHTML = `
    <h2 style="margin:0 0 6px">Scouting <span style="font-size:11px;color:var(--pu)">PREVIEW</span></h2>
    <div class="preview-banner">Phase 2 preview — the engine indexes every Serie A squad. Browse below; the full rival-squad UI ships in the next iteration.</div>
    <div class="filters">
      <select id="sc-role">
        <option value="">Any role</option>
        ${['ball_playing_cb','stopper_cb','overlapping_fb','inverted_fb','ball_winner','deep_lying_pm','mezzala','box_to_box','classic_10','shadow_striker','inside_forward','touchline_winger','poacher','target_9','pressing_forward'].map(r=>`<option value="${r}">${r.replace(/_/g,' ')}</option>`).join('')}
      </select>
      <select id="sc-mv">
        <option value="">Any value</option>
        <option value="2000000">≤ €2M</option>
        <option value="5000000">≤ €5M</option>
        <option value="10000000">≤ €10M</option>
        <option value="20000000">≤ €20M</option>
      </select>
      <select id="sc-mins">
        <option value="270">≥ 270 mins (3 starts)</option>
        <option value="900">≥ 900 mins</option>
        <option value="1500">≥ 1500 mins</option>
      </select>
    </div>
    <div id="sc-results" class="loader">Loading…</div>
  `;
  const run = async () => {
    const role = $('#sc-role').value, mv = $('#sc-mv').value, mins = $('#sc-mins').value;
    const q = new URLSearchParams();
    if (role) q.set('role', role); if (mv) q.set('max_value', mv); if (mins) q.set('min_minutes', mins);
    const d = await api('/api/players/scouting?'+q.toString());
    $('#sc-results').innerHTML = !d.data.length ? `<div class="empty">No matches.</div>` : `<div class="table-wrap"><table class="tbl">
      <thead><tr><th>Player</th><th>Club</th><th>Pos</th><th>Role</th><th class="num">Age</th><th class="num">Mins</th><th class="num">Form</th><th class="num">npxG p90</th><th class="num">Value</th><th>Contract</th></tr></thead><tbody>
      ${d.data.map(p => `<tr onclick="location.hash='#/player/${encodeURIComponent(p.id)}'">
        <td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.club_name)}</td><td>${p.position}</td>
        <td>${escapeHtml(p.role_label||'')}</td>
        <td class="num">${p.age||'—'}</td><td class="num">${fmtNum(p.minutes||0)}</td>
        <td class="num">${fmtNum(p.form_index||0)}</td><td class="num">${fmtNum(p.np_xg||0)}</td>
        <td class="num">${fmtEUR(p.market_value_eur)}</td><td>${fmtDate(p.contract_end)}</td>
      </tr>`).join('')}
    </tbody></table></div>`;
  };
  ['sc-role','sc-mv','sc-mins'].forEach(id => $('#'+id).onchange = run);
  run();
}
