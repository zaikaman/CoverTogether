// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import {PaymentFixture} from "./fixtures/PaymentFixture.sol";
import {Menu, Phase, Purpose, Outcome} from "../src/PaymentTypes.sol";
import {TypedValue} from "@fhevm/forge/TypedValue.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {euint8, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";

contract DiscoveryTest is PaymentFixture {
    Menu m;

    function start(bool poll) private {
        t.policyVersion = 3;
        t.price = 1600 * U;
        m = Menu(
            [t.price, 1200 * U, 900 * U],
            [t.recipient, address(888), address(777)],
            [!poll, false, false],
            poll ? t.deadline + 50 : 0
        );
        round = factory.publishMenu(t, bytes32(uint256(2)), m);
        digest = round.termsHash();
    }

    function respond(uint8 i, uint8 mask, uint64 extra) private {
        resetHCU();
        address who = t.owners[i];
        bool poll = m.quoteExpiry != 0;
        TypedValue[] memory values = new TypedValue[](poll ? 4 : 8);
        values[0] = tvUint64(350 * U);
        for (uint8 j; j < (poll ? 3 : 6); j++) {
            values[j + 1] = tvUint64((mask >> j) & 1);
        }
        if (!poll) {
            values[7] = tvUint64(extra);
            vm.prank(who);
            token.setOperator(address(round), t.cutoff);
        }
        EncryptedInput memory b = encryptValues(values, address(round), who);
        externalEuint64[] memory h = new externalEuint64[](values.length);
        for (uint256 i2; i2 < h.length; i2++) {
            h[i2] = externalEuint64.wrap(b._h[i2]);
        }
        vm.prank(who);
        if (poll) round.vote(h, b._ip, 1, digest);
        else round.commitMenu(h, b._ip, 1, digest);
    }

    function decide(uint8 mask, uint64 extra, uint8 rank) private {
        for (uint8 i; i < 4; i++) {
            respond(i, i == 0 ? mask : 7, i == 0 ? extra : 0);
        }
        if (m.quoteExpiry == 0) {
            step();
            resolve();
        }
        for (uint8 j; j < 3; j++) {
            uint64 v = round.version();
            step();
            vm.expectRevert();
            round.advance(v);
            (Purpose p,,) = round.pendingProof();
            assertTrue(p == (j == 2 ? Purpose.Decision : Purpose.None));
        }
        (, uint64 version, bytes32 handle) = round.pendingProof();
        (uint8 code, bytes memory sig) = decryptPublicWithSignatures(euint8.wrap(handle));
        assertEq(code, rank);
        emit log_named_uint("selected rank", code);
        resetHCU();
        round.resolve(Purpose.Decision, version, abi.encode(code), sig);
        vm.expectRevert();
        round.resolve(Purpose.Decision, version, abi.encode(code), sig);
        if (m.quoteExpiry != 0) return;
        if (rank != 0) {
            for (uint8 k; k < 4; k++) {
                step();
            }
            resolve();
            assertEq(balance(m.payees[rank - 1]), m.prices[rank - 1]);
        }
        resolve();
        assertEq(balance(address(round)), 0);
        assertTrue(round.phase() == Phase.Closed);
        for (uint8 i; i < 4; i++) {
            assertEq(
                balance(t.owners[i]),
                1000 * U - (rank == 0 ? 0 : rank == 1 ? (i == 0 ? 550 : 350) : rank == 2 ? 300 : 225) * U
            );
        }
    }

    function testInvalidMenus() public {
        start(true);
        bytes32 salt = bytes32(uint256(3));
        m.reserveAllowed[2] = true;
        vm.expectRevert();
        factory.publishMenu(t, salt, m);
        m.reserveAllowed[2] = false;
        m.quoteExpiry = t.deadline;
        vm.expectRevert();
        factory.publishMenu(t, salt, m);
        m.quoteExpiry = 0;
        m.payees[1] = address(0);
        vm.expectRevert();
        factory.publishMenu(t, salt, m);
        m.payees[1] = t.recipient;
        m.prices[2] = 0;
        vm.expectRevert();
        factory.publishMenu(t, salt, m);
        vm.expectRevert();
        factory.publish(t, salt);
    }

    function testPollCannotFundOrRepeat() public {
        start(true);
        respond(0, 7, 0);
        externalEuint64[] memory inputs = new externalEuint64[](4);
        vm.startPrank(t.owners[0]);
        vm.expectRevert();
        round.vote(inputs, hex"01", 2, digest);
        vm.expectRevert();
        round.commitMenu(new externalEuint64[](8), hex"01", 2, digest);
        vm.expectRevert();
        round.recover(0, 1);
        vm.stopPrank();
        assertEq(round.version(), 1);
    }

    function testInterruptedPurchaseExpiresWithAllFunds() public {
        start(false);
        for (uint8 i; i < 4; i++) {
            respond(i, 7, 0);
        }
        step();
        resolve();
        step();
        vm.warp(t.deadline);
        uint64 v = round.version();
        vm.expectRevert();
        round.advance(v);
        resetHCU();
        round.expire(v);
        resolve();
        assertTrue(round.outcome() == Outcome.Expired);
        for (uint8 i; i < 4; i++) {
            assertEq(balance(t.owners[i]), 1000 * U);
        }
    }

    function testRankBeforePrice() public {
        start(false);
        decide(7, 0, 2);
    }

    function testVeto() public {
        start(false);
        decide(5, 0, 3);
    }

    function testNoMatch() public {
        start(false);
        decide(1, 0, 0);
    }

    function testConsent() public {
        start(false);
        decide(15, 200 * U, 1);
    }

    function testOtherConsent() public {
        start(false);
        decide(23, 200 * U, 2);
    }

    function testPoll() public {
        start(true);
        decide(7, 0, 2);
        assertEq(round.recommendation(), 2);
        vm.warp(m.quoteExpiry);
        assertEq(round.recommendation(), 0);
        for (uint8 i; i < 4; i++) {
            assertEq(balance(t.owners[i]), 1000 * U);
        }
    }

    function testMissingAndFrozen() public {
        start(true);
        respond(0, 7, 0);
        (externalEuint64[2] memory h, bytes memory p) = pair(1, 0, t.owners[1]);
        vm.prank(t.owners[1]);
        vm.expectRevert();
        round.commit(h, p, 1, digest);
        vm.warp(t.cutoff);
        round.expire(1);
        assertTrue(round.outcome() == Outcome.Expired);
        assertEq(round.recommendation(), 0);
    }
}
