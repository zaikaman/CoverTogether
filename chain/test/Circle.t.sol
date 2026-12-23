// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PaymentFixture} from "./fixtures/PaymentFixture.sol";
import {Circle} from "../src/Circle.sol";
import {Round} from "../src/Round.sol";
import {Terms, Outcome, Phase, Receipt as OwnerReceipt} from "../src/PaymentTypes.sol";
import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {TypedValue} from "@fhevm/forge/TypedValue.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";

contract CircleTest is PaymentFixture {
    Circle circle;
    address constant NEW = address(777);

    modifier joined() {
        circle = factory.createCircle(t);
        for (uint256 i; i < 4; i++) {
            vm.prank(t.owners[i]);
            circle.join();
        }
        _;
    }

    function testPermissionsAndRotation() public joined {
        vm.expectRevert();
        vm.prank(NEW);
        circle.join();
        vm.expectRevert();
        vm.prank(t.owners[0]);
        circle.updateFuture(t);
        vm.expectRevert();
        vm.prank(t.owners[0]);
        circle.openCycle(1);
        for (uint64 n = 1; n <= 5; n++) {
            if (n > 1) {
                t.cutoff += 200;
                t.deadline += 200;
                circle.updateFuture(t);
            }
            Round current = circle.openCycle(n);
            assertEq(current.organizer(), address(this));
            assertEq(address(circle.rounds(n)), address(current));
            for (uint256 i; i < 4; i++) {
                assertEq(current.terms().owners[i], t.owners[(i + n - 1) % 4]);
            }
            vm.expectRevert();
            circle.openCycle(n);
        }
    }

    function testSkipAndNoRetryBeforeCutoff() public joined {
        round = circle.openCycle(3);
        digest = round.termsHash();
        assertEq(address(circle.rounds(2)), address(0));
        vm.expectRevert();
        circle.openCycle(2);
        for (uint256 i; i < 4; i++) {
            vm.prank(t.owners[i]);
            token.setOperator(address(round), t.cutoff);
            deposit(i, 100 * U, 1);
        }
        step();
        resolve();
        compute();
        resolve();
        assertTrue(round.outcome() == Outcome.Unsuccessful);
        assertLt(block.timestamp, t.cutoff);
        bytes32 id = round.requestId();
        vm.expectRevert();
        factory.retry(id, bytes32(uint256(99)));
        assertEq(address(factory.replacement(id)), address(0));
    }

    function testPreferencePauseAndDeparture() public joined {
        address owner = t.owners[2];
        TypedValue[] memory values = new TypedValue[](1);
        values[0] = tvUint64(80 * U);
        EncryptedInput memory batch = encryptValues(values, address(circle), owner);
        vm.startPrank(owner);
        circle.setPreference(externalEuint64.wrap(batch._h[0]), batch._ip);
        euint64 pref = circle.preference();
        circle.pause(true);
        vm.stopPrank();
        assertTrue(FHE.isAllowed(pref, owner));
        assertFalse(FHE.isAllowed(pref, address(this)));
        assertFalse(FHE.isAllowed(pref, t.owners[1]));
        assertEq(plaintextOf(pref), 80 * U);
        vm.expectRevert();
        circle.openCycle(1);
        vm.prank(owner);
        circle.pause(false);
        Round current = circle.openCycle(1);
        assertFalse(FHE.isAllowed(pref, address(current)));
        assertEq(balance(owner), 1000 * U);
        vm.prank(owner);
        circle.leave();
        vm.expectRevert();
        vm.prank(owner);
        circle.join();
        assertEq(current.terms().owners[2], owner);
    }

    function testWalletChangeAndRecovery() public joined {
        round = circle.openCycle(1);
        digest = round.termsHash();
        address former = t.owners[2];
        for (uint256 i; i < 4; i++) {
            vm.prank(t.owners[i]);
            token.setOperator(address(round), t.cutoff);
        }
        fund();
        step();
        resolve();
        compute();
        vm.prank(former);
        circle.leave();
        token.blockReturn(former);
        resolve();
        resolve();
        resolve();
        assertTrue(round.outcome() == Outcome.Paid);
        assertGt(balance(address(round)), 0);
        Terms memory next = t;
        next.owners[2] = NEW;
        next.cutoff += 200;
        next.deadline += 200;
        circle.updateFuture(next);
        vm.expectRevert();
        circle.openCycle(2);
        vm.prank(NEW);
        circle.join();
        Round second = circle.openCycle(2);
        assertNotEq(address(second), address(round));
        assertEq(second.terms().owners[1], NEW);
        vm.expectRevert();
        vm.prank(NEW);
        round.receiptHandles(2);
        vm.prank(former);
        OwnerReceipt memory r = round.receiptHandles(2);
        assertFalse(FHE.isAllowed(r.outstanding, NEW));
        assertTrue(FHE.isAllowed(r.outstanding, former));
        token.blockReturn(address(0));
        resetHCU();
        vm.prank(former);
        round.recover(2, r.revision);
        step();
        resolve();
        assertTrue(round.phase() == Phase.Closed);
        assertEq(balance(address(round)), 0);
        conserved();
        round = second;
        digest = second.termsHash();
        resetHCU();
        address payer = next.owners[0];
        vm.prank(payer);
        token.setOperator(address(second), next.cutoff);
        (externalEuint64[2] memory h, bytes memory p) = pair(100 * U, 0, payer);
        uint64 beforeBalance = balance(payer);
        vm.prank(payer);
        second.commit(h, p, 1, digest);
        vm.warp(next.cutoff);
        resetHCU();
        second.expire(1);
        resolve();
        assertTrue(second.outcome() == Outcome.Expired);
        assertEq(balance(payer), beforeBalance);
        assertEq(balance(t.recipient), t.price);
        bytes32 id = second.requestId();
        vm.expectRevert();
        factory.retry(id, bytes32(uint256(55)));
        vm.expectRevert();
        circle.openCycle(2);
    }
}
