// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FHE, euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";

library SmartSplit {
    function swap(euint64[4] memory a, uint256 i, uint256 j) private {
        (a[i], a[j]) = (FHE.min(a[i], a[j]), FHE.max(a[i], a[j]));
    }

    // All four operands have already been bounded at acceptance.
    function level(euint64[4] memory caps, uint64 price) internal returns (euint64 best, ebool covered) {
        euint64 target;
        (best, target) = levelFor(caps, FHE.asEuint64(price));
        covered = FHE.eq(target, price);
    }

    function levelFor(euint64[4] memory caps, euint64 price) internal returns (euint64 best, euint64 target) {
        euint64[4] memory a;
        for (uint256 i; i < 4; i++) {
            a[i] = caps[i];
        }
        swap(a, 0, 1);
        swap(a, 2, 3);
        swap(a, 0, 2);
        swap(a, 1, 3);
        swap(a, 1, 2);
        euint64 sum = FHE.add(FHE.add(a[0], a[1]), FHE.add(a[2], a[3]));
        target = FHE.min(sum, price);
        best = FHE.div(target, 4);
        euint64 prefix = a[0];
        for (uint64 k = 1; k < 4; k++) {
            euint64 left = FHE.sub(target, FHE.min(target, prefix));
            best = FHE.max(best, k == 3 ? left : FHE.div(left, 4 - k));
            if (k < 3) prefix = FHE.add(prefix, a[k]);
        }
    }

    function allocate(euint64[4] memory caps, uint64 price, euint64 best, ebool covered)
        internal
        returns (euint64[4] memory charges)
    {
        return allocateFor(caps, FHE.asEuint64(price), best, covered);
    }

    function allocateFor(euint64[4] memory caps, euint64 remaining, euint64 best, ebool covered)
        internal
        returns (euint64[4] memory charges)
    {
        euint64 zero = FHE.asEuint64(0);
        for (uint256 i; i < 4; i++) {
            charges[i] = FHE.min(caps[i], best);
            remaining = FHE.sub(remaining, charges[i]);
        }
        for (uint256 i; i < 4; i++) {
            ebool extra = FHE.and(FHE.gt(remaining, 0), FHE.lt(charges[i], caps[i]));
            euint64 unit = FHE.select(extra, FHE.asEuint64(1), zero);
            charges[i] = FHE.select(covered, FHE.add(charges[i], unit), zero);
            remaining = FHE.sub(remaining, unit);
        }
    }
}
