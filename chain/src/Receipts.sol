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

    function revise(uint8 i, euint64 due) internal {
        Slot storage s = slots[i];
        Receipt storage r = s.receipt;
        address owner = bill.owners[i];
        r.revision++;
        r.deposited = disclose(FHE.add(FHE.add(s.backing, s.credit), s.returned), owner);
        r.charged = disclose(s.charge, owner);
        r.returned = disclose(s.returned, owner);
        r.outstanding = disclose(due, owner);
        r.accepted = FHE.select(FHE.randEbool(), s.accepted, s.accepted);
        FHE.allowThis(r.accepted);
        FHE.allow(r.accepted, owner);
    }
}

