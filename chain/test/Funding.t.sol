// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PaymentFixture} from "./fixtures/PaymentFixture.sol";
import {Phase} from "../src/PaymentTypes.sol";

import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";

contract FundingTest is PaymentFixture {
    function testTokenCannotReenterRecovery() public {
        token.setFault(false, 50);
        deposit(0, 100, 1);
        token.setFault(false, 100);
        token.attemptRecoveryDuringTransfer(0, 1);
        deposit(1, 100, 1);
        assertTrue(token.reentryRejected());
        assertEq(balance(address(round)), 150);
        round.recover(0, 1);
        assertEq(balance(address(round)), 100);
    }

    function testReadinessRequiresAllFourAndFreshSnapshot() public {
        deposit(0, 0, 1);
        deposit(1, 1, 1);
        deposit(2, 2, 1);
        uint64 v = round.version();
        vm.expectRevert();
        round.advance(v);
        deposit(3, 1001 * U, 1);
        vm.expectRevert();
        round.advance(v);
        step();
        resolve();
        v = round.version();
        vm.expectRevert();
        round.advance(v);
        deposit(3, 0, 2);
        step();
        resolve();
        assertTrue(round.phase() == Phase.Computing);
    }

    function testBinding() public {
        address who = t.owners[0];
        (externalEuint64 h, bytes memory p) = encryptUint64(5, address(round), who);
        vm.expectRevert();
        round.commit(h, p, 1, digest);
        vm.expectRevert();
        vm.prank(t.owners[1]);
        round.commit(h, p, 1, digest);
        vm.expectRevert();
        vm.prank(who);
        round.commit(h, p, 1, bytes32(0));
        vm.prank(who);
        round.commit(h, p, 1, digest);
        vm.expectRevert();
        vm.prank(who);
        round.commit(h, p, 2, digest);
        (h, p) = encryptUint64(6, address(round), who);
        vm.expectRevert();
        vm.prank(who);
        round.commit(h, p, 1, digest);
        vm.warp(t.cutoff);
        vm.expectRevert();
        vm.prank(who);
        round.commit(h, p, 2, digest);
    }

    function testZeroAndFirstValid() public {
        deposit(0, 0, 1);
        deposit(0, 5, 2);
        assertEq(balance(t.owners[0]), 1000 * U);
        deposit(1, type(uint64).max, 1);
        deposit(2, 3, 1);
        deposit(3, 4, 1);
        step();
        resolve();
        assertTrue(round.phase() == Phase.Collecting);
        deposit(1, 7, 2);
        deposit(1, 13, 3);
        assertEq(balance(t.owners[1]), 1000 * U - 7);
        step();
        resolve();
        assertTrue(round.phase() == Phase.Computing);
    }

    function testMismatchCredit() public {
        token.setFault(false, 50);
        deposit(0, 100, 1);
        token.setFault(false, 100);
        deposit(0, 300, 2);
        assertEq(balance(address(round)), 50);
        round.recover(0, 2);
        assertEq(balance(address(round)), 0);
        deposit(0, 300, 3);
        assertEq(balance(address(round)), 300);
    }
}

