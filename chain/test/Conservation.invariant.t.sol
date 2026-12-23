// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PaymentFixture} from "./fixtures/PaymentFixture.sol";
import {Phase} from "../src/PaymentTypes.sol";

contract ConservationTest is PaymentFixture {
    /// forge-config: default.fuzz.runs = 24
    function testFuzzRecoveryOrder(uint256 seed, address caller) public {
        fund();
        step();
        resolve();
        step();
        step();
        resolve();
        token.setFault(true, 100);
        resolve();
        resolve();
        assertTrue(round.paid());
        token.setFault(false, 100);
        uint8[4] memory order = [uint8(0), 1, 2, 3];
        for (uint8 n = 4; n > 0; n--) {
            uint256 j = seed % n;
            seed /= n;
            uint8 i = order[j];
            order[j] = order[n - 1];
            token.attemptRecoveryDuringTransfer(i, 2);
            vm.prank(caller);
            round.recover(i, 2);
            assertTrue(token.reentryRejected());
            vm.expectRevert();
            round.recover(i, 2);
            assertEq(balance(t.recipient), 1200 * U);
            conserved();
        }
        step();
        resolve();
        assertEq(balance(address(round)), 0);
        assertTrue(round.paid() && round.phase() == Phase.Closed);
    }
}
