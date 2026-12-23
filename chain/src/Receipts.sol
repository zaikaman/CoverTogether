// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PaymentTypes, Slot, Receipt} from "./PaymentTypes.sol";
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";

abstract contract Receipts is PaymentTypes {
    // Random selector gives every disclosure a distinct handle even for equal values.
    function disclose(euint64 value, address owner) private returns (euint64) {
        euint64 copy = FHE.select(FHE.randEbool(), value, value);
        FHE.allowThis(copy);
        FHE.allow(copy, owner);
        return copy;
    }

    function revise(uint8 i) internal {
        Slot storage s = slots[i];
        Receipt storage r = s.receipt;
        address owner = sourceOwner(i);
        r.revision++;
        r.deposited = disclose(FHE.add(FHE.add(s.backing, s.credit), s.returned), owner);
        // Only the residual above the ordinary ceiling can consume reserve.
        euint64 ordinaryUsed = i == 4 ? FHE.asEuint64(0) : FHE.min(s.charge, s.ordinary);
        r.ordinaryUsed = disclose(ordinaryUsed, owner);
        r.reserveUsed = disclose(i == 4 ? ordinaryUsed : FHE.sub(s.charge, ordinaryUsed), owner);
        r.charged = disclose(s.charge, owner);
        r.returned = disclose(s.returned, owner);
        r.outstanding = disclose(s.credit, owner);
        r.accepted = FHE.select(FHE.randEbool(), s.accepted, s.accepted);
        FHE.allowThis(r.accepted);
        FHE.allow(r.accepted, owner);
    }
}

