// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {FaultingToken} from "./mocks/FaultingToken.sol";
import {RoundActor} from "./fixtures/RoundActors.sol";

import {TokenProbe} from "./probes/TokenProbe.sol";
import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";

contract TokenCompatibilityTest is TestFhevm, ZamaBscConfig {
    FaultingToken token;
    RoundActor owner;
    RoundActor round;
    RoundActor outsider;

    function setUp() public override {
        super.setUp();
        token = new FaultingToken();
        owner = new RoundActor();
        round = new RoundActor();
        outsider = new RoundActor();
        token.mint(address(owner), 100);
        ownerOperator();
    }

    function ownerOperator() internal {
        vm.prank(address(owner));
        token.setOperator(address(round), uint48(block.timestamp + 10));
    }

    function testExactAndZeroTransfer() public {
        euint64 result = round.pull(token, address(owner), address(round), 60);
        assertEq(plaintextOf(result), 60);
        result = round.pull(token, address(owner), address(round), 0);
        assertEq(plaintextOf(result), 0);
    }

    function testInsufficientAndMismatchedTransferAreObservableAsActualReceived() public {
        euint64 insufficient = round.pull(token, address(owner), address(round), 120);
        assertEq(plaintextOf(insufficient), 0);
        token.setFault(false, 50);
        euint64 delivered = round.pull(token, address(owner), address(round), 40);
        assertEq(plaintextOf(delivered), 20);
    }

    function testRevertExpiryRevocationAndOwnerReadAccess() public {
        token.setFault(true, 100);
        vm.expectRevert(FaultingToken.RejectedTransfer.selector);
        round.pull(token, address(owner), address(round), 1);
        token.setFault(false, 100);
        uint256 expiredAt = vm.getBlockTimestamp() + 11;
        vm.warp(expiredAt);
        vm.expectRevert(FaultingToken.OperatorExpired.selector);
        round.pull(token, address(owner), address(round), 1);
        vm.prank(address(owner));
        token.setOperator(address(round), uint48(block.timestamp + 100));
        vm.prank(address(owner));
        token.setOperator(address(round), 0);
        vm.expectRevert(FaultingToken.OperatorExpired.selector);
        round.pull(token, address(owner), address(round), 1);
        owner.read(token, address(owner));
        vm.expectRevert();
        outsider.read(token, address(owner));
    }

    function testProbeRecovery() public {
        TokenProbe probe = new TokenProbe(token);
        address alice = address(owner);
        vm.prank(alice);
        token.setOperator(address(probe), uint48(block.timestamp + 30));
        (externalEuint64 input, bytes memory proof) = encryptUint64(60, address(probe), alice);
        vm.prank(alice);
        probe.fund(input, proof);
        assertEq(plaintextOf(owner.read(token, alice)), 40);
        vm.prank(alice);
        euint64 receipt = probe.receiptOf(alice);
        assertTrue(FHE.isAllowed(receipt, alice));
        assertFalse(FHE.isAllowed(receipt, address(outsider)));
        assertEq(plaintextOf(receipt), 60);
        vm.expectRevert();
        vm.prank(address(outsider));
        probe.receiptOf(alice);
        vm.startPrank(alice);
        token.setOperator(address(probe), 0);
        token.setFault(true, 100);
        vm.expectRevert(FaultingToken.RejectedTransfer.selector);
        probe.recover();
        token.setFault(false, 50);
        euint64 first = probe.recover();
        token.setFault(false, 100);
        euint64 second = probe.recover();
        euint64 again = probe.recover();
        vm.stopPrank();
        assertEq(plaintextOf(first), 30);
        assertEq(plaintextOf(second), 30);
        assertEq(plaintextOf(again), 0);
        assertEq(plaintextOf(owner.read(token, alice)), 100);
    }
}
