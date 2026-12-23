// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import {Proofs} from "./Proofs.sol";
import {Phase, Purpose} from "./PaymentTypes.sol";
import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";

abstract contract Sponsor is Proofs {
    function fundSponsor(externalEuint64 input, bytes calldata proof, uint256 nonce, bytes32 digest)
        external
        transition
    {
        require(msg.sender == sponsor && !sponsorReady && phase == Phase.Collecting && block.timestamp < bill.cutoff);
        require(digest == termsHash && proof.length != 0 && !nonces[msg.sender][nonce]);
        nonces[msg.sender][nonce] = true;
        mark(input);
        phase = Phase.Readiness;
        request(Purpose.Readiness, accept(4, FHE.fromExternal(input, proof), FHE.asEuint64(0)));
    }

    function matchCap(uint64 cost, euint64 ordinary, uint8 index) internal returns (euint64) {
        if (eligiblePlans & (1 << index) == 0) return FHE.asEuint64(0);
        uint64 threshold = uint64((uint256(cost) * 7 + 9) / 10);
        return FHE.select(FHE.ge(ordinary, threshold), slots[4].backing, FHE.asEuint64(0));
    }
}
