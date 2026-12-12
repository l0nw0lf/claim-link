// Owner-only, one-time: deploys the escrow contract using the app's own wallet.
const { ethers } = require('ethers');
const { env, signerAddress } = require('../lib/env');
const { contractAddress } = require('../lib/escrow');
const { SESSION_COOKIE, unseal, readCookie } = require('../lib/session');
const { abi, bytecode } = require('../lib/escrowcode');
const OWNER = (process.env.OWNER_GITHUB || 'l0nw0lf').trim().toLowerCase();
const RPCS = (process.env.RPC_URLS ? process.env.RPC_URLS.split(',') : ['https://base-sepolia-rpc.publicnode.com', 'https://sepolia.base.org', 'https://base-sepolia.drpc.org']).map((s) => s.trim());
const NET = { chainId: 84532, name: 'base-sepolia' };
const wait = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timed out')), ms))]);
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use the button on the page.' });
  const E = env();
  if (!E.walletKey) return res.status(503).json({ error: 'The app wallet is not set up yet.' });
  if (req.headers.origin !== E.siteUrl) return res.status(403).json({ error: 'Open Claim Link at its main address and try again.' });
  const session = unseal('session', readCookie(req, SESSION_COOKIE));
  if (!session) return res.status(401).json({ error: 'Sign in with GitHub first.' });
  if (session.login.toLowerCase() !== OWNER) return res.status(403).json({ error: 'Only the app owner can deploy.' });
  const existing = contractAddress();
  if (existing) return res.status(409).json({ error: 'A contract is already set up.', address: existing });
  if (ethers.utils.keccak256(bytecode) !== '0xca06a67a50ae55dd4fbc2cc5730c5021289f5e5a9c26ce61bd452bea3c90ce94') return res.status(500).json({ error: 'Contract code failed its checksum. Nothing was deployed.' });
  const key = E.walletKey.startsWith('0x') ? E.walletKey : '0x' + E.walletKey;
  let lastError = 'No network connection worked.', balanceSeen = null;
  for (const url of RPCS) {
    try {
      const provider = new ethers.providers.JsonRpcProvider(url, NET);
      const wallet = new ethers.Wallet(key, provider);
      const bal = await wait(provider.getBalance(wallet.address), 15000);
      balanceSeen = ethers.utils.formatEther(bal);
      if (bal.lt(ethers.utils.parseEther('0.0005'))) return res.status(402).json({ error: 'The app wallet has too little test ETH (' + balanceSeen + '). Send some Base Sepolia test ETH to ' + wallet.address + ' and try again.', wallet: wallet.address });
      const c = await wait(new ethers.ContractFactory(abi, bytecode, wallet).deploy(signerAddress(), { gasLimit: 1500000 }), 40000);
      try {
        await wait(c.deployTransaction.wait(), 90000);
      } catch (e) {
        return res.status(202).json({ address: c.address, pending: true, message: 'Sent, but not confirmed yet. Check the address on the explorer in a minute.' });
      }
      return res.status(200).json({ address: c.address, tx: c.deployTransaction.hash });
    } catch (e) {
      lastError = String((e && (e.reason || e.message)) || e).slice(0, 160);
      console.error('deploy attempt failed', url, lastError);
    }
  }
  return res.status(502).json({ error: 'Could not deploy: ' + lastError });
};
