// Signed, short-lived cookies. They are tamper-proof, not secret from their owner,
// and never hold a GitHub token.
const crypto = require('crypto');
const { env } = require('./env');
const STATE_COOKIE = 'cl_state', SESSION_COOKIE = 'cl_session';
const STATE_SECONDS = 600, SESSION_SECONDS = 1800;
const mac = (kind, body) => crypto.createHmac('sha256', env().sessionSecret).update(kind + '.' + body).digest();
function seal(kind, value, seconds) {
  const body = Buffer.from(JSON.stringify({ ...value, exp: Date.now() + seconds * 1000 })).toString('base64url');
  return body + '.' + mac(kind, body).toString('base64url');
}
function unseal(kind, token) {
  if (!token || env().sessionSecret.length < 32) return null;
  const parts = String(token).split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const given = Buffer.from(parts[1], 'base64url'), want = mac(kind, parts[0]);
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return null;
  try {
    const v = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    return typeof v.exp === 'number' && v.exp > Date.now() ? v : null;
  } catch { return null; }
}
const setCookie = (name, value, seconds) => name + '=' + value + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + seconds;
const clearCookie = (name) => name + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
function readCookie(req, name) {
  const h = req.headers.cookie || '';
  for (const part of h.split(';')) { const i = part.indexOf('='); if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim(); }
  return '';
}
module.exports = { STATE_COOKIE, SESSION_COOKIE, STATE_SECONDS, SESSION_SECONDS, seal, unseal, setCookie, clearCookie, readCookie };
