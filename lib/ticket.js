const crypto = require('crypto');
const { ethers } = require('ethers');
const { ticketMessage } = require('./message');
const NAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const AMOUNT_RE = /^(?:0\.\d{1,4}|[1-9]\d{0,2}(?:\.\d{1,4})?)$/;
const MAX_AMOUNT = 0.01;   // test ETH only: tiny on purpose
const TTL_MS = 24 * 3600 * 1000;
function validInput(to, amount) {
  if (!NAME_RE.test(to)) return 'Enter a GitHub name, like octocat.';
  if (!AMOUNT_RE.test(amount) || !(Number(amount) > 0) || Number(amount) > MAX_AMOUNT) return 'Enter a test amount between 0.0001 and ' + MAX_AMOUNT + '.';
  return '';
}
async function makeTicket(wallet, to, amount) {
  const t = { to, amount, exp: String(Date.now() + TTL_MS), nonce: crypto.randomBytes(8).toString('hex') };
  t.sig = await wallet.signMessage(ticketMessage(t));
  return Buffer.from(JSON.stringify(t)).toString('base64url');
}
// Returns { ok, ticket, id, reason }. "ok" only when the signature is this app's and it has not expired.
function readTicket(str, signer) {
  let t;
  try { t = JSON.parse(Buffer.from(String(str || ''), 'base64url').toString()); } catch { return { ok: false, reason: 'The claim link is not valid.' }; }
  if (!t || typeof t.to !== 'string' || typeof t.amount !== 'string' || typeof t.exp !== 'string' || typeof t.nonce !== 'string' || typeof t.sig !== 'string') return { ok: false, reason: 'The claim link is not valid.' };
  if (validInput(t.to, t.amount)) return { ok: false, reason: 'The claim link is not valid.' };
  let sigOk = false;
  try { sigOk = ethers.utils.verifyMessage(ticketMessage(t), t.sig).toLowerCase() === String(signer).toLowerCase(); } catch { sigOk = false; }
  const id = crypto.createHash('sha256').update(t.sig).digest('hex').slice(0, 16);
  const expired = !(Number(t.exp) > Date.now());
  return { ok: sigOk, sigOk, expired, ticket: t, id, reason: sigOk ? '' : 'The claim link was not signed by this app.' };
}
module.exports = { validInput, makeTicket, readTicket };
