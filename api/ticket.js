// Creates a signed claim ticket for a GitHub name. No money moves.
const { ethers } = require('ethers');
const { env } = require('../lib/env');
const { validInput, makeTicket } = require('../lib/ticket');
let last = 0;
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use the form on the page.' });
  const { walletKey, siteUrl } = env();
  if (!walletKey) return res.status(503).json({ error: 'Tickets are not set up yet.' });
  if (req.headers.origin && req.headers.origin !== siteUrl) return res.status(403).json({ error: 'Open Claim Link at its main address and try again.' });
  const to = String((req.body || {}).to || '').trim().replace(/^@/, '');
  const amount = String((req.body || {}).amount || '').trim();
  const bad = validInput(to, amount);
  if (bad) return res.status(400).json({ error: bad });
  if (Date.now() - last < 2000) return res.status(429).json({ error: 'Slow down for a moment and try again.' });
  last = Date.now();
  let wallet;
  try { wallet = new ethers.Wallet(walletKey.startsWith('0x') ? walletKey : '0x' + walletKey); } catch { return res.status(503).json({ error: 'The signing wallet is not set up correctly.' }); }
  const ticket = await makeTicket(wallet, to, amount);
  return res.status(200).json({ ticket, link: siteUrl + '/?t=' + ticket, to, amount });
};
