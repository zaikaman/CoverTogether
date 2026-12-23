// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Settlement} from "./Settlement.sol";
import {SmartSplit} from "./SmartSplit.sol";
import {FHE, euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";

abstract contract SafetyNet is Settlement {
    euint64 private best;
    euint64 private target;
    euint64 private gap;

    function permittedReserve(uint256 i, uint256 rank) internal returns (euint64) {
        return FHE.select(FHE.and(consents[i][rank], choices.reserveAllowed[rank]), slots[i].reserve, FHE.asEuint64(0));
    }

    // Two fixed passes per layer, including when the residual or all reserves are zero.
    function computeLayer(uint8 pass) internal returns (ebool covered) {
        euint64[4] memory caps;
        for (uint256 i; i < 4; i++) {
            caps[i] = pass < 2
                ? slots[i].ordinary
                : bill.policyVersion == 2 ? slots[i].reserve : permittedReserve(i, selected - 1);
        }
        if (pass == 0 || pass == 2) {
            (best, target) = SmartSplit.levelFor(caps, pass == 0 ? FHE.asEuint64(price()) : gap);
            FHE.allowThis(best);
            FHE.allowThis(target);
        } else {
            // Provisional charges are never disclosed or applied unless payout succeeds.
            euint64[4] memory layer = SmartSplit.allocateFor(caps, target, best, FHE.asEbool(true));
            for (uint256 i; i < 4; i++) {
                provisional[i] = pass == 1 ? layer[i] : FHE.add(provisional[i], layer[i]);
                FHE.allowThis(provisional[i]);
            }
            if (pass == 1) {
                gap = FHE.sub(FHE.asEuint64(price()), target);
                if (sponsor != address(0)) {
                    provisional[4] = FHE.min(gap, matchCap(price(), target, selected == 0 ? 0 : selected - 1));
                    FHE.allowThis(provisional[4]);
                    gap = FHE.sub(gap, provisional[4]);
                }
                FHE.allowThis(gap);
            } else {
                covered = FHE.eq(target, gap);
            }
        }
    }
}
