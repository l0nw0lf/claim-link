// Step 2: GitHub sends the visitor back. Read who signed in, then forget the token.
const { env, signInReady } = require('../../lib/env');
const { STATE_COOKIE, SESSION_COOKIE, SESSION_SECONDS, seal, unseal, setCookie, clearCookie, readCookie } = require('../../lib/session');
module.exports = async (req, res) => {
  const { siteUrl, clientId, clientSecret } = env();
  const saved = unseal('state', readCookie(req, STATE_COOKIE));
  const done = (result, extra) => {
    const cookies = [clearCookie(STATE_COOKIE)].concat(extra || []);
    res.setHeader('Set-Cookie', cookies);
    res.statusCode = 302;
    res.setHeader('Location', siteUrl + '/?' + (saved && saved.d ? 'deploy=1&' : saved && saved.c ? 'c=' + encodeURIComponent(saved.c) + '&' : saved && saved.t ? 't=' + encodeURIComponent(saved.t) + '&' : '') + 'github=' + result + '#claim');
    res.end();
  };
  if (!signInReady()) return done('failed');
  if (req.query.error) return done('cancelled');
  const code = String(req.query.code || '');
  if (!code || !saved || String(req.query.state || '') !== saved.state) return done('failed');
  try {
    const tr = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: siteUrl + '/api/github/callback' }),
      signal: AbortSignal.timeout(10000),
    });
    const token = (await tr.json()).access_token;
    if (typeof token !== 'string' || !token) return done('failed');
    const ur = await fetch('https://api.github.com/user', {
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'User-Agent': 'ClaimLink' },
      signal: AbortSignal.timeout(10000),
    });
    const user = ur.ok ? await ur.json() : null;
    if (!user || typeof user.login !== 'string' || !/^[A-Za-z0-9-]{1,39}$/.test(user.login) || !Number.isInteger(user.id)) return done('failed');
    return done('ok', [setCookie(SESSION_COOKIE, seal('session', { login: user.login, githubId: user.id }, SESSION_SECONDS), SESSION_SECONDS)]);
  } catch { return done('failed'); }
};
