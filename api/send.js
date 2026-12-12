// Sends test ETH into the escrow for a GitHub name, paid by the app wallet. No visitor wallet needed.
const { env } = require('../lib/env');
const { contractAddress } = require('../lib/escrow');
const { ethers, wait, withWallet, stop } = require('../lib/chain');
const NAME_RE = /^[a-z0-9](?:[a-z0-9-]{0,38})$/;
const MAX = '0.002', GAP_MS = 15000, DAYS = 7;
let last = 0;
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use the button on the page.' });
  const E = env(), contract = contractAddress();
  if (!E.walletKey || !contract) return res.status(503).json({ error: 'Sending is not set up yet.' });
  if (req.headers.origin !== E.siteUrl) return res.status(403).json({ error: 'Open Claim Link at its main address and try again.' });
  const name = String((req.body || {}).name || '').trim().replace(/^@/, '').toLowerCase();
  const amount = String((req.body || {}).amount || '').trim();
  if (!NAME_RE.test(name)) return res.status(400).json({ error: 'Enter a GitHub name, like octocat.' });
  if (!/^\d*\.?\d{1,6}$/.test(amount) || !(Number(amount) > 0) || Number(amount) > Number(MAX)) return res.status(400).json({ error: 'Enter an amount above 0 and up to ' + MAX + ' test ETH.' });
  if (Date.now() - last < GAP_MS) return res.status(429).json({ error: 'Please wait a few seconds and try again.' });
  last = Date.now();
  try {
    const out = await withWallet(contract, async (wallet, c) => {
      const value = ethers.utils.parseEther(amount);
      const bal = await wait(wallet.getBalance(), 15000);
      if (bal.lt(value.add(ethers.utils.parseEther('0.0003')))) throw stop(503, 'The demo wallet is low on test ETH. Ask the owner to top it up.');
      const tx = await wait(c.deposit(name, Math.floor(Date.now() / 1000) + DAYS * 86400, { value, gasLimit: 300000 }), 40000);
      let rc;
      try { rc = await wait(tx.wait(), 60000); } catch (e) { throw stop(202, 'Sent, but not confirmed yet. Try the link again in a minute.', { tx: tx.hash }); }
      let id = null;
      for (const l of rc.logs) { try { const p = c.interface.parseLog(l); if (p.name === 'Deposited') id = p.args.id.toString(); } catch (e) {} }
      if (!id) throw stop(502, 'Sent, but the claim number was not found.', { tx: tx.hash });
      return { id, tx: tx.hash };
    });
    return res.status(200).json({ id: out.id, tx: out.tx, name, amount, link: E.siteUrl + '/?c=' + out.id });
  } catch (e) {
    if (e.final) return res.status(e.status).json(e.body);
    console.error('send failed', String(e && e.message).slice(0, 200));
    return res.status(502).json({ error: 'The network is busy. Try again in a minute.' });
  }
};
