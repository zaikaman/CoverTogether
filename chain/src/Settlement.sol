// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Sponsor} from "./Sponsor.sol";
import {Phase, Outcome, Purpose, Slot} from "./PaymentTypes.sol";
import {IConfidentialToken} from "./interfaces/IConfidentialToken.sol";
import {FHE, euint64, ebool, euint8} from "@fhevm/solidity/lib/FHE.sol";

abstract contract Settlement is Sponsor {
    euint64[5] internal provisional;

    function send(address to, euint64 amount) private returns (euint64) {
        FHE.allowTransient(amount, bill.asset);
        try IConfidentialToken(bill.asset).confidentialTransfer(to, amount) returns (euint64 actual) {
            require(FHE.isInitialized(actual));
            return actual;
        } catch {
            return FHE.asEuint64(0);
        }
    }

    function pay() internal {
        // Consume any timed lock before the token call. Only payout reconciliation can release funds now.
        phase = Phase.Paying;
        euint64 actual = send(selected == 0 ? bill.recipient : choices.payees[selected - 1], FHE.asEuint64(price()));
        euint8 other = FHE.select(FHE.eq(actual, 0), FHE.asEuint8(0), FHE.asEuint8(2));
        payoutProof(FHE.select(FHE.eq(actual, price()), FHE.asEuint8(1), other));
    }

    function settle(Outcome result) internal {
        stage = 0;
        bool success = result == Outcome.Paid;
        phase = Phase.Returning;
        outcome = result;
        for (uint8 i; i < sourceCount(); i++) {
            Slot storage s = slots[i];
            s.charge = success ? provisional[i] : FHE.asEuint64(0);
            FHE.allowThis(s.charge);
            s.credit = FHE.add(s.credit, FHE.sub(s.backing, s.charge));
            s.backing = s.charge;
            refund(i);
        }
        closure();
    }

    function refund(uint8 i) private {
        Slot storage s = slots[i];
        euint64 actual = send(sourceOwner(i), s.credit);
        s.credit = FHE.sub(s.credit, actual);
        s.returned = FHE.add(s.returned, actual);
        FHE.allowThis(s.credit);
        FHE.allowThis(s.returned);
        revise(i);
    }

    function closure() internal {
        ebool clear = FHE.eq(slots[0].credit, 0);
        for (uint256 i = 1; i < sourceCount(); i++) {
            clear = FHE.and(clear, FHE.eq(slots[i].credit, 0));
        }
        request(Purpose.Closure, clear);
    }

    function recoverCredit(uint8 i, uint64 revision) internal {
        require(phase == Phase.Collecting || (phase == Phase.Returning && stage == 1));
        require(revision != 0 && slots[i].receipt.revision == revision);
        refund(i);
    }
}
