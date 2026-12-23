// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PaymentFixture} from "./fixtures/PaymentFixture.sol";
import {Phase, Outcome} from "../src/PaymentTypes.sol";

contract CoverageTest is PaymentFixture {
    function decide() internal {
        fund();
        step();
        resolve();
        compute();
        resolve();
    }

    function lock() internal returns (uint64) {
        round = factory.publishTimed(t, bytes32(uint256(2)), t.deadline + 100);
        digest = round.termsHash();
        for (uint8 i; i < 4; i++) {
            vm.prank(t.owners[i]);
            token.setOperator(address(round), t.cutoff);
        }
        decide();
        assertTrue(round.phase() == Phase.Covered);
        assertEq(balance(address(round)), 1800 * U);
        return round.version();
    }

    function testExclusiveDeadlineAndImmediateExclusion() public {
        vm.expectRevert();
        factory.publishTimed(t, bytes32(uint256(2)), t.deadline);
        decide();
        uint64 v = round.version();
        vm.prank(t.recipient);
        vm.expectRevert();
        round.claim(v);
        assertEq(balance(t.recipient), t.price);
    }

    function testOnlyPayeeOnceAndNoCompetingRelease() public {
        uint64 v = lock();
        vm.warp(round.claimExpiry() - 1);
        vm.expectRevert();
        round.expire(v);
        vm.expectRevert();
        round.recover(0, 1);
        vm.prank(t.owners[0]);
        vm.expectRevert();
        round.claim(v);
        vm.prank(t.recipient);
        vm.expectRevert();
        round.claim(v - 1);
        resetHCU();
        vm.prank(t.recipient);
        round.claim(v);
        assertTrue(round.phase() == Phase.Paying);
        vm.prank(t.recipient);
        vm.expectRevert();
        round.claim(v + 1);
        vm.warp(round.claimExpiry());
        vm.expectRevert();
        round.expire(v + 1);
        vm.expectRevert();
        round.recover(0, 1);
        resolve();
        resolve();
        assertTrue(round.paid());
        assertEq(balance(t.recipient), t.price);
        conserved();
    }

    function testExactCutoffRefundsAll() public {
        uint64 v = lock();
        vm.warp(round.claimExpiry());
        vm.prank(t.recipient);
        vm.expectRevert();
        round.claim(v);
        resetHCU();
        vm.prank(address(8));
        round.expire(v);
        resolve();
        assertTrue(round.outcome() == Outcome.Expired && round.phase() == Phase.Closed);
        for (uint8 i; i < 4; i++) {
            assertEq(balance(t.owners[i]), 1000 * U);
        }
        assertEq(balance(address(round)), 0);
    }

    function testPartialClaimCannotExpire() public {
        uint64 v = lock();
        token.setFault(false, 50);
        resetHCU();
        vm.prank(t.recipient);
        round.claim(v);
        resolve();
        assertTrue(round.phase() == Phase.Hold);
        vm.warp(round.claimExpiry());
        vm.expectRevert();
        round.expire(v + 2);
        assertEq(balance(t.recipient), 600 * U);
    }
}
