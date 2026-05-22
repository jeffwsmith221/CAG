// Shared cross-section navigation.
//
// Drops two things onto every page that includes it:
//   1. A floating bottom-left menu with shortcuts to Players, Simulator,
//      Admin and Content Engine.
//   2. On non-dashboard pages, a top-left "← Dashboard" pill that returns
//      the user to /.
//
// Self-contained — injects its own styles, doesn't touch global CSS variables.
(function () {
  const path = window.location.pathname;
  const isDashboard = path === '/' || path === '/index.html';
  const isAdmin = path === '/admin' || path.startsWith('/admin/');
  const inIframe = window.self !== window.top;
  // Admin has a fixed 240px sidebar on the left — push our nav past it so the
  // back pill and FAB don't sit on top of the sidebar's logo / nav items.
  const leftOffset = isAdmin ? 258 : 18;

  // ── Styles ───────────────────────────────────────────────────────────────
  const css = `
  .cag-nav-back, .cag-nav-fab, .cag-nav-menu {
    font-family: -apple-system,'SF Pro Display','Inter',Helvetica,Arial,sans-serif;
    z-index: 9999;
  }
  /* Top-left back button (non-dashboard pages only). */
  .cag-nav-back {
    position: fixed; top: 14px; left: var(--cag-nav-left, 14px);
    display: inline-flex; align-items: center; gap: 8px;
    padding: 9px 16px 9px 12px; border-radius: 999px;
    background: rgba(12,15,20,.78); color: #fff;
    border: 1px solid rgba(255,255,255,.12);
    backdrop-filter: blur(10px);
    font-size: 12px; letter-spacing: .06em; text-transform: uppercase;
    text-decoration: none; font-weight: 600;
    transition: transform .15s, background .15s, box-shadow .15s;
    box-shadow: 0 4px 14px rgba(0,0,0,.25);
  }
  .cag-nav-back:hover {
    background: rgba(200,16,46,.92);
    transform: translateX(-2px);
    box-shadow: 0 6px 18px rgba(200,16,46,.4);
  }
  .cag-nav-back .arrow { font-size: 14px; line-height: 1; }

  /* Bottom-left FAB + slide-up menu. */
  .cag-nav-fab {
    position: fixed; bottom: 18px; left: var(--cag-nav-fab-left, 18px);
    width: 54px; height: 54px; border-radius: 50%;
    background: linear-gradient(135deg,#c8102e,#8b0a1f);
    border: none; cursor: pointer;
    box-shadow: 0 8px 24px rgba(200,16,46,.4);
    display: flex; align-items: center; justify-content: center;
    color: #fff; font-size: 22px; line-height: 1;
    transition: transform .2s, box-shadow .2s;
  }
  .cag-nav-fab:hover { transform: scale(1.06); box-shadow: 0 12px 28px rgba(200,16,46,.55); }
  .cag-nav-fab.open { transform: rotate(45deg); }
  .cag-nav-menu {
    position: fixed; bottom: 84px; left: var(--cag-nav-fab-left, 18px);
    display: flex; flex-direction: column; gap: 8px;
    opacity: 0; pointer-events: none; transform: translateY(8px);
    transition: opacity .2s ease-out, transform .2s ease-out;
  }
  .cag-nav-menu.open { opacity: 1; pointer-events: auto; transform: none; }
  .cag-nav-menu a {
    display: flex; align-items: center; gap: 10px;
    padding: 10px 18px 10px 14px; border-radius: 999px;
    background: rgba(20,24,32,.92); color: #fff;
    border: 1px solid rgba(255,255,255,.1);
    text-decoration: none; font-size: 13px; font-weight: 600;
    letter-spacing: .02em; backdrop-filter: blur(10px);
    box-shadow: 0 6px 16px rgba(0,0,0,.28);
    transition: background .15s, transform .15s, border-color .15s;
    white-space: nowrap;
  }
  .cag-nav-menu a:hover {
    background: rgba(200,16,46,.94); border-color: rgba(255,255,255,.25);
    transform: translateX(4px);
  }
  .cag-nav-menu a .icon { font-size: 16px; line-height: 1; opacity: .9; }
  .cag-nav-menu a.active { background: rgba(245,196,81,.18); border-color: rgba(245,196,81,.5); color: #f5c451; }
  `;
  const styleEl = document.createElement('style');
  styleEl.textContent = css;
  document.head.appendChild(styleEl);
  // Apply per-page offsets via CSS vars (cheaper than a class swap).
  document.documentElement.style.setProperty('--cag-nav-left', (isAdmin ? 258 : 14) + 'px');
  document.documentElement.style.setProperty('--cag-nav-fab-left', leftOffset + 'px');

  // ── Back button ──────────────────────────────────────────────────────────
  // Skip on the dashboard itself, and skip when embedded in an iframe to avoid
  // double-back-button UX (the workspace iframe already has its own chrome).
  if (!isDashboard && !inIframe) {
    const back = document.createElement('a');
    back.className = 'cag-nav-back';
    back.href = '/';
    back.innerHTML = '<span class="arrow">←</span><span>Dashboard</span>';
    document.body.appendChild(back);
  }

  // ── Bottom-left FAB + menu ───────────────────────────────────────────────
  const items = [
    { href: '/players',   icon: '👥', label: 'Players',        match: '/players' },
    { href: '/simulator', icon: '⚽', label: 'Match Simulator', match: '/simulator' },
    { href: '/admin',     icon: '⚙️', label: 'Admin Console',   match: '/admin' },
    // Link to /ce/admin (the actual destination) rather than /ce — sidesteps
    // any stale 308 cached against /ce from a prior misconfigured proxy.
    { href: '/ce/admin',  icon: '✍️', label: 'Content Engine',  match: '/ce' },
  ];

  const fab = document.createElement('button');
  fab.className = 'cag-nav-fab';
  fab.setAttribute('aria-label', 'Open quick navigation');
  fab.innerHTML = '+';

  const menu = document.createElement('div');
  menu.className = 'cag-nav-menu';
  for (const it of items.slice().reverse()) {
    const a = document.createElement('a');
    a.href = it.href;
    const active = path === it.match || path.startsWith(it.match + '/');
    if (active) a.classList.add('active');
    a.innerHTML = `<span class="icon">${it.icon}</span><span>${it.label}</span>`;
    menu.appendChild(a);
  }

  document.body.appendChild(menu);
  document.body.appendChild(fab);

  const toggle = () => {
    fab.classList.toggle('open');
    menu.classList.toggle('open');
  };
  fab.addEventListener('click', toggle);
  document.addEventListener('click', (e) => {
    if (!fab.contains(e.target) && !menu.contains(e.target) && menu.classList.contains('open')) toggle();
  });
})();
