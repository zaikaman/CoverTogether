// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {IConfidentialToken} from "../src/interfaces/IConfidentialToken.sol";

/// @notice Read-only chain 97 token and FHE address preflight. Never broadcasts.
interface TokenMetadata {
    function symbol() external view returns (string memory);
}

interface HostExecutor {
    function getHCULimitAddress() external view returns (address);
    function getInputVerifierAddress() external view returns (address);
}

interface Limits {
    function getMaxHCUDepthPerTx() external view returns (uint48);
    function getMaxHCUPerTx() external view returns (uint48);
    function getGlobalHCUCapPerBlock() external view returns (uint48);
}

contract Preflight is Script {
    bytes32 internal constant IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;
    address internal constant TEST_TOKEN = 0xbD875FBC6048461f703691793049Da082CeF9e78;
    address internal constant ACL = 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36;
    address internal constant COPROCESSOR = 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08;
    address internal constant KMS_VERIFIER = 0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB;

    error WrongNetwork(uint256 chainId);
    error ImplementationDrift(address observed, address expected);
    error TokenPolicyDrift(uint8 decimals, bool paused, uint256 observers);
    error FheAddressUnavailable(address target);

    function run()
        external
        view
        returns (address implementation, uint8 tokenDecimals, bool isPaused, uint256 observers)
    {
        if (block.chainid != 97) {
            revert WrongNetwork(block.chainid);
        }
        address tokenAddress = TEST_TOKEN;
        bytes32 raw = vm.load(tokenAddress, IMPLEMENTATION_SLOT);
        implementation = address(uint160(uint256(raw)));
        address expectedImplementation = 0xc2200ccdB8900A7678F0223528536332c2496795;
        if (implementation != expectedImplementation) {
            revert ImplementationDrift(implementation, expectedImplementation);
        }
        IConfidentialToken token = IConfidentialToken(tokenAddress);
        tokenDecimals = token.decimals();
        isPaused = token.paused();
        observers = token.observerCount();
        if (tokenDecimals != 6 || isPaused || observers != 0) {
            revert TokenPolicyDrift(tokenDecimals, isPaused, observers);
        }
        require(keccak256(bytes(TokenMetadata(tokenAddress).symbol())) == keccak256("cUSDCMock"));
        address input = HostExecutor(COPROCESSOR).getInputVerifierAddress();
        require(input == 0xDd378841F0125656b97818d9d371e1027Df4c424 && input.code.length > 0);
        Limits limits = Limits(HostExecutor(COPROCESSOR).getHCULimitAddress());
        require(address(limits) == 0x7bDfa66E82659de3e47C6bc69E97B82f7142441E);
        require(
            limits.getMaxHCUDepthPerTx() == 5000000 && limits.getMaxHCUPerTx() == 20000000
                && limits.getGlobalHCUCapPerBlock() == type(uint48).max
        );
        if (ACL.code.length == 0) revert FheAddressUnavailable(ACL);
        if (COPROCESSOR.code.length == 0) revert FheAddressUnavailable(COPROCESSOR);
        if (KMS_VERIFIER.code.length == 0) revert FheAddressUnavailable(KMS_VERIFIER);
    }
}

