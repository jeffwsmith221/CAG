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
    else if (v !== undefined && v !== null) e.setAttribute(k, v);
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
  } else if (parts[0] === 'audit')   state.view = { type: 'audit' };
  else if (parts[0] === 'users')     state.view = { type: 'users' };
  else if (parts[0] === 'password')  state.view = { type: 'password' };
  else                                state.view = { type: 'home' };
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

boot();
})();
