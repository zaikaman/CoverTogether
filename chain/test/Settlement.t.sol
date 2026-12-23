// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PaymentFixture} from "./fixtures/PaymentFixture.sol";
import {Phase, Purpose, Receipt as OwnerReceipt, Outcome} from "../src/PaymentTypes.sol";

contract SettlementTest is PaymentFixture {
    function testOneUnitDeficitPaysNothing() public {
        deposit(0, 100 * U, 1);
        deposit(1, 200 * U, 1);
        deposit(2, 400 * U, 1);
        deposit(3, 500 * U - 1, 1);
        step();
        resolve();
        step();
        step();
        resolve();
        resolve();
        assertTrue(round.phase() == Phase.Closed);
        assertTrue(round.outcome() == Outcome.Unsuccessful);
        for (uint8 i; i < 4; i++) {
            assertEq(balance(t.owners[i]), 1000 * U);
            vm.prank(t.owners[i]);
            OwnerReceipt memory r = round.receiptHandles(i);
            assertEq(plaintextOf(r.charged), 0);
            assertEq(plaintextOf(r.returned), plaintextOf(r.deposited));
        }
        assertEq(balance(address(round)), 0);
    }

    function testUnequalPayment() public {
        fund();
        conserved();
        step();
        conserved();
        resolve();
        conserved();
        step();
        conserved();
        step();
        conserved();
        resolve();
        conserved();
        assertEq(balance(t.recipient), 1200 * U);
        assertFalse(round.paid());
        resolve();
        conserved();
        assertTrue(round.paid());
        resolve();
        conserved();
        assertTrue(round.phase() == Phase.Closed);
        uint64[4] memory charges = [uint64(100), 200, 450, 450];
        uint256 returned;
        uint64[4] memory refunds = [uint64(0), 0, 150, 450];
        for (uint256 i; i < 4; i++) {
            assertEq(balance(t.owners[i]), (1000 - charges[i]) * U);
            vm.prank(t.owners[i]);
            OwnerReceipt memory r = round.receiptHandles(uint8(i));
            assertEq(plaintextOf(r.charged), charges[i] * U);
            assertEq(plaintextOf(r.returned), refunds[i] * U);
            returned += plaintextOf(r.returned);
            assertEq(plaintextOf(r.deposited), (charges[i] + refunds[i]) * U);
            assertEq(plaintextOf(r.outstanding), 0);
        }
        emit log_named_uint("recipient total", balance(t.recipient));
        emit log_named_uint("returned total", returned);
        emit log_named_uint("remaining total", balance(address(round)));
        uint64 v = round.version();
        vm.expectRevert();
        round.advance(v);
        conserved();
    }

    function verifiedDecision() internal {
        fund();
        step();
        resolve();
        step();
        step();
    }

    function testPartialPaymentHolds() public {
        verifiedDecision();
        token.setFault(false, 50);
        resolve();
        resolve();
        assertTrue(round.phase() == Phase.Hold);
        assertFalse(round.paid());
        assertEq(balance(t.recipient), 600 * U);
        assertEq(balance(address(round)), 1200 * U);
        uint64 v = round.version();
        vm.expectRevert();
        round.advance(v);
        vm.expectRevert();
        round.recover(2, 1);
    }

    function testNoDebitReturnsAll() public {
        verifiedDecision();
        token.setFault(true, 100);
        resolve();
        token.setFault(false, 100);
        resolve();
        resolve();
        assertFalse(round.paid());
        assertTrue(round.phase() == Phase.Closed);
        for (uint256 i; i < 4; i++) {
            assertEq(balance(t.owners[i]), 1000 * U);
        }
    }

    function testPartialReturnsBlockClosure() public {
        verifiedDecision();
        resolve();
        token.setFault(false, 50);
        resolve();
        resolve();
        assertTrue(round.phase() == Phase.Returning);
        assertTrue(round.paid());
        conserved();
        assertEq(balance(address(round)), 300 * U);
        token.setFault(false, 100);
        round.recover(2, 2);
        vm.expectRevert();
        round.recover(2, 2);
        round.recover(3, 2);
        step();
        resolve();
        assertTrue(round.phase() == Phase.Closed);
        assertEq(balance(address(round)), 0);
        conserved();
    }

    function testLateDecision() public {
        verifiedDecision();
        (Purpose p, uint64 v, bytes memory r, bytes memory s) = proof();
        vm.warp(t.deadline);
        vm.expectRevert();
        round.resolve(p, v, r, s);
        assertEq(balance(address(round)), 1800 * U);
    }

    function testProofScope() public {
        fund();
        step();
        (Purpose p, uint64 v, bytes memory r, bytes memory s) = proof();
        vm.expectRevert();
        round.resolve(Purpose.Decision, v, r, s);
        vm.expectRevert();
        round.resolve(p, v, bytes.concat(r, r), s);
        vm.expectRevert();
        round.resolve(p, v, abi.encode(false), s);
        vm.expectRevert();
        round.resolve(p, v, r, hex"00");
        round.resolve(p, v, r, s);
        vm.expectRevert();
        round.resolve(p, v, r, s);
    }
}

