// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PaymentFixture} from "./fixtures/PaymentFixture.sol";
import {Phase, Purpose, Outcome, Receipt as OwnerReceipt} from "../src/PaymentTypes.sol";
import {Round} from "../src/Round.sol";
import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";

contract ExpiryTest is PaymentFixture {
    function expireNow() internal {
        uint64 v = round.version();
        resetHCU();
        uint256 start = gasleft();
        vm.prank(address(888));
        round.expire(v);
        record(start);
        assertTrue(round.outcome() == Outcome.Expired);
        resolve();
        assertTrue(round.phase() == Phase.Closed);
        conserved();
    }

    function testCorrectionAfterActualCredit() public {
        token.limitNextPull(200 * U);
        deposit(0, 300 * U, 1);
        token.setFault(false, 100);
        deposit(0, 300 * U, 2);
        assertEq(balance(address(round)), 200 * U);
        round.recover(0, 2);
        assertEq(balance(t.owners[0]), 1000 * U);
        deposit(0, 300 * U, 3);
        vm.prank(t.owners[0]);
        OwnerReceipt memory r = round.receiptHandles(0);
        assertTrue(plaintextOf(r.accepted));
        assertEq(plaintextOf(r.deposited), 500 * U);
        assertEq(plaintextOf(r.returned), 200 * U);
        vm.warp(t.cutoff);
        expireNow();
    }

    function testMissingAndLateConsent() public {
        deposit(0, 100 * U, 1);
        deposit(1, 200 * U, 1);
        deposit(2, 600 * U, 1);
        (externalEuint64 h, bytes memory p) = encryptUint64(300 * U, address(round), t.owners[3]);
        vm.expectRevert();
        round.expire(3);
        vm.warp(t.cutoff);
        vm.prank(t.owners[3]);
        vm.expectRevert();
        round.commit(h, p, 1, digest);
        vm.expectRevert();
        round.expire(2);
        expireNow();
        assertEq(balance(address(round)), 0);
    }

    function testFinalSnapshotSurvivesCutoff() public {
        fund();
        vm.warp(t.cutoff);
        vm.expectRevert();
        round.expire(4);
        step();
        vm.warp(t.deadline - 1);
        resolve();
        assertTrue(round.phase() == Phase.Computing);
        step();
        vm.warp(t.deadline);
        expireNow();
    }

    function testFinalFalseReadiness() public {
        for (uint8 i; i < 4; i++) {
            deposit(i, i == 3 ? 1001 * U : 100 * U, 1);
        }
        step();
        vm.warp(t.cutoff);
        resolve();
        assertTrue(round.outcome() == Outcome.Expired);
        resolve();
        assertTrue(round.phase() == Phase.Closed);
        conserved();
    }

    function testStaleCallbacks() public {
        fund();
        step();
        (Purpose p, uint64 v, bytes memory r, bytes memory s) = proof();
        vm.warp(t.deadline);
        expireNow();
        vm.expectRevert();
        round.resolve(p, v, r, s);
    }

    function testDecisionTimeout() public {
        fund();
        step();
        resolve();
        step();
        step();
        (Purpose p, uint64 v, bytes memory r, bytes memory s) = proof();
        vm.warp(t.deadline);
        expireNow();
        vm.expectRevert();
        round.resolve(p, v, r, s);
    }

    function testFreshRetry() public {
        bytes32 id = round.requestId();
        bytes32 salt = bytes32(uint256(2));
        vm.startPrank(t.owners[0]);
        vm.expectRevert();
        factory.retry(id, salt);
        vm.stopPrank();
        for (uint8 i; i < 4; i++) {
            deposit(i, 100 * U, 1);
        }
        step();
        resolve();
        step();
        step();
        resolve();
        resolve();
        vm.expectRevert();
        factory.retry(id, salt);
        vm.startPrank(t.owners[0]);
        Round next = factory.retry(id, salt);
        assertTrue(next.termsHash() != digest);
        assertEq(next.version(), 0);
        assertFalse(token.isOperator(t.owners[0], address(next)));
        vm.expectRevert();
        factory.retry(id, bytes32(uint256(3)));
        vm.stopPrank();
    }

    function testChangedDatesRequirePublication() public {
        vm.warp(t.cutoff);
        expireNow();
        bytes32 id = round.requestId();
        vm.prank(t.owners[0]);
        vm.expectRevert();
        factory.retry(id, bytes32(uint256(2)));
    }
}
