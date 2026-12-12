// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Test-network demo. Not audited. Holds ETH for a GitHub name until the owner
/// shows an approval signed by the app's attester wallet.
contract ClaimEscrow {
    address public immutable attester;
    uint256 public constant MAX_DEPOSIT = 0.05 ether;
    uint256 public nextId = 1;

    struct Deposit {
        address sender;
        uint64 expiry;
        bool closed;
        uint256 amount;
        string name; // lowercase GitHub name
    }
    mapping(uint256 => Deposit) public deposits;

    event Deposited(uint256 indexed id, address indexed sender, string name, uint256 amount, uint64 expiry);
    event Claimed(uint256 indexed id, address indexed recipient, uint256 amount);
    event Refunded(uint256 indexed id, address indexed sender, uint256 amount);

    constructor(address _attester) { require(_attester != address(0)); attester = _attester; }

    function deposit(string calldata name, uint64 expiry) external payable returns (uint256 id) {
        require(msg.value > 0 && msg.value <= MAX_DEPOSIT, "amount");
        require(bytes(name).length > 0 && bytes(name).length <= 39, "name");
        require(expiry > block.timestamp && expiry <= block.timestamp + 30 days, "expiry");
        id = nextId++;
        deposits[id] = Deposit(msg.sender, expiry, false, msg.value, name);
        emit Deposited(id, msg.sender, name, msg.value, expiry);
    }

    function approvalHash(uint256 id, address recipient) public view returns (bytes32) {
        Deposit storage d = deposits[id];
        return keccak256(abi.encodePacked("ClaimEscrow v1", block.chainid, address(this), id, d.name, recipient));
    }

    function claim(uint256 id, address recipient, bytes calldata sig) external {
        Deposit storage d = deposits[id];
        require(d.amount > 0 && !d.closed, "closed");
        require(block.timestamp <= d.expiry, "expired");
        require(recipient != address(0), "recipient");
        require(_recover(approvalHash(id, recipient), sig) == attester, "bad approval");
        d.closed = true;
        (bool ok, ) = recipient.call{value: d.amount}("");
        require(ok, "send failed");
        emit Claimed(id, recipient, d.amount);
    }

    function refund(uint256 id) external {
        Deposit storage d = deposits[id];
        require(d.amount > 0 && !d.closed, "closed");
        require(msg.sender == d.sender, "sender only");
        require(block.timestamp > d.expiry, "not expired");
        d.closed = true;
        (bool ok, ) = d.sender.call{value: d.amount}("");
        require(ok, "send failed");
        emit Refunded(id, d.sender, d.amount);
    }

    function _recover(bytes32 h, bytes calldata sig) internal pure returns (address) {
        require(sig.length == 65, "sig");
        bytes32 r; bytes32 s; uint8 v;
        assembly { r := calldataload(sig.offset) s := calldataload(add(sig.offset, 32)) v := byte(0, calldataload(add(sig.offset, 64))) }
        if (v < 27) v += 27;
        require(v == 27 || v == 28, "v");
        bytes32 eth = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", h));
        return ecrecover(eth, v, r, s);
    }
}
