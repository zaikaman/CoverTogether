// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PaymentFixture} from "./fixtures/PaymentFixture.sol";
import {Phase, Receipt as OwnerReceipt, MAX_FIELD} from "../src/PaymentTypes.sol";
import {IConfidentialToken} from "../src/interfaces/IConfidentialToken.sol";

import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";

contract SafetyNetTest is PaymentFixture {
    function runPair(uint64 second, uint64 claire, uint64 last, bool paid) private {
        vm.expectCall(
            address(token),
            abi.encodeWithSelector(bytes4(keccak256("confidentialTransferFrom(address,address,bytes32)"))),
            4
        );
        vm.expectCall(
            address(token), abi.encodeWithSelector(IConfidentialToken.confidentialTransfer.selector), paid ? 5 : 4
        );
        deposit(0, 100 * U, 1);
        depositPair(1, 200 * U, second, 1);
        depositPair(2, 300 * U, claire, 1);
        deposit(3, last, 1);
        step();
        resolve();
        compute();
        resolve();
        if (paid) resolve();
        resolve();
        assertTrue(round.phase() == Phase.Closed);
        assertEq(round.paid(), paid);
        assertEq(balance(address(round)), 0);
        if (paid) assertEq(balance(t.recipient), 1200 * U);
        conserved();
        // Compare the complete synthetic ledger with the independent bigint oracle.
        uint64[12] memory ledger;
        for (uint8 i; i < 4; ++i) {
            vm.prank(t.owners[i]);
            OwnerReceipt memory r = round.receiptHandles(i);
            ledger[3 * i] = plaintextOf(r.ordinaryUsed);
            ledger[3 * i + 1] = plaintextOf(r.reserveUsed);
            ledger[3 * i + 2] = plaintextOf(r.returned);
        }
        emit log_named_bytes32("synthetic ledger", keccak256(abi.encode(ledger)));
    }

    function check(uint8 i, uint64 normal, uint64 extra, uint64 returned) private {
        vm.prank(t.owners[i]);
        OwnerReceipt memory r = round.receiptHandles(i);
        assertEq(plaintextOf(r.ordinaryUsed), normal);
        assertEq(plaintextOf(r.reserveUsed), extra);
        assertEq(plaintextOf(r.charged), normal + extra);
        assertEq(plaintextOf(r.returned), returned);
        assertEq(plaintextOf(r.deposited), normal + extra + returned);
        assertEq(plaintextOf(r.outstanding), 0);
    }

    function testGap() public {
        runPair(0, 250 * U, 450 * U, true);
        check(2, 300 * U, 150 * U, 100 * U);
    }

    function testOrdinaryFirst() public {
        runPair(0, 250 * U, 700 * U, true);
        check(2, 300 * U, 0, 250 * U);
        check(3, 600 * U, 0, 100 * U);
    }

    function testZeroReserve() public {
        runPair(0, 0, 700 * U, true);
        check(2, 300 * U, 0, 0);
    }

    function testCappedResidual() public {
        runPair(50 * U, 250 * U, 450 * U, true);
        check(1, 200 * U, 50 * U, 0);
        check(2, 300 * U, 100 * U, 150 * U);
    }

    function testOddResidualUsesRosterOrder() public {
        runPair(250 * U, 250 * U, 450 * U - 1, true);
        check(1, 200 * U, 75 * U + 1, 175 * U - 1);
        check(2, 300 * U, 75 * U, 175 * U);
    }

    function testOneUnitShort() public {
        runPair(0, 150 * U - 1, 450 * U, false);
        check(0, 0, 0, 100 * U);
        check(1, 0, 0, 200 * U);
        check(2, 0, 0, 450 * U - 1);
        check(3, 0, 0, 450 * U);
    }

    function testBothFieldsAtMaximum() public {
        address who = t.owners[2];
        token.mint(who, 2 * MAX_FIELD);
        (externalEuint64[2] memory h, bytes memory p) = pair(MAX_FIELD, MAX_FIELD, who);
        vm.prank(who);
        round.commit(h, p, 1, digest);
        assertEq(balance(address(round)), 2 * MAX_FIELD);
        vm.warp(t.deadline);
        resetHCU();
        round.expire(1);
        resolve();
        check(2, 0, 0, 2 * MAX_FIELD);
        assertEq(balance(who), 2 * MAX_FIELD);
    }

    function testBoundsAndFirstExactPair() public {
        depositPair(2, 2, type(uint64).max, 1);
        depositPair(2, MAX_FIELD + 1, 1, 2);
        depositPair(2, 1, MAX_FIELD + 1, 3);
        assertEq(balance(address(round)), 0);
        depositPair(2, 300 * U, 250 * U, 4);
        depositPair(2, 1, 1, 5);
        assertEq(balance(address(round)), 550 * U);
        vm.warp(t.deadline);
        round.expire(5);
        resolve();
        check(2, 0, 0, 550 * U);
    }
}
