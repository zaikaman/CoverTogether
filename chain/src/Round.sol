// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PaymentTypes, Terms, Phase, Purpose, Receipt, Outcome} from "./PaymentTypes.sol";
import {Settlement} from "./Settlement.sol";
import {SmartSplit} from "./SmartSplit.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {FHE, euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";

contract Round is Settlement, ZamaBscConfig {
    euint64 private best;
    ebool private covered;
    constructor(Terms memory t, address creator, bytes32 id) PaymentTypes(t, creator, id) {}

    function terms() external view returns (Terms memory) {
        return bill;
    }

    function snapshot() external view returns (bytes32, bytes32, Phase, Outcome, uint64, uint8, bool) {
        return (requestId, termsHash, phase, outcome, version, stage, canAdvance());
    }

    function receiptHandles(uint8 i) external view returns (Receipt memory) {
        require(msg.sender == bill.owners[i] && slots[i].receipt.revision != 0);
        return slots[i].receipt;
    }

    function canAdvance() private view returns (bool) {
        if (phase == Phase.Returning) return stage == 1;
        return block.timestamp < bill.deadline
            && ((phase == Phase.Collecting && submitted == 15 && changed) || phase == Phase.Computing);
    }

    function recover(uint8 i, uint64 revision) external transition {
        require(i < 4);
        recoverCredit(i, revision);
    }

    function expire(uint64 expectedVersion) external transition {
        require(expectedVersion == version - 1 && phase <= Phase.Verifying);
        // A complete, untested snapshot remains eligible until the decision deadline.
        require(
            block.timestamp >= bill.deadline
                || (phase == Phase.Collecting && block.timestamp >= bill.cutoff && !canAdvance())
        );
        clearProof();
        settle(Outcome.Expired);
    }

    function advance(uint64 expectedVersion) external transition {
        require(expectedVersion == version - 1 && canAdvance());
        if (phase == Phase.Collecting) {
            phase = Phase.Readiness;
            changed = false;
            ebool ready =
                FHE.and(FHE.and(slots[0].accepted, slots[1].accepted), FHE.and(slots[2].accepted, slots[3].accepted));
            request(Purpose.Readiness, ready);
        } else if (phase == Phase.Returning) {
            stage = 0;
            closure();
        } else {
            euint64[4] memory caps;
            for (uint256 i; i < 4; i++) {
                caps[i] = slots[i].backing;
            }
            if (stage == 0) {
                (best, covered) = SmartSplit.level(caps, bill.price);
                FHE.allowThis(best);
                FHE.allowThis(covered);
                stage = 1;
            } else {
                provisional = SmartSplit.allocate(caps, bill.price, best, covered);
                for (uint256 i; i < 4; i++) {
                    FHE.allowThis(provisional[i]);
                }
                stage = 0;
                phase = Phase.Verifying;
                request(Purpose.Decision, covered);
            }
        }
    }

    function resolve(Purpose p, uint64 v, bytes calldata result, bytes calldata proof) external transition {
        uint256 code = consume(p, v, result, proof);
        if (p == Purpose.Readiness) {
            if (code == 1) phase = Phase.Computing;
            else if (block.timestamp >= bill.cutoff) settle(Outcome.Expired);
            else phase = Phase.Collecting;
        } else if (p == Purpose.Decision) {
            if (code == 1) pay();
            else settle(Outcome.Unsuccessful);
        } else if (p == Purpose.Payout) {
            if (code == 2) {
                phase = Phase.Hold;
                outcome = Outcome.Anomaly;
            } else {
                settle(code == 1 ? Outcome.Paid : Outcome.Unsuccessful);
            }
        } else if (code == 1) {
            phase = Phase.Closed;
        } else {
            stage = 1;
        }
    }
}
