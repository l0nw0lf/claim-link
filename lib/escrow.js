const { ethers } = require('ethers');
const CHAIN_ID = 84532;
const read = () => (process.env.CONTRACT_ADDRESS || '').trim();
const contractAddress = () => { const a = read(); return ethers.utils.isAddress(a) ? ethers.utils.getAddress(a) : ''; };
const ABI = ['function deposits(uint256) view returns (address sender,uint64 expiry,bool closed,uint256 amount,string name)'];
function approvalHash(contract, id, name, recipient) {
  return ethers.utils.solidityKeccak256(['string', 'uint256', 'address', 'uint256', 'string', 'address'], ['ClaimEscrow v1', CHAIN_ID, contract, id, name, recipient]);
}
module.exports = { CHAIN_ID, contractAddress, ABI, approvalHash };
