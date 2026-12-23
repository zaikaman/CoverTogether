// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Funding} from "./Funding.sol";
import {Purpose, Phase} from "./PaymentTypes.sol";
import {FHE, ebool, euint8} from "@fhevm/solidity/lib/FHE.sol";

abstract contract Proofs is Funding {
    Purpose private pending;
    bytes32 private handle;

    function pendingProof() external view returns (Purpose, uint64, bytes32) {
        return (pending, version, handle);
    }

    function request(Purpose purpose, ebool result) internal {
        ebool derived = FHE.select(FHE.randEbool(), result, result);
        record(purpose, ebool.unwrap(FHE.makePubliclyDecryptable(derived)));
    }

    function payoutProof(euint8 code) internal {
        record(Purpose.Payout, euint8.unwrap(FHE.makePubliclyDecryptable(code)));
    }

    function record(Purpose purpose, bytes32 h) internal {
        require(pending == Purpose.None);
        pending = purpose;
        handle = h;
        emit ProofRequested(version, purpose, h);
    }

    function consume(Purpose p, uint64 v, bytes calldata result, bytes calldata proof) internal returns (uint256 code) {
        require(p != Purpose.None && pending == p && v == version - 1 && result.length == 32);
        require(
            (p == Purpose.Readiness && phase == Phase.Readiness) || (p == Purpose.Decision && phase == Phase.Verifying)
                || (p == Purpose.Payout && phase == Phase.Paying) || (p == Purpose.Closure && phase == Phase.Returning)
        );
        if (p == Purpose.Decision || p == Purpose.Readiness) require(block.timestamp < bill.deadline);
        code = abi.decode(result, (uint256));
        require(code <= (p == Purpose.Payout ? 2 : p == Purpose.Decision && bill.policyVersion == 3 ? 3 : 1));
        bytes32[] memory ordered = new bytes32[](1);
        ordered[0] = handle;
        FHE.checkSignatures(ordered, result, proof);
        clearProof();
    }

    function clearProof() internal {
        delete handle;
        delete pending;
    }
}
