// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PaymentFixture} from "./fixtures/PaymentFixture.sol";
import {Receipt as OwnerReceipt} from "../src/PaymentTypes.sol";
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";

contract ReceiptAccessTest is PaymentFixture {
    function testDenied() public {
        fund();
        vm.prank(t.owners[0]);
        OwnerReceipt memory previous = round.receiptHandles(0);
        step();
        resolve();
        compute();
        resolve();
        resolve();
        resolve();
        for (uint8 i; i < 4; i++) {
            address owner = t.owners[i];
            vm.prank(owner);
            OwnerReceipt memory r = round.receiptHandles(i);
            assertEq(r.revision, 2);
            if (i == 0) assertNotEq(euint64.unwrap(previous.deposited), euint64.unwrap(r.deposited));
            address[3] memory denied = [t.owners[i == 0 ? 1 : 0], t.recipient, address(555)];
            euint64[6] memory fields =
                [r.ordinaryUsed, r.reserveUsed, r.deposited, r.charged, r.returned, r.outstanding];
            for (uint256 j; j < 3; j++) {
                vm.expectRevert();
                vm.prank(denied[j]);
                round.receiptHandles(i);
                assertTrue(FHE.isAllowed(r.accepted, owner));
                assertFalse(FHE.isAllowed(r.accepted, denied[j]));
                for (uint256 k; k < fields.length; k++) {
                    assertTrue(FHE.isAllowed(fields[k], owner));
                    assertFalse(FHE.isAllowed(fields[k], denied[j]));
                }
            }
        }
    }
}

