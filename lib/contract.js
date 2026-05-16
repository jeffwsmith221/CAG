// lib/contract.js — minimal JSON-shape validator for agent input/output contracts.
// Intentionally not full JSON Schema: just the subset we need for runtime
// guardrails (type, required, properties, items, enum, min/max, minLength).
// Returns an array of error strings; empty array means valid.

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

function validate(value, schema, path = '$') {
  const errs = [];
  if (!schema || typeof schema !== 'object') return errs;
  if (schema.type) {
    const t = typeOf(value);
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!allowed.includes(t) && !(allowed.includes('integer') && t === 'number' && Number.isInteger(value))) {
      errs.push(`${path}: expected ${allowed.join('|')}, got ${t}`);
      return errs; // bail — further checks meaningless
    }
  }
  if (schema.enum && !schema.enum.includes(value)) {
    errs.push(`${path}: not in enum [${schema.enum.join(',')}]`);
  }
  if (typeOf(value) === 'object' && schema.properties) {
    for (const [k, sub] of Object.entries(schema.properties)) {
      if (k in value) errs.push(...validate(value[k], sub, `${path}.${k}`));
    }
    if (Array.isArray(schema.required)) {
      for (const k of schema.required) {
        if (!(k in value)) errs.push(`${path}.${k}: required`);
      }
    }
  }
  if (typeOf(value) === 'array') {
    if (schema.items) value.forEach((v, i) => errs.push(...validate(v, schema.items, `${path}[${i}]`)));
    if (Number.isFinite(schema.minItems) && value.length < schema.minItems) errs.push(`${path}: min ${schema.minItems} items`);
    if (Number.isFinite(schema.maxItems) && value.length > schema.maxItems) errs.push(`${path}: max ${schema.maxItems} items`);
  }
  if (typeOf(value) === 'string') {
    if (Number.isFinite(schema.minLength) && value.length < schema.minLength) errs.push(`${path}: minLength ${schema.minLength}`);
    if (Number.isFinite(schema.maxLength) && value.length > schema.maxLength) errs.push(`${path}: maxLength ${schema.maxLength}`);
  }
  if (typeOf(value) === 'number') {
    if (Number.isFinite(schema.minimum) && value < schema.minimum) errs.push(`${path}: minimum ${schema.minimum}`);
    if (Number.isFinite(schema.maximum) && value > schema.maximum) errs.push(`${path}: maximum ${schema.maximum}`);
  }
  return errs;
}

module.exports = { validate };
