const { ethers } = require('ethers');
const read = (n) => (process.env[n] || '').trim();
const env = () => ({
  siteUrl: (read('SITE_URL') || 'https://claim-link.vercel.app').replace(/\/+$/, ''),
  clientId: read('GITHUB_CLIENT_ID'),
  clientSecret: read('GITHUB_CLIENT_SECRET'),
  sessionSecret: read('SESSION_SECRET'),
  walletKey: read('PROVER_WALLET_KEY'),
  runCode: read('RUN_CODE'),
});
const signInReady = () => { const e = env(); return Boolean(e.clientId && e.clientSecret && e.sessionSecret.length >= 32); };
function signerAddress() {
  const k = env().walletKey;
  if (!k) return '';
  try { return new ethers.Wallet(k.startsWith('0x') ? k : '0x' + k).address; } catch { return ''; }
}
module.exports = { env, signInReady, signerAddress };
