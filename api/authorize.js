// Signs an approval so the signed-in GitHub owner can collect a deposit from the contract.
const { ethers } = require('ethers');
const { env } = require('../lib/env');
const { makeProvider } = require('../lib/primus');
const { contractAddress, ABI, approvalHash } = require('../lib/escrow');
const { SESSION_COOKIE, unseal, readCookie } = require('../lib/session');
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use the button on the page.' });
  const E = env(), contract = contractAddress();
  if (!E.walletKey || !contract) return res.status(503).json({ error: 'Claims are not set up yet.' });
  if (req.headers.origin !== E.siteUrl) return res.status(403).json({ error: 'Open Claim Link at its main address and try again.' });
  const session = unseal('session', readCookie(req, SESSION_COOKIE));
  if (!session) return res.status(401).json({ error: 'Your GitHub sign-in expired. Sign in again.' });
  const body = req.body || {};
  const idStr = String(body.id || '');
  if (!/^\d{1,9}$/.test(idStr) || !ethers.utils.isAddress(String(body.recipient || ''))) return res.status(400).json({ error: 'Check the claim number and your wallet address.' });
  const recipient = ethers.utils.getAddress(body.recipient);
  try {
    const d = await new ethers.Contract(contract, ABI, makeProvider()).deposits(idStr);
    if (d.amount.isZero()) return res.status(404).json({ error: 'No deposit with that number.' });
    if (d.closed) return res.status(409).json({ error: 'This deposit was already collected or refunded.' });
    if (Number(d.expiry) * 1000 < Date.now()) return res.status(410).json({ error: 'This deposit has expired. The sender can take it back.' });
    if (d.name.toLowerCase() !== session.login.toLowerCase()) return res.status(403).json({ error: 'This deposit is for @' + d.name + ". You are signed in as @" + session.login + '.' });
    const wallet = new ethers.Wallet(E.walletKey.startsWith('0x') ? E.walletKey : '0x' + E.walletKey);
    const signature = await wallet.signMessage(ethers.utils.arrayify(approvalHash(contract, idStr, d.name, recipient)));
    return res.status(200).json({ signature, id: idStr, recipient, contract });
  } catch (e) {
    console.error('authorize failed', String(e && e.message).slice(0, 300));
    return res.status(502).json({ error: 'Could not read the deposit from the network. Try again.' });
  }
};
