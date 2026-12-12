// Step 1: check the claim link, then send the visitor to GitHub.
const crypto = require('crypto');
const { env, signInReady, signerAddress } = require('../../lib/env');
const { readTicket } = require('../../lib/ticket');
const { STATE_COOKIE, SESSION_COOKIE, STATE_SECONDS, seal, setCookie, clearCookie } = require('../../lib/session');
module.exports = (req, res) => {
  const { siteUrl, clientId } = env();
  const back = (why) => { res.statusCode = 302; res.setHeader('Location', siteUrl + '/?github=' + why); res.end(); };
  if (!signInReady()) return back('failed');
  const t = String(req.query.t || ''), c = String(req.query.c || ''), d = req.query.deploy === '1' ? '1' : '';
  if (d) { /* owner setup: no claim needed */ }
  else if (c) { if (!/^\d{1,9}$/.test(c)) return back('badticket'); }
  else { const r = readTicket(t, signerAddress()); if (!r.ok || r.expired) return back('badticket'); }
  const state = crypto.randomBytes(24).toString('base64url');
  const url = new URL('https://github.com/login/oauth/authorize');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', siteUrl + '/api/github/callback');
  url.searchParams.set('state', state);
  url.searchParams.set('allow_signup', 'false');   // no scope: read-only public information
  res.setHeader('Set-Cookie', [setCookie(STATE_COOKIE, seal('state', { state, t, c, d }, STATE_SECONDS), STATE_SECONDS), clearCookie(SESSION_COOKIE)]);
  res.statusCode = 302; res.setHeader('Location', url.toString()); res.end();
};
