// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Menu, PaymentTypes, Terms, Phase, Purpose, Receipt, Outcome} from "./PaymentTypes.sol";
import {Discovery} from "./Discovery.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {FHE, ebool} from "@fhevm/solidity/lib/FHE.sol";

contract Round is Discovery, ZamaBscConfig {
    constructor(Terms memory t, address creator, bytes32 id, uint48 expiry, Menu memory m, address donor, uint8 mask)
        PaymentTypes(t, creator, id, expiry)
    {
        choices = m;
        sponsor = donor;
        eligiblePlans = mask;
        sponsorReady = donor == address(0);
    }

    function terms() external view returns (Terms memory) {
        return bill;
    }

    function snapshot() external view returns (bytes32, bytes32, Phase, Outcome, uint64, uint8, bool) {
        return (requestId, termsHash, phase, outcome, version, stage, canAdvance());
    }

    function receiptHandles(uint8 i) external view returns (Receipt memory) {
        require(msg.sender == sourceOwner(i) && slots[i].receipt.revision != 0);
        return slots[i].receipt;
    }

    function canAdvance() private view returns (bool) {
        if (phase == Phase.Returning) return stage == 1;
        return block.timestamp < bill.deadline
            && ((phase == Phase.Collecting && submitted == 15 && changed) || phase == Phase.Computing);
    }

    function recover(uint8 i, uint64 revision) external transition {
        require(i < sourceCount() && choices.quoteExpiry == 0);
        recoverCredit(i, revision);
    }

    function claim(uint64 expectedVersion) external transition {
        require(expectedVersion == version - 1 && phase == Phase.Covered);
        require(msg.sender == bill.recipient && block.timestamp < claimExpiry);
        pay();
    }

    function expire(uint64 expectedVersion) external transition {
        require(expectedVersion == version - 1);
        if (phase == Phase.Covered) {
            require(block.timestamp >= claimExpiry);
            settle(Outcome.Expired);
            return;
        }
        require(phase <= Phase.Verifying);
        // A complete, untested snapshot remains eligible until the decision deadline.
        require(
            block.timestamp >= bill.deadline
                || ((phase == Phase.Collecting || !sponsorReady) && block.timestamp >= bill.cutoff && !canAdvance())
        );
        clearProof();
        if (choices.quoteExpiry != 0) return finishPoll(Outcome.Expired);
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
            if (bill.policyVersion == 3) {
                if (stage < 3) return candidate();
                computeLayer(stage - 3);
                if (++stage == 7) {
                    stage = 0;
                    pay();
                }
                return;
            }
            ebool covered = computeLayer(stage);
            if (++stage == 4) {
                stage = 0;
                phase = Phase.Verifying;
                request(Purpose.Decision, covered);
            }
        }
    }

    function resolve(Purpose p, uint64 v, bytes calldata result, bytes calldata proof) external transition {
        uint256 code = consume(p, v, result, proof);
        if (p == Purpose.Readiness) {
            if (!sponsorReady) {
                if (block.timestamp >= bill.cutoff) {
                    settle(Outcome.Expired);
                } else {
                    sponsorReady = code == 1;
                    phase = Phase.Collecting;
                }
            } else if (code == 1) {
                phase = Phase.Computing;
            } else if (block.timestamp >= bill.cutoff) {
                settle(Outcome.Expired);
            } else {
                phase = Phase.Collecting;
            }
        } else if (p == Purpose.Decision) {
            if (bill.policyVersion == 3) {
                selected = uint8(code);
                if (choices.quoteExpiry != 0) {
                    return finishPoll(code == 0 ? Outcome.Unsuccessful : Outcome.Recommended);
                }
                if (code != 0) {
                    phase = Phase.Computing;
                    return;
                }
            }
            if (code == 0) settle(Outcome.Unsuccessful);
            else if (claimExpiry == 0) pay();
            else phase = Phase.Covered;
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
