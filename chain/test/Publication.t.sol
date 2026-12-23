// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PaymentFixture} from "./fixtures/PaymentFixture.sol";
import {Terms} from "../src/PaymentTypes.sol";

contract PublicationTest is PaymentFixture {
    function testFrozen() public {
        assertTrue(factory.isRound(address(round)));
        assertEq(round.organizer(), t.owners[0]);
        assertEq(abi.encode(round.terms()), abi.encode(t));
        vm.expectRevert();
        vm.prank(t.owners[0]);
        factory.publish(t, bytes32(uint256(1)));
        (bool ok,) = address(round).call(abi.encodeWithSignature("setRecipient(address)", address(this)));
        assertFalse(ok);
    }

    function invalid(Terms memory x) internal {
        vm.expectRevert();
        factory.publish(x, bytes32(uint256(2)));
    }

    function testInvalid() public {
        Terms memory x = t;
        x.cutoff = uint48(block.timestamp);
        invalid(x);
        x = t;
        x.deadline = x.cutoff;
        invalid(x);
        x = t;
        x.owners[1] = x.owners[0];
        invalid(x);
        x = t;
        x.owners[3] = address(0);
        invalid(x);
        x = t;
        x.price = 0;
        invalid(x);
        x = t;
        x.price = type(uint64).max;
        invalid(x);
        x = t;
        x.asset = address(this);
        invalid(x);
        x = t;
        x.recipient = address(0);
        invalid(x);
        vm.chainId(1);
        invalid(t);
    }
}

