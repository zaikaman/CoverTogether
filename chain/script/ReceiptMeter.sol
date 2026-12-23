// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ReadMeter} from "./SplitMeter.sol";

/// Only used in eth_call to replay one receipt's public executor operations in order.
contract ReceiptMeter {
    function measure(bytes[] calldata calls) external returns (uint256 total, uint256 depth) {
        require(block.chainid == 97 && address(this) == 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08);
        ReadMeter meter = ReadMeter(0x7bDfa66E82659de3e47C6bc69E97B82f7142441E);
        for (uint256 i; i < calls.length; ++i) {
            (bool success,) = address(meter).call(calls[i]);
            require(success, "Meter rejected event");
        }
        return meter.readings();
    }
}
