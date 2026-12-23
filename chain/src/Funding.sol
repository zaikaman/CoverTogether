// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Receipts} from "./Receipts.sol";
import {Phase, Slot, MAX_FIELD} from "./PaymentTypes.sol";
import {IConfidentialToken} from "./interfaces/IConfidentialToken.sol";
import {FHE, euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";

abstract contract Funding is Receipts {
    mapping(bytes32 => bool) private used;
    mapping(address => mapping(uint256 => bool)) internal nonces;
    uint8 internal submitted;
    bool internal changed;

    function commit(externalEuint64[2] calldata inputs, bytes calldata proof, uint256 nonce, bytes32 digest)
        external
        transition
    {
        require(bill.policyVersion == 2);
        uint8 i = authorize(proof, nonce, digest);
        for (uint256 j; j < 2; j++) {
            mark(inputs[j]);
        }
        accept(i, FHE.fromExternal(inputs[0], proof), FHE.fromExternal(inputs[1], proof));
    }

    function mark(externalEuint64 input) internal {
        bytes32 h = externalEuint64.unwrap(input);
        require(h != 0 && !used[h]);
        used[h] = true;
    }

    function authorize(bytes calldata proof, uint256 nonce, bytes32 digest) internal returns (uint8 i) {
        require(sponsorReady && phase == Phase.Collecting && block.timestamp < bill.cutoff && digest == termsHash);

        while (i < 4 && bill.owners[i] != msg.sender) i++;
        require(i < 4 && !nonces[msg.sender][nonce]);
        require(proof.length != 0);
        if (choices.quoteExpiry != 0) require(submitted & uint8(1 << i) == 0);
        nonces[msg.sender][nonce] = true;

        submitted |= uint8(1 << i);
        changed = true;
    }

    function accept(uint8 i, euint64 value, euint64 reserve) internal returns (ebool exact) {
        Slot storage s = slots[i];
        euint64 zero = FHE.asEuint64(0);
        ebool eligible = FHE.and(FHE.not(s.accepted), FHE.eq(s.credit, 0));
        eligible = FHE.and(eligible, FHE.and(FHE.le(value, MAX_FIELD), FHE.le(reserve, MAX_FIELD)));
        if (i == 4) eligible = FHE.and(eligible, FHE.gt(value, 0));
        // Reserve space for a full next deposit in the cumulative receipt.
        eligible = FHE.and(eligible, FHE.le(s.returned, type(uint64).max - 2 * MAX_FIELD));
        euint64 pull = FHE.add(FHE.select(eligible, value, zero), FHE.select(eligible, reserve, zero));
        FHE.allowTransient(pull, bill.asset);
        euint64 received = IConfidentialToken(bill.asset).confidentialTransferFrom(msg.sender, address(this), pull);
        require(FHE.isInitialized(received));
        exact = FHE.and(eligible, FHE.eq(received, pull));
        s.ordinary = FHE.select(exact, value, s.ordinary);
        s.reserve = FHE.select(exact, reserve, s.reserve);
        FHE.allowThis(s.ordinary);
        FHE.allowThis(s.reserve);
        s.backing = FHE.select(exact, received, s.backing);
        s.accepted = FHE.or(s.accepted, exact);
        s.credit = FHE.add(s.credit, FHE.select(exact, zero, received));
        FHE.allowThis(s.backing);
        FHE.allowThis(s.accepted);
        FHE.allowThis(s.credit);
        revise(i);
    }
}
