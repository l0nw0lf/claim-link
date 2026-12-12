// Checks a claim: the owner must be signed in to GitHub as the ticket's name.
// If the name matches, one real proof of that public profile is run and checked.
const crypto = require('crypto');
const { ethers, makeProvider, startPrimus, withTimeout, describe } = require('../lib/primus');
const { env, signerAddress } = require('../lib/env');
const { readTicket } = require('../lib/ticket');
const { receiptMessage } = require('../lib/message');
const { SESSION_COOKIE, unseal, readCookie } = require('../lib/session');

const PATHS = { login: '$.login', id: '$.id' };
const WAIT_MS = 45 * 1000;
let busy = false;
let lastRun = 0;

const sha = (v) => crypto.createHash('sha256').update(String(v)).digest();
const sameCode = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
const parseJson = (raw) => { if (raw && typeof raw === 'object') return raw; try { return JSON.parse(raw); } catch { return null; } };

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use the button on the page.' });
  const E = env();
  if (!E.walletKey || E.runCode.length < 12 || !E.sessionSecret) return res.status(503).json({ error: 'Live claims are not set up yet.' });
  if (req.headers.origin !== E.siteUrl) return res.status(403).json({ error: 'Open Claim Link at its main address and try again.' });

  const body = req.body || {};
  const session = unseal('session', readCookie(req, SESSION_COOKIE));
  if (!session) return res.status(401).json({ error: 'Your GitHub sign-in expired. Sign in again.' });

  let wallet;
  try { wallet = new ethers.Wallet(E.walletKey.startsWith('0x') ? E.walletKey : '0x' + E.walletKey, makeProvider()); }
  catch { return res.status(503).json({ error: 'The proof wallet is not set up correctly.' }); }

  const tk = readTicket(body.ticket, wallet.address);
  if (!tk.ok) return res.status(400).json({ error: tk.reason });
  const t = tk.ticket;

  const base = { to: t.to, amount: t.amount, ticketId: tk.id, exp: t.exp, provedName: '', taskId: '', reportTxHash: '', proofTime: '', source: 'api.github.com', signer: wallet.address };
  const sign = async (r) => { r.signature = await wallet.signMessage(receiptMessage(r)); return r; };
  const checks = [{ name: 'Ticket signature', pass: tk.sigOk }, { name: 'Ticket not expired', pass: !tk.expired }];

  // Free answers first: nothing is proven when the claim cannot succeed.
  if (tk.expired) return res.status(200).json({ receipt: await sign({ ...base, decision: 'NOT CLAIMABLE', reason: 'This claim link has expired.', checks }) });
  if (session.login.toLowerCase() !== t.to.toLowerCase()) {
    return res.status(200).json({ receipt: await sign({ ...base, decision: 'NOT CLAIMABLE', reason: 'You are signed in as a different GitHub name than the one on this claim.', checks }) });
  }

  // A real claim: needs the reviewer code, because each proof spends test ETH.
  if (!sameCode(body.code || '', E.runCode)) return res.status(401).json({ error: 'Wrong reviewer code.' });
  if (busy) return res.status(429).json({ error: 'A proof is already running. Try again in a minute.' });
  if (Date.now() - lastRun < WAIT_MS) return res.status(429).json({ error: 'Please wait about 45 seconds between proofs.' });
  busy = true; lastRun = Date.now();

  const url = 'https://api.github.com/users/' + encodeURIComponent(session.login);
  let stage = 'starting', taskId = null;
  try {
    const primus = await startPrimus(wallet);
    stage = 'creating the task';
    const addr = { address: wallet.address };
    const task = await withTimeout(primus.submitTask(addr), 60000, 'Task creation');
    taskId = task.taskId;

    stage = 'proving the profile';
    const results = await primus.attest({
      ...addr, ...task,
      requests: [{ url, method: 'GET', header: { 'User-Agent': 'ClaimLink', Accept: 'application/vnd.github+json' }, body: '' }],
      responseResolves: [Object.keys(PATHS).map((k) => ({ keyName: k, parseType: 'json', parsePath: PATHS[k] }))],
    }, 90000);
    const first = results && results[0];
    if (!first || first.taskId !== task.taskId) throw new Error('No proof returned for this task.');

    stage = 'confirming on Base Sepolia';
    const confirmed = await withTimeout(primus.verifyAndPollTaskResult({ taskId: first.taskId, reportTxHash: first.reportTxHash }), 75000, 'Confirmation');
    const rec = Array.isArray(confirmed) ? (confirmed.find((r) => r && r.taskId === first.taskId) || {}).attestation : null;

    // Every check reads the confirmed on-chain record.
    const add = (name, pass) => checks.push({ name, pass: Boolean(pass) });
    const data = rec ? (parseJson(rec.data) || parseJson(first.attestation && first.attestation.data)) : null;
    const reqs = rec && Array.isArray(rec.request) ? rec.request : [];
    const list = rec && Array.isArray(rec.responseResolve) && rec.responseResolve[0] ? rec.responseResolve[0].oneUrlResponseResolve : null;
    add('Record found', rec);
    add('Source and fields', reqs.length === 1 && reqs[0].url === url && String(reqs[0].method).toUpperCase() === 'GET' && Array.isArray(list) && list.length === 2 &&
      Object.keys(PATHS).every((k) => list.some((x) => x.keyName === k && x.parsePath === PATHS[k])));
    add('Made for this signer', rec && String(rec.recipient).toLowerCase() === wallet.address.toLowerCase());
    const proofTime = rec && Number(rec.timestamp) < 1e12 ? Number(rec.timestamp) * 1000 : rec && Number(rec.timestamp);
    const nameOk = data && String(data.login).toLowerCase() === session.login.toLowerCase() && String(data.id) === String(session.githubId);
    add('Name and freshness', nameOk && proofTime && Date.now() - proofTime < 300000);

    const failed = checks.filter((c) => !c.pass);
    const r = {
      ...base, taskId: first.taskId, reportTxHash: first.reportTxHash || '', proofTime: String(proofTime || ''),
      provedName: nameOk ? session.login : '', checks,
      decision: failed.length ? 'NO DECISION' : 'CLAIMABLE',
      reason: failed.length ? 'A check failed: ' + failed.map((c) => c.name).join(', ') + '.' : '',
    };
    return res.status(200).json({ receipt: await sign(r) });
  } catch (error) {
    console.error('Claim failed', { stage, taskId, ...describe(error) });
    return res.status(502).json({ error: 'The proof stopped while ' + stage + '. No decision was made.', decision: 'NO DECISION', stage, taskId });
  } finally {
    busy = false;
  }
};
