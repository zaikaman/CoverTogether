// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SmartSplit} from "../src/SmartSplit.sol";
import {FHE, euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

// eth_call instrumentation only. Mirror the pinned Forge meter's transient slot
// readings while delegating calculation and enforcement to chain 97's meter.
contract ReadMeter {
    function readings() external view returns (uint256 total, uint256 depth) {
        assembly {
            total := tload(0)
            depth := tload(0xffff)
        }
    }

    fallback() external {
        address impl = 0x420e8C868e8B304807e3aee3c78b08c07acf0d58;
        assembly {
            calldatacopy(0, 0, calldatasize())
            let ok := delegatecall(gas(), impl, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            if iszero(ok) { revert(0, returndatasize()) }
            for { let i := 4 } lt(i, calldatasize()) { i := add(i, 32) } {
                let word := calldataload(i)
                if and(iszero(iszero(word)), gt(tload(word), tload(0xffff))) { tstore(0xffff, tload(word)) }
            }
            return(0, returndatasize())
        }
    }
}

contract SplitMeter is ZamaBscConfig {
    constructor(bool first) {
        require(block.chainid == 97);
        ReadMeter meter = ReadMeter(0x7bDfa66E82659de3e47C6bc69E97B82f7142441E);
        uint64[4] memory amounts = [uint64(100e6), 200e6, 600e6, 900e6];
        euint64[4] memory caps;
        for (uint256 i; i < 4; i++) {
            caps[i] = FHE.asEuint64(amounts[i]);
        }
        euint64 best = FHE.asEuint64(450e6);
        ebool covered = FHE.asEbool(true);
        (uint256 beforeWork, uint256 beforeDepth) = meter.readings();
        if (first) SmartSplit.level(caps, 1200e6);
        else SmartSplit.allocate(caps, 1200e6, best, covered);
        (uint256 work, uint256 depth) = meter.readings();
        require(work > beforeWork && depth > beforeDepth);
        bytes memory data = abi.encode(work - beforeWork, depth - beforeDepth);
        assembly { return(add(data, 32), mload(data)) }
    }
}
