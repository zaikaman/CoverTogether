// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Settlement} from "./Settlement.sol";
import {SmartSplit} from "./SmartSplit.sol";
import {FHE, euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";

abstract contract SafetyNet is Settlement {
    euint64 private best;
    euint64 private target;
    euint64 private gap;

    // Two fixed passes per layer, including when the residual or all reserves are zero.
    function computeLayer() internal returns (ebool covered) {
        euint64[4] memory caps;
        for (uint256 i; i < 4; i++) {
            caps[i] = stage < 2 ? slots[i].ordinary : slots[i].reserve;
        }
        if (stage == 0 || stage == 2) {
            (best, target) = SmartSplit.levelFor(caps, stage == 0 ? FHE.asEuint64(bill.price) : gap);
            FHE.allowThis(best);
            FHE.allowThis(target);
        } else {
            // Provisional charges are never disclosed or applied unless payout succeeds.
            euint64[4] memory layer = SmartSplit.allocateFor(caps, target, best, FHE.asEbool(true));
            for (uint256 i; i < 4; i++) {
                provisional[i] = stage == 1 ? layer[i] : FHE.add(provisional[i], layer[i]);
                FHE.allowThis(provisional[i]);
            }
            if (stage == 1) {
                gap = FHE.sub(FHE.asEuint64(bill.price), target);
                FHE.allowThis(gap);
            } else {
                covered = FHE.eq(target, gap);
            }
        }
    }
}
