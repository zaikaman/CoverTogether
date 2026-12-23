// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import {PaymentFixture} from "./fixtures/PaymentFixture.sol";
import {Phase, Purpose, Menu, Receipt as PrivateReceipt, MAX_FIELD} from "../src/PaymentTypes.sol";
import {FHE, externalEuint64, euint8} from "@fhevm/solidity/lib/FHE.sol";
import {TypedValue} from "@fhevm/forge/TypedValue.sol";

import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";

contract SponsorTest is PaymentFixture {
    address constant donor = address(555);
    Menu empty;

    function start(uint8 mask) private {
        round = factory.publishSponsored(t, bytes32(uint256(2)), empty, donor, mask);
        digest = round.termsHash();
        token.mint(donor, 500 * U);
        vm.prank(donor);
        token.setOperator(address(round), t.cutoff);
        for (uint8 i; i < 4; i++) {
            vm.prank(t.owners[i]);
            token.setOperator(address(round), t.cutoff);
        }
    }

    function fundMatch(uint64 amount, uint256 nonce) private {
        resetHCU();
        (externalEuint64[2] memory h, bytes memory p) = pair(amount, 0, donor);
        vm.prank(donor);
        round.fundSponsor(h[0], p, nonce, digest);
        resolve();
    }

    function receipt(uint8 i) private returns (PrivateReceipt memory) {
        vm.prank(i == 4 ? donor : t.owners[i]);
        return round.receiptHandles(i);
    }

    function runCase(uint64 ordinary, uint64 cap, uint64 reserve, bool paid) private {
        start(1);
        fundMatch(cap, 1);
        for (uint8 i; i < 4; i++) {
            resetHCU();
            address who = t.owners[i];
            (externalEuint64[2] memory h, bytes memory p) = pair(
                i == 0 ? 100 * U : i == 1 ? 200 * U : i == 2 ? 300 * U : ordinary - 600 * U, i == 2 ? reserve : 0, who
            );
            vm.prank(who);
            round.commit(h, p, 1, digest);
        }
        step();
        resolve();
        compute();
        resolve();
        if (paid) resolve();
        resolve();
        assertTrue(round.phase() == Phase.Closed);
        assertEq(round.paid(), paid);
        assertEq(balance(address(round)), 0);
        uint64 v = round.version();
        vm.expectRevert();
        round.advance(v);
    }

    function testCombinedAndPrivacy() public {
        runCase(1050 * U, 100 * U, 250 * U, true);
        assertEq(balance(t.recipient), 1200 * U);
        assertEq(plaintextOf(receipt(2).reserveUsed), 50 * U);
        assertEq(plaintextOf(receipt(2).returned), 200 * U);
        PrivateReceipt memory r = receipt(4);
        assertEq(plaintextOf(r.charged), 100 * U);
        for (uint8 i; i < 4; i++) {
            assertFalse(FHE.isAllowed(r.charged, t.owners[i]));
            assertFalse(FHE.isAllowed(receipt(i).charged, donor));
            vm.prank(t.owners[i]);
            vm.expectRevert();
            round.receiptHandles(4);
            vm.prank(donor);
            vm.expectRevert();
            round.receiptHandles(i);
        }
    }

    function testThreshold() public {
        runCase(840 * U, 400 * U, 0, true);
        assertEq(plaintextOf(receipt(4).returned), 40 * U);
    }

    function testBelowWithReserve() public {
        runCase(840 * U - 1, 100 * U, 400 * U, true);
        assertEq(plaintextOf(receipt(4).returned), 100 * U);
        assertEq(plaintextOf(receipt(2).reserveUsed), 360 * U + 1);
    }

    function testThresholdWithReserve() public {
        runCase(840 * U, 100 * U, 400 * U, true);
        assertEq(plaintextOf(receipt(4).charged), 100 * U);
        assertEq(plaintextOf(receipt(2).reserveUsed), 260 * U);
    }

    function testBelow() public {
        runCase(840 * U - 1, 400 * U, 0, false);
        assertEq(balance(donor), 500 * U);
        for (uint8 i; i < 4; i++) {
            assertEq(balance(t.owners[i]), 1000 * U);
        }
    }

    function testCeiling() public {
        t.price++;
        runCase(840 * U, 400 * U, 0, false);
    }

    function testRoundedEligible() public {
        t.price++;
        runCase(840 * U + 1, 400 * U, 0, true);
    }

    function testRetryNeedsFreshBacking() public {
        runCase(840 * U - 1, 400 * U, 0, false);
        round = factory.retry(round.requestId(), bytes32(uint256(3)));
        assertEq(round.sponsor(), donor);
        assertEq(round.eligiblePlans(), 1);
        assertFalse(round.sponsorReady());
        assertNotEq(round.termsHash(), digest);
    }

    function testPendingProofExpiresAtCutoff() public {
        start(1);
        (externalEuint64[2] memory h, bytes memory p) = pair(100, 0, donor);
        resetHCU();
        vm.prank(donor);
        round.fundSponsor(h[0], p, 1, digest);
        vm.warp(t.cutoff);
        resetHCU();
        round.expire(1);
        resolve();
        assertEq(balance(donor), 500 * U);
        assertTrue(round.phase() == Phase.Closed);
    }

    function testPolicyAndTimeout() public {
        vm.expectRevert();
        factory.publishSponsored(t, bytes32(uint256(2)), empty, t.owners[1], 1);
        vm.expectRevert();
        factory.publishSponsored(t, bytes32(uint256(2)), empty, donor, 2);
        start(1);
        (externalEuint64[2] memory h, bytes memory p) = pair(1, 0, t.owners[0]);
        vm.prank(t.owners[0]);
        vm.expectRevert();
        round.commit(h, p, 1, digest);
        vm.warp(t.cutoff);
        resetHCU();
        round.expire(0);
        resolve();
        assertTrue(round.phase() == Phase.Closed);
    }

    function testMismatchAndFreeze() public {
        start(1);
        token.limitNextPull(1);
        fundMatch(100, 1);
        assertEq(plaintextOf(receipt(4).outstanding), 1);
        resetHCU();
        round.recover(4, 1);
        assertEq(balance(donor), 500 * U);
        fundMatch(MAX_FIELD + 1, 2);
        assertEq(balance(donor), 500 * U);
        fundMatch(100, 3);
        (externalEuint64[2] memory h, bytes memory p) = pair(200, 0, donor);
        vm.prank(donor);
        vm.expectRevert();
        round.fundSponsor(h[0], p, 4, digest);
        token.blockReturn(donor);
        vm.warp(t.cutoff);
        resetHCU();
        round.expire(round.version());
        resolve();
        token.blockReturn(address(0));
        resetHCU();
        round.recover(4, receipt(4).revision);
        step();
        resolve();
        assertEq(balance(donor), 500 * U);
    }

    function testMenu() public {
        t.policyVersion = 3;
        empty.prices = [t.price, t.price, 1000 * U];
        empty.payees = [t.recipient, address(888), address(777)];
        start(2);
        fundMatch(400 * U, 1);
        for (uint8 i; i < 4; i++) {
            resetHCU();
            TypedValue[] memory values = new TypedValue[](8);
            for (uint8 j; j < 8; j++) {
                values[j] = tvUint64(j == 0 ? 210 * U : j < 4 ? 1 : 0);
            }
            address who = t.owners[i];
            commitBallot(values, who);
        }
        step();
        resolve();
        step();
        step();
        step();
        (, uint64 v, bytes32 handle) = round.pendingProof();
        (uint8 code, bytes memory sig) = decryptPublicWithSignatures(euint8.wrap(handle));
        assertEq(code, 2);
        resetHCU();
        round.resolve(Purpose.Decision, v, abi.encode(code), sig);
        for (uint8 i; i < 4; i++) {
            step();
        }
        resolve();
        resolve();
        assertEq(balance(address(888)), t.price);
        assertEq(plaintextOf(receipt(4).charged), 360 * U);
    }

    function commitBallot(TypedValue[] memory values, address who) private {
        EncryptedInput memory b = encryptValues(values, address(round), who);
        externalEuint64[] memory h = new externalEuint64[](8);
        for (uint8 j; j < 8; j++) {
            h[j] = externalEuint64.wrap(b._h[j]);
        }
        vm.prank(who);
        round.commitMenu(h, b._ip, 1, digest);
    }
}
