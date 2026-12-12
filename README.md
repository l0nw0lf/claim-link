# Claim Link

Send test ETH to a GitHub name. Only the person who signs in as that name can collect it.

Live app: https://claim-link-one.vercel.app
Network: Base Sepolia (test ETH only, nothing here is audited)

## How it works

1. **Send.** A visitor types a GitHub name and an amount (up to 0.002 test ETH). The app server uses its own wallet to deposit the funds into the escrow contract. The visitor needs no wallet.
2. **Sign in.** The named owner opens the claim link and signs in with GitHub (read-only, no token stored).
3. **Collect.** The owner pastes any wallet address. The server checks that the signed-in GitHub name matches the deposit, signs an approval, and submits the claim. The contract pays out only with that signed approval.

Trust model: the contract does not check GitHub itself. It trusts one approval signature from the app wallet, so you trust this server for that step.

## Contract

`contracts/ClaimEscrow.sol` (Solidity 0.8.24, compiled with solc 0.8.26). Deployed on Base Sepolia at
`0x55C6F0b879679666483A3B60f7435588853B41B3`
https://sepolia.basescan.org/address/0x55C6F0b879679666483A3B60f7435588853B41B3

- `deposit(name, expiry)` holds ETH for a GitHub name (max 0.05 ETH, expiry within 30 days)
- `claim(id, recipient, sig)` pays `recipient` when `sig` is the app's approval for that exact id, name and recipient
- `refund(id)` lets the sender take back an expired deposit

## Project layout

- `public/index.html` the single-page app
- `api/send.js` deposits for a name (app wallet pays)
- `api/collect.js` checks the GitHub sign-in, signs the approval, submits the claim
- `api/github/start.js`, `api/github/callback.js` GitHub sign-in (signed cookie, 30 minutes)
- `api/deploy.js` owner-only, one-time contract deployment
- `api/session.js`, `api/authorize.js`, `api/ticket.js`, `api/claim.js` session info and the older ticket link flow
- `lib/` shared helpers

## Environment variables (set in Vercel, never committed)

`SESSION_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `PROVER_WALLET_KEY` (a test-only wallet), `RUN_CODE`, `SITE_URL`, `CONTRACT_ADDRESS`. Optional: `OWNER_GITHUB`, `RPC_URLS`.

## Limits

Test network only. Sends are capped and rate limited. The app wallet pays all fees, so it must hold test ETH. Deposits stay open for 7 days.
