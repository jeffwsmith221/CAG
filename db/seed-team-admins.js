'use strict';

const bcrypt = require('bcryptjs');
const crypto = require('crypto');

// Shared-access reviewers who should always exist as admins in every
// environment — including fresh production deploys, where the SQLite database
// is rebuilt from scratch on boot (db/cagliari.db is gitignored and never
// ships with the deploy). Emails and names are not secret. The shared password
// is read from the TEAM_ADMIN_PASSWORD secret so no credential is committed to
// the repo, mirroring the bootstrap-admin convention (no hardcoded passwords).
const TEAM = [
  { email: 'alex.howe@dais.co',         name: 'Alex Howe' },
  { email: 'ryan.rumana@dais.co',       name: 'Ryan Rumana' },
  { email: 'skylar.wapato@dais.co',     name: 'Skylar Wapato' },
  { email: 'tobias.cain@dais.co',       name: 'Tobias Cain' },
  { email: 'ryan.johnson@dais.co',      name: 'Ryan Johnson' },
  { email: 'vyom.gupta@onegameinc.com', name: 'Vyom Gupta' },
];

module.exports = function seedTeamAdmins(db) {
  let password = process.env.TEAM_ADMIN_PASSWORD;
  // Match the bootstrap-admin policy (8+ chars). Warn and skip creation rather
  // than throwing, so a misconfigured secret can never crash startup.
  if (password && password.length < 8) {
    console.log(
      '⚠️  Team admin seed: TEAM_ADMIN_PASSWORD is shorter than 8 characters — ' +
      'ignoring it and not creating new accounts.'
    );
    password = undefined;
  }

  const findStmt    = db.prepare('SELECT id, password_hash FROM users WHERE email = ?');
  const insertStmt  = db.prepare(
    `INSERT INTO users (id,email,name,password_hash,role,active) VALUES (?,?,?,?, 'admin', 1)`
  );
  const promoteStmt = db.prepare(
    `UPDATE users SET role='admin', active=1, updated_at=CURRENT_TIMESTAMP WHERE id=?`
  );
  const setPwStmt   = db.prepare(
    `UPDATE users SET password_hash=?, role='admin', active=1, updated_at=CURRENT_TIMESTAMP WHERE id=?`
  );

  let created = 0, ensured = 0, reset = 0, skipped = 0;
  for (const { email, name } of TEAM) {
    const key = email.toLowerCase();
    const existing = findStmt.get(key);
    if (existing) {
      // These are shared review accounts defined entirely by this seed, so the
      // shared password must always work — including on production's persistent
      // DB where an older account may carry a stale password. Reset only when it
      // doesn't already match, so the operation stays idempotent (no rehash on
      // every boot). When no password is configured, just guarantee admin+active.
      if (password && !bcrypt.compareSync(password, existing.password_hash || '')) {
        setPwStmt.run(bcrypt.hashSync(password, 10), existing.id);
        reset++;
      } else {
        promoteStmt.run(existing.id);
        ensured++;
      }
      continue;
    }
    if (!password) {
      skipped++;
      continue; // cannot create an account without a password
    }
    insertStmt.run(crypto.randomUUID(), key, name, bcrypt.hashSync(password, 10));
    created++;
  }

  if (skipped > 0) {
    console.log(
      `⚠️  Team admin seed: ${skipped} account(s) not provisioned — set the ` +
      `TEAM_ADMIN_PASSWORD secret so they can be created.`
    );
  }
  if (created > 0 || ensured > 0 || reset > 0) {
    console.log(
      `👥 Team admins ensured (created ${created}, password-reset ${reset}, verified ${ensured}).`
    );
  }
};
