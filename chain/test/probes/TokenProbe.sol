// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IConfidentialToken} from "../../src/interfaces/IConfidentialToken.sol";

/// @notice Test-only probe. Caller is always the token owner; returns can only
/// go back to that owner. Do not deploy this as an application escrow.
contract TokenProbe is ZamaBscConfig {
    IConfidentialToken public immutable token;
    mapping(address => euint64) private outstanding;
    mapping(address => bool) private entered;
    mapping(bytes32 => bool) private used;

    error ReentrantProbeCall();
    error NoOutstandingDeposit();

    constructor(IConfidentialToken token_) {
        require(
            block.chainid == 31337
                || (block.chainid == 97 && address(token_) == 0xbD875FBC6048461f703691793049Da082CeF9e78)
        );
        token = token_;
    }

    function fund(externalEuint64 encryptedAmount, bytes calldata proof) external returns (euint64 received) {
        if (entered[msg.sender]) revert ReentrantProbeCall();
        entered[msg.sender] = true;
        bytes32 handle = externalEuint64.unwrap(encryptedAmount);
        require(proof.length > 0 && !used[handle]);
        used[handle] = true;
        euint64 amount = FHE.fromExternal(encryptedAmount, proof);
        FHE.allowTransient(amount, address(token));
        received = token.confidentialTransferFrom(msg.sender, address(this), amount);
        if (FHE.isInitialized(outstanding[msg.sender])) {
            outstanding[msg.sender] = FHE.add(outstanding[msg.sender], received);
        } else {
            outstanding[msg.sender] = FHE.add(received, uint64(0));
        }
        FHE.allowThis(outstanding[msg.sender]);
        FHE.allow(outstanding[msg.sender], msg.sender);
        FHE.allow(received, msg.sender);
        entered[msg.sender] = false;
    }

    function recover() external returns (euint64 returned) {
        if (entered[msg.sender]) revert ReentrantProbeCall();
        if (!FHE.isInitialized(outstanding[msg.sender])) revert NoOutstandingDeposit();
        entered[msg.sender] = true;
        euint64 amount = outstanding[msg.sender];
        FHE.allowTransient(amount, address(token));
        returned = token.confidentialTransfer(msg.sender, amount);
        outstanding[msg.sender] = FHE.sub(amount, returned);
        FHE.allowThis(outstanding[msg.sender]);
        FHE.allow(outstanding[msg.sender], msg.sender);
        FHE.allow(returned, msg.sender);
        entered[msg.sender] = false;
    }

    function receiptOf(address owner) external view returns (euint64) {
        require(msg.sender == owner && FHE.isAllowed(outstanding[owner], msg.sender), "not authorized");
        return outstanding[owner];
    }
}

