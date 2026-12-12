const { ethers } = require('ethers');

const CHAIN_ID = 84532;
const RPC_URL = 'https://sepolia.base.org';

function withTimeout(promise, ms, label) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label + ' timed out')), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

// The Primus tool can only be started once per running server: starting it
// again times out. So keep the first one and reuse it.
let started = null;

function startPrimus(wallet) {
  if (!started) {
    const { PrimusNetwork } = require('@primuslabs/network-core-sdk');
    const primus = new PrimusNetwork();
    started = withTimeout(primus.init(wallet, CHAIN_ID), 40000, 'Primus start').then(() => primus);
    started.catch(() => { started = null; });
  }
  return started;
}

function makeProvider() {
  return new ethers.providers.JsonRpcProvider(RPC_URL);
}

function describe(error) {
  return {
    code: error && error.code ? String(error.code) : null,
    message: String((error && error.message) || error).slice(0, 400),
  };
}

module.exports = { ethers, makeProvider, startPrimus, withTimeout, describe };
