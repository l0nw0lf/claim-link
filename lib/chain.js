// Shared helpers: the app wallet talks to Base Sepolia, trying several public RPCs in turn.
const { ethers } = require('ethers');
const { env } = require('./env');
const RPCS = () => (process.env.RPC_URLS ? process.env.RPC_URLS.split(',') : ['https://base-sepolia-rpc.publicnode.com', 'https://sepolia.base.org', 'https://base-sepolia.drpc.org']).map((s) => s.trim());
const NET = { chainId: 84532, name: 'base-sepolia' };
const wait = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timed out')), ms))]);
const ABI = [
  'function deposit(string name,uint64 expiry) payable returns (uint256)',
  'function claim(uint256 id,address recipient,bytes sig)',
  'function deposits(uint256) view returns (address sender,uint64 expiry,bool closed,uint256 amount,string name)',
  'event Deposited(uint256 indexed id,address indexed sender,string name,uint256 amount,uint64 expiry)',
];
// Runs fn(wallet, contractAddress) on each RPC until one works. Errors with .final stop the loop.
async function withWallet(contract, fn) {
  const k = env().walletKey, key = k.startsWith('0x') ? k : '0x' + k;
  let last = 'No network connection worked.';
  for (const url of RPCS()) {
    try {
      const wallet = new ethers.Wallet(key, new ethers.providers.JsonRpcProvider(url, NET));
      return await fn(wallet, new ethers.Contract(contract, ABI, wallet));
    } catch (e) {
      if (e && e.final) throw e;
      last = String((e && (e.reason || e.message)) || e).slice(0, 160);
      console.error('rpc attempt failed', url, last);
    }
  }
  const err = new Error(last); err.exhausted = true; throw err;
}
const stop = (status, error, extra) => { const e = new Error(error); e.final = true; e.status = status; e.body = Object.assign({ error }, extra || {}); return e; };
module.exports = { ethers, RPCS, wait, ABI, withWallet, stop };
