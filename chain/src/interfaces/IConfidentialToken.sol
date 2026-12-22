// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";

/// @dev Narrow handle interface derived from the Sourcify exact-match ABI for
/// the chain 97 proxy implementation. Live transfer and permission behavior
/// still requires the separate-wallet probe.
interface IConfidentialToken {
    function confidentialTransferFrom(address from, address to, externalEuint64 amount, bytes calldata proof)
        external
        returns (euint64);
    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64);
    function confidentialTransfer(address to, euint64 amount) external returns (euint64);
    function confidentialBalanceOf(address account) external view returns (euint64);
    function setOperator(address operator, uint48 until) external;
    function isOperator(address holder, address operator) external view returns (bool);
    function decimals() external view returns (uint8);
    function paused() external view returns (bool);
    function observerCount() external view returns (uint256);
}
