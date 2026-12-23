// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import {FHE, ebool, euint64, euint8, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {SafetyNet} from "./SafetyNet.sol";
import {Menu, Phase, Purpose, Outcome, MAX_FIELD} from "./PaymentTypes.sol";

abstract contract Discovery is SafetyNet {
    euint8 private winner;

    function menu() external view returns (Menu memory, uint8) {
        return (choices, choices.quoteExpiry == 0 ? selected : recommendation());
    }

    function recommendation() public view returns (uint8) {
        return block.timestamp < choices.quoteExpiry ? selected : 0;
    }

    // Signed transaction binds owner, escrow, nonce, encrypted ballot and menu digest.
    function vote(externalEuint64[] calldata h, bytes calldata proof, uint256 nonce, bytes32 digest)
        external
        transition
    {
        require(choices.quoteExpiry != 0 && h.length == 4);
        uint8 i = authorize(proof, nonce, digest);
        for (uint256 j; j < 4; j++) {
            mark(h[j]);
        }
        euint64 limit = FHE.fromExternal(h[0], proof);
        ebool valid = FHE.le(limit, MAX_FIELD);
        slots[i].ordinary = FHE.select(valid, limit, FHE.asEuint64(0));
        FHE.allowThis(slots[i].ordinary);
        for (uint256 j; j < 3; j++) {
            approvals[i][j] = FHE.and(valid, FHE.eq(FHE.fromExternal(h[j + 1], proof), 1));
            FHE.allowThis(approvals[i][j]);
        }
        if (submitted == 15) phase = Phase.Computing;
    }

    function commitMenu(externalEuint64[] calldata h, bytes calldata proof, uint256 nonce, bytes32 digest)
        external
        transition
    {
        require(bill.policyVersion == 3 && choices.quoteExpiry == 0 && h.length == 8);
        uint8 i = authorize(proof, nonce, digest);
        for (uint256 j; j < 8; j++) {
            mark(h[j]);
        }
        ebool exact = accept(i, FHE.fromExternal(h[0], proof), FHE.fromExternal(h[7], proof));
        for (uint256 j; j < 3; j++) {
            approvals[i][j] = FHE.select(exact, FHE.eq(FHE.fromExternal(h[j + 1], proof), 1), approvals[i][j]);
            consents[i][j] = FHE.select(exact, FHE.eq(FHE.fromExternal(h[j + 4], proof), 1), consents[i][j]);
            FHE.allowThis(approvals[i][j]);
            FHE.allowThis(consents[i][j]);
        }
    }

    // Capped equal shares cover iff the authorized caps sum to at least the price.
    // Nine bounded fields fit in uint64. Always evaluate all three ranks.
    function candidate() internal {
        uint8 j = stage;
        ebool yes = FHE.asEbool(true);
        euint64 total = FHE.asEuint64(0);
        for (uint256 i; i < 4; i++) {
            yes = FHE.and(yes, approvals[i][j]);
            total = FHE.add(total, slots[i].ordinary);
        }
        if (sponsor != address(0)) total = FHE.add(total, matchCap(choices.prices[j], total, j));
        if (choices.quoteExpiry == 0) {
            for (uint256 i; i < 4; i++) {
                total = FHE.add(total, permittedReserve(i, j));
            }
        }
        ebool feasible = FHE.and(yes, FHE.ge(total, choices.prices[j]));
        if (j == 0) winner = FHE.asEuint8(0);
        winner = FHE.select(FHE.and(FHE.eq(winner, 0), feasible), FHE.asEuint8(j + 1), winner);
        FHE.allowThis(winner);
        if (++stage == 3) {
            phase = Phase.Verifying;
            record(Purpose.Decision, euint8.unwrap(FHE.makePubliclyDecryptable(winner)));
        }
    }

    function finishPoll(Outcome result) internal {
        phase = Phase.Closed;
        outcome = result;
        stage = 0;
    }
}
