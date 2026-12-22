// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {ForkHCULimitWrapper} from "@fhevm/forge/_private/ForkHCULimitWrapper.sol";

/// Replay executor events on a disposable fork. No broadcast.
contract Meter is Script {
    function run() external returns (uint256 total, uint256 depth) {
        require(block.chainid == 97);
        address meter = 0x7bDfa66E82659de3e47C6bc69E97B82f7142441E;
        address executor = 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08;
        bytes32 slot = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;
        address impl = address(uint160(uint256(vm.load(meter, slot))));
        require(impl == 0x420e8C868e8B304807e3aee3c78b08c07acf0d58);
        ForkHCULimitWrapper wrapper =
            new ForkHCULimitWrapper(impl, executor, 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36);
        vm.allowCheatcodes(meter);
        vm.store(meter, slot, bytes32(uint256(uint160(address(wrapper)))));
        bytes[] memory calls = abi.decode(vm.envBytes("METER_CALLS"), (bytes[]));
        for (uint256 i; i < calls.length; i++) {
            vm.prank(executor);
            (bool success,) = meter.call(calls[i]);
            require(success, "Meter rejected event");
        }
        return (ForkHCULimitWrapper(meter).lastTransactionHCU(), ForkHCULimitWrapper(meter).maxHandleHCU());
    }
}

