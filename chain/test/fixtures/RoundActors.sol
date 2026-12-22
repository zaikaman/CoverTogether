// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IConfidentialToken} from "../../src/interfaces/IConfidentialToken.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

contract RoundActor is ZamaBscConfig {
    function pull(IConfidentialToken token, address owner, address round, uint64 amount)
        external
        returns (euint64 result)
    {
        euint64 input = FHE.asEuint64(amount);
        FHE.allowTransient(input, address(token));
        result = token.confidentialTransferFrom(owner, round, input);
        FHE.allowThis(result);
    }

    function read(IConfidentialToken token, address owner) external view returns (euint64) {
        return token.confidentialBalanceOf(owner);
    }
}

