// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Terms, MAX_FIELD} from "./PaymentTypes.sol";
import {Round} from "./Round.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";

interface ICycleFactory {
    function publishCycle(Terms calldata terms, uint64 cycle) external returns (Round);
}

contract Circle is ZamaBscConfig {
    ICycleFactory private immutable factory;
    address public immutable organizer;
    Terms private future;
    uint64 public lastCycle;
    uint48 public lastDue;
    mapping(uint64 => Round) public rounds;
    enum Membership {
        Absent,
        Invited,
        Active,
        Paused
    }
    mapping(address => Membership) public membership;
    mapping(address => euint64) private limits;

    event CycleOpened(uint64 indexed cycle, address indexed round);

    constructor(address creator, Terms memory initial) {
        factory = ICycleFactory(msg.sender);
        organizer = creator;
        configure(initial);
    }

    function template() external view returns (Terms memory) {
        return future;
    }

    function updateFuture(Terms calldata next) external {
        require(msg.sender == organizer && next.asset == future.asset);
        configure(next);
    }

    function configure(Terms memory next) private {
        require(next.policyVersion == 2 && next.price > 0 && next.price <= MAX_FIELD && next.recipient != address(0));
        require(next.cutoff > block.timestamp && next.deadline > next.cutoff && next.deadline > lastDue);
        for (uint256 i; i < 4; i++) {
            address old = future.owners[i];
            address who = next.owners[i];
            require(who != address(0));
            bool retained;
            for (uint256 j; j < 4; j++) {
                if (j < i) require(next.owners[j] != who);
                if (next.owners[j] == old) retained = true;
            }
            if (!retained) remove(old);
            if (membership[who] == Membership.Absent) membership[who] = Membership.Invited;
        }
        future = next;
    }

    function join() external {
        require(membership[msg.sender] == Membership.Invited);
        membership[msg.sender] = Membership.Active;
    }

    function pause(bool paused) external {
        require(membership[msg.sender] == (paused ? Membership.Active : Membership.Paused));
        membership[msg.sender] = paused ? Membership.Paused : Membership.Active;
    }

    function leave() external {
        require(membership[msg.sender] != Membership.Absent);
        remove(msg.sender);
    }

    function remove(address who) private {
        delete membership[who];
        limits[who] = euint64.wrap(0);
    }

    // This handle never enters an escrow, token approval or funding call.
    function setPreference(externalEuint64 input, bytes calldata proof) external {
        Membership state = membership[msg.sender];
        require(state == Membership.Active || state == Membership.Paused);
        require(proof.length != 0 && externalEuint64.unwrap(input) != 0);
        euint64 value = FHE.fromExternal(input, proof);
        FHE.allowThis(value);
        FHE.allow(value, msg.sender);
        limits[msg.sender] = value;
    }

    function preference() external view returns (euint64) {
        return limits[msg.sender];
    }

    // A skipped number cannot be reopened. Each new invoice requires a later due date.
    function openCycle(uint64 cycle) external returns (Round current) {
        require(msg.sender == organizer && cycle > lastCycle && future.deadline > lastDue);
        Terms memory invoice = future;
        for (uint256 i; i < 4; i++) {
            address who = future.owners[(i + cycle - 1) % 4];
            require(membership[who] == Membership.Active);
            invoice.owners[i] = who;
        }
        lastCycle = cycle;
        lastDue = invoice.deadline;
        current = factory.publishCycle(invoice, cycle);
        rounds[cycle] = current;
        emit CycleOpened(cycle, address(current));
    }
}
