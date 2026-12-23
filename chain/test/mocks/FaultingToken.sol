// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FHE, euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {IConfidentialToken} from "../../src/interfaces/IConfidentialToken.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @dev Local fault injector only; it is not evidence of deployed token behavior.
contract FaultingToken is IConfidentialToken, ZamaBscConfig {
    mapping(address => euint64) private balances;
    mapping(address => mapping(address => uint48)) private operators;
    mapping(address => mapping(address => bool)) private revoked;
    bool public shouldRevert;
    address public blocked;
    uint64 private cap;

    function limitNextPull(uint64 amount) external {
        cap = amount;
    }

    function blockReturn(address who) external {
        blocked = who;
    }
    uint8 public deliveryPercent = 100;
    bool private callback;
    uint8 private targetSlot;
    uint64 private targetRevision;
    bool public reentryRejected;
    error OperatorExpired();
    error RejectedTransfer();

    function attemptRecoveryDuringTransfer(uint8 i, uint64 revision) external {
        targetSlot = i;
        targetRevision = revision;
        reentryRejected = false;
        callback = true;
    }

    function mint(address owner, uint64 amount) external {
        balances[owner] = FHE.asEuint64(amount);
        FHE.allowThis(balances[owner]);
        FHE.allow(balances[owner], owner);
    }

    function setFault(bool revertTransfer, uint8 percent) external {
        shouldRevert = revertTransfer;
        require(percent == 0 || percent == 50 || percent == 100);
        deliveryPercent = percent;
    }

    function setOperator(address operator, uint48 until) external {
        operators[msg.sender][operator] = until;
        revoked[msg.sender][operator] = false;
    }

    function isOperator(address holder, address operator) external view returns (bool) {
        return !revoked[holder][operator] && operators[holder][operator] >= block.timestamp;
    }

    function confidentialTransferFrom(address from, address to, euint64 amount) public returns (euint64 received) {
        if (shouldRevert || to == blocked) revert RejectedTransfer();
        if (callback) {
            callback = false;
            (bool ok,) = msg.sender.call(abi.encodeWithSignature("recover(uint8,uint64)", targetSlot, targetRevision));
            reentryRejected = !ok;
        }
        if (msg.sender != from && (revoked[from][msg.sender] || operators[from][msg.sender] < block.timestamp)) {
            revert OperatorExpired();
        }
        euint64 scaled = deliveryPercent == 100 ? amount : FHE.div(amount, 2);
        if (deliveryPercent == 0) scaled = FHE.asEuint64(0);
        if (cap != 0) {
            scaled = FHE.min(scaled, cap);
            delete cap;
        }
        ebool enough = FHE.ge(balances[from], scaled);
        received = FHE.select(enough, scaled, FHE.asEuint64(0));
        balances[from] = FHE.sub(balances[from], received);
        balances[to] = FHE.add(balances[to], received);
        FHE.allowThis(balances[from]);
        FHE.allowThis(balances[to]);
        FHE.allow(balances[from], from);
        FHE.allow(balances[to], to);
        FHE.allow(received, msg.sender);
    }

    function confidentialTransferFrom(address, address, externalEuint64, bytes calldata)
        external
        pure
        returns (euint64)
    {
        revert RejectedTransfer();
    }

    function confidentialTransfer(address to, euint64 amount) external returns (euint64) {
        return confidentialTransferFrom(msg.sender, to, amount);
    }

    function confidentialBalanceOf(address account) external view returns (euint64) {
        require(FHE.isAllowed(balances[account], msg.sender), "not authorized");
        return balances[account];
    }

    function symbol() external pure returns (string memory) {
        return "cUSDCMock";
    }

    function decimals() external pure returns (uint8) {
        return 6;
    }

    function paused() external pure returns (bool) {
        return false;
    }

    function observerCount() external pure returns (uint256) {
        return 0;
    }
}

