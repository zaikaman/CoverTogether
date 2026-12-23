// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PaymentFixture} from "./fixtures/PaymentFixture.sol";
import {Phase, Purpose, Outcome, Receipt as OwnerReceipt} from "../src/PaymentTypes.sol";

contract RecoveryTest is PaymentFixture {
    function decision(uint64 last) internal {
        deposit(0, 100 * U, 1);
        deposit(1, 200 * U, 1);
        deposit(2, 600 * U, 1);
        deposit(3, last * U, 1);
        step();
        resolve();
        step();
        step();
    }

    function testInterruptedShortfall() public {
        token.mint(t.recipient, 0);
        decision(299);
        token.blockReturn(t.owners[2]);
        resolve();
        assertTrue(round.outcome() == Outcome.Unsuccessful);
        assertEq(balance(address(round)), 600 * U);
        for (uint8 i; i < 4; i++) {
            if (i != 2) assertEq(balance(t.owners[i]), 1000 * U);
        }
        resolve();
        token.blockReturn(address(0));
        resetHCU();
        uint256 start = gasleft();
        vm.prank(address(888));
        round.recover(2, 2);
        record(start);
        vm.expectRevert();
        round.recover(2, 2);
        round.recover(2, 3);
        step();
        resolve();
        assertTrue(round.phase() == Phase.Closed);
        assertEq(balance(address(round)), 0);
        uint256 total;
        for (uint8 i; i < 4; i++) {
            assertEq(balance(t.owners[i]), 1000 * U);
            vm.prank(t.owners[i]);
            OwnerReceipt memory r = round.receiptHandles(i);
            assertEq(plaintextOf(r.charged), 0);
            total += plaintextOf(r.returned);
        }
        emit log_named_uint("recipient total", balance(t.recipient));
        emit log_named_uint("returned total", total);
        emit log_named_uint("remaining total", balance(address(round)));
        assertEq(total, 1199 * U);
        assertEq(balance(t.recipient), 0);
        conserved();
    }

    function testZeroPayoutAndZeroReturns() public {
        decision(900);
        token.setFault(false, 0);
        resolve();
        (Purpose p, uint64 v, bytes memory r, bytes memory s) = proof();
        vm.warp(t.deadline);
        vm.expectRevert();
        round.expire(v);
        round.resolve(p, v, r, s);
        vm.expectRevert();
        round.resolve(p, v, r, s);
        resolve();
        assertEq(balance(t.recipient), 0);
        assertEq(balance(address(round)), 1800 * U);
        token.setFault(false, 100);
        for (uint8 i; i < 4; i++) {
            round.recover(i, 2);
        }
        step();
        resolve();
        assertTrue(round.phase() == Phase.Closed);
        conserved();
    }

    function testDelayedPartialPayout() public {
        decision(900);
        token.setFault(false, 50);
        resolve();
        vm.warp(t.deadline + 1);
        resolve();
        uint64 v = round.version();
        vm.expectRevert();
        round.expire(v);
        vm.expectRevert();
        round.recover(0, 1);
        assertTrue(round.phase() == Phase.Hold);
        assertEq(balance(t.recipient) + balance(address(round)), 1800 * U);
    }

    function testRevertedPayoutPartialRefund() public {
        decision(900);
        token.setFault(true, 100);
        resolve();
        token.setFault(false, 50);
        resolve();
        resolve();
        assertEq(balance(address(round)), 900 * U);
        token.setFault(false, 100);
        for (uint8 i; i < 4; i++) {
            round.recover(i, 2);
        }
        step();
        resolve();
        assertTrue(round.phase() == Phase.Closed);
        conserved();
    }
}
