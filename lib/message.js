// The exact text that is signed. The page builds the same lines in the browser.
function ticketMessage(t) {
  return ['ClaimLink ticket v1', 'to: github:' + t.to, 'amount: ' + t.amount + ' ETH', 'expires: ' + t.exp, 'nonce: ' + t.nonce].join('\n');
}
function receiptMessage(r) {
  return [
    'ClaimLink receipt v1',
    'to: github:' + r.to,
    'amount: ' + r.amount + ' ETH',
    'ticket: ' + r.ticketId,
    'expires: ' + r.exp,
    'proved_name: github:' + r.provedName,
    'decision: ' + r.decision,
    'task: ' + r.taskId,
    'proof_time: ' + r.proofTime,
    'signer: ' + r.signer,
  ].join('\n');
}
module.exports = { ticketMessage, receiptMessage };
