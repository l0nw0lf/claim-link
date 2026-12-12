// The signed-in owner collects a deposit to any address they paste. The app signs the approval and pays the fee.
const { env } = require('../lib/env');
const { contractAddress, approvalHash } = require('../lib/escrow');
const { ethers, wait, withWallet, stop } = require('../lib/chain');
const { SESSION_COOKIE, unseal, readCookie } = require('../lib/session');
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use the button on the page.' });
  const E = env(), contract = contractAddress();
  if (!E.walletKey || !contract) return res.status(503).json({ error: 'Collecting is not set up yet.' });
  if (req.headers.origin !== E.siteUrl) return res.status(403).json({ error: 'Open Claim Link at its main address and try again.' });
  const session = unseal('session', readCookie(req, SESSION_COOKIE));
  if (!session) return res.status(401).json({ error: 'Your GitHub sign-in expired. Sign in again.' });
  const b = req.body || {}, idStr = String(b.id || '');
  if (!/^\d{1,9}$/.test(idStr) || !ethers.utils.isAddress(String(b.recipient || '')) || /^0x0{40}$/i.test(b.recipient)) return res.status(400).json({ error: 'Paste a valid wallet address (starts with 0x).' });
  const recipient = ethers.utils.getAddress(b.recipient);
  try {
    const out = await withWallet(contract, async (wallet, c) => {
      const d = await wait(c.deposits(idStr), 15000);
      if (d.amount.isZero()) throw stop(404, 'No deposit with that number.');
      if (d.closed) throw stop(409, 'This deposit was already collected or taken back.');
      if (Number(d.expiry) * 1000 < Date.now()) throw stop(410, 'This deposit has expired. The sender can take it back.');
      if (d.name.toLowerCase() !== session.login.toLowerCase()) throw stop(403, 'This deposit is for @' + d.name + '. You are signed in as @' + session.login + '.');
      const sig = await wallet.signMessage(ethers.utils.arrayify(approvalHash(contract, idStr, d.name, recipient)));
      const tx = await wait(c.claim(idStr, recipient, sig, { gasLimit: 250000 }), 40000);
      try { await wait(tx.wait(), 60000); } catch (e) { throw stop(202, 'Sent, but not confirmed yet. Check your wallet in a minute.', { tx: tx.hash }); }
      return { tx: tx.hash, amount: ethers.utils.formatEther(d.amount) };
    });
    return res.status(200).json({ ok: true, tx: out.tx, amount: out.amount, recipient });
  } catch (e) {
    if (e.final) return res.status(e.status).json(e.body);
    console.error('collect failed', String(e && e.message).slice(0, 200));
    return res.status(502).json({ error: 'The network is busy. Try again in a minute.' });
  }
};
