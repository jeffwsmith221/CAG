#!/usr/bin/env node
// db/bootstrap-admin.js — one-time CLI to create the first admin user.
// Usage:
//   node db/bootstrap-admin.js                 # prompts for email + password
//   ADMIN_EMAIL=… ADMIN_PASSWORD=… node db/bootstrap-admin.js   # non-interactive
const readline = require('readline');
const bcrypt   = require('bcryptjs');
const { v4: uuid } = require('uuid');
const db = require('./database');
require('./admin-schema')(db);

function ask(q, { hidden = false } = {}) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    if (hidden) {
      // best-effort masking
      const onData = ch => { process.stdout.write(''); };
      process.stdin.on('data', onData);
      rl.question(q, ans => { process.stdin.removeListener('data', onData); rl.close(); resolve(ans); });
    } else {
      rl.question(q, ans => { rl.close(); resolve(ans); });
    }
  });
}

(async () => {
  const existing = db.prepare(`SELECT COUNT(*) AS n FROM users WHERE role='admin' AND active=1`).get().n;
  if (existing > 0) {
    console.log(`ℹ️  An active admin already exists (${existing} found). Aborting — use the admin UI to add more.`);
    process.exit(0);
  }
  const email    = process.env.ADMIN_EMAIL    || (await ask('Admin email: ')).trim();
  const password = process.env.ADMIN_PASSWORD || (await ask('Admin password (8+ chars): ', { hidden: true })).trim();
  const name     = process.env.ADMIN_NAME     || 'Bootstrap Admin';
  if (!email || !password) { console.error('❌ Email and password are required.'); process.exit(1); }
  if (password.length < 8)  { console.error('❌ Password must be at least 8 characters.'); process.exit(1); }
  const hash = bcrypt.hashSync(password, 10);
  db.prepare(`INSERT INTO users (id,email,name,password_hash,role,active) VALUES (?,?,?,?, 'admin', 1)`)
    .run(uuid(), email.toLowerCase(), name, hash);
  console.log(`✅ Admin created: ${email}`);
  process.exit(0);
})();
