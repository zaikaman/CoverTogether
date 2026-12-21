// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";

import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

contract ToolchainTest is TestFhevm, ZamaBscConfig {
    function testLocalHarness() public {
        assertEq(block.chainid, 31337);
        euint64 value = FHE.asEuint64(42);
        assertEq(plaintextOf(value), 42);
    }
}

