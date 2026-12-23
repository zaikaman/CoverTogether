// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Round} from "./Round.sol";
import {Terms, Menu, MAX_FIELD, Outcome} from "./PaymentTypes.sol";
import {IConfidentialToken} from "./interfaces/IConfidentialToken.sol";

// Keep Round creation code out of the factory runtime (EIP-170).
contract RoundDeployer {
    address private immutable factory = msg.sender;

    function deploy(Terms calldata t, address organizer, bytes32 id, uint48 expiry, Menu calldata m)
        external
        returns (Round)
    {
        require(msg.sender == factory);
        return new Round(t, organizer, id, expiry, m);
    }
}

contract Factory {
    RoundDeployer private deployer = new RoundDeployer();
    IConfidentialToken public immutable token;
    mapping(address => bool) public isRound;
    mapping(address => mapping(bytes32 => bool)) private salts;
    mapping(bytes32 => Round) public attempts;
    mapping(bytes32 => Round) public replacement;
    event Published(bytes32 indexed requestId, address indexed round, address indexed organizer, bytes32 termsHash);

    constructor(IConfidentialToken asset) {
        require(
            block.chainid == 31337
                || (block.chainid == 97 && address(asset) == 0xbD875FBC6048461f703691793049Da082CeF9e78)
        );
        require(asset.decimals() == 6);
        token = asset;
    }

    function publish(Terms calldata t, bytes32 salt) external returns (Round round) {
        Menu memory empty;
        return create(t, salt, 0, empty);
    }

    function publishTimed(Terms calldata t, bytes32 salt, uint48 expiry) external returns (Round) {
        require(expiry > t.deadline);
        Menu memory empty;
        return create(t, salt, expiry, empty);
    }

    function publishMenu(Terms calldata t, bytes32 salt, Menu calldata m) external returns (Round) {
        require(t.policyVersion == 3 && t.price == m.prices[0] && t.recipient == m.payees[0]);
        require(m.quoteExpiry == 0 || m.quoteExpiry > t.deadline);
        for (uint256 i; i < 3; i++) {
            require(m.prices[i] > 0 && m.prices[i] <= MAX_FIELD && m.payees[i] != address(0));
            require(m.quoteExpiry == 0 || !m.reserveAllowed[i]);
        }
        return create(t, salt, 0, m);
    }

    function retry(bytes32 requestId, bytes32 salt) external returns (Round round) {
        Round prior = attempts[requestId];
        require(address(prior) != address(0) && prior.organizer() == msg.sender);
        require(address(replacement[requestId]) == address(0));
        require(prior.outcome() == Outcome.Unsuccessful || prior.outcome() == Outcome.Expired);
        require(prior.terms().policyVersion == 2);
        Menu memory empty;
        round = create(prior.terms(), salt, prior.claimExpiry(), empty);
        replacement[requestId] = round;
    }

    function create(Terms memory t, bytes32 salt, uint48 expiry, Menu memory m) private returns (Round round) {
        require(block.chainid == 97 || block.chainid == 31337);
        require(t.asset == address(token) && t.recipient != address(0) && t.policyVersion == (m.prices[0] == 0 ? 2 : 3));
        require(t.price > 0 && t.price <= MAX_FIELD && t.cutoff > block.timestamp && t.deadline > t.cutoff);
        for (uint256 i; i < 4; i++) {
            require(t.owners[i] != address(0));
            for (uint256 j; j < i; j++) {
                require(t.owners[i] != t.owners[j]);
            }
        }
        require(salt != 0 && !salts[msg.sender][salt]);
        salts[msg.sender][salt] = true;
        bytes32 id = keccak256(abi.encode(block.chainid, address(this), msg.sender, salt, t, expiry, m));
        round = deployer.deploy(t, msg.sender, id, expiry, m);
        for (uint256 i; i < 3; i++) {
            require(m.payees[i] != address(round));
        }
        require(t.recipient != address(round));
        isRound[address(round)] = true;
        attempts[id] = round;
        emit Published(id, address(round), msg.sender, round.termsHash());
    }
}
