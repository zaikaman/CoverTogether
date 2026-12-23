// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {FaultingToken} from "../mocks/FaultingToken.sol";
import {Factory} from "../../src/Factory.sol";
import {Round} from "../../src/Round.sol";
import {Terms, Purpose, Phase} from "../../src/PaymentTypes.sol";
import {euint8, ebool} from "@fhevm/solidity/lib/FHE.sol";

import {TypedValue} from "@fhevm/forge/TypedValue.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";

abstract contract PaymentFixture is TestFhevm, ZamaBscConfig {
    Factory factory;
    Round round;
    FaultingToken token;
    Terms t;
    bytes32 digest;
    uint64 constant U = 1e6;

    function setUp() public override {
        super.setUp();
        token = new FaultingToken();
        factory = new Factory(token);
        t = Terms(
            address(token),
            address(999),
            [address(101), address(102), address(103), address(104)],
            1200 * U,
            uint48(block.timestamp + 100),
            uint48(block.timestamp + 200),
            2
        );
        vm.prank(t.owners[0]);
        round = factory.publish(t, bytes32(uint256(1)));
        digest = round.termsHash();
        for (uint256 i; i < 4; i++) {
            address who = t.owners[i];
            token.mint(who, 1000 * U);
            vm.prank(who);
            token.setOperator(address(round), t.cutoff);
        }
    }

    function deposit(uint256 i, uint64 amount, uint256 nonce) internal {
        depositPair(i, amount, 0, nonce);
    }

    function pair(uint64 amount, uint64 reserve, address owner)
        internal
        returns (externalEuint64[2] memory, bytes memory)
    {
        TypedValue[] memory values = new TypedValue[](2);
        values[0] = tvUint64(amount);
        values[1] = tvUint64(reserve);
        EncryptedInput memory batch = encryptValues(values, address(round), owner);
        return ([externalEuint64.wrap(batch._h[0]), externalEuint64.wrap(batch._h[1])], batch._ip);
    }

    function depositPair(uint256 i, uint64 amount, uint64 reserve, uint256 nonce) internal {
        resetHCU();
        address who = t.owners[i];
        (externalEuint64[2] memory h, bytes memory p) = pair(amount, reserve, who);
        vm.resumeGasMetering();
        uint256 start = gasleft();
        vm.prank(who);
        round.commit(h, p, nonce, digest);
        record(start);
        conserved();
    }

    function fund() internal {
        deposit(0, 100 * U, 1);
        deposit(1, 200 * U, 1);
        deposit(2, 600 * U, 1);
        deposit(3, 900 * U, 1);
    }

    function compute() internal {
        for (uint8 i; i < 4; i++) {
            assertTrue(round.phase() == Phase.Computing);
            assertEq(round.stage(), i);
            step();
        }
        assertTrue(round.phase() == Phase.Verifying);
    }

    function step() internal {
        resetHCU();
        uint64 v = round.version();
        vm.resumeGasMetering();
        uint256 start = gasleft();
        round.advance(v);
        record(start);
    }

    function proof() internal returns (Purpose purpose, uint64 v, bytes memory result, bytes memory sig) {
        bytes32 h;
        (purpose, v, h) = round.pendingProof();
        if (purpose == Purpose.Payout) {
            (uint8 code, bytes memory s) = decryptPublicWithSignatures(euint8.wrap(h));
            return (purpose, v, abi.encode(code), s);
        }
        (bool ok, bytes memory signature) = decryptPublicWithSignatures(ebool.wrap(h));
        return (purpose, v, abi.encode(ok), signature);
    }

    function resolve() internal {
        resetHCU();
        (Purpose p, uint64 v, bytes memory r, bytes memory s) = proof();
        vm.resumeGasMetering();
        uint256 start = gasleft();
        round.resolve(p, v, r, s);
        record(start);
    }

    function record(uint256 start) internal {
        emit log_named_uint("action gas", start - gasleft());
        emit log_named_uint("action HCU", lastHCU().transaction);
        emit log_named_uint("action depth", lastHCU().maxHandle);
    }

    function balance(address who) internal returns (uint64) {
        vm.prank(who);
        return plaintextOf(token.confidentialBalanceOf(who));
    }

    function conserved() internal {
        uint256 total = balance(address(round));
        for (uint256 i; i < 4; i++) {
            total += balance(t.owners[i]);
        }
        if (round.phase() == Phase.Paying || round.paid()) total += balance(t.recipient);
        assertEq(total, 4000 * U);
    }
}

