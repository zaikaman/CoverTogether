// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";

uint64 constant MAX_FIELD = type(uint64).max / 9;
enum Phase {
    Collecting,
    Readiness,
    Computing,
    Verifying,
    Paying,
    Returning,
    Hold,
    Closed,
    Covered
}
enum Purpose {
    None,
    Readiness,
    Decision,
    Payout,
    Closure
}
enum Outcome {
    Pending,
    Paid,
    Unsuccessful,
    Anomaly,
    Expired,
    Recommended
}

struct Menu {
    uint64[3] prices;
    address[3] payees;
    bool[3] reserveAllowed;
    uint48 quoteExpiry;
}

struct Terms {
    address asset;
    address recipient;
    address[4] owners;
    uint64 price;
    uint48 cutoff;
    uint48 deadline;
    uint8 policyVersion;
}

struct Receipt {
    uint64 revision;
    euint64 deposited;
    euint64 charged;
    euint64 ordinaryUsed;
    euint64 reserveUsed;
    euint64 returned;
    euint64 outstanding;
    ebool accepted;
}

struct Slot {
    ebool accepted;
    euint64 backing;
    euint64 ordinary;
    euint64 reserve;
    euint64 credit;
    euint64 returned;
    euint64 charge;
    Receipt receipt;
}

abstract contract PaymentTypes {
    Terms internal bill;
    Menu internal choices;
    uint8 internal selected;
    ebool[3][4] internal approvals;
    ebool[3][4] internal consents;
    // Zero selects immediate settlement. Timed rounds bind this exclusive cutoff to consent.
    uint48 public immutable claimExpiry;
    address public immutable organizer;
    bytes32 public immutable termsHash;
    bytes32 public immutable requestId;
    Phase public phase;
    Outcome public outcome;
    uint64 public version;
    uint8 public stage;
    Slot[5] internal slots;
    address public sponsor;
    uint8 public eligiblePlans;
    bool public sponsorReady;

    function sourceOwner(uint8 i) internal view returns (address) {
        return i == 4 ? sponsor : bill.owners[i];
    }

    function sourceCount() internal view returns (uint8) {
        return sponsor == address(0) ? 4 : 5;
    }
    bool private entered;
    event Transition(uint64 indexed version, Phase phase, uint8 stage, Outcome outcome);
    event ProofRequested(uint64 indexed version, Purpose purpose, bytes32 handle);

    constructor(Terms memory terms_, address creator, bytes32 id, uint48 expiry) {
        claimExpiry = expiry;
        require(creator != address(0));
        bill = terms_;
        organizer = creator;
        requestId = id;
        termsHash = keccak256(abi.encode(block.chainid, msg.sender, address(this), creator, id, terms_, expiry));
    }
    modifier transition() {
        require(!entered);
        entered = true;
        version++;
        _;
        emit Transition(version, phase, stage, outcome);
        entered = false;
    }

    function price() internal view returns (uint64) {
        return selected == 0 ? bill.price : choices.prices[selected - 1];
    }

    function paid() public view returns (bool) {
        return outcome == Outcome.Paid;
    }
}
