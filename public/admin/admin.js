// public/admin/admin.js — single-file SPA for the admin console.
(function() {
'use strict';

const $ = sel => document.querySelector(sel);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === false || v === undefined || v === null) continue;
    else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) {
    if (k == null || k === false) continue;
    e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k);
  }
  return e;
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const state = {
  user: null,
  csrf: null,
  resources: [],
  view: null,        // { type, ... }
};

// ── API helper ──
async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (opts.body && !headers['Content-Type'] && typeof opts.body === 'object') {
    headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(opts.body);
  }
  if (state.csrf && !['GET','HEAD'].includes((opts.method || 'GET').toUpperCase())) {
    headers['X-CSRF-Token'] = state.csrf;
  }
  const r = await fetch('/api/admin' + path, { credentials: 'include', ...opts, headers });
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await r.json() : await r.text();
  if (!r.ok) {
    const msg = (data && data.message) || (data && data.error) || `HTTP ${r.status}`;
    const e = new Error(msg); e.status = r.status; e.data = data; throw e;
  }
  return data;
}

function toast(msg, isErr = false) {
  const t = el('div', { class: 'toast' + (isErr ? ' err' : '') }, msg);
  $('#toast').appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

function openModal(title, body, footer) {
  const m = $('#modal-body');
  m.innerHTML = '';
  m.appendChild(el('div', { class: 'modal-hdr' },
    el('h3', {}, title),
    el('button', { class: 'x', onClick: closeModal }, '✕')
  ));
  m.appendChild(el('div', { class: 'modal-body' }, body));
  if (footer) m.appendChild(el('div', { class: 'modal-foot' }, footer));
  $('#modal').classList.add('open');
}
function closeModal() { $('#modal').classList.remove('open'); }

// ── BOOT ──
async function boot() {
  try {
    const me = await api('/auth/me');
    state.user = me.user; state.csrf = me.csrf;
    await loadResources();
    renderApp();
    navigateFromHash();
  } catch (e) {
    renderLogin();
  }
}

async function loadResources() {
  const r = await api('/resources');
  state.resources = r.resources;
}

window.addEventListener('hashchange', navigateFromHash);

function navigateFromHash() {
  if (!state.user) return;
  const h = location.hash.replace(/^#/, '') || '/dashboard';
  const parts = h.split('/').filter(Boolean);
  if (parts[0] === 'resource' && parts[1]) {
    if (parts[2] === 'new')       state.view = { type: 'edit', resource: parts[1], id: null };
    else if (parts[2])            state.view = { type: 'edit', resource: parts[1], id: decodeURIComponent(parts[2]) };
    else                          state.view = { type: 'list', resource: parts[1] };
  } else if (parts[0] === 'audit')      state.view = { type: 'audit' };
  else if (parts[0] === 'users')        state.view = { type: 'users' };
  else if (parts[0] === 'password')     state.view = { type: 'password' };
  else if (parts[0] === 'workflows' && parts[1])
                                        state.view = { type: 'workflow', key: parts[1] };
  else if (parts[0] === 'workflows')    state.view = { type: 'workflows' };
  else if (parts[0] === 'player-stats') state.view = { type: 'player_stats' };
  else if (parts[0] === 'api-console')  state.view = { type: 'api_console' };
  else if (parts[0] === 'approvals')    state.view = { type: 'approvals' };
  else if (parts[0] === 'notifications') state.view = { type: 'notifications' };
  else                                  state.view = { type: 'home' };
  renderMain();
  renderSidebar();
}

function go(hash) { location.hash = hash; }

// ── LOGIN ──
function renderLogin() {
  const root = $('#app');
  root.innerHTML = '';
  const errBox = el('div');
  const emailIn = el('input', { type: 'email', placeholder: 'you@cagliari.local', autocomplete: 'username', required: true });
  const passIn  = el('input', { type: 'password', placeholder: '••••••••', autocomplete: 'current-password', required: true });
  const form = el('form', {
    onSubmit: async (ev) => {
      ev.preventDefault();
      errBox.innerHTML = '';
      try {
        const r = await api('/auth/login', { method: 'POST', body: { email: emailIn.value, password: passIn.value } });
        state.user = r.user; state.csrf = r.csrf;
        await loadResources();
        renderApp();
        navigateFromHash();
      } catch (e) {
        errBox.innerHTML = '';
        errBox.appendChild(el('div', { class: 'err' }, e.message || 'Login failed'));
      }
    }
  },
    el('h1', {}, 'Cagliari Admin'),
    el('div', { class: 'sub' }, 'Sign in to manage dashboard data'),
    errBox,
    el('div', { class: 'field' }, el('label', {}, 'Email'), emailIn),
    el('div', { class: 'field' }, el('label', {}, 'Password'), passIn),
    el('button', { class: 'btn primary', type: 'submit', style: 'width:100%; justify-content:center; margin-top:8px;' }, 'Sign in'),
    el('div', { style: 'text-align:center; margin-top:18px;' },
      el('a', { href: '/' }, '← Back to dashboard')
    ),
  );
  root.appendChild(el('div', { class: 'login-wrap' }, el('div', { class: 'login-card' }, form)));
  setTimeout(() => emailIn.focus(), 50);
}

// ── APP SHELL ──
function renderApp() {
  const root = $('#app');
  root.innerHTML = '';
  const shell = el('div', { class: 'app' },
    el('aside', { class: 'sidebar', id: 'sidebar' }),
    el('main', { class: 'main', id: 'main' })
  );
  root.appendChild(shell);
  renderSidebar();
}

function renderSidebar() {
  const sb = $('#sidebar'); if (!sb) return;
  sb.innerHTML = '';
  sb.appendChild(el('div', { class: 'sb-brand' },
    el('div', { class: 't1' }, 'Cagliari Admin'),
    el('div', { class: 't2' }, 'Staff Console')
  ));
  // groups
  const byGroup = {};
  state.resources.forEach(r => { (byGroup[r.group] = byGroup[r.group] || []).push(r); });
  for (const [grp, items] of Object.entries(byGroup)) {
    const g = el('div', { class: 'sb-group' }, el('div', { class: 'sb-group-title' }, grp));
    items.forEach(r => {
      g.appendChild(el('a', {
        class: 'sb-link' + (state.view && state.view.resource === r.key ? ' active' : ''),
        onClick: () => go('/resource/' + r.key),
      }, r.label));
    });
    sb.appendChild(g);
  }
  const ops = el('div', { class: 'sb-group' }, el('div', { class: 'sb-group-title' }, 'Automation'));
  ops.appendChild(el('a', { class: 'sb-link' + (state.view && (state.view.type === 'workflows' || state.view.type === 'workflow') ? ' active' : ''), onClick: () => go('/workflows') }, '🤖 Workflows'));
  ops.appendChild(el('a', { class: 'sb-link' + (state.view && state.view.type === 'player_stats' ? ' active' : ''), onClick: () => go('/player-stats') }, '⚽ Player stats'));
  ops.appendChild(el('a', { class: 'sb-link' + (state.view && state.view.type === 'api_console' ? ' active' : ''), onClick: () => go('/api-console') }, '🛰️ API console'));
  ops.appendChild(el('a', { class: 'sb-link' + (state.view && state.view.type === 'approvals' ? ' active' : ''), onClick: () => go('/approvals') }, '✓ Approval queue'));
  ops.appendChild(el('a', { class: 'sb-link' + (state.view && state.view.type === 'notifications' ? ' active' : ''), onClick: () => go('/notifications') }, '🔔 Notifications'));
  sb.appendChild(ops);

  const sys = el('div', { class: 'sb-group' }, el('div', { class: 'sb-group-title' }, 'System'));
  sys.appendChild(el('a', { class: 'sb-link' + (state.view && state.view.type === 'audit' ? ' active' : ''), onClick: () => go('/audit') }, 'Audit log'));
  if (state.user.role === 'admin') {
    sys.appendChild(el('a', { class: 'sb-link' + (state.view && state.view.type === 'users' ? ' active' : ''), onClick: () => go('/users') }, 'Users'));
  }
  sys.appendChild(el('a', { class: 'sb-link' + (state.view && state.view.type === 'password' ? ' active' : ''), onClick: () => go('/password') }, 'Change password'));
  sb.appendChild(sys);
}

function renderTopbar(crumbs, actions = []) {
  const u = state.user;
  return el('div', { class: 'topbar' },
    el('div', { class: 'crumbs', html: crumbs }),
    el('div', { class: 'right' },
      ...actions,
      el('span', { class: 'user-pill' },
        esc(u.email),
        el('span', { class: 'role-badge role-' + u.role }, u.role)
      ),
      el('button', { class: 'btn small ghost', onClick: logout }, 'Sign out'),
    )
  );
}

async function logout() {
  try { await api('/auth/logout', { method: 'POST' }); } catch {}
  state.user = null; state.csrf = null;
  location.hash = '';
  renderLogin();
}

function renderMain() {
  const main = $('#main'); if (!main) return;
  main.innerHTML = '';
  const v = state.view;
  if (!v || v.type === 'home') return renderHome(main);
  if (v.type === 'list')     return renderList(main, v.resource);
  if (v.type === 'edit')     return renderEdit(main, v.resource, v.id);
  if (v.type === 'audit')    return renderAudit(main);
  if (v.type === 'users')    return renderUsers(main);
  if (v.type === 'password') return renderPassword(main);
  if (v.type === 'workflows')    return renderWorkflows(main);
  if (v.type === 'workflow')     return renderWorkflowDetail(main, v.key);
  if (v.type === 'player_stats') return renderPlayerStats(main);
  if (v.type === 'api_console')  return renderApiConsole(main);
  if (v.type === 'approvals')    return renderApprovals(main);
  if (v.type === 'notifications') return renderNotifications(main);
}

function renderHome(main) {
  main.appendChild(renderTopbar('<b>Home</b>'));
  main.appendChild(el('div', { class: 'page-title' }, `Welcome back, ${esc(state.user.name || state.user.email)}`));
  main.appendChild(el('div', { class: 'page-sub' }, 'Pick a resource from the sidebar to view or edit dashboard data. Every change is logged to the audit trail.'));
  const role = state.user.role;
  const help = {
    admin: 'You have full access including user management and hard delete.',
    editor: 'You can create, edit, and archive records. User management is admin-only.',
    viewer: 'You have read-only access. Contact an admin to make changes.',
  }[role];
  main.appendChild(el('div', { class: 'form-grid', style: 'grid-template-columns:1fr;' },
    el('div', {},
      el('div', { style: 'font-size:12px; color:var(--t2); margin-bottom:8px;' }, `Role: `,
        el('span', { class: 'role-badge role-' + role }, role)
      ),
      el('div', { style: 'font-size:13px;' }, help)
    )
  ));
}

// ── LIST ──
async function renderList(main, key) {
  main.appendChild(renderTopbar(`<b>${esc(labelOf(key))}</b>`));
  const sub = el('div', { class: 'page-sub' }, 'Loading...');
  main.appendChild(el('div', { class: 'page-title' }, labelOf(key)));
  main.appendChild(sub);

  let schema, rows, q = '';
  let includeArchived = false;
  try {
    schema = await api('/resources/' + encodeURIComponent(key) + '/schema');
  } catch (e) { sub.textContent = 'Error: ' + e.message; return; }

  async function refresh() {
    sub.textContent = 'Loading...';
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (includeArchived) params.set('includeArchived', '1');
    try {
      const r = await api('/resources/' + encodeURIComponent(key) + (params.toString() ? '?' + params : ''));
      rows = r.rows;
      paint();
    } catch (e) { sub.textContent = 'Error: ' + e.message; }
  }

  function paint() {
    sub.textContent = `${rows.length} record${rows.length === 1 ? '' : 's'}`;
    // remove old toolbar/table
    main.querySelectorAll('.toolbar, .table-wrap').forEach(n => n.remove());

    const search = el('input', { type: 'search', placeholder: 'Search ' + schema.label + '…', value: q });
    search.addEventListener('input', () => { q = search.value; clearTimeout(search._t); search._t = setTimeout(refresh, 250); });

    const archChk = el('input', { type: 'checkbox' });
    archChk.checked = includeArchived;
    archChk.addEventListener('change', () => { includeArchived = archChk.checked; refresh(); });

    const tb = el('div', { class: 'toolbar' },
      search,
      el('label', { style: 'display:flex;align-items:center;gap:6px;font-size:11px;color:var(--t2);cursor:pointer;' }, archChk, ' Include archived'),
      el('div', { class: 'right' },
        schema.csv ? el('button', { class: 'btn small', onClick: () => exportCsv(key) }, '⬇ Export CSV') : null,
        schema.csv && schema.canWrite ? el('button', { class: 'btn small', onClick: () => importCsvDialog(key, refresh) }, '⬆ Import CSV') : null,
        schema.canWrite ? el('button', { class: 'btn primary small', onClick: () => go('/resource/' + key + '/new') }, '+ New') : null,
      )
    );
    main.appendChild(tb);

    // build table — show first ~6 user columns
    const displayed = schema.columns.filter(c => !['notes','descr','flag_note','result_template','contract_url'].includes(c.name)).slice(0, 6);
    const table = el('table', { class: 'data-table' });
    const thead = el('thead', {}, el('tr', {},
      ...displayed.map(c => el('th', {}, c.label)),
      el('th', { style: 'text-align:right;' }, 'Actions')
    ));
    table.appendChild(thead);
    const tbody = el('tbody', {});
    if (!rows.length) {
      tbody.appendChild(el('tr', {}, el('td', { colspan: displayed.length + 1, class: 'empty' }, 'No records yet.')));
    } else {
      rows.forEach(row => {
        const id = row[schema.pk];
        const isArchived = row.archived === 1 || row.status === 'archived';
        const tr = el('tr', {});
        displayed.forEach(c => {
          let v = row[c.name];
          if (c.type === 'bool') v = v ? '✓' : '';
          else if (v === null || v === undefined) v = '';
          else if (c.type === 'number') v = typeof v === 'number' ? v.toLocaleString() : v;
          tr.appendChild(el('td', {}, isArchived && c.name === schema.displayCol ? el('span', { class: 'pill pill-muted' }, 'archived ' + String(v)) : String(v)));
        });
        const acts = el('td', { class: 'actions' },
          el('button', { class: 'btn small', onClick: () => go('/resource/' + key + '/' + encodeURIComponent(id)) }, schema.canWrite ? 'Edit' : 'View'),
          schema.canWrite && !isArchived ? el('button', { class: 'btn small', onClick: () => archiveRow(key, id, refresh) }, 'Archive') : null,
          schema.canWrite &&  isArchived ? el('button', { class: 'btn small', onClick: () => restoreRow(key, id, refresh) }, 'Restore') : null,
          state.user.role === 'admin' ? el('button', { class: 'btn small danger', onClick: () => deleteRow(key, id, refresh) }, 'Delete') : null,
        );
        tr.appendChild(acts);
        tbody.appendChild(tr);
      });
    }
    table.appendChild(tbody);
    main.appendChild(el('div', { class: 'table-wrap' }, table));
  }

  refresh();
}

function labelOf(key) {
  const r = state.resources.find(x => x.key === key);
  return r ? r.label : key;
}

async function archiveRow(key, id, after) {
  if (!confirm('Archive this record? It can be restored later.')) return;
  try { await api(`/resources/${encodeURIComponent(key)}/${encodeURIComponent(id)}/archive`, { method: 'POST', body: {} }); toast('Archived.'); after(); }
  catch (e) { toast(e.message, true); }
}
async function restoreRow(key, id, after) {
  try { await api(`/resources/${encodeURIComponent(key)}/${encodeURIComponent(id)}/restore`, { method: 'POST', body: {} }); toast('Restored.'); after(); }
  catch (e) { toast(e.message, true); }
}
async function deleteRow(key, id, after) {
  if (!confirm('Permanently DELETE this record? This cannot be undone.')) return;
  try { await api(`/resources/${encodeURIComponent(key)}/${encodeURIComponent(id)}`, { method: 'DELETE' }); toast('Deleted.'); after(); }
  catch (e) { toast(e.message, true); }
}

function exportCsv(key) {
  window.open(`/api/admin/csv/${encodeURIComponent(key)}/export`, '_blank');
}

function importCsvDialog(key, after) {
  const ta = el('textarea', { placeholder: 'Paste CSV content here (first row = headers including the id column to update existing rows)…', style: 'width:100%; min-height:200px;' });
  openModal('Import CSV → ' + labelOf(key),
    el('div', {},
      el('div', { style:'font-size:11px; color:var(--t2); margin-bottom:8px;' }, 'Tip: export first, edit in spreadsheet, then paste back here.'),
      ta
    ),
    [
      el('button', { class: 'btn', onClick: closeModal }, 'Cancel'),
      el('button', { class: 'btn primary', onClick: async () => {
        try {
          const r = await api(`/csv/${encodeURIComponent(key)}/import`, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: ta.value,
          });
          closeModal();
          toast(`Imported: ${r.created} created, ${r.updated} updated, ${r.failed.length} failed`);
          if (r.failed.length) console.warn('Failed rows:', r.failed);
          after();
        } catch (e) { toast(e.message, true); }
      }}, 'Import')
    ]
  );
}

// ── EDIT FORM ──
async function renderEdit(main, key, id) {
  main.appendChild(renderTopbar(`<a onclick="location.hash='/resource/${esc(key)}'">${esc(labelOf(key))}</a> / <b>${id ? 'Edit' : 'New'}</b>`));
  const isNew = !id;
  main.appendChild(el('div', { class: 'page-title' }, (isNew ? 'New ' : 'Edit ') + labelOf(key)));
  const status = el('div', { class: 'page-sub' }, 'Loading...');
  main.appendChild(status);
  let schema, record = {};
  try {
    schema = await api('/resources/' + encodeURIComponent(key) + '/schema');
    if (!isNew) record = await api(`/resources/${encodeURIComponent(key)}/${encodeURIComponent(id)}`);
  } catch (e) { status.textContent = 'Error: ' + e.message; return; }
  status.textContent = isNew ? 'Fill the required fields and save.' : `ID: ${id}`;

  const grid = el('div', { class: 'form-grid' });
  const inputs = {};
  schema.columns.forEach(c => {
    // On create, hide the primary key field entirely — the server auto-generates it
    // (UUID for type='id' columns, slug from the display column for text-keyed tables).
    if (isNew && c.name === schema.pk) return;
    const wide = c.type === 'textarea' || ['platforms','descr','notes','flag_note','result_template','contract_url'].includes(c.name);
    const field = el('div', { class: 'field' + (wide ? ' wide' : '') });
    const lbl = el('label', { html: esc(c.label) + (c.required ? ' <span class="req">*</span>' : '') });
    field.appendChild(lbl);
    let input;
    const v = record[c.name];
    const disabled = !schema.canWrite || (c.readOnly && !isNew);
    if (c.type === 'textarea')  input = el('textarea', { ...(disabled?{disabled:''}:{}) }, v ?? '');
    else if (c.type === 'enum') {
      input = el('select', disabled?{disabled:''}:{},
        el('option', { value: '' }, '—'),
        ...c.options.map(o => el('option', { value: o, ...(String(v) === o ? { selected: '' } : {}) }, o))
      );
    } else if (c.type === 'bool') {
      input = el('select', disabled?{disabled:''}:{},
        el('option', { value: '0', ...((!v) ? { selected: '' } : {}) }, 'No'),
        el('option', { value: '1', ...((v) ? { selected: '' } : {}) }, 'Yes')
      );
    } else {
      let inputType = 'text';
      if (c.type === 'number' || c.type === 'int') inputType = 'number';
      else if (c.type === 'date') inputType = 'date';
      input = el('input', {
        type: inputType,
        value: v === null || v === undefined ? '' : v,
        ...(c.type === 'number' ? { step: 'any' } : {}),
        ...(disabled ? { disabled: '' } : {}),
        ...(c.readOnly && !isNew ? { readonly: '' } : {}),
      });
    }
    inputs[c.name] = { input, col: c };
    field.appendChild(input);
    grid.appendChild(field);
  });

  // optional note field
  const noteIn = el('input', { type: 'text', placeholder: 'Optional: reason for this change' });
  const noteField = el('div', { class: 'field wide' }, el('label', {}, 'Change note'), noteIn);
  grid.appendChild(noteField);
  main.appendChild(grid);

  const actions = el('div', { class: 'form-actions' },
    el('button', { class: 'btn', onClick: () => go('/resource/' + key) }, 'Cancel'),
    el('div', { class: 'right' },
      !isNew ? el('button', { class: 'btn', onClick: () => showAuditFor(key, id) }, 'View history') : null,
      schema.canWrite ? el('button', { class: 'btn primary', onClick: save }, isNew ? 'Create' : 'Save changes') : null,
    )
  );
  main.appendChild(actions);

  // ── Stats / external-sync panel (player entities only, edit mode) ──
  if (!isNew && key === 'dashboard_entities' && record && record.type === 'player') {
    main.appendChild(renderStatsPanel(id, record));
  }

  async function save() {
    const body = { _note: noteIn.value || undefined };
    for (const [name, { input, col }] of Object.entries(inputs)) {
      if (input.disabled) continue;
      let val = input.value;
      if (col.type === 'bool') val = val === '1';
      else if (col.type === 'int' || col.type === 'number') val = val === '' ? null : val;
      body[name] = val;
    }
    try {
      let result;
      if (isNew) result = await api('/resources/' + encodeURIComponent(key), { method: 'POST', body });
      else       result = await api(`/resources/${encodeURIComponent(key)}/${encodeURIComponent(id)}`, { method: 'PATCH', body });
      toast(isNew ? 'Created.' : 'Saved.');
      go('/resource/' + key + '/' + encodeURIComponent(result[schema.pk] || id));
      setTimeout(() => navigateFromHash(), 50);
    } catch (e) {
      const det = e.data && e.data.details ? '\n• ' + e.data.details.join('\n• ') : '';
      toast(e.message + det, true);
    }
  }
}

// ── /player-stats — aggregated current values + sparklines ──
async function renderPlayerStats(main) {
  main.appendChild(renderTopbar('<b>Player stats</b>', [
    el('button', { class: 'btn small primary', onClick: () => runStatsAll() }, 'Sync all players'),
  ]));
  main.appendChild(el('div', { class: 'page-title' }, 'Player Stats — current values'));
  main.appendChild(el('div', { class: 'page-sub' }, 'Most recent snapshot per player, sourced from configured external providers. Sparkline shows goals across the last 12 snapshots.'));
  const body = el('div', {}, el('div', { class: 'page-sub' }, 'Loading…'));
  main.appendChild(body);
  try {
    const data = await api('/sync/player-stats/current');
    body.innerHTML = '';
    if (!data.rows.length) {
      body.appendChild(el('div', { class: 'empty', style: 'padding:16px;' }, 'No players in roster.'));
      return;
    }
    const t = el('table', { class: 'data-table' },
      el('thead', {}, el('tr', {},
        el('th', {}, 'Player'),
        el('th', {}, 'Source'),
        el('th', {}, 'Captured'),
        el('th', {}, 'Goals'),
        el('th', {}, 'Assists'),
        el('th', {}, 'Y/R'),
        el('th', {}, 'Rating'),
        el('th', {}, 'Market €'),
        el('th', {}, 'Goals trend'),
        el('th', { style: 'text-align:right;' }, 'Actions'),
      )),
      el('tbody', {}, ...data.rows.map(r => el('tr', {},
        el('td', {},
          el('a', { onClick: () => go('/resource/dashboard_entities/' + encodeURIComponent(r.id)), style: 'color:var(--bl);cursor:pointer;font-weight:600;' }, r.name),
          el('div', { style: 'font-size:10px; color:var(--t3);' }, r.role_label || ''),
        ),
        el('td', { style: 'font-size:11px;' },
          r.provider ? el('span', { class: 'pill pill-muted', title: r.external_id || '' }, r.provider) : '—'),
        el('td', { style: 'font-size:11px; color:var(--t2);' }, r.captured_at ? new Date(r.captured_at).toLocaleString() : '—'),
        el('td', {}, r.goals ?? '—'),
        el('td', {}, r.assists ?? '—'),
        el('td', {}, r.captured_at ? `${r.yellow_cards ?? 0}/${r.red_cards ?? 0}` : '—'),
        el('td', {}, r.rating ?? '—'),
        el('td', {}, r.market_value_eur ? '€' + Number(r.market_value_eur).toLocaleString() : '—'),
        el('td', {}, sparkline((data.history[r.id] || []).map(h => h.goals || 0))),
        el('td', { class: 'actions' },
          el('button', { class: 'btn small', onClick: () => quickSync(r.id, body) }, 'Sync'),
        ),
      )))
    );
    body.appendChild(el('div', { class: 'table-wrap' }, t));
  } catch (e) {
    body.innerHTML = '';
    body.appendChild(el('div', { class: 'empty' }, 'Error: ' + e.message));
  }

  async function runStatsAll() {
    if (!confirm('Sync every active player against the configured providers? This counts against the daily provider quota.')) return;
    try {
      await api('/jobs/player_stats_sync/run', { method: 'POST', body: { input: {} } });
      toast('Player stats sync started.');
      setTimeout(() => renderPlayerStats($('#main').replaceChildren ? (function(){ const m = $('#main'); m.innerHTML=''; return m; })() : $('#main')), 1500);
    } catch (e) { toast(e.message, true); }
  }
  async function quickSync(id, panel) {
    try {
      await api('/sync/player/' + encodeURIComponent(id), { method: 'POST', body: { kind: 'both' } });
      toast('Synced ' + id);
      panel.innerHTML = ''; panel.appendChild(el('div', { class: 'page-sub' }, 'Refreshing…'));
      renderPlayerStats($('#main'));
    } catch (e) { toast(e.message, true); }
  }
}

// Inline SVG sparkline (no deps). Renders 0/empty series as a flat baseline.
function sparkline(series) {
  const w = 80, h = 22, pad = 2;
  if (!series.length) return el('div', { style: 'color:var(--t3); font-size:10px;' }, '—');
  const max = Math.max(1, ...series);
  const min = Math.min(0, ...series);
  const stepX = (w - pad * 2) / Math.max(1, series.length - 1);
  const scale = v => h - pad - ((v - min) / Math.max(1, (max - min))) * (h - pad * 2);
  const pts = series.map((v, i) => `${pad + i * stepX},${scale(v)}`).join(' ');
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', w); svg.setAttribute('height', h);
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const poly = document.createElementNS(svgNS, 'polyline');
  poly.setAttribute('points', pts);
  poly.setAttribute('fill', 'none');
  poly.setAttribute('stroke', 'var(--bl, #4a8df0)');
  poly.setAttribute('stroke-width', '1.5');
  poly.setAttribute('stroke-linecap', 'round');
  poly.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(poly);
  return svg;
}

// ── Player external-sync stats panel ──
function renderStatsPanel(entityId, record) {
  const wrap = el('div', { class: 'form-grid', style: 'margin-top:18px; grid-template-columns:1fr;' });
  wrap.appendChild(el('div', { style: 'display:flex; gap:8px; align-items:center; flex-wrap:wrap;' },
    el('div', { style: 'font-size:13px; font-weight:700;' }, '⚽ Player stats & external sync'),
    el('div', { class: 'right', style: 'margin-left:auto; display:flex; gap:6px;' },
      el('button', { class: 'btn small', onClick: () => openMappingDialog(entityId, record) }, 'Link / override ID'),
      el('button', { class: 'btn small', onClick: () => syncEntity(entityId, 'stats') }, 'Sync stats'),
      el('button', { class: 'btn small', onClick: () => syncEntity(entityId, 'social') }, 'Sync social'),
      el('button', { class: 'btn small primary', onClick: () => syncEntity(entityId, 'both') }, 'Sync both'),
    )
  ));
  const body = el('div', { id: 'stats-panel-body' }, el('div', { class: 'page-sub' }, 'Loading…'));
  wrap.appendChild(body);
  refreshStatsPanel(entityId, body);
  return wrap;
}

async function refreshStatsPanel(entityId, body) {
  try {
    const r = await api('/sync/player/' + encodeURIComponent(entityId) + '/state');
    body.innerHTML = '';
    if (!r.refs.length && !r.stats.length && !r.social.length) {
      body.appendChild(el('div', { class: 'empty', style: 'padding:16px;' }, 'No mappings or snapshots yet — use a Sync button above.'));
      return;
    }
    if (r.refs.length) {
      body.appendChild(el('div', { style: 'font-size:11px; color:var(--t3); margin:8px 0 4px; text-transform:uppercase; letter-spacing:.08em;' }, 'External mappings'));
      const t = el('table', { class: 'data-table' },
        el('thead', {}, el('tr', {}, el('th',{},'Provider'), el('th',{},'External ID'), el('th',{},'Verified'), el('th',{},'Last synced'), el('th',{},'Last error'))),
        el('tbody', {}, ...r.refs.map(x => el('tr', {},
          el('td', {}, x.provider),
          el('td', {}, x.external_url ? el('a', { href: x.external_url, target: '_blank' }, x.external_id) : x.external_id),
          el('td', {}, x.verified ? el('span', { class: 'pill pill-ok' }, 'verified') : el('span', { class: 'pill pill-warn' }, 'unverified')),
          el('td', {}, x.last_synced_at || '—'),
          el('td', { style: 'max-width:240px; font-size:11px; color:var(--rl);' }, x.last_error || ''),
        )))
      );
      body.appendChild(el('div', { class: 'table-wrap' }, t));
    }
    if (r.stats.length) {
      body.appendChild(el('div', { style: 'font-size:11px; color:var(--t3); margin:12px 0 4px; text-transform:uppercase; letter-spacing:.08em;' }, 'Recent on-pitch snapshots'));
      const t = el('table', { class: 'data-table' },
        el('thead', {}, el('tr', {}, el('th',{},'Captured'), el('th',{},'Season'), el('th',{},'Apps'), el('th',{},'Goals'), el('th',{},'Assists'), el('th',{},'Y/R'), el('th',{},'Rating'), el('th',{},'Market €'))),
        el('tbody', {}, ...r.stats.map(x => el('tr', {},
          el('td', {}, new Date(x.captured_at).toLocaleString()),
          el('td', {}, x.season || '—'),
          el('td', {}, x.appearances ?? '—'),
          el('td', {}, x.goals ?? '—'),
          el('td', {}, x.assists ?? '—'),
          el('td', {}, `${x.yellow_cards ?? 0}/${x.red_cards ?? 0}`),
          el('td', {}, x.rating ?? '—'),
          el('td', {}, x.market_value_eur ? '€' + Number(x.market_value_eur).toLocaleString() : '—'),
        )))
      );
      body.appendChild(el('div', { class: 'table-wrap' }, t));
    }
    if (r.social.length) {
      body.appendChild(el('div', { style: 'font-size:11px; color:var(--t3); margin:12px 0 4px; text-transform:uppercase; letter-spacing:.08em;' }, 'Recent social snapshots'));
      const t = el('table', { class: 'data-table' },
        el('thead', {}, el('tr', {}, el('th',{},'Captured'), el('th',{},'Platform'), el('th',{},'Handle'), el('th',{},'Followers'), el('th',{},'Eng %'), el('th',{},'30d Δ'))),
        el('tbody', {}, ...r.social.map(x => el('tr', {},
          el('td', {}, new Date(x.captured_at).toLocaleString()),
          el('td', {}, x.platform),
          el('td', {}, x.handle || '—'),
          el('td', {}, x.followers != null ? Number(x.followers).toLocaleString() : '—'),
          el('td', {}, x.engagement_rate != null ? x.engagement_rate : '—'),
          el('td', {}, x.delta_30d != null ? x.delta_30d : '—'),
        )))
      );
      body.appendChild(el('div', { class: 'table-wrap' }, t));
    }
  } catch (e) {
    body.innerHTML = '';
    body.appendChild(el('div', { class: 'empty' }, 'Error: ' + e.message));
  }
}

// Provider search/confirm dialog for the manual mapping widget.
function openMappingDialog(entityId, record) {
  const provSel = el('select', {},
    el('option', { value: 'api_football' }, 'api_football (preferred)'),
    el('option', { value: 'football_data' }, 'football_data'),
  );
  const qIn = el('input', { type: 'search', placeholder: 'Search by name…', value: (record && record.name) || '' });
  const verifyChk = el('input', { type: 'checkbox' }); verifyChk.checked = true;
  const status = el('div', { class: 'page-sub', style: 'margin:8px 0;' }, 'Type a name and click Search.');
  const results = el('div', { class: 'table-wrap' });
  async function doSearch() {
    status.textContent = 'Searching…'; results.innerHTML = '';
    try {
      const r = await api('/sync/player/' + encodeURIComponent(entityId) + '/search?provider=' + encodeURIComponent(provSel.value) + '&q=' + encodeURIComponent(qIn.value));
      status.textContent = `${r.hits.length} match${r.hits.length===1?'':'es'} for “${r.query}”.`;
      results.innerHTML = '';
      results.appendChild(el('table', { class: 'data-table' },
        el('thead', {}, el('tr', {}, el('th',{},'Score'), el('th',{},'Name'), el('th',{},'Pos'), el('th',{},'External ID'), el('th',{}, 'Action'))),
        el('tbody', {}, ...r.hits.map(h => el('tr', {},
          el('td', {}, String(h.score)),
          el('td', {}, h.name),
          el('td', {}, h.position || '—'),
          el('td', {}, h.id),
          el('td', { class: 'actions' },
            el('button', { class: 'btn small primary', onClick: () => apply(r.provider, h.id, h.name) }, 'Use this'),
          ),
        )))
      ));
    } catch (e) { status.textContent = 'Error: ' + e.message; }
  }
  async function apply(provider, external_id, name) {
    try {
      const url = provider === 'api_football'
        ? 'https://www.api-football.com/players/' + external_id
        : 'https://www.football-data.org/v4/persons/' + external_id;
      await api('/sync/player/' + encodeURIComponent(entityId) + '/map', {
        method: 'POST',
        body: { provider, external_id, external_url: url, verified: verifyChk.checked ? 1 : 0 },
      });
      toast('Linked → ' + name);
      closeModal();
      const body = document.getElementById('stats-panel-body');
      if (body) refreshStatsPanel(entityId, body);
    } catch (e) { toast(e.message, true); }
  }
  openModal('Link external ID — ' + (record && record.name ? record.name : entityId),
    el('div', {},
      el('div', { class: 'form-grid', style: 'grid-template-columns: 160px 1fr; align-items:center; gap:8px;' },
        el('label', {}, 'Provider'), provSel,
        el('label', {}, 'Search'),   qIn,
        el('label', {}, 'Mark verified'), verifyChk,
      ),
      status, results,
    ),
    [
      el('button', { class: 'btn', onClick: closeModal }, 'Cancel'),
      el('button', { class: 'btn primary', onClick: doSearch }, 'Search'),
    ]
  );
  setTimeout(() => qIn.focus(), 50);
}

async function syncEntity(id, kind) {
  const body = document.getElementById('stats-panel-body');
  if (body) { body.innerHTML = ''; body.appendChild(el('div', { class: 'page-sub' }, 'Syncing…')); }
  try {
    const r = await api('/sync/player/' + encodeURIComponent(id), { method: 'POST', body: { kind } });
    const parts = [];
    if (r.runs.stats)  parts.push(`stats:${r.runs.stats.status}`);
    if (r.runs.social) parts.push(`social:${r.runs.social.status}`);
    toast('Sync — ' + parts.join(' · '));
    if (body) refreshStatsPanel(id, body);
  } catch (e) { toast(e.message, true); if (body) refreshStatsPanel(id, body); }
}

async function showAuditFor(key, id) {
  try {
    const r = await api(`/audit?resource_type=${encodeURIComponent(key)}&resource_id=${encodeURIComponent(id)}`);
    const body = r.rows.length
      ? el('div', {}, ...r.rows.map(renderAuditRow))
      : el('div', { class: 'empty' }, 'No history for this record.');
    openModal('History — ' + key + ' / ' + id, body, [el('button', { class: 'btn', onClick: closeModal }, 'Close')]);
  } catch (e) { toast(e.message, true); }
}

function renderAuditRow(r) {
  const before = r.before_json ? JSON.parse(r.before_json) : null;
  const after  = r.after_json  ? JSON.parse(r.after_json)  : null;
  let diffEl;
  if (before && after) {
    const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
    diffEl = el('div', { class: 'diff' },
      el('div', { class: 'before' }, ...keys.map(k => el('div', { class: 'diff-row' }, el('b', {}, k), el('span', { class: 'val-old' }, JSON.stringify(before[k]))))),
      el('div', { class: 'after'  }, ...keys.map(k => el('div', { class: 'diff-row' }, el('b', {}, k), el('span', { class: 'val-new' }, JSON.stringify(after[k]))))),
    );
    if (!keys.length) diffEl = el('div', { class: 'page-sub' }, '(no field changes)');
  } else if (after)  diffEl = el('pre', {}, JSON.stringify(after, null, 2));
  else if (before)   diffEl = el('pre', {}, JSON.stringify(before, null, 2));
  else               diffEl = el('div', { class: 'page-sub' }, '(no payload)');

  return el('div', { style: 'margin-bottom:16px; padding-bottom:14px; border-bottom:1px solid var(--bd);' },
    el('div', { style: 'display:flex; gap:8px; align-items:center; margin-bottom:6px; flex-wrap:wrap;' },
      el('span', { class: 'pill pill-muted' }, r.action),
      el('span', { style: 'font-size:11px; color:var(--t2);' }, esc(r.user_email || 'system')),
      el('span', { style: 'font-size:11px; color:var(--t3); margin-left:auto;' }, esc(r.created_at)),
    ),
    r.note ? el('div', { style: 'font-size:12px; color:var(--t2); margin-bottom:6px; font-style:italic;' }, '"' + esc(r.note) + '"') : null,
    diffEl,
  );
}

// ── AUDIT ──
async function renderAudit(main) {
  main.appendChild(renderTopbar('<b>Audit log</b>'));
  main.appendChild(el('div', { class: 'page-title' }, 'Audit log'));
  main.appendChild(el('div', { class: 'page-sub' }, 'Every change is logged here with the actor, timestamp, and before/after snapshot.'));

  const resSel = el('select', {},
    el('option', { value: '' }, 'All resources'),
    ...state.resources.map(r => el('option', { value: r.key }, r.label)),
    el('option', { value: 'user' }, 'Users'),
    el('option', { value: 'session' }, 'Sessions'),
  );
  const actSel = el('select', {},
    el('option', { value: '' }, 'All actions'),
    ...['create','update','archive','restore','delete','login','logout','csv_import','create_user','update_user','reset_password','change_password'].map(a => el('option', { value: a }, a))
  );
  // User filter — admins see all users; editors/viewers fall back to a free-text
  // email/id input since the /users endpoint is admin-only.
  let userSel;
  try {
    if (state.user && state.user.role === 'admin') {
      const u = await api('/users');
      userSel = el('select', {},
        el('option', { value: '' }, 'All users'),
        ...u.users.map(usr => el('option', { value: usr.id }, usr.email + (usr.active ? '' : ' (inactive)')))
      );
    } else {
      userSel = el('input', { type: 'text', placeholder: 'Filter by user email or id…', style: 'min-width:220px;' });
    }
  } catch {
    userSel = el('input', { type: 'text', placeholder: 'Filter by user email or id…', style: 'min-width:220px;' });
  }
  const fromIn = el('input', { type: 'date' });
  const toIn   = el('input', { type: 'date' });
  const list   = el('div');

  async function refresh() {
    list.innerHTML = 'Loading…';
    const p = new URLSearchParams();
    if (resSel.value) p.set('resource_type', resSel.value);
    if (actSel.value) p.set('action', actSel.value);
    const uv = (userSel.value || '').trim();
    if (uv) {
      // If it looks like an email, send as user_email; otherwise as user_id.
      if (uv.includes('@')) p.set('user_email', uv);
      else p.set('user_id', uv);
    }
    if (fromIn.value) p.set('from', fromIn.value);
    if (toIn.value)   p.set('to',   toIn.value + ' 23:59:59');
    try {
      const r = await api('/audit?' + p);
      list.innerHTML = '';
      if (!r.rows.length) { list.appendChild(el('div', { class: 'empty' }, 'No entries match these filters.')); return; }
      r.rows.forEach(row => list.appendChild(renderAuditRow(row)));
    } catch (e) { list.innerHTML = ''; list.appendChild(el('div', { class: 'empty' }, e.message)); }
  }
  [resSel, actSel, userSel, fromIn, toIn].forEach(x => {
    x.addEventListener('change', refresh);
    if (x.tagName === 'INPUT' && x.type === 'text') x.addEventListener('input', () => { clearTimeout(x._t); x._t = setTimeout(refresh, 300); });
  });

  main.appendChild(el('div', { class: 'toolbar' }, resSel, actSel, userSel, fromIn, toIn, el('button', { class: 'btn small', onClick: refresh }, 'Refresh')));
  main.appendChild(list);
  refresh();
}

// ── USERS ──
async function renderUsers(main) {
  main.appendChild(renderTopbar('<b>Users</b>'));
  main.appendChild(el('div', { class: 'page-title' }, 'Users'));
  main.appendChild(el('div', { class: 'page-sub' }, 'Invite staff, change roles, deactivate accounts, and reset passwords.'));

  const tb = el('div', { class: 'toolbar' },
    el('div', { class: 'right' },
      el('button', { class: 'btn primary small', onClick: () => userDialog() }, '+ Invite user')
    )
  );
  main.appendChild(tb);

  const wrap = el('div', { class: 'table-wrap' });
  main.appendChild(wrap);

  async function refresh() {
    wrap.innerHTML = 'Loading…';
    try {
      const r = await api('/users');
      const t = el('table', { class: 'data-table' },
        el('thead', {}, el('tr', {}, el('th',{},'Email'), el('th',{},'Name'), el('th',{},'Role'), el('th',{},'Active'), el('th',{},'Last login'), el('th',{ style:'text-align:right;' },'Actions'))),
        el('tbody', {}, ...r.users.map(u => el('tr', {},
          el('td', {}, u.email),
          el('td', {}, u.name || ''),
          el('td', {}, el('span', { class: 'role-badge role-' + u.role }, u.role)),
          el('td', {}, u.active ? el('span', { class: 'pill pill-ok' }, 'active') : el('span', { class: 'pill pill-bad' }, 'inactive')),
          el('td', {}, u.last_login_at || '—'),
          el('td', { class: 'actions' },
            el('button', { class: 'btn small', onClick: () => userDialog(u, r.roles, refresh) }, 'Edit'),
            el('button', { class: 'btn small', onClick: () => resetPwDialog(u) }, 'Reset PW'),
          ),
        )))
      );
      wrap.innerHTML = '';
      wrap.appendChild(t);
    } catch (e) { wrap.innerHTML = ''; wrap.appendChild(el('div', { class: 'empty' }, e.message)); }
  }

  function userDialog(user, roles = ['admin','editor','viewer'], after = refresh) {
    const isNew = !user;
    const email = el('input', { type: 'email', value: user ? user.email : '', ...(user ? { disabled: '' } : {}) });
    const name  = el('input', { type: 'text',  value: user ? (user.name || '') : '' });
    const role  = el('select', {}, ...roles.map(r => el('option', { value: r, ...(user && user.role === r ? { selected: '' } : (!user && r === 'viewer' ? { selected: '' } : {})) }, r)));
    const active = el('select', {}, el('option', { value: '1', ...(!user || user.active ? { selected: '' } : {}) }, 'Active'), el('option', { value: '0', ...(user && !user.active ? { selected: '' } : {}) }, 'Inactive'));
    const pw    = el('input', { type: 'password', placeholder: isNew ? 'Set initial password (8+ chars)' : '' });
    const body = el('div', {},
      el('div', { class: 'field' }, el('label', {}, 'Email'), email),
      el('div', { class: 'field' }, el('label', {}, 'Name'), name),
      el('div', { class: 'field' }, el('label', {}, 'Role'), role),
      !isNew ? el('div', { class: 'field' }, el('label', {}, 'Status'), active) : null,
      isNew  ? el('div', { class: 'field' }, el('label', {}, 'Password'), pw) : null,
    );
    [...body.querySelectorAll('.field')].forEach(f => f.style.marginBottom = '12px');
    openModal(isNew ? 'Invite user' : 'Edit ' + user.email, body, [
      el('button', { class: 'btn', onClick: closeModal }, 'Cancel'),
      el('button', { class: 'btn primary', onClick: async () => {
        try {
          if (isNew) {
            await api('/users', { method: 'POST', body: { email: email.value, name: name.value, role: role.value, password: pw.value } });
            toast('User invited.');
          } else {
            await api('/users/' + user.id, { method: 'PATCH', body: { name: name.value, role: role.value, active: active.value === '1' } });
            toast('User updated.');
          }
          closeModal(); after();
        } catch (e) { toast(e.message, true); }
      }}, isNew ? 'Create' : 'Save'),
    ]);
  }

  function resetPwDialog(user) {
    const pw = el('input', { type: 'password', placeholder: '8+ characters' });
    openModal('Reset password — ' + user.email, el('div', { class: 'field' }, el('label', {}, 'New password'), pw), [
      el('button', { class: 'btn', onClick: closeModal }, 'Cancel'),
      el('button', { class: 'btn primary', onClick: async () => {
        try {
          await api('/users/' + user.id + '/reset-password', { method: 'POST', body: { new_password: pw.value } });
          toast('Password reset. The user must sign in again.');
          closeModal();
        } catch (e) { toast(e.message, true); }
      }}, 'Reset')
    ]);
  }

  refresh();
}

// ── CHANGE PASSWORD ──
function renderPassword(main) {
  main.appendChild(renderTopbar('<b>Change password</b>'));
  main.appendChild(el('div', { class: 'page-title' }, 'Change password'));
  const cur = el('input', { type: 'password' });
  const nu  = el('input', { type: 'password' });
  const grid = el('div', { class: 'form-grid', style: 'grid-template-columns:1fr; max-width:400px;' },
    el('div', { class: 'field' }, el('label', {}, 'Current password'), cur),
    el('div', { class: 'field' }, el('label', {}, 'New password (8+ chars)'), nu),
  );
  main.appendChild(grid);
  main.appendChild(el('div', { class: 'form-actions' },
    el('button', { class: 'btn primary', onClick: async () => {
      try {
        await api('/auth/change-password', { method: 'POST', body: { current_password: cur.value, new_password: nu.value } });
        toast('Password changed.');
        cur.value = nu.value = '';
      } catch (e) { toast(e.message, true); }
    } }, 'Update')
  ));
}

// ── WORKFLOWS ──
async function renderWorkflows(main) {
  main.appendChild(renderTopbar('<b>Workflows</b>'));
  main.appendChild(el('div', { class: 'page-title' }, 'AI Agents & Workflow Automation'));
  const sub = el('div', { class: 'page-sub' }, 'Loading…');
  main.appendChild(sub);
  let data;
  try { data = await api('/status'); }
  catch (e) { sub.textContent = 'Error: ' + e.message; return; }
  const s = data.summary;
  sub.innerHTML = '';
  sub.appendChild(el('span', {}, `${s.jobs_enabled}/${s.jobs_total} jobs enabled · `));
  sub.appendChild(el('span', {}, `${s.pending_approvals} pending approval${s.pending_approvals===1?'':'s'} · `));
  sub.appendChild(el('span', {}, `${s.unread_notifs} unread alert${s.unread_notifs===1?'':'s'} · `));
  sub.appendChild(el('span', {}, `lifetime cost $${(s.total_cost_usd||0).toFixed(4)} · `));
  sub.appendChild(el('span', { class: 'pill ' + (s.ai_configured ? 'pill-ok' : 'pill-warn') },
    s.ai_configured ? 'AI configured' : 'AI key missing (OPENAI_API_KEY)'));

  // External provider quota strip.
  if (Array.isArray(data.providers) && data.providers.length) {
    const strip = el('div', { class: 'form-grid', style: 'grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); margin:12px 0 6px;' });
    for (const p of data.providers) {
      const sr = p.month_success_rate;
      const cost = Number(p.month_cost_eur || 0);
      strip.appendChild(el('div', {},
        el('div', { style: 'font-size:9px; color:var(--t3); letter-spacing:.1em; text-transform:uppercase; margin-bottom:2px;' }, p.provider),
        el('div', { style: 'font-size:13px; font-weight:600; display:flex; gap:6px; align-items:center; flex-wrap:wrap;' },
          el('span', { class: 'pill ' + (p.configured ? 'pill-ok' : 'pill-warn') }, p.configured ? 'configured' : 'no key'),
          el('span', {}, `${p.used} / ${p.cap} today`),
          sr != null ? el('span', { class: 'pill ' + (sr >= 0.95 ? 'pill-ok' : sr >= 0.8 ? 'pill-warn' : 'pill-bad'), style:'font-size:10px;' }, `${(sr*100).toFixed(0)}% ok / mo`) : null,
        ),
        el('div', { style: 'font-size:10px; color:var(--t3); margin-top:2px;' },
          `${p.month_calls || 0} calls this month · €${cost.toFixed(4)} cost${p.cost_per_call_eur ? ` · €${Number(p.cost_per_call_eur).toFixed(4)}/call` : ''}`),
        p.last_error ? el('div', { style: 'font-size:10px; color:var(--rl); margin-top:2px;' }, 'last: ' + p.last_error.slice(0, 80)) : null,
      ));
    }
    main.appendChild(strip);
  }

  const table = el('table', { class: 'data-table' },
    el('thead', {}, el('tr', {},
      el('th', {}, 'Workflow'),
      el('th', {}, 'Schedule'),
      el('th', {}, 'Status'),
      el('th', {}, 'Last run'),
      el('th', {}, 'Next run'),
      el('th', {}, 'Success / Fail'),
      el('th', {}, 'Cost'),
      el('th', { style: 'text-align:right' }, 'Actions'),
    )));
  const tbody = el('tbody', {});
  for (const j of data.jobs) {
    const enabled = !!j.enabled;
    const pillCls = j.last_status === 'success' ? 'pill-ok' : j.last_status === 'failed' ? 'pill-bad' : 'pill-muted';
    const wfLabel = j.wf_num ? `${j.wf_num} — ${esc(j.label)}` : esc(j.label);
    const avail = j.available;
    tbody.appendChild(el('tr', {},
      el('td', {},
        el('a', { onClick: () => go('/workflows/' + j.key), style: 'color:var(--bl);cursor:pointer;font-weight:600;' }, wfLabel),
        el('div', { style: 'font-size:10px; color:var(--t3); margin-top:2px;' }, j.key),
      ),
      el('td', {}, j.schedule || '—'),
      el('td', {},
        el('span', { class: 'pill ' + (enabled ? 'pill-ok' : 'pill-muted') }, enabled ? 'enabled' : 'paused'),
        ' ',
        avail ? el('span', { class: 'pill ' + pillCls }, j.last_status || 'idle') : el('span', { class: 'pill pill-warn' }, 'manual'),
      ),
      el('td', {}, j.last_run_at ? new Date(j.last_run_at).toLocaleString() : '—'),
      el('td', {}, j.next_run_at ? new Date(j.next_run_at).toLocaleString() : '—'),
      el('td', {}, `${j.success_count} / ${j.failure_count}`),
      el('td', {}, `$${(j.total_cost_usd||0).toFixed(4)}`),
      el('td', { class: 'actions' },
        avail ? el('button', { class: 'btn small primary', onClick: () => runJob(j.key) }, 'Run now') : null,
        ' ',
        avail ? el('button', { class: 'btn small', onClick: () => toggleJob(j.key, !enabled) }, enabled ? 'Pause' : 'Resume') : null,
      )
    ));
  }
  table.appendChild(tbody);
  main.appendChild(el('div', { class: 'table-wrap' }, table));
}

async function runJob(key) {
  try { const r = await api('/jobs/'+encodeURIComponent(key)+'/run', { method:'POST', body:{} }); toast(`Run ${r.run.status}: ${key}`, r.run.status === 'failed'); navigateFromHash(); }
  catch (e) { toast(e.message, true); }
}
async function toggleJob(key, on) {
  try { await api('/jobs/'+encodeURIComponent(key)+'/'+(on?'resume':'pause'), { method:'POST', body:{} }); toast(on?'Resumed':'Paused'); navigateFromHash(); }
  catch (e) { toast(e.message, true); }
}

async function renderWorkflowDetail(main, key) {
  main.appendChild(renderTopbar(`<a onclick="location.hash='/workflows'">Workflows</a> / <b>${esc(key)}</b>`));
  let data;
  try { data = await api('/jobs/' + encodeURIComponent(key)); }
  catch (e) { main.appendChild(el('div', { class: 'page-sub' }, 'Error: ' + e.message)); return; }
  const j = data.job;
  main.appendChild(el('div', { class: 'page-title' }, (j.wf_num ? j.wf_num + ' — ' : '') + (j.label || key)));
  main.appendChild(el('div', { class: 'page-sub' }, j.description || ''));
  main.appendChild(el('div', { class: 'form-grid', style: 'grid-template-columns:repeat(auto-fit,minmax(180px,1fr));margin-bottom:14px;' },
    kv('Schedule', j.schedule || '—'),
    kv('Status',   j.enabled ? 'enabled' : 'paused'),
    kv('Available', j.available ? 'yes' : 'manual stub'),
    kv('Last run', j.last_run_at ? new Date(j.last_run_at).toLocaleString() : '—'),
    kv('Next run', j.next_run_at ? new Date(j.next_run_at).toLocaleString() : '—'),
    kv('Success / Fail', `${j.success_count} / ${j.failure_count}`),
    kv('Lifetime tokens', String(j.total_tokens)),
    kv('Lifetime cost', `$${(j.total_cost_usd||0).toFixed(4)}`),
  ));

  if (j.available) {
    main.appendChild(el('div', { class: 'form-actions' },
      el('button', { class: 'btn primary', onClick: () => runJob(key) }, 'Run now'),
      el('button', { class: 'btn', onClick: () => toggleJob(key, !j.enabled) }, j.enabled ? 'Pause' : 'Resume'),
    ));
  }

  main.appendChild(el('h3', { style: 'margin:20px 0 8px; font-size:14px;' }, 'Recent runs'));
  if (!data.runs.length) main.appendChild(el('div', { class: 'empty' }, 'No runs yet.'));
  else {
    const t = el('table', { class: 'data-table' },
      el('thead', {}, el('tr', {},
        el('th', {}, 'Started'), el('th', {}, 'Trigger'), el('th', {}, 'Status'),
        el('th', {}, 'Duration'), el('th', {}, 'Tokens'), el('th', {}, 'Cost'), el('th', {}, 'Error / Output')
      )),
      el('tbody', {}, ...data.runs.map(r => el('tr', {},
        el('td', {}, new Date(r.started_at).toLocaleString()),
        el('td', {}, r.trigger),
        el('td', {}, el('span', { class: 'pill ' + (r.status==='success'?'pill-ok':r.status==='failed'?'pill-bad':'pill-muted') }, r.status)),
        el('td', {}, r.duration_ms ? r.duration_ms + ' ms' : '—'),
        el('td', {}, `${r.tokens_in||0} in / ${r.tokens_out||0} out`),
        el('td', {}, `$${(r.cost_usd||0).toFixed(4)}`),
        el('td', { style: 'max-width:340px; font-size:11px; color:var(--t2);' }, r.error || (r.output_json ? r.output_json.slice(0, 200) : '—'))
      )))
    );
    main.appendChild(el('div', { class: 'table-wrap' }, t));
  }
}

function kv(k, v) {
  return el('div', {},
    el('div', { style: 'font-size:9px; color:var(--t3); letter-spacing:.1em; text-transform:uppercase; margin-bottom:2px;' }, k),
    el('div', { style: 'font-size:13px; font-weight:600;' }, String(v))
  );
}

// ── APPROVALS ──
async function renderApprovals(main) {
  main.appendChild(renderTopbar('<b>Approval queue</b>'));
  main.appendChild(el('div', { class: 'page-title' }, 'Agent proposals'));
  const sub = el('div', { class: 'page-sub' }, 'Loading…');
  main.appendChild(sub);

  const statusSel = el('select', { style: 'max-width:160px;' },
    el('option', { value: 'pending' }, 'pending'),
    el('option', { value: 'approved' }, 'approved'),
    el('option', { value: 'rejected' }, 'rejected'),
    el('option', { value: 'error' }, 'error'),
  );
  const tb = el('div', { class: 'toolbar' }, el('label', { style:'font-size:11px;color:var(--t2);margin-right:6px;' }, 'Status:'), statusSel);
  main.appendChild(tb);
  const wrap = el('div', { class: 'table-wrap' });
  main.appendChild(wrap);

  async function refresh() {
    sub.textContent = 'Loading…';
    let d;
    try { d = await api('/pending?status=' + statusSel.value); }
    catch (e) { sub.textContent = 'Error: ' + e.message; return; }
    sub.textContent = `${d.count} item${d.count===1?'':'s'}`;
    wrap.innerHTML = '';
    if (!d.rows.length) { wrap.appendChild(el('div', { class: 'empty' }, 'Nothing here.')); return; }
    const t = el('table', { class: 'data-table' },
      el('thead', {}, el('tr', {},
        el('th', {}, 'Created'), el('th', {}, 'Agent'), el('th', {}, 'Resource'),
        el('th', {}, 'Action'), el('th', {}, 'Summary'), el('th', { style:'text-align:right' }, '')
      )),
      el('tbody', {}, ...d.rows.map(r => el('tr', {},
        el('td', {}, new Date(r.created_at).toLocaleString()),
        el('td', {}, r.agent_key || r.job_key || '—'),
        el('td', {}, r.resource_type + (r.resource_id ? ' / ' + r.resource_id : '')),
        el('td', {}, r.action),
        el('td', { style:'max-width:380px;' }, r.summary || ''),
        el('td', { class: 'actions' },
          el('button', { class:'btn small', onClick: () => previewPending(r) }, 'View'),
          ' ',
          r.status === 'pending' ? el('button', { class:'btn small primary', onClick: () => decidePending(r.id, true, refresh) }, 'Approve') : null,
          ' ',
          r.status === 'pending' ? el('button', { class:'btn small danger', onClick: () => decidePending(r.id, false, refresh) }, 'Reject') : null,
        )
      )))
    );
    wrap.appendChild(t);
  }
  statusSel.addEventListener('change', refresh);
  refresh();
}

function previewPending(r) {
  let payload = r.payload_json;
  try { payload = JSON.stringify(JSON.parse(r.payload_json), null, 2); } catch {}
  openModal('Proposed change · ' + r.id,
    el('div', {},
      el('div', { style:'font-size:12px;margin-bottom:10px;' }, `${esc(r.action)} on ${esc(r.resource_type)} · ${esc(r.status)}`),
      r.summary ? el('div', { style:'font-size:12px;color:var(--t2);margin-bottom:10px;' }, esc(r.summary)) : null,
      el('pre', { style:'background:var(--bg);border:1px solid var(--bd);border-radius:6px;padding:10px;max-height:360px;overflow:auto;' }, payload),
      r.apply_error ? el('div', { class:'err', style:'margin-top:10px;padding:8px;background:rgba(200,16,46,.08);border-radius:6px;font-size:12px;color:var(--rl);' }, 'Apply error: ' + esc(r.apply_error)) : null,
    ),
    el('button', { class:'btn', onClick: closeModal }, 'Close')
  );
}

async function decidePending(id, approve, after) {
  try {
    await api('/pending/' + encodeURIComponent(id) + '/' + (approve ? 'approve' : 'reject'), { method: 'POST', body: {} });
    toast(approve ? 'Approved & applied' : 'Rejected');
    after && after();
  } catch (e) { toast(e.message, true); }
}

// ── NOTIFICATIONS ──
async function renderNotifications(main) {
  main.appendChild(renderTopbar('<b>Notifications</b>'));
  main.appendChild(el('div', { class: 'page-title' }, 'Agent alerts'));
  const sub = el('div', { class: 'page-sub' }, 'Loading…');
  main.appendChild(sub);
  main.appendChild(el('div', { class:'toolbar' },
    el('div', { class:'right' },
      el('button', { class:'btn small', onClick: async () => { try { await api('/notifications/read-all', { method:'POST', body:{} }); toast('Marked all read'); navigateFromHash(); } catch (e) { toast(e.message, true); } } }, 'Mark all read')
    )));
  let d;
  try { d = await api('/notifications'); }
  catch (e) { sub.textContent = 'Error: ' + e.message; return; }
  sub.textContent = `${d.rows.length} most recent`;
  const list = el('div', { class:'table-wrap' });
  if (!d.rows.length) list.appendChild(el('div', { class:'empty' }, 'No notifications.'));
  else {
    const t = el('table', { class: 'data-table' },
      el('thead', {}, el('tr', {}, el('th',{},'When'), el('th',{},'Kind'), el('th',{},'Severity'), el('th',{},'Title'), el('th',{},'Body'), el('th',{},''))),
      el('tbody', {}, ...d.rows.map(r => el('tr', { style: r.read_at ? 'opacity:.55;' : '' },
        el('td', {}, new Date(r.created_at).toLocaleString()),
        el('td', {}, r.kind),
        el('td', {}, el('span', { class:'pill ' + (r.severity==='error'?'pill-bad':r.severity==='warning'?'pill-warn':'pill-muted') }, r.severity)),
        el('td', {}, r.title),
        el('td', { style:'max-width:420px;font-size:11px;color:var(--t2);white-space:pre-wrap;' }, (r.body || '').slice(0, 220)),
        el('td', { class:'actions' }, r.read_at ? null : el('button', { class:'btn small', onClick: async () => { try { await api('/notifications/'+encodeURIComponent(r.id)+'/read', { method:'POST', body:{} }); navigateFromHash(); } catch (e) { toast(e.message, true); } } }, 'Mark read'))
      )))
    );
    list.appendChild(t);
  }
  main.appendChild(list);
}

// ── /api-console — FotMob endpoint interrogator ─────────────────────────────
// Each preset declares the fields the UI should render and a short blurb.
// Endpoints marked `protected:true` are Cloudflare Turnstile-gated by FotMob
// and currently return HTTP 403 from a plain server request. Left in so we
// can still see the error envelope and plan signed-request work later.
const FOTMOB_PRESETS = [
  { key:'search',            label:'🔍 Search (player/team/league)',
    fields:[{name:'term', label:'Search term', placeholder:'e.g. Cagliari, Zortea, Pisacane', required:true}],
    note:'Quickest way to discover IDs. Returns matched teams, players, leagues.' },
  { key:'team',              label:'🏟️  Team profile',
    fields:[{name:'id', label:'Team ID', placeholder:'8529 = Cagliari', required:true}],
    note:'Squad, fixtures, recent form, table position, history.' },
  { key:'league',            label:'🏆 League / standings',
    fields:[{name:'id', label:'League ID', placeholder:'55 = Serie A', required:true}],
    note:'Table, top scorers, fixtures, transfers, league news.' },
  { key:'allLeagues',        label:'🌍 All leagues catalogue', fields:[],
    note:'Master list of every league FotMob covers — useful for ID discovery.' },
  { key:'transfers',         label:'🔁 League transfers',
    fields:[{name:'leagueId', label:'League ID', placeholder:'55 = Serie A', required:true}],
    note:'Transfer rumours and confirmed moves across a league.' },
  { key:'player',            label:'👤 Player profile',  protected:true,
    fields:[{name:'id', label:'Player ID', placeholder:'e.g. 1126911', required:true}],
    note:'Career stats, traits, market value, transfer history. (Turnstile-gated)' },
  { key:'match',             label:'⚽ Match details',  protected:true,
    fields:[{name:'id', label:'Match ID', placeholder:'matchId from a fixture', required:true}],
    note:'Lineups, events, shotmap, player ratings, xG. (Turnstile-gated)' },
  { key:'teamSeasonStats',   label:'📊 Team season stats', protected:true,
    fields:[{name:'teamId', label:'Team ID', placeholder:'9885', required:true},
            {name:'seasonId', label:'Season ID', placeholder:'2025-2026', required:true}],
    note:'Aggregated team metrics for a given season. (Turnstile-gated)' },
  { key:'playerSeasonStats', label:'📈 Player season stats', protected:true,
    fields:[{name:'playerId', label:'Player ID', placeholder:'e.g. 1126911', required:true},
            {name:'seasonId', label:'Season ID', placeholder:'2025-2026', required:true}],
    note:'Per-season totals + per-90 metrics for a player. (Turnstile-gated)' },
];

async function renderApiConsole(main) {
  main.appendChild(renderTopbar('<b>API Console</b>'));
  main.appendChild(el('div', { class: 'page-title' }, '🛰️ FotMob API Console'));
  main.appendChild(el('div', { class: 'page-sub' },
    'Interrogate FotMob endpoints to decide what data lands where. ' +
    'All requests are server-side proxied (no CORS), staff-auth gated, restricted to fotmob.com.'));

  // ── Sync card: one-click Cagliari refresh (writes to dashboard_entities + entity_stats + entity_facts)
  const syncCard = el('div', { class:'card',
    style:'background:var(--panel); border:1px solid var(--bd); border-radius:10px; padding:14px 16px; margin-bottom:14px; display:flex; align-items:center; gap:14px; flex-wrap:wrap;' });
  const syncTitle = el('div', { style:'flex:1; min-width:240px;' });
  syncTitle.appendChild(el('div', { style:'font-size:13px; font-weight:700; color:var(--tx); margin-bottom:3px;' }, '🔄 Sync Cagliari → Dashboard'));
  const syncSub = el('div', { style:'font-size:11px; color:var(--t2);' }, 'Pulls squad bio + 30+ stat leaderboards from FotMob and writes them to all 17 IP entities.');
  syncTitle.appendChild(syncSub);
  const syncBtn = el('button', { style:'padding:9px 18px; border-radius:6px; border:1px solid var(--gn); background:rgba(34,204,136,.12); color:var(--gn); font-weight:700; font-size:12px; cursor:pointer;' }, 'Sync now');
  const syncOut = el('pre', { style:'flex-basis:100%; margin:8px 0 0; padding:10px 12px; border-radius:6px; background:rgba(0,0,0,.25); border:1px solid var(--bd); color:var(--t2); font-size:11px; line-height:1.5; white-space:pre-wrap; display:none; max-height:240px; overflow:auto;' });
  syncBtn.onclick = async () => {
    syncBtn.disabled = true; syncBtn.textContent = 'Syncing…';
    syncOut.style.display = 'block'; syncOut.textContent = 'Calling FotMob…';
    try {
      const r = await api('/fotmob/sync', { method: 'POST' });
      const lines = [
        r.ok ? `✓ ${r.matched} entities matched in ${r.ms}ms (season ${r.seasonId})`
             : `✗ ${r.error || 'sync failed'}`,
        `  • ${r.statsWritten} stat rows written`,
        r.unmatched && r.unmatched.length ? `  • Unmatched (not on roster): ${r.unmatched.join(', ')}` : '',
        '',
        ...(r.log || []),
      ].filter(Boolean);
      syncOut.textContent = lines.join('\n');
    } catch (e) {
      syncOut.textContent = '✗ ' + (e.message || 'sync failed');
    } finally {
      syncBtn.disabled = false; syncBtn.textContent = 'Sync now';
      try { renderStatus(); } catch {}
    }
  };
  syncCard.appendChild(syncTitle);
  syncCard.appendChild(syncBtn);
  syncCard.appendChild(syncOut);
  // Last-sync badge
  const statusEl = el('div', { style:'flex-basis:100%; font-size:10px; color:var(--t3);' }, '');
  syncCard.appendChild(statusEl);
  async function renderStatus() {
    try {
      const s = await api('/fotmob/sync-status');
      const when = s.last_synced ? new Date(s.last_synced).toLocaleString() : 'never';
      statusEl.textContent = `Last synced: ${when} · ${s.matched} entities · ${s.stat_rows} stat rows · ${s.fact_rows} fact rows`;
    } catch {}
  }
  renderStatus();
  main.appendChild(syncCard);

  // Local state for this view
  const view = {
    presetKey: 'search',
    params:    { term: 'Cagliari' },
    rawUrl:    '',
    mode:      'preset',   // 'preset' | 'raw'
    history:   JSON.parse(localStorage.getItem('apiConsole.history') || '[]'),
    response:  null,
    loading:   false,
  };

  // Optional: pull quick-refs from the server (Cagliari team id, Serie A id)
  let quickRefs = { cagliariTeamId: 8529, serieALeagueId: 55, currentSeasonId: '2025-2026' };
  try { const r = await api('/fotmob/presets'); if (r.quickRefs) quickRefs = r.quickRefs; } catch {}

  // ── Layout: two columns (request / response) ──────────────────────────────
  const wrap = el('div', { style:'display:grid; grid-template-columns: 380px 1fr; gap:16px; align-items:start;' });
  const reqCol  = el('div', { class:'card', style:'background:var(--panel); border:1px solid var(--bd); border-radius:10px; padding:16px;' });
  const respCol = el('div', { class:'card', style:'background:var(--panel); border:1px solid var(--bd); border-radius:10px; padding:16px; min-height:300px;' });
  wrap.appendChild(reqCol);
  wrap.appendChild(respCol);
  main.appendChild(wrap);

  function renderReq() {
    reqCol.innerHTML = '';
    // Mode toggle
    const modeRow = el('div', { style:'display:flex; gap:6px; margin-bottom:14px;' },
      el('button', { class:'btn small' + (view.mode==='preset'?' primary':''),
                     onClick:() => { view.mode='preset'; renderReq(); } }, 'Preset'),
      el('button', { class:'btn small' + (view.mode==='raw'?' primary':''),
                     onClick:() => { view.mode='raw'; renderReq(); } }, 'Raw URL')
    );
    reqCol.appendChild(modeRow);

    if (view.mode === 'preset') {
      // Preset selector
      const sel = el('select', {
        onChange: (ev) => {
          view.presetKey = ev.target.value;
          view.params = {};
          renderReq();
        },
      });
      FOTMOB_PRESETS.forEach(p => {
        const opt = el('option', { value: p.key }, p.label);
        if (p.key === view.presetKey) opt.selected = true;
        sel.appendChild(opt);
      });
      reqCol.appendChild(el('label', { style:'font-size:10px; font-weight:700; color:var(--t3); letter-spacing:.1em; text-transform:uppercase; margin-bottom:6px; display:block;' }, 'Endpoint'));
      reqCol.appendChild(sel);

      const preset = FOTMOB_PRESETS.find(p => p.key === view.presetKey);
      reqCol.appendChild(el('div', { style:'font-size:11px; color:var(--t2); margin:8px 0 14px;' }, preset.note));

      // Field inputs
      preset.fields.forEach(f => {
        reqCol.appendChild(el('label', { style:'display:block; font-size:10px; font-weight:700; color:var(--t3); letter-spacing:.1em; text-transform:uppercase; margin:10px 0 6px;' }, f.label));
        const inp = el('input', {
          value: view.params[f.name] || '',
          placeholder: f.placeholder || '',
          onInput: (ev) => { view.params[f.name] = ev.target.value; },
        });
        reqCol.appendChild(inp);
      });

      // Quick-fill chips
      reqCol.appendChild(el('div', { style:'margin-top:14px; display:flex; flex-wrap:wrap; gap:6px;' },
        el('button', { class:'btn small ghost', onClick: () => { view.params.id = String(quickRefs.cagliariTeamId); view.params.teamId = String(quickRefs.cagliariTeamId); renderReq(); } }, `Cagliari (${quickRefs.cagliariTeamId})`),
        el('button', { class:'btn small ghost', onClick: () => { view.params.id = String(quickRefs.serieALeagueId); renderReq(); } }, `Serie A (${quickRefs.serieALeagueId})`),
        el('button', { class:'btn small ghost', onClick: () => { view.params.seasonId = quickRefs.currentSeasonId; renderReq(); } }, `Season ${quickRefs.currentSeasonId}`),
      ));
    } else {
      reqCol.appendChild(el('label', { style:'display:block; font-size:10px; font-weight:700; color:var(--t3); letter-spacing:.1em; text-transform:uppercase; margin-bottom:6px;' }, 'Raw fotmob.com URL'));
      const inp = el('input', { value: view.rawUrl, placeholder:'https://www.fotmob.com/api/...', onInput:(ev) => { view.rawUrl = ev.target.value; } });
      reqCol.appendChild(inp);
      reqCol.appendChild(el('div', { style:'font-size:11px; color:var(--t2); margin-top:8px;' }, 'Only fotmob.com URLs are accepted by the proxy.'));
    }

    // Submit button
    reqCol.appendChild(el('div', { style:'margin-top:18px; display:flex; gap:8px;' },
      el('button', { class:'btn primary', disabled: view.loading, onClick: sendRequest }, view.loading ? 'Loading…' : '▶ Send request'),
      el('button', { class:'btn small ghost', onClick: () => { view.response = null; renderResp(); } }, 'Clear')
    ));

    // History
    if (view.history.length) {
      reqCol.appendChild(el('div', { style:'margin-top:18px; padding-top:14px; border-top:1px solid var(--bd);' },
        el('div', { style:'font-size:10px; font-weight:700; color:var(--t3); letter-spacing:.1em; text-transform:uppercase; margin-bottom:8px;' }, 'Recent requests'),
        ...view.history.slice(0, 8).map(h => el('div', {
          style:'font-size:11px; color:var(--t2); padding:4px 0; cursor:pointer; border-radius:4px; padding:5px 8px; margin:-3px -8px; word-break:break-all;',
          onClick: () => { view.mode = 'raw'; view.rawUrl = h.url; renderReq(); },
        }, `${h.status} · ${h.label}`))
      ));
    }
  }

  function renderResp() {
    respCol.innerHTML = '';
    if (view.loading) {
      respCol.appendChild(el('div', { style:'color:var(--t2); padding:40px; text-align:center;' }, 'Fetching from FotMob…'));
      return;
    }
    if (!view.response) {
      respCol.appendChild(el('div', { style:'color:var(--t3); padding:40px; text-align:center; font-size:12px;' }, 'Pick an endpoint and click "Send request" to see the response here.'));
      return;
    }
    const r = view.response;
    const statusColor = r.error ? 'var(--red)' : (r.ok ? 'var(--gn)' : 'var(--or)');
    respCol.appendChild(el('div', { style:'display:flex; gap:14px; flex-wrap:wrap; align-items:center; margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--bd);' },
      el('div', { style:`font-size:18px; font-weight:700; color:${statusColor};` }, r.error ? 'ERROR' : `HTTP ${r.status}`),
      el('div', { style:'font-size:11px; color:var(--t2);' }, `${r.ms}ms`),
      r.contentType ? el('div', { style:'font-size:11px; color:var(--t3); font-family:monospace;' }, r.contentType) : null,
    ));
    respCol.appendChild(el('div', { style:'font-size:11px; color:var(--t2); word-break:break-all; font-family:monospace; background:var(--panel2); padding:8px 10px; border-radius:6px; margin-bottom:12px;' }, r.url || ''));

    if (r.error) {
      respCol.appendChild(el('div', { style:'background:rgba(200,16,46,.08); border:1px solid rgba(200,16,46,.25); color:var(--rl); padding:10px 14px; border-radius:8px;' }, r.error));
      return;
    }
    if (r.parseError) {
      respCol.appendChild(el('div', { style:'background:rgba(224,122,43,.1); border:1px solid rgba(224,122,43,.3); color:var(--or); padding:10px 14px; border-radius:8px; margin-bottom:12px;' }, 'Response was not JSON: ' + r.parseError));
    }

    const actions = el('div', { style:'display:flex; gap:8px; margin-bottom:10px;' },
      el('button', { class:'btn small', onClick: () => {
        navigator.clipboard.writeText(JSON.stringify(r.data ?? r.rawText, null, 2));
        toast('Copied JSON to clipboard');
      } }, '📋 Copy JSON'),
      el('button', { class:'btn small ghost', onClick: () => {
        const blob = new Blob([JSON.stringify(r.data ?? r.rawText, null, 2)], { type:'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `fotmob-${Date.now()}.json`;
        a.click();
      } }, '⬇ Download .json'),
    );
    respCol.appendChild(actions);

    const pre = el('pre', {
      style:'background:#0e1117; color:#d1d5db; padding:14px; border-radius:8px; font-family:Menlo,Monaco,monospace; font-size:11px; line-height:1.5; max-height:600px; overflow:auto; white-space:pre-wrap; word-break:break-word;'
    });
    pre.textContent = r.data != null
      ? JSON.stringify(r.data, null, 2)
      : (r.rawText || '(empty body)');
    respCol.appendChild(pre);
  }

  async function sendRequest() {
    view.loading = true; renderReq(); renderResp();
    try {
      const body = view.mode === 'raw'
        ? { url: view.rawUrl }
        : { endpoint: view.presetKey, params: view.params };
      const r = await api('/fotmob/fetch', { method:'POST', body });
      view.response = r;
      // Push to history
      const label = view.mode === 'raw' ? view.rawUrl : `${view.presetKey} ${JSON.stringify(view.params)}`;
      view.history.unshift({ label, url: r.url, status: r.status });
      view.history = view.history.slice(0, 20);
      localStorage.setItem('apiConsole.history', JSON.stringify(view.history));
    } catch (e) {
      view.response = { error: e.message || 'Request failed', ms: 0 };
    } finally {
      view.loading = false;
      renderReq(); renderResp();
    }
  }

  renderReq();
  renderResp();
}

boot();
})();
