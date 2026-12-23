// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {Preflight} from "./Preflight.s.sol";
import {Factory} from "../src/Factory.sol";
import {IConfidentialToken} from "../src/interfaces/IConfidentialToken.sol";

/// @notice Use --sender with a dedicated external signer. Only the factory creation is broadcast.
contract Deploy is Script {
    function run() external returns (Factory factory) {
        require(block.chainid == 97, "testnet only");
        new Preflight().run();
        address sender = vm.envAddress("DEPLOYER_ADDRESS");
        require(sender != address(0) && sender == msg.sender, "unexpected deployer");
        IConfidentialToken token = IConfidentialToken(0xbD875FBC6048461f703691793049Da082CeF9e78);
        vm.startBroadcast(sender);
        factory = new Factory(token);
        vm.stopBroadcast();
        require(factory.token() == token && address(factory).code.length != 0);
    }
}
