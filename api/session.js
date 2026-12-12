const { env, signInReady, signerAddress } = require('../lib/env');
const { contractAddress } = require('../lib/escrow');
const { SESSION_COOKIE, unseal, clearCookie, readCookie } = require('../lib/session');
module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'DELETE') {
    if (req.headers.origin && req.headers.origin !== env().siteUrl) return res.status(403).json({ error: 'Not allowed.' });
    res.setHeader('Set-Cookie', clearCookie(SESSION_COOKIE));
    return res.status(200).json({ ok: true });
  }
  const s = unseal('session', readCookie(req, SESSION_COOKIE));
  res.status(200).json({ ready: signInReady() && Boolean(env().walletKey), signer: signerAddress(), contract: contractAddress(), user: s ? { login: s.login } : null });
};
