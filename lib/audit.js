// lib/audit.js — record every admin write to audit_log.
const { v4: uuid } = require('uuid');
const db = require('../db/database');

// Strict audit logger. Throws on failure so the surrounding transaction
// rolls back — every successful write MUST have an audit record.
function logAudit({ user, action, resource_type, resource_id, before, after, note, ip }) {
  db.prepare(`INSERT INTO audit_log
    (id,user_id,user_email,action,resource_type,resource_id,before_json,after_json,note,ip)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
    uuid(),
    user ? user.id : null,
    user ? user.email : null,
    action,
    resource_type || null,
    resource_id || null,
    before ? JSON.stringify(before) : null,
    after ? JSON.stringify(after) : null,
    note || null,
    ip || null,
  );
}

module.exports = { logAudit };
